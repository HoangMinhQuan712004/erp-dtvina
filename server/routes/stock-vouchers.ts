import { withoutHidden } from '../features/hidden.js';
import { featuresServiceToken } from '../features/service.js';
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
import { documentServiceToken } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { STOCK_ENTRY, STOCK_RECONCILIATION,
  STOCK_RECONCILIATION_ITEMS_COLLECTION } from '../stock/documents.js';
import { stockLedgerServiceToken } from '../stock/ledger.js';
import { movedBooks } from '../stock/count.js';
import {
  withoutCost,
  countSummary,
  entryContext,
  entryListFigures,
  fetchForCount,
  previewVoucher,
  previewWithNames,
  receiveDraft,
  resolveOpeningRows,
  voucherLedger,
} from '../stock/voucher-figures.js';
import { callerOf, translate } from './documents.js';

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
const ListFiguresQuery = z
  .object({
    ids: z
      .string()
      .min(1)
      .max(4000)
      .transform((value) => value.split(',').filter(Boolean))
      .pipe(z.array(Id).min(1).max(100)),
  })
  .strict();
const ResolveBody = z
  .object({
    rows: z
      .array(z.object({ item: z.string().min(1).max(200), warehouse: z.string().max(200).nullable().optional() }).strict())
      .min(1)
      .max(500),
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

  /** An answer as it is, or without its money for a person whose roles hide "Giá mua, giá vốn" on the type. */
  const costed = async <T>(
    context: Context,
    type: string,
    answer: T,
    keys: readonly string[] = [],
  ): Promise<T> => {
    const registered = app.container.resolve(documentRegistryToken).get(type);
    if (!registered) return answer;
    const levels = await app.container
      .resolve(documentServiceToken)
      .groupLevels(callerOf(context), registered);
    return levels.get('cost') === 'hidden' ? withoutCost(answer, keys) : answer;
  };

  router.use('/stock/entries/*', auth.required(), authz.middleware());
  router.use('/stock/reconciliations/*', auth.required(), authz.middleware());
  router.use('/stock/deliveries/*', auth.required(), authz.middleware());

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
      return context.json({
        data: await costed(context, STOCK_ENTRY, await translate(() => entryContext(database(), body))),
      });
    },
  );

  router.get(
    '/stock/entries/listFigures',
    describeRoute({
      tags,
      summary: 'The warehouses and the shortage of the entries of a list page',
      description:
        'For the entries named in `ids` (the page on screen, at most 100): the warehouses their lines touch and, for a draft, the number of lines whose source warehouse holds less than they take. One query however many entries.',
      operationId: 'stockEntryListFigures',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('query', ListFiguresQuery),
    async (context) => {
      await may(context, STOCK_ENTRY, ['view']);
      const { ids } = context.req.valid('query');
      // Only the entries the caller's view scope reaches (the same scope as the list route): one id-only read, then the figures.
      const visible = await translate(async () =>
        (
          await app.container
            .resolve(documentServiceToken)
            .list(callerOf(context), STOCK_ENTRY, { ids, limit: 100 }, { idsOnly: true })
        ).items.map((item) => item.id),
      );
      const reachable = ids.filter((id) => visible.includes(id));
      return context.json({
        data: reachable.length ? await translate(() => entryListFigures(database(), reachable)) : {},
      });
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
      const draft = await translate(() => receiveDraft(database(), id));
      const off = (await app.container.resolve(featuresServiceToken).closed());
      return context.json({
        data: await costed(context, STOCK_ENTRY, {
          ...draft,
          header: withoutHidden(off.hiddenFields[STOCK_ENTRY], draft.header),
          // The lines go back as written, so a column a switch hides (the serial numbers, K57b) must not come with them.
          items: withoutHidden(off.hiddenFields[STOCK_ENTRY], {
            lines: { items: draft.items },
          }).lines.items,
        }),
      });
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
        data: await costed(context, STOCK_ENTRY, await translate(async () => {
          try {
            const view = await previewWithNames(
              database(),
              await previewVoucher(database(), stock, { type: STOCK_ENTRY, id, actorId }),
            );
            // With Kế toán off the entries are made underneath and shown to nobody.
            return (await app.container.resolve(featuresServiceToken).closed()).has('accounting')
              ? { ...view, entries: [] }
              : view;
          } catch (caught) {
            // A draft the posting would refuse (stock short, a frozen day) is an answer, not a failure of the call: the tab says why.
            if (caught instanceof DocumentError)
              return {
                rows: [],
                entries: [],
                refused: {
                  reason: caught.reason,
                  message: caught.message,
                  ...(caught.field ? { field: caught.field } : {}),
                  ...(caught.metadata ? { metadata: caught.metadata } : {}),
                },
              };
            throw caught;
          }
        })),
      });
    },
  );

  router.get(
    '/stock/reconciliations/listWarehouses',
    describeRoute({
      tags,
      summary: 'The warehouses the counts of a list page touch',
      description:
        'For the counts named in `ids` (the page on screen, at most 100): the warehouses their lines name. A count of several warehouses names none on its head.',
      operationId: 'stockReconciliationListWarehouses',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('query', ListFiguresQuery),
    async (context) => {
      await may(context, STOCK_RECONCILIATION, ['view']);
      const { ids } = context.req.valid('query');
      const data = await translate(async () => {
        // Only the counts the caller's view scope reaches, as the list route.
        const visible = (
          await app.container
            .resolve(documentServiceToken)
            .list(callerOf(context), STOCK_RECONCILIATION, { ids, limit: 100 }, { idsOnly: true })
        ).items.map((item) => item.id);
        const found: Record<string, string[]> = {};
        if (!visible.length) return found;
        const rows = await database()
          .query.selectFrom(STOCK_RECONCILIATION_ITEMS_COLLECTION)
          .select(['documentId', 'warehouse'])
          .where('documentId', 'in', visible)
          .orderBy('sort')
          .execute<{ documentId: string; warehouse: string | null }>();
        for (const row of rows) {
          if (!row.warehouse) continue;
          const named = (found[String(row.documentId)] ??= []);
          if (!named.includes(row.warehouse)) named.push(row.warehouse);
        }
        return found;
      });
      return context.json({ data });
    },
  );

    router.get(
      '/stock/deliveries/listWarehouses',
      describeRoute({
        tags,
        summary: 'The warehouses the delivery notes of a list page take from',
        description:
          'For the delivery notes named in `ids` (the page on screen, at most 100): the warehouses their lines name. A note usually names none on its head.',
        operationId: 'stockDeliveryListWarehouses',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', ListFiguresQuery),
      async (context) => {
        await may(context, 'deliveryNote', ['view']);
        const { ids } = context.req.valid('query');
        const data = await translate(async () => {
          const visible = (
            await app.container
              .resolve(documentServiceToken)
              .list(
                callerOf(context),
                'deliveryNote',
                { ids, limit: 100 },
                { idsOnly: true },
              )
          ).items.map((item) => item.id);
          const found: Record<string, string[]> = {};
          if (!visible.length) return found;
          const rows = await database()
            .query.selectFrom('deliveryNoteItems')
            .select(['documentId', 'warehouse'])
            .where('documentId', 'in', visible)
            .orderBy('sort')
            .execute<{ documentId: string; warehouse: string | null }>();
          for (const row of rows) {
            if (!row.warehouse) continue;
            const named = (found[String(row.documentId)] ??= []);
            if (!named.includes(row.warehouse)) named.push(row.warehouse);
          }
          return found;
        });
        return context.json({ data });
      },
    );

    router.get(
      '/stock/reconciliations/:id/bookChanges',
      describeRoute({
        tags,
        summary: 'What moved in the books since a count was saved',
        description:
          'The lines of a saved count whose book quantity is no longer the one the count was saved with: `from` as saved, `to` as the books say now.',
        operationId: 'stockReconciliationBookChanges',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) => {
        await may(context, STOCK_RECONCILIATION, ['view']);
        const id = context.req.param('id');
        const data = await translate(async () => {
          // Refuses a count outside the caller's view scope, as reading the record does.
          await app.container
            .resolve(documentServiceToken)
            .get(callerOf(context), STOCK_RECONCILIATION, id);
          return movedBooks(database(), id);
        });
        return context.json({ data });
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
      return context.json({ data: await costed(context, STOCK_RECONCILIATION, await translate(() => fetchForCount(database(), body))) });
    },
  );

  router.post(
    '/stock/reconciliations/resolve',
    describeRoute({
      tags,
      summary: 'Place rows pasted from a sheet into an opening stock',
      description:
        'For each row: the item (by code or by name) and the warehouse (by id or by name) it names, and the day of the first movement of that pair (`since`, when it has moved and an opening stock cannot go on it). At most 500 rows; three queries.',
      operationId: 'stockReconciliationResolve',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('json', ResolveBody),
    async (context) => {
      await may(context, STOCK_RECONCILIATION, ['create', 'update']);
      const body = context.req.valid('json');
      return context.json({ data: await translate(() => resolveOpeningRows(database(), body.rows)) });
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
      return context.json({ data: await costed(context, STOCK_RECONCILIATION, await translate(() => countSummary(database(), id)), ['value', 'net']) });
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
        data: await costed(context, STOCK_RECONCILIATION, await translate(async () => {
          try {
            const view = await previewWithNames(
              database(),
              await previewVoucher(database(), stock, { type: STOCK_RECONCILIATION, id, actorId }),
            );
            return (await app.container.resolve(featuresServiceToken).closed()).has('accounting')
              ? { ...view, entries: [] }
              : view;
          } catch (caught) {
            // A draft the posting would refuse (stock short, a frozen day) is an answer, not a failure of the call: the tab says why.
            if (caught instanceof DocumentError)
              return {
                rows: [],
                entries: [],
                refused: {
                  reason: caught.reason,
                  message: caught.message,
                  ...(caught.field ? { field: caught.field } : {}),
                  ...(caught.metadata ? { metadata: caught.metadata } : {}),
                },
              };
            throw caught;
          }
        })),
      });
    },
  );

  router.get(
    '/stock/entries/:id/ledger',
    describeRoute({
      tags,
      summary: 'The stock ledger rows of an entry',
      description: 'The rows the entry wrote to the stock ledger, with the names of the items and warehouses. Empty for a draft.',
      operationId: 'stockEntryLedger',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await may(context, STOCK_ENTRY, ['view']);
      const { id } = context.req.valid('param');
      return context.json({
        data: await costed(context, STOCK_ENTRY, await translate(() => voucherLedger(database(), { type: STOCK_ENTRY, id }))),
      });
    },
  );

  router.get(
    '/stock/reconciliations/:id/ledger',
    describeRoute({
      tags,
      summary: 'The stock ledger rows of a count',
      description: 'The rows the count wrote to the stock ledger, with the names of the items and warehouses. Empty for a draft.',
      operationId: 'stockReconciliationLedger',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await may(context, STOCK_RECONCILIATION, ['view']);
      const { id } = context.req.valid('param');
      return context.json({
        data: await costed(context, STOCK_RECONCILIATION, await translate(() => voucherLedger(database(), { type: STOCK_RECONCILIATION, id }))),
      });
    },
  );

  return router;
});
