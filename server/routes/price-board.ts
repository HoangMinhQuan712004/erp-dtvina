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
import { Hono } from 'hono';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';
import {
  MAX_CHANGES,
  MAX_PAGE_SIZE,
  priceBoard,
  PriceChangedError,
  PRICE_SIDES,
  savePrices,
  type PriceBoardDeps,
} from '../catalogs/price-board.js';
import {
  EXPORT_COLUMNS,
  priceBoardWorkbook,
} from '../catalogs/price-board-excel.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  markReplayed,
  operationReceipt,
  receiptCall,
  replayReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { attachmentDisposition } from '../shared/file-transfer.js';
import { callerOf, translate } from './documents.js';

const id = z.string().min(1).max(64);
const price = z.number().min(0).max(1e15).nullable();
const Query = z.object({
  q: z.string().max(200).optional(),
  itemGroup: id.optional(),
  missing: z.enum(PRICE_SIDES).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
});
const Save = z
  .object({
    changes: z
      .array(
        z
          .object({
            item: id,
            uom: id,
            side: z.enum(PRICE_SIDES),
            price,
            expected: price,
          })
          .strict(),
      )
      .min(1)
      .max(MAX_CHANGES),
  })
  .strict();

const ExportQuery = z
  .object({
    q: z.string().max(200).optional(),
    itemGroup: id.optional(),
    missing: z.enum(PRICE_SIDES).optional(),
    /** `[{ key, title }]` as JSON: the columns the table shows, in its order. */
    columns: z.string().max(2000),
    codeTitle: z.string().max(100),
  })
  .strict();
const ExportColumns = z
  .array(
    z
      .object({ key: z.enum(EXPORT_COLUMNS), title: z.string().max(100) })
      .strict(),
  )
  .min(1)
  .max(EXPORT_COLUMNS.length);

const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '500': apiErrorResponse(500),
};

/** `/api/priceBoard`: the one table of buying and selling prices of the short edition (`catalogs/price-board.ts`). */
export const priceBoardRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const deps = (): PriceBoardDeps => ({
      documents: app.container.resolve(documentServiceToken),
      registry: app.container.resolve(documentRegistryToken),
      audit: app.container.resolve(auditServiceToken),
    });
    router.use('/priceBoard', auth.required(), authz.middleware());

    router.get(
      '/priceBoard',
      describeRoute({
        tags: ['Documents'],
        summary: 'Items with their buying and selling price',
        description:
          'One row per item in use and unit (the stock unit, and any other unit one of the two lists of the settings prices), filtered and paged on the server. Needs view of the price list and a money group: without `cost` the buying figures are left out, without `price` the selling ones; with neither it is 403.',
        operationId: 'getPriceBoard',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('query', Query),
      async (context) => {
        const query = context.req.valid('query');
        const data = await translate(() =>
          priceBoard(database(), deps(), callerOf(context), {
            ...query,
            page: query.page ?? 1,
            pageSize: query.pageSize ?? 50,
          }),
        );
        return context.json({ data });
      },
    );

    router.use('/priceBoard/*', auth.required(), authz.middleware());

    router.get(
      '/priceBoard/export',
      describeRoute({
        tags: ['Documents'],
        summary: 'The price board as an Excel file',
        description:
          'The rows the filter finds with the columns asked for. A money side the person may not see has no column in the file. Needs view and export of the price list.',
        operationId: 'exportPriceBoard',
        responses: {
          '200': { description: 'The xlsx file.' },
          '400': apiErrorResponse(400),
          ...errors,
        },
      }),
      apiValidator('query', ExportQuery),
      async (context) => {
        const query = context.req.valid('query');
        const type = app.container
          .resolve(documentRegistryToken)
          .get('priceList');
        const decision = await (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz.authorize({
          resource: { type: 'composite', id: type?.compositeId ?? 'priceList' },
          action: 'export',
        });
        if (decision.effect === 'deny')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: 'You may not export price lists.',
          });
        let parsed: unknown;
        try {
          parsed = JSON.parse(query.columns);
        } catch {
          parsed = null;
        }
        const columns = ExportColumns.safeParse(parsed);
        if (!columns.success)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'INVALID_INPUT',
            domain: 'documents',
            message: 'The columns are not readable.',
          });
        const caller = callerOf(context);
        const file = await translate(() =>
          priceBoardWorkbook(
            database(),
            deps(),
            caller,
            {
              q: query.q,
              itemGroup: query.itemGroup,
              missing: query.missing,
            },
            columns.data,
            query.codeTitle,
          ),
        );
        await app.container.resolve(auditServiceToken).recordStandalone({
          category: 'export',
          action: 'excel.export',
          objectType: 'priceList',
          objectId: 'priceBoard',
          changes: { details: { rows: file.rows } },
        });
        return context.body(new Uint8Array(file.bytes), 200, {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': attachmentDisposition('bang-gia.xlsx'),
          'Cache-Control': 'private, no-store',
        });
      },
    );

    router.patch(
      '/priceBoard',
      describeRoute({
        tags: ['Documents'],
        summary: 'Save typed prices',
        description:
          'All changes in one transaction. `expected` is the price the person saw: when another save changed it meanwhile the request is 409 `PRICE_CHANGED` and nothing is written (`metadata.conflicts` lists the current values). Needs update of the price list and edit of the money group of each side.' +
          RECEIPT_NOTE,
        operationId: 'savePriceBoard',
        responses: {
          '200': dataResponse(z.object({ saved: z.number() })),
          '400': apiErrorResponse(400),
          '409': apiErrorResponse(409, 'The price changed meanwhile.'),
          ...errors,
        },
      }),
      apiValidator('json', Save),
      async (context) => {
        const { changes } = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'priceBoard.save',
          input: { changes },
        });
        try {
          const data = await translate(async () => {
            const prior = await replayReceipt<{ saved: number }>(
              database(),
              call,
            );
            return prior
              ? prior.data
              : savePrices(database(), deps(), caller, changes, call);
          });
          markReplayed(context, receipt);
          return context.json({ data });
        } catch (error) {
          if (!(error instanceof PriceChangedError)) throw error;
          throw new ApiError({
            status: 'ABORTED',
            reason: 'PRICE_CHANGED',
            domain: 'documents',
            message: error.message,
            metadata: { conflicts: JSON.stringify(error.conflicts) },
          });
        }
      },
    );

    return router;
  });
