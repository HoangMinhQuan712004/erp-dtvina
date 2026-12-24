import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { excelTranslate } from './excel.js';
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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { partyReach, reachesParty } from '../documents/party-reach.js';
import { readCompany } from '../accounting/company.js';
import { todayOf } from '../accounting/invoice-build.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { excelServiceToken } from '../excel/service.js';
import { featuresServiceToken } from '../features/service.js';
import { PURCHASING_REPORTS } from '../purchasing/access.js';
import { boughtHistory, boughtItems } from '../purchasing/bought.js';
import { homeAttention, startSteps } from '../purchasing/home.js';
import { purchasingSteps } from '../purchasing/board.js';
import { listReturns } from '../purchasing/return-list.js';
import { workOrdersOfRequestLines } from '../purchasing/request-work-orders.js';
import { buildBoard, type ExtraStep } from '../home-board/board.js';
import { registerBoardReader } from '../home-board/readers.js';
import type { BoardOptions } from '../home-board/board.js';
import { requestAttention } from '../purchasing/request-view.js';
import {
  addDays,
  addTo,
  emptyFigures,
  payableEntries,
  roundFigures,
  supplierLines,
  supplierNames,
  voucherLabels,
  weekEndOf,
  type Figures,
  type PayableEntry,
  type Visible,
} from '../purchasing/payables.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { makesPurchases } from '../purchasing/visibility.js';
import { arrivingGoods } from '../purchasing/waiting-goods.js';
import { callerOf } from './documents.js';

const tags = ['Purchasing'];
const DOMAIN = 'purchasing';
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const anyData = z.record(z.string(), z.unknown());
const page = z.coerce.number().int().min(1).max(100_000);
const pageSize = z.coerce.number().int().min(1).max(200);

const PayablesQuery = z
  .object({
    view: z.enum(['supplier', 'invoice']).optional(),
    supplier: z.string().max(64).optional(),
    search: z.string().max(140).optional(),
    currency: z.string().max(16).optional(),
    /** Only the suppliers with an invoice or cost still owed (the supplier view). */
    owing: z.literal('true').optional(),
    page: page.optional(),
    pageSize: pageSize.optional(),
  })
  .strict();
const ExportBody = z
  .object({
    supplier: z.string().max(64).optional(),
    currency: z.string().max(16).optional(),
    search: z.string().max(140).optional(),
    language: z.enum(['vi-VN', 'en-US', 'zh-CN']),
  })
  .strict();
const ItemsQuery = z
  .object({
    search: z.string().max(140).optional(),
    page: page.optional(),
    pageSize: pageSize.optional(),
  })
  .strict();

const BOARD_STEPS = [
  'late',
  'requests',
  'orders',
  'receipts',
  'invoices',
  'pay',
  'prepaid',
  'rejects',
  'refunds',
] as const;

const forbidden = (message: string) =>
  new ApiError({
    status: 'PERMISSION_DENIED',
    reason: 'ACTION_DENIED',
    domain: DOMAIN,
    message,
  });

/**
 * What the screens of Mua hàng read about debts and suppliers. The screens work nothing out: every figure, label key and
 * count is here. Records and prices follow the person's scope and price level on the documents they come from.
 */
export const purchasingDebtRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = (): DatabaseConnection =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const booksOff = async () =>
      (await app.container.resolve(featuresServiceToken).closed()).has(
        'accounting',
      );
    const may = (context: Context, type: string, action: string) =>
      (context.var as unknown as { authz: AuthorizationContext }).authz.can({
        resource: { type: 'settings', id: type },
        action,
      });
    const typeOf = (key: string) =>
      app.container.resolve(documentRegistryToken).get(key);

    /** The records of a type the person may view: all, none, or these ids. */
    async function visibleOf(
      context: Context,
      key: string,
    ): Promise<ReadonlySet<string> | true | false> {
      const type = typeOf(key);
      if (!type) return false;
      const caller = callerOf(context);
      const scope = await documents().roleScope(caller, type, 'view');
      if (typeof scope === 'boolean') return scope;
      const found = await documents().list(caller, key, {}, { idsOnly: true });
      return new Set(found.items.map((item) => String(item.id)));
    }
    async function visibility(context: Context): Promise<Visible> {
      const [invoice, receipt, costs] = await Promise.all([
        visibleOf(context, 'purchaseInvoice'),
        visibleOf(context, 'purchaseReceipt'),
        visibleOf(context, 'landedCostVoucher'),
      ]);
      return {
        purchaseInvoice: invoice === false ? new Set() : invoice,
        purchaseReceipt: receipt === false ? new Set() : receipt,
        landedCostVoucher: costs === false ? new Set() : costs,
      };
    }
    async function seesPrice(context: Context, key: string): Promise<boolean> {
      const type = typeOf(key);
      if (!type) return false;
      const levels = await documents().groupLevels(callerOf(context), type);
      return (levels.get('cost') ?? 'edit') !== 'hidden';
    }

    async function payables(
      context: Context,
      supplier?: string,
    ): Promise<{
      entries: PayableEntry[];
      today: string;
      currency: string;
      prices: boolean;
    }> {
      const today = todayOf();
      const currency = (await readCompany(connection())).defaultCurrency;
      const prices = await seesPrice(context, 'purchaseReceipt');
      const entries = await payableEntries(connection(), {
        today,
        companyCurrency: currency,
        supplier,
        visible: await visibility(context),
        reach: await partyReach(
          connection(),
          documents(),
          callerOf(context),
          'supplier',
        ),
      });
      return { entries, today, currency, prices };
    }

    /** Without the price of receipts the provisional amounts are not said. */
    const unpriced = <T extends Figures>(figures: T, prices: boolean) =>
      prices ? figures : { ...figures, unbilled: null };

    router.get(
      '/purchasing/payables',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What is owed to suppliers, by supplier or by invoice',
        description:
          'Debt on invoices by due date (overdue and due up to Sunday together as `thisWeek`, then `nextWeek`, `later`), goods received and not invoiced, money paid ahead; a supplier owing two currencies is two rows. Needs view on `purchasing.reports`; records follow the view scope of invoices and receipts.',
        operationId: 'getPurchasingPayables',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', PayablesQuery),
      async (context) => {
        if (!(await may(context, PURCHASING_REPORTS.id, 'view')))
          throw forbidden(`Needs ${PURCHASING_REPORTS.id} view.`);
        const query = context.req.valid('query');
        const view = query.view ?? 'supplier';
        const found = await payables(context, query.supplier);
        const { today, currency, prices } = found;
        const places = precisionOf(currency);
        const names = await supplierNames(
          connection(),
          found.entries.map((entry) => entry.supplier),
        );
        const wanted = query.search?.trim().toLocaleLowerCase('vi');
        const entries = found.entries.filter(
          (entry) =>
            (!query.currency || entry.currency === query.currency) &&
            (!wanted ||
              (names.get(entry.supplier) ?? '')
                .toLocaleLowerCase('vi')
                .includes(wanted)),
        );
        const totals = emptyFigures();
        for (const entry of entries) addTo(totals, entry, entry.base);
        // What is owed in another currency, said once more in that currency under the total.
        const abroad = new Map<string, Figures>();
        for (const entry of entries) {
          if (entry.currency === currency) continue;
          const figures = abroad.get(entry.currency) ?? emptyFigures();
          addTo(figures, entry, entry.amount);
          abroad.set(entry.currency, figures);
        }
        const notInBooks =
          !(await booksOff()) && totals.outsideLedger
            ? roundTo(totals.outsideLedger, places)
            : null;
        const size = query.pageSize ?? 50;
        const pageAt = query.page ?? 1;
        const slice = <T>(list: T[]) =>
          list.slice((pageAt - 1) * size, pageAt * size);
        const head = {
          asOf: today,
          weekEnd: weekEndOf(today),
          nextWeekEnd: addDays(weekEndOf(today), 7),
          currency,
          dueByWeekEnd: roundTo(totals.thisWeek, places),
          totals: unpriced(roundFigures(totals, places), prices),
          foreign: [...abroad]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([code, figures]) => ({
              currency: code,
              ...unpriced(roundFigures(figures, precisionOf(code)), prices),
            })),
          notInBooks,
          page: pageAt,
          pageSize: size,
        };
        if (view === 'invoice') {
          const debts = entries
            .filter((entry) => entry.listed && entry.kind === 'debt')
            .sort(
              (a, b) =>
                String(a.dueDate).localeCompare(String(b.dueDate)) ||
                a.voucherId.localeCompare(b.voucherId),
            );
          const shown = slice(debts);
          const labels = await voucherLabels(connection(), shown);
          // What each invoice was for, so "paid so far" can be said beside what is still owed.
          const invoiceIds = shown
            .filter((entry) => entry.voucherType === 'purchaseInvoice')
            .map((entry) => entry.voucherId);
          const billed = new Map(
            invoiceIds.length && prices
              ? (
                  await connection()
                    .query.selectFrom('purchaseInvoices')
                    .select(['id', 'grandTotal', 'roundedTotal'])
                    .where('id', 'in', invoiceIds)
                    .execute<Record<string, unknown>>()
                ).map((row) => [
                  String(row.id),
                  numberOf(row.roundedTotal) || numberOf(row.grandTotal),
                ])
              : [],
          );
          return context.json({
            data: {
              ...head,
              total: debts.length,
              rows: shown.map((entry) => ({
                supplier: entry.supplier,
                name: names.get(entry.supplier) ?? entry.supplier,
                voucherType: entry.voucherType,
                voucherId: entry.voucherId,
                number: labels.get(entry.voucherId)?.number ?? null,
                billNo: labels.get(entry.voucherId)?.billNo ?? null,
                invoiceDate:
                  labels.get(entry.voucherId)?.billDate ??
                  labels.get(entry.voucherId)?.postingDate ??
                  entry.date,
                dueDate: entry.dueDate,
                currency: entry.currency,
                outstanding: entry.amount,
                grandTotal: billed.get(entry.voucherId) ?? null,
                base: entry.base,
                bucket: entry.bucket,
                overdueDays: entry.overdueDays,
                daysLeft: entry.daysLeft,
              })),
            },
          });
        }
        const lines = supplierLines(entries, names, places);
        const rows = (
          query.owing ? lines.filter((line) => line.own.debt > 0) : lines
        ).map(({ own, base, ...row }) => ({
          ...row,
          ...unpriced(own, prices),
          base: unpriced(base, prices),
        }));
        return context.json({
          data: { ...head, total: rows.length, rows: slice(rows) },
        });
      },
    );

    router.post(
      '/purchasing/payables/export',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Export the payables to Excel',
        description:
          'Queues an export task (follow it under /excel/tasks) with a sheet by supplier and a sheet by invoice, under the filters of the screen and the scope of the person when it runs. Needs view on `purchasing.reports`.' +
          RECEIPT_NOTE,
        operationId: 'exportPurchasingPayables',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ExportBody),
      async (context) => {
        if (!(await may(context, PURCHASING_REPORTS.id, 'view')))
          throw forbidden(`Needs ${PURCHASING_REPORTS.id} view.`);
        const authorization = (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz;
        const { userId } = callerOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        const task = await excelTranslate(() =>
          app.container
            .resolve(excelServiceToken)
            .startPayablesExport(
              { userId, authz: authorization },
              context.req.valid('json'),
              receipt,
            ),
        );
        markReplayed(context, receipt);
        return context.json({ data: task });
      },
    );

    const supplierRow = async (id: string) => {
      const row = await connection()
        .query.selectFrom('suppliers')
        .select(['id', 'name'])
        .where('id', '=', id)
        .executeTakeFirst<{ id: string; name: string }>();
      if (!row)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'RECORD_NOT_FOUND',
          domain: DOMAIN,
          message: 'No such supplier.',
        });
      return row;
    };
    /** Anyone who reads a purchase document reads what was bought from its supplier. */
    async function mayPurchases(context: Context): Promise<void> {
      const visible = await Promise.all(
        ['purchaseInvoice', 'purchaseReceipt', 'purchaseOrder'].map(
          async (key) => {
            const type = typeOf(key);
            return (
              !!type &&
              (await documents().roleScope(callerOf(context), type, 'view')) !==
                false
            );
          },
        ),
      );
      if (!visible.some(Boolean))
        throw forbidden('You may not view purchase documents.');
    }

    router.get(
      '/purchasing/suppliers/:id/waitingGoods',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The goods still to arrive from a supplier',
        description:
          'Lines of confirmed orders not received yet, earliest needed day first. Needs view on a purchase document; only orders the caller may open, and `value` only with view of the order\'s "price" group.',
        operationId: 'getPurchasingSupplierWaitingGoods',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator(
        'query',
        z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
      ),
      async (context) => {
        await mayPurchases(context);
        const supplier = await supplierRow(context.req.param('id'));
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const type = app.container
          .resolve(documentRegistryToken)
          .get('purchaseOrder');
        const priced =
          type !== undefined &&
          (await documents.groupLevels(caller, type)).get('cost') !== 'hidden';
        return context.json({
          data: await arrivingGoods(
            connection(),
            documents,
            caller,
            supplier.id,
            priced,
            context.req.valid('query').limit ?? 20,
          ),
        });
      },
    );

    router.get(
      '/purchasing/suppliers/:id/overview',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary:
          'The debt, receipts without invoice and prepayments of one supplier',
        description:
          'The tab "Công nợ" of the supplier page, the bank account the supplier is paid to (`payee`) and the counts of its tabs. `debts` is null without view on `purchasing.reports`. Needs view on a purchase document.',
        operationId: 'getPurchasingSupplierOverview',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        await mayPurchases(context);
        const supplier = await supplierRow(context.req.param('id'));
        const visible = await visibility(context);
        const bought = await boughtItems(connection(), {
          supplier: supplier.id,
          today: todayOf(),
          visible,
          page: 1,
          pageSize: 1,
        });
        const count = async (key: string, table: string) => {
          const own = await visibleOf(context, key);
          if (own === false) return 0;
          const rows = await connection()
            .query.selectFrom(table)
            .select(['id'])
            .where('supplier', '=', supplier.id)
            .execute<{ id: string }>();
          return own === true
            ? rows.length
            : rows.filter((row) => own.has(String(row.id))).length;
        };
        // The payments made to it, cancelled ones left out as the list of "Trả tiền" leaves them.
        const paid = async (): Promise<number> => {
          const own = await visibleOf(context, 'paymentEntry');
          if (own === false) return 0;
          const rows = await connection()
            .query.selectFrom('paymentEntries')
            .select(['id'])
            .where('partyType', '=', 'supplier')
            .where('party', '=', supplier.id)
            .where('status', '!=', 'cancelled')
            .execute<{ id: string }>();
          return own === true
            ? rows.length
            : rows.filter((row) => own.has(String(row.id))).length;
        };
        const documentCounts = {
          purchaseOrder: await count('purchaseOrder', 'purchaseOrders'),
          purchaseReceipt: await count('purchaseReceipt', 'purchaseReceipts'),
          purchaseInvoice: await count('purchaseInvoice', 'purchaseInvoices'),
          paymentEntry: await paid(),
        };
        let debts = null;
        // No debt is said of a supplier out of reach, nor to a person who reads no buying price.
        if (
          (await may(context, PURCHASING_REPORTS.id, 'view')) &&
          reachesParty(
            await partyReach(
              connection(),
              documents(),
              callerOf(context),
              'supplier',
            ),
            supplier.id,
          )
        ) {
          const found = await payables(context, supplier.id);
          const { currency, prices } = found;
          const places = precisionOf(currency);
          const labels = await voucherLabels(connection(), found.entries);
          const totals = emptyFigures();
          for (const entry of found.entries) addTo(totals, entry, entry.base);
          const line = (entry: PayableEntry) => ({
            voucherType: entry.voucherType,
            voucherId: entry.voucherId,
            number: labels.get(entry.voucherId)?.number ?? null,
            billNo: labels.get(entry.voucherId)?.billNo ?? null,
            date:
              labels.get(entry.voucherId)?.billDate ??
              labels.get(entry.voucherId)?.postingDate ??
              entry.date,
            detail: labels.get(entry.voucherId)?.detail ?? null,
            dueDate: entry.dueDate,
            currency: entry.currency,
            amount: entry.kind === 'unbilled' && !prices ? null : entry.amount,
            base: entry.kind === 'unbilled' && !prices ? null : entry.base,
            bucket: entry.bucket,
            overdueDays: entry.overdueDays,
            daysLeft: entry.daysLeft,
          });
          const of = (kind: PayableEntry['kind']) =>
            found.entries
              .filter((entry) => entry.listed && entry.kind === kind)
              .sort((a, b) =>
                String(a.dueDate ?? a.date).localeCompare(
                  String(b.dueDate ?? b.date),
                ),
              )
              .map(line);
          debts = {
            currency,
            invoices: of('debt'),
            receipts: of('unbilled'),
            advances: of('prepaid'),
            summary: {
              debt: roundTo(totals.debt, places),
              unbilled: prices ? roundTo(totals.unbilled, places) : null,
              prepaid: roundTo(totals.prepaid, places),
              returned: roundTo(totals.returned, places),
              net: prices
                ? roundTo(
                    totals.debt + totals.unbilled - totals.prepaid,
                    places,
                  )
                : null,
            },
          };
        }
        // Where the supplier is paid: the account named on it, else its first.
        const banks = await connection()
          .query.selectFrom('bankAccounts')
          .select(['id', 'name', 'bank', 'bankAccountNo'])
          .where('partyType', '=', 'supplier')
          .where('party', '=', supplier.id)
          .orderBy('name')
          .execute<{
            id: string;
            name: string | null;
            bank: string | null;
            bankAccountNo: string | null;
          }>();
        const named = await connection()
          .query.selectFrom('suppliers')
          .select(['defaultBankAccount'])
          .where('id', '=', supplier.id)
          .executeTakeFirst<{ defaultBankAccount: string | null }>();
        const bank =
          banks.find((one) => one.id === named?.defaultBankAccount) ?? banks[0];
        const bankName = bank?.bank
          ? await connection()
              .query.selectFrom('banks')
              .select(['name'])
              .where('id', '=', bank.bank)
              .executeTakeFirst<{ name: string }>()
          : undefined;
        const reports = await may(context, PURCHASING_REPORTS.id, 'view');
        return context.json({
          data: {
            supplier,
            // The tab "Hàng mua": prices of past purchases, for whoever buys or reads the reports, and sees the price.
            history:
              (await seesPrice(context, 'purchaseReceipt')) &&
              (reports ||
                (await makesPurchases(
                  documents(),
                  app.container.resolve(documentRegistryToken),
                  callerOf(context),
                ))),
            historyLinks: reports,
            payee: bank?.bankAccountNo
              ? {
                  bank: bankName?.name ?? bank.name,
                  accountNo: bank.bankAccountNo,
                }
              : null,
            debts,
            counts: {
              debts: debts
                ? debts.invoices.length +
                  debts.receipts.length +
                  debts.advances.length
                : null,
              items: bought.total,
              documents: Object.values(documentCounts).reduce(
                (sum, one) => sum + numberOf(one),
                0,
              ),
            },
            documents: documentCounts,
          },
        });
      },
    );

    router.get(
      '/purchasing/suppliers/:id/items',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What has been bought from one supplier, with prices',
        description:
          'Each item with its last price, six months of prices, the change and a cheaper supplier. Prices are before tax in the company currency; empty without the price level of receipts. Needs view on a purchase document.',
        operationId: 'getPurchasingSupplierItems',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', ItemsQuery),
      async (context) => {
        await mayPurchases(context);
        const supplier = await supplierRow(context.req.param('id'));
        const query = context.req.valid('query');
        const prices = await seesPrice(context, 'purchaseReceipt');
        const data = await boughtItems(connection(), {
          supplier: supplier.id,
          today: todayOf(),
          visible: await visibility(context),
          page: query.page ?? 1,
          pageSize: query.pageSize ?? 50,
          search: query.search,
        });
        return context.json({
          data: {
            total: data.total,
            items: prices
              ? data.items
              : data.items.map((item) => ({
                  ...item,
                  lastPrice: null,
                  months: [],
                  change: null,
                  cheaper: null,
                })),
          },
        });
      },
    );

    router.get(
      '/purchasing/suppliers/:id/items/:item',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Every purchase of one item from one supplier',
        description:
          'Newest first: date, document, quantity, unit and price. Needs view on a purchase document.',
        operationId: 'getPurchasingSupplierItemHistory',
        responses: {
          '200': dataResponse(z.array(anyData)),
          ...errors,
        },
      }),
      async (context) => {
        await mayPurchases(context);
        const supplier = await supplierRow(context.req.param('id'));
        const prices = await seesPrice(context, 'purchaseReceipt');
        const rows = await boughtHistory(connection(), {
          supplier: supplier.id,
          item: context.req.param('item'),
          visible: await visibility(context),
        });
        return context.json({
          data: rows.map((row) => ({
            ...row,
            price: prices ? row.price : null,
          })),
        });
      },
    );

    router.get(
      '/purchasing/requestWorkOrders',
      auth.required(),
      authz.middleware(),
      apiValidator('query', z.object({ items: z.string().min(1).max(8000) })),
      describeRoute({
        tags,
        summary: 'The work orders material request lines were asked for',
        description:
          'For each request line of `items` (comma separated) that was asked for a work order: its id and number, and `open` when the person may view it. Needs view on a purchase document.',
        operationId: 'getPurchasingRequestWorkOrders',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      async (context) => {
        await mayPurchases(context);
        const data = await workOrdersOfRequestLines(
          connection(),
          documents(),
          callerOf(context),
          context.req.valid('query').items.split(',').slice(0, 200),
        );
        return context.json({ data });
      },
    );

    /** The board, as the route answers it and as the home page reads it (`server/home-board/readers.ts`). */
    const readBoard = async (
      context: Context,
      step: string | undefined,
      options?: BoardOptions,
    ) => {
      await mayPurchases(context);
      const caller = callerOf(context);
      const closed = await app.container
        .resolve(featuresServiceToken)
        .closed();
      const today = todayOf();
      const currency = (await readCompany(connection())).defaultCurrency;
      const extras: ExtraStep[] = [];
      const invoiceScope = await visibleOf(context, 'purchaseInvoice');
      const seesMoney = await seesPrice(context, 'purchaseInvoice');
      if (
        !closed.has('purchaseReturns') &&
        invoiceScope !== false &&
        seesMoney
      ) {
        const owed = await listReturns(connection(), {
          visible: await visibility(context),
          prices: true,
          tab: 'owed',
          page: 1,
          pageSize: 5,
        });
        extras.push({
          key: 'refunds',
          counted: true,
          count: owed.total,
          list: '/purchasing/returns?tab=owed',
          rows: owed.rows.map((row) => ({
            step: 'refunds',
            id: row.id,
            number: row.number ?? '',
            date: row.date,
            late: 0,
            party: row.supplierName,
            item: null,
            qty: null,
            uom: null,
            ...(row.amount === undefined ? {} : { amount: row.amount }),
            to: `/purchasing/returns/${row.type}/${row.id}`,
            action: {
              key: 'takeBack',
              to: `/purchasing/returns/${row.type}/${row.id}`,
              needs: 'paymentEntry',
            },
          })),
        });
      }
      const board = await buildBoard(
        {
          documents: documents(),
          registry: app.container.resolve(documentRegistryToken),
          connection: connection(),
        },
        caller,
        purchasingSteps(today).filter(
          (def) => !def.features.some((key) => closed.has(key as never)),
        ),
        today,
        step,
        extras,
        options,
      );
      if (!board) throw forbidden('You may not view any purchase document.');
      return {
        ...board,
        currency,
        start: await startSteps(connection()),
      };
    };
    registerBoardReader('purchasing', readBoard);

    router.get(
      '/purchasing/home/board',
      auth.required(),
      authz.middleware(),
      apiValidator('query', z.object({ step: z.enum(BOARD_STEPS).optional() })),
      describeRoute({
        tags,
        summary: 'The overview of Mua hàng: what waits at each step',
        description:
          'Each step counts exactly the list and filter it names, by the view scope of the person; a step they may not see is left out and money follows their price level. `start` is set while nothing was bought yet. Needs view on a purchase document.',
        operationId: 'getPurchasingHomeBoard',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) =>
        context.json({
          data: await readBoard(context, context.req.valid('query').step),
        }),
    );

    router.get(
      '/purchasing/home',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What needs attention in buying, and where to start',
        description:
          'Only items with something in them, each with the list and filter of its records, by the view scope of the person. `start` is null once a purchase document exists. Needs view on a purchase document.',
        operationId: 'getPurchasingHome',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        await mayPurchases(context);
        const currency = (await readCompany(connection())).defaultCurrency;
        const invoiceScope = await visibleOf(context, 'purchaseInvoice');
        const receiptScope = await visibleOf(context, 'purchaseReceipt');
        const closed = await app.container
          .resolve(featuresServiceToken)
          .closed();
        const attention = await homeAttention(connection(), {
          today: todayOf(),
          companyCurrency: currency,
          access: {
            visible: {
              purchaseInvoice:
                invoiceScope === false ? new Set() : invoiceScope,
              purchaseReceipt:
                receiptScope === false ? new Set() : receiptScope,
              // What needs attention lists invoices and goods, not costs.
              landedCostVoucher: new Set(),
            },
            orders: await visibleOf(context, 'purchaseOrder'),
            invoices: invoiceScope !== false,
            receipts: receiptScope !== false,
            orderPrices: await seesPrice(context, 'purchaseOrder'),
            receiptPrices: await seesPrice(context, 'purchaseReceipt'),
            returns:
              !closed.has('purchaseReturns') &&
              (await seesPrice(context, 'purchaseInvoice')),
          },
        });
        // Its own field: null while "Yêu cầu vật tư" is off (the type is then closed) or nothing waits.
        const requestScope = closed.has('materialRequests')
          ? false
          : await visibleOf(context, 'materialRequest');
        return context.json({
          data: {
            currency,
            attention,
            requests:
              requestScope === false
                ? null
                : await requestAttention(connection(), requestScope),
            start: await startSteps(connection()),
          },
        });
      },
    );

    return router;
  });
