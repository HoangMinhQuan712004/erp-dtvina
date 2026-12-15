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

import { documentRegistryToken } from '../documents/registry.js';
import { STOCK_ENTRY, STOCK_RECONCILIATION } from '../stock/documents.js';
import { stockLedgerServiceToken } from '../stock/ledger.js';
import {
  countSummary,
  entryContext,
  fetchForCount,
  previewVoucher,
  receiveDraft,
} from '../stock/voucher-figures.js';
import { translate } from './documents.js';

/**
 * `/api/stock/entries` and `/api/stock/reconciliations`: the figures the screens of the stock entry and the count read, one call per
 * voucher (.agents/rules/stock.md, "Chứng từ kho"). Each path owns its check: the composite permission of the type, `view` for what is shown
 * and `create` or `update` for what helps fill a voucher. Nothing here writes; the writes are the document routes (`/api/documents/:type/...`).
 */
const tags = ['Stock'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const Any = z.record(z.string(), z.unknown());
const Id = z.string().min(1).max(64);
const IdParams = z.object({ id: Id }).strict();
const ContextBody = z
  .object({
    lines: z
      .array(
        z
          .object({
            itemCode: Id,
            warehouse: Id.nullable().optional(),
            qty: z.number().nullable().optional(),
          })
          .strict(),
      )
      .max(500),
    excludeId: Id.nullable().optional(),
  })
  .strict();
const FetchBody = z
  .object({
    warehouse: Id,
    itemGroup: Id.nullable().optional(),
    items: z.array(Id).max(500).optional(),
    skipZero: z.boolean().optional(),
  })
  .strict();

export const stockVoucherRoutes: AppApiRouteContribution<Application> = defineApiRoutes((app) => {
  const router = new Hono();
  const auth = app.container.resolve(authenticationToken);
  const authz = app.container.resolve(authorizationToken);
  const database = () => app.container.resolve(databaseManagerToken).connection();

  const may = async (context: Context, type: string, actions: readonly string[]): Promise<void> => {
    const registered = app.container.resolve(documentRegistryToken).get(type);
    if (!registered)
      throw new ApiError({
        status: 'NOT_FOUND',
        reason: 'TYPE_NOT_FOUND',
        domain: 'accounting',
        message: `The type ${type} is not registered.`,
      });
    for (const action of actions) {
      const decision = await authzOf(context).authorize({
        resource: { type: 'composite', id: registered.compositeId },
        action,
      });
      if (decision.effect !== 'deny') return;
    }
    throw new ApiError({
      status: 'PERMISSION_DENIED',
      reason: 'ACTION_DENIED',
      domain: 'accounting',
      message: `You may not ${actions.join(' or ')} ${type}.`,
    });
  };

  router.use('/stock/entries/*', auth.required(), authz.middleware());
  router.use('/stock/reconciliations/*', auth.required(), authz.middleware());

  router.post(
    '/stock/entries/context',
    describeRoute({
      tags,
      summary: 'Figures for the rows of a stock entry',
      description:
        'For each row: what the warehouse holds, what the other warehouses hold, the cost an issue is estimated at (`provisional` when the ledger settles it at posting), the quantity short, and the other drafts that touch the same item and warehouse. One call per voucher.',
      operationId: 'stockEntryContext',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('json', ContextBody),
    async (context) => {
      await may(context, STOCK_ENTRY, ['view']);
      const body = context.req.valid('json');
      return context.json({ data: await translate(() => entryContext(database(), body)) });
    },
  );

  router.get(
    '/stock/entries/:id/receive-draft',
    describeRoute({
      tags,
      summary: 'The receipt of a transfer in transit, as a draft',
      description: 'The lines still to receive of an approved transfer in two steps, ready to be saved as a new entry.',
      operationId: 'stockEntryReceiveDraft',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await may(context, STOCK_ENTRY, ['create']);
      const { id } = context.req.valid('param');
      return context.json({ data: await translate(() => receiveDraft(database(), id)) });
    },
  );

  router.get(
    '/stock/entries/:id/preview',
    describeRoute({
      tags,
      summary: 'The ledger rows and entries an approval would make',
      description: 'Works the posting of a saved draft out and rolls it back. Writes nothing.',
      operationId: 'stockEntryPreview',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await may(context, STOCK_ENTRY, ['view']);
      const { id } = context.req.valid('param');
      const actorId = authzOf(context).identity.principal.id;
      const stock = app.container.resolve(stockLedgerServiceToken);
      return context.json({
        data: await translate(() =>
          previewVoucher(database(), stock, { type: STOCK_ENTRY, id, actorId }),
        ),
      });
    },
  );

  router.post(
    '/stock/reconciliations/fetch',
    describeRoute({
      tags,
      summary: 'Fetch items from a warehouse for a count',
      description:
        'The items a warehouse holds, of a group or the ones named, with their book quantity and rate, and the drafts that touch the warehouse (their stock is not yet in the books). At most 2000 rows; `truncated` says more exist.',
      operationId: 'stockReconciliationFetch',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('json', FetchBody),
    async (context) => {
      await may(context, STOCK_RECONCILIATION, ['create', 'update']);
      const body = context.req.valid('json');
      return context.json({ data: await translate(() => fetchForCount(database(), body)) });
    },
  );

  router.get(
    '/stock/reconciliations/:id/summary',
    describeRoute({
      tags,
      summary: 'Progress and difference of a count',
      operationId: 'stockReconciliationSummary',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await may(context, STOCK_RECONCILIATION, ['view']);
      const { id } = context.req.valid('param');
      return context.json({ data: await translate(() => countSummary(database(), id)) });
    },
  );

  router.get(
    '/stock/reconciliations/:id/preview',
    describeRoute({
      tags,
      summary: 'The ledger rows and entries an approval of a count would make',
      description: 'Works the posting of a saved draft out and rolls it back. Writes nothing.',
      operationId: 'stockReconciliationPreview',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await may(context, STOCK_RECONCILIATION, ['view']);
      const { id } = context.req.valid('param');
      const actorId = authzOf(context).identity.principal.id;
      const stock = app.container.resolve(stockLedgerServiceToken);
      return context.json({
        data: await translate(() =>
          previewVoucher(database(), stock, { type: STOCK_RECONCILIATION, id, actorId }),
        ),
      });
    },
  );

  return router;
});
