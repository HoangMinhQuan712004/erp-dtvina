/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed where they are read */
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken, type AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { Knex } from 'knex';
import { databaseManagerToken } from '@nocobase/db';
import { z } from 'zod';

import { markReplayed, operationReceipt, RECEIPT_NOTE } from '../shared/operation-receipt.js';
import { stockPeriodClosingServiceToken } from '../stock/services.js';
import { dateText } from '../accounting/records.js';
import { callerOf, translate } from './documents.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { countCoverage } from '../stock/closing-coverage.js';
import { userDirectoryToken } from '../users/directory.js';

/**
 * `/api/stock/period-closings`: the closing of the period of a company that counts stock at the end of it (docs/design/kho-fields/k1-phuong-phap.md
 * 4.7, .agents/rules/stock.md K1c). The voucher itself is a document (`/api/documents/stockPeriodClosing/...`); these two paths are what a document
 * cannot say: a preview that writes nothing, and the order to work the figures out in the background. Both need the permission `stock.periodClosing`.
 */
const tags = ['Stock'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const authzOf = (context: Context) => (context.var as unknown as { authz: AuthorizationContext }).authz;
const actorOf = (context: Context): string => authzOf(context).identity.principal.id;
const Any = z.record(z.string(), z.unknown());
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const PreviewBody = z.object({ periodKind: z.enum(['month', 'quarter', 'year']), startDate: Day, endDate: Day }).strict();
const CoverageBody = z
  .object({
    periodKind: z.enum(['month', 'quarter', 'year']),
    periods: z.array(z.object({ startDate: Day, endDate: Day }).strict()).min(1).max(40),
  })
  .strict();
const IdParams = z.object({ id: z.string().min(1).max(64) }).strict();
/** The papers whose lines name a lot: whoever may write one picks from the lots, without the stock books. */
const LOT_PAPERS = [
  'stockEntry',
  'stockReconciliation',
  'deliveryNote',
  'purchaseReceipt',
  'salesInvoice',
  'purchaseInvoice',
  'manufactureTransfer',
  'manufactureConsumption',
  'manufactureEntry',
];
const BatchQuery = z
  .object({ itemCode: z.string().min(1).max(64), warehouse: z.string().min(1).max(64).optional(), withStock: z.enum(['0', '1']).optional() })
  .strict();

export const stockClosingRoutes: AppApiRouteContribution<Application> = defineApiRoutes((app) => {
  const router = new Hono();
  const auth = app.container.resolve(authenticationToken);
  const authz = app.container.resolve(authorizationToken);
  const closings = () => app.container.resolve(stockPeriodClosingServiceToken);
  const allowed = (action: 'read' | 'update') =>
    createMiddleware(async (context, next) => {
      await authzOf(context).require({ resource: { type: 'settings', id: 'stock.periodClosing' }, action });
      await next();
    });

  router.use('/stock/period-closings/*', auth.required(), authz.middleware());
  router.use('/stock/batches', auth.required(), authz.middleware());

  const readsBooks = (context: Context) => authzOf(context).can({ resource: { type: 'settings', id: 'stock.ledger' }, action: 'read' });
  const writesLots = async (context: Context): Promise<boolean> => {
    const registry = app.container.resolve(documentRegistryToken);
    const documents = app.container.resolve(documentServiceToken);
    const caller = callerOf(context);
    for (const key of LOT_PAPERS) {
      const type = registry.get(key);
      if (!type) continue;
      for (const action of ['create', 'update']) if ((await documents.roleScope(caller, type, action)) !== false) return true;
    }
    return false;
  };

  router.get(
    '/stock/batches',
    createMiddleware(async (context, next) => {
      if (!(await readsBooks(context)) && !(await writesLots(context)))
        await authzOf(context).require({ resource: { type: 'settings', id: 'stock.ledger' }, action: 'read' });
      await next();
    }),
    describeRoute({
      tags,
      summary: 'The batches of an item',
      description:
        'The batches of an item with what each holds in a warehouse (or in all of them) and its cost, the batches with stock first. A person who writes papers with lots but may not read the stock ledger gets them without cost and without the receipt, and what each holds only for a named warehouse. The person picks one: the software never picks a batch for an issue (specific identification, k1-phuong-phap.md 3.1 step 6).',
      operationId: 'listStockBatches',
      responses: { '200': dataResponse(z.array(Any)), ...errors },
    }),
    apiValidator('query', BatchQuery),
    async (context) => {
      const query = context.req.valid('query');
      const books = await readsBooks(context);
      const knex = await app.container.resolve(databaseManagerToken).connection().client<Knex>();
      const bins = knex('stock_batch_bins').where({ item_code: query.itemCode });
      if (query.warehouse) void bins.where({ warehouse: query.warehouse });
      const held = new Map<string, number>();
      for (const row of await bins.select('batch_no', 'actual_qty'))
        held.set(String(row.batch_no), (held.get(String(row.batch_no)) ?? 0) + Number(row.actual_qty));
      const batches = await knex('batches').where({ item_code: query.itemCode, active: true }).select('name', 'unit_cost', 'expiry_date', 'receipt_voucher_no', 'receipt_voucher_type', 'created_at').limit(500);
      // The receipt is shown by its number (PNK-...), not by the id the ledger carries.
      const entryIds = batches.filter((row) => row.receipt_voucher_type === 'stockEntry').map((row) => String(row.receipt_voucher_no));
      const numbers = new Map<string, string>();
      if (entryIds.length)
        for (const row of await knex('stock_entries').whereIn('id', entryIds).select('id', 'number')) numbers.set(String(row.id), String(row.number ?? ''));
      const rows = batches
        .map((row) => ({ batchNo: String(row.name), unitCost: Number(row.unit_cost), expiryDate: dateText(row.expiry_date), qty: held.get(String(row.name)) ?? 0, receiptVoucherNo: numbers.get(String(row.receipt_voucher_no)) || (row.receipt_voucher_no ?? null), receiptDate: dateText(typeof row.created_at === 'number' || /^\d+(\.\d+)?$/u.test(String(row.created_at)) ? new Date(Number(row.created_at) < 1e11 ? Number(row.created_at) * 1000 : Number(row.created_at)) : row.created_at) }))
        .filter((row) => query.withStock !== '1' || row.qty > 0)
        .sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || a.batchNo.localeCompare(b.batchNo));
      // Reading the ledger is not reading money: a person kept from the cost group gets the lots without their cost.
      if (books) {
        const costs = await app.container.resolve(documentServiceToken).seesMoney(callerOf(context), 'cost');
        return context.json({ data: costs ? rows : rows.map((row) => ({ ...row, unitCost: null })) });
      }
      // What a lot cost and the receipt that brought it stay with the books.
      return context.json({
        data: rows.map((row) => ({
          batchNo: row.batchNo,
          expiryDate: row.expiryDate,
          receiptDate: row.receiptDate,
          qty: query.warehouse ? row.qty : 0,
          unitCost: null,
          receiptVoucherNo: null,
        })),
      });
    },
  );

  router.post(
    '/stock/period-closings/preview',
    allowed('read'),
    describeRoute({
      tags,
      summary: 'Preview the closing of a period',
      description:
        'The figures the closing would work out (opening, receipts, counted closing, issued value, the split by use) and the pairs of item and warehouse that have no posted count on the last day. Writes nothing.',
      operationId: 'previewStockPeriodClosing',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('json', PreviewBody),
    async (context) => {
      const body = context.req.valid('json');
      const result = await translate(() => closings().preview({ kind: body.periodKind, start: body.startDate, end: body.endDate }));
      const { pairs, splits, missing } = result.figures;
      // The account numbers and names the screen prints beside the ids of the split.
      const accountIds = [...new Set(splits.flatMap((split) => [split.stockAccount, split.useAccount]))];
      const knexAccounts = await app.container.resolve(databaseManagerToken).connection().client<Knex>();
      const accounts: Record<string, { number: string; name: string }> = {};
      if (accountIds.length)
        for (const row of await knexAccounts('accounts').whereIn('id', accountIds).select('id', 'account_number', 'name'))
          accounts[String(row.id)] = { number: String(row.account_number ?? ''), name: String(row.name ?? '') };
      const knexCount = await app.container.resolve(databaseManagerToken).connection().client<Knex>();
      const coverage = await countCoverage(knexCount, body.endDate);
      return context.json({
        data: {
          framework: result.context.framework,
          warehouses: coverage.warehouses,
          countVouchers: coverage.countVouchers,
          pairCount: pairs.length,
          accounts,
          totals: {
            openingValue: pairs.reduce((all, pair) => all + pair.openingValue, 0),
            receiptValue: pairs.reduce((all, pair) => all + pair.receiptValue, 0),
            closingValue: pairs.reduce((all, pair) => all + pair.closingValue, 0),
            issueValue: pairs.reduce((all, pair) => all + pair.issueValue, 0),
          },
          items: pairs.slice(0, 200).map(({ byUse: _byUse, ...pair }) => pair),
          itemCount: pairs.length,
          splits,
          missing: missing.slice(0, 200),
          missingCount: missing.length,
        },
      });
    },
  );

  router.post(
    '/stock/period-closings/coverage',
    allowed('read'),
    describeRoute({
      tags,
      summary: 'What each period has counted, and who carried it over',
      description:
        'For each period asked (at most 40): the warehouses the ledger holds up to its last day and how many of them have a posted count dated that day, the number of such counts, and, when the period is carried over, who did it and when. Writes nothing.',
      operationId: 'stockPeriodClosingCoverage',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('json', CoverageBody),
    async (context) => {
      const body = context.req.valid('json');
      const knex = await app.container.resolve(databaseManagerToken).connection().client<Knex>();
      const people = app.container.has(userDirectoryToken) ? await app.container.resolve(userDirectoryToken).people() : [];
      const names = new Map(people.map((person) => [person.id, person.name]));
      const data = [];
      for (const period of body.periods) {
        const coverage = await countCoverage(knex, period.endDate);
        const posted = await knex('stock_period_closings')
          .where({ status: 'approved', period_kind: body.periodKind, start_date: period.startDate, end_date: period.endDate })
          .first('updated_by_id', 'requested_by_id', 'status_changed_at');
        const by = posted ? String(posted.updated_by_id ?? posted.requested_by_id ?? '') : '';
        data.push({
          startDate: period.startDate,
          ...coverage,
          closedByName: by ? (names.get(by) ?? null) : null,
          closedAt: posted?.status_changed_at ? dateText(posted.status_changed_at) : null,
        });
      }
      return context.json({ data });
    },
  );

  router.post(
    '/stock/period-closings/:id/run',
    allowed('update'),
    describeRoute({
      tags,
      summary: 'Work out the figures of a closing',
      description:
        'Queues the run of a draft closing; it works in the background and may be asked again. The period must have ended, the period before must be closed and no repost may wait up to its end.' +
        RECEIPT_NOTE,
      operationId: 'runStockPeriodClosing',
      responses: { '202': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      const { id } = context.req.valid('param');
      const receipt = operationReceipt(context, app.appName, actorOf(context));
      const view = await translate(() => closings().request(id, actorOf(context), receipt));
      markReplayed(context, receipt);
      return context.json({ data: view }, 202);
    },
  );

  return router;
});
