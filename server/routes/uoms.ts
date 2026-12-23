import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import {
  createConversion,
  deleteConversion,
  listConversions,
  updateConversion,
  type ConversionWrites,
} from '../catalogs/uom-conversions.js';
import { itemUnits } from '../catalogs/uom.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf, translate } from './documents.js';

/**
 * `/api/documents/uom/conversions` (the common table of conversions, shown on a unit's record) and `/api/documents/item/units`
 * (the units a line of an item may be written in). They sit under the types' own addresses, so they close with the type. Each path
 * owns its check: reading the table is `view` of the unit, writing it is `update`; the units of an item go to whoever reads the item,
 * a stock entry or a price list.
 */
const tags = ['Documents'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const Id = z.string().min(1).max(64);
const IdParams = z.object({ id: Id }).strict();
const UnitsQuery = z
  .object({
    ids: z
      .string()
      .min(1)
      .max(7000)
      .transform((value) => value.split(',').filter(Boolean))
      .pipe(z.array(Id).min(1).max(100)),
  })
  .strict();
const ListQuery = z.object({ uom: Id }).strict();
const Factor = z.number().positive().finite().max(1e12);
const CreateBody = z
  .object({ fromUom: Id, toUom: Id, factor: Factor })
  .strict();
const UpdateBody = z.object({ factor: Factor }).strict();

const Conversion = z.object({
  id: z.string(),
  fromUom: z.string(),
  fromName: z.string(),
  toUom: z.string(),
  toName: z.string(),
  factor: z.number(),
});
const Units = z.record(
  z.string(),
  z.object({
    stockUom: z.string().nullable(),
    units: z.array(
      z.object({
        uom: z.string(),
        name: z.string(),
        factor: z.number(),
        source: z.enum(['stock', 'item', 'common']),
      }),
    ),
  }),
);

export const uomRoutes: AppApiRouteContribution<Application> = defineApiRoutes(
  (app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();

    const may = async (
      context: Context,
      grants: readonly (readonly [string, string])[],
    ): Promise<void> => {
      const registry = app.container.resolve(documentRegistryToken);
      for (const [type, action] of grants) {
        const registered = registry.get(type);
        if (!registered) continue;
        const decision = await authzOf(context).authorize({
          resource: { type: 'composite', id: registered.compositeId },
          action,
        });
        if (decision.effect !== 'deny') return;
      }
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'ACTION_DENIED',
        domain: 'documents',
        message: 'You may not do this.',
      });
    };

    const writes = (context: Context) => {
      const receipt = operationReceipt(
        context,
        app.appName,
        authzOf(context).identity.principal.id,
      );
      const deps: ConversionWrites = {
        audit: () =>
          app.container.has(auditServiceToken)
            ? app.container.resolve(auditServiceToken)
            : undefined,
        receipt,
      };
      return { receipt, deps };
    };

    router.use(
      '/documents/uom/conversions',
      auth.required(),
      authz.middleware(),
    );
    router.use(
      '/documents/uom/conversions/*',
      auth.required(),
      authz.middleware(),
    );
    router.use('/documents/item/units', auth.required(), authz.middleware());

    router.get(
      '/documents/uom/conversions',
      describeRoute({
        tags,
        summary: 'The conversions of a unit',
        description:
          'The rows of the common table that name `uom` on either side: 1 `fromUom` = `factor` × `toUom`.',
        operationId: 'uomConversionList',
        responses: { '200': dataResponse(z.array(Conversion)), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        await may(context, [['uom', 'view']]);
        const { uom } = context.req.valid('query');
        return context.json({ data: await listConversions(database(), uom) });
      },
    );

    router.post(
      '/documents/uom/conversions',
      describeRoute({
        tags,
        summary: 'Add a conversion between two units',
        description: `One row per pair of units, whichever way round: a second is 409 \`UOM_CONVERSION_DUPLICATE\`.${RECEIPT_NOTE}`,
        operationId: 'uomConversionCreate',
        responses: {
          '201': dataResponse(Conversion),
          ...errors,
          '409': apiErrorResponse(409),
        },
      }),
      apiValidator('json', CreateBody),
      async (context) => {
        await may(context, [['uom', 'update']]);
        const { receipt, deps } = writes(context);
        const body = context.req.valid('json');
        const data = await translate(() =>
          createConversion(database(), body, deps),
        );
        markReplayed(context, receipt);
        return context.json({ data }, 201);
      },
    );

    router.patch(
      '/documents/uom/conversions/:id',
      describeRoute({
        tags,
        summary: 'Change the factor of a conversion',
        description: `Saved documents keep the factor they were written with.${RECEIPT_NOTE}`,
        operationId: 'uomConversionUpdate',
        responses: {
          '200': dataResponse(Conversion),
          ...errors,
          '409': apiErrorResponse(409),
        },
      }),
      apiValidator('param', IdParams),
      apiValidator('json', UpdateBody),
      async (context) => {
        await may(context, [['uom', 'update']]);
        const { receipt, deps } = writes(context);
        const { id } = context.req.valid('param');
        const { factor } = context.req.valid('json');
        const data = await translate(() =>
          updateConversion(database(), id, factor, deps),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.delete(
      '/documents/uom/conversions/:id',
      describeRoute({
        tags,
        summary: 'Remove a conversion',
        description: `Saved documents keep the factor they were written with.${RECEIPT_NOTE}`,
        operationId: 'uomConversionDelete',
        responses: {
          '200': dataResponse(z.object({ id: z.string() })),
          ...errors,
          '409': apiErrorResponse(409),
        },
      }),
      apiValidator('param', IdParams),
      async (context) => {
        await may(context, [['uom', 'update']]);
        const { receipt, deps } = writes(context);
        const { id } = context.req.valid('param');
        const data = await translate(() =>
          deleteConversion(database(), id, deps),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/documents/item/units',
      describeRoute({
        tags,
        summary: 'The units a line of each item may be written in',
        description:
          'By item id (`ids`, at most 100): the stock unit first, then the units of the item’s own conversion table and of the common table, each with its factor to the stock unit.',
        operationId: 'itemUnits',
        responses: { '200': dataResponse(Units), ...errors },
      }),
      apiValidator('query', UnitsQuery),
      async (context) => {
        // Whoever reads item names on their documents reads the units those lines may be written in.
        if (
          !(await app.container
            .resolve(documentServiceToken)
            .namesOnly(callerOf(context), 'item'))
        )
          await may(context, [
            ['item', 'view'],
            ['stockEntry', 'view'],
            ['stockEntry', 'create'],
            ['priceList', 'view'],
          ]);
        const { ids } = context.req.valid('query');
        return context.json({
          data: await translate(() => itemUnits(database(), ids)),
        });
      },
    );

    return router;
  },
);
