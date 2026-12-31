import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { documentServiceToken } from '../../../documents/service.js';
import { callerOf } from '../../../routes/documents.js';
import { reachFor } from '../../../stock/reports-reach.js';
import { hiderOf } from '../order/hide.js';
import { Holder } from '../order/routes.js';
import { onHandList } from './on-hand.js';

const PATH = '/dtv/stock/onHand';

/** What the warehouses hold now, for the page Tồn kho. */
export const stockRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    router.use(PATH, auth.required(), authz.middleware());
    router.get(
      PATH,
      describeRoute({
        tags: ['Stock'],
        summary: 'What every warehouse holds of every item',
        description:
          'One row for each item in each warehouse, in the stock unit: on hand, of that what is kept for orders and work orders and for which (`holders`; a paper the caller may not open has no id and no number), coming, being made and the least there should be. Its value only for who may see costs. Needs the right to the stock reports; the items and warehouses are those the caller may open.',
        operationId: 'listDtvOnHand',
        responses: {
          '200': dataResponse(
            z.array(
              z.object({
                item: z.string(),
                name: z.string(),
                code: z.string().nullable(),
                group: z.string(),
                uom: z.string(),
                warehouse: z.string().nullable(),
                warehouseName: z.string().nullable(),
                qty: z.number(),
                held: z.number(),
                holders: z.array(Holder),
                coming: z.number(),
                making: z.number(),
                min: z.number().nullable(),
                low: z.boolean(),
                value: z.number().optional(),
              }),
            ),
          ),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const may = await (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz.can({
          resource: { type: 'settings', id: 'stock.ledger' },
          action: 'read',
        });
        const reach = may ? await reachFor(documents, caller) : undefined;
        if (!reach)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: 'You may not view the stock.',
          });
        const rows = await onHandList(
          app.container.resolve(databaseManagerToken).connection(),
          reach,
          await documents.seesMoney(caller, 'cost'),
        );
        const hide = await hiderOf(
          documents,
          caller,
          rows.flatMap(({ holders }) => holders),
        );
        return context.json({
          data: rows.map((row) => ({
            ...row,
            holders: row.holders.map(hide),
          })),
        });
      },
    );
    return router;
  });
