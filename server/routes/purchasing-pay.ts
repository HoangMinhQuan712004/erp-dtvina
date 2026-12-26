import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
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
import type { Knex } from 'knex';
import { z } from 'zod';

import { readCompany } from '../accounting/company.js';
import { todayOf } from '../accounting/invoice-build.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { AccountingError } from '../accounting/errors.js';
import { postingServiceToken } from '../accounting/posting.js';
import { dateText, flag, text } from '../accounting/records.js';
import { SentMarkInput } from '../documents/content-mark.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { featuresServiceToken } from '../features/service.js';
import { DocumentError } from '../documents/values.js';
import { chargeDebts } from '../accounting/charge-debts.js';
import { isChargeDebtType } from '../accounting/payment-types.js';
import { cashWarning, type PlannedCash } from '../purchasing/cash-rule.js';
import {
  chosen,
  isDebtType,
  listPayments,
  balancesOf,
  openInvoices,
  openOrders,
  owedWhenPaid,
  paidThrough,
  paySources,
  pendingOn,
  stillFree,
  spread,
  type Allocation,
  type OpenInvoice,
  PAYMENT_FILTER_FIELDS,
} from '../purchasing/pay.js';
import { withPaymentRequests } from '../purchasing/request-refs.js';
import { refuse } from '../purchasing/shared.js';
import {
  bucketOf,
  daysBetween,
  payableEntries,
  supplierNames,
  weekEndOf,
} from '../purchasing/payables.js';
import {
  markReplayed,
  operationReceipt,
  receiptCall,
  RECEIPT_NOTE,
  replayReceipt,
  runReceipt,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Purchasing'];
const DOMAIN = 'purchasing';
const PAYMENT = 'paymentEntry';
const id = z.string().min(1).max(64);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const money = z.number().finite().min(0);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '409': apiErrorResponse(409),
};
const anyData = z.record(z.string(), z.unknown());
const Allocations = z
  .array(
    z
      .object({
        // `buyingCharge` is a receipt's cost still owed, `landedCostVoucher` a buying cost voucher's.
        type: z.enum([
          'purchaseInvoice',
          'buyingCharge',
          'landedCostVoucher',
          'purchaseOrder',
        ]),
        id,
        amount: z.number().finite().positive(),
      })
      .strict(),
  )
  .max(500);

const OpenQuery = z.object({ supplier: id }).strict();
const PreviewBody = z
  .object({
    supplier: id,
    currency: z.string().max(16).optional(),
    select: z.enum(['overdue', 'week', 'all']).optional(),
    amount: money.optional(),
    /** Invoices a typed amount goes to before the others, in this order: the ones the person is paying. */
    first: z.array(id).max(500).optional(),
    allocations: Allocations.optional(),
    /** `cash` asks what paying this way would lose. */
    source: id.optional(),
    date: day.optional(),
    discount: money.optional(),
    /** What the returns ticked take off, so that what stays owed does not count them twice. */
    offset: money.optional(),
  })
  .strict();
const PayBody = z
  .object({
    supplier: id,
    /** `cash` or a bank account of the company. */
    source: id,
    date: day,
    /** What leaves the cash or the bank account, in its currency. */
    amount: z.number().finite().positive(),
    allocations: Allocations.optional(),
    /** Returns the supplier owes for, taken off what is paid now. */
    credits: z
      .array(z.object({ id, amount: z.number().finite().positive() }).strict())
      .max(100)
      .optional(),
    discount: money.optional(),
    /** For a debt in another currency: that currency and the rate paid at. */
    currency: z.string().max(16).optional(),
    exchangeRate: z.number().finite().positive().optional(),
    referenceNo: z.string().max(140).optional(),
    referenceDate: day.optional(),
    payeeName: z.string().max(140).optional(),
    /** The person accepted what paying 5 million or more in cash loses. */
    confirmCash: z.boolean().optional(),
    remarks: z.string().max(500).optional(),
    draft: z.boolean().optional(),
    /** A draft of the screen to write again (with `draft: true` it stays one, else it is approved). */
    id: id.optional(),
    /** Sửa đổi: the cancelled payment this new one amends. */
    mark: SentMarkInput.optional(),
    amendedFrom: id.optional(),
  })
  .strict();
const Scalar = z.union([z.string().max(140), z.number()]);
const Conditions = z
  .array(
    z
      .object({
        field: z.enum(PAYMENT_FILTER_FIELDS),
        op: z.enum([
          'contains',
          'eq',
          'ne',
          'gt',
          'gte',
          'lt',
          'lte',
          'in',
          'notIn',
          'empty',
          'notEmpty',
        ]),
        value: z.union([Scalar, z.array(Scalar).max(100)]).optional(),
      })
      .strict(),
  )
  .max(20);

/** The conditions of the address; anything else is a bad request, not an ignored filter. */
function conditionsOf(raw: string | undefined): z.infer<typeof Conditions> {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const result = Conditions.safeParse(parsed);
  if (!result.success)
    throw new ApiError({
      status: 'INVALID_ARGUMENT',
      reason: 'INVALID_FILTER',
      domain: DOMAIN,
      message: 'The filter is not a list of known conditions.',
    });
  return result.data;
}

const ListQuery = z
  .object({
    tab: z.enum(['all', 'draft', 'ahead', 'cash', 'bank']).optional(),
    search: z.string().max(140).optional(),
    /** The conditions of "Lọc", as JSON. */
    filter: z.string().max(4000).optional(),
    includeCancelled: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

/** Paying suppliers from Mua hàng: open with Kế toán on or off; the person's own rights on the payment entry. */
export const purchasingPayRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = (): DatabaseConnection =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    async function scopeOf(context: Context, key: string, action: 'view') {
      const type = app.container.resolve(documentRegistryToken).get(key);
      if (!type) return false;
      const caller = callerOf(context);
      const scope = await documents().roleScope(caller, type, action);
      if (typeof scope === 'boolean') return scope;
      const found = await documents().list(caller, key, {}, { idsOnly: true });
      return new Set(found.items.map((item) => String(item.id)));
    }
    async function need(context: Context, action: 'view' | 'create') {
      const type = app.container.resolve(documentRegistryToken).get(PAYMENT);
      if (
        !type ||
        (await documents().roleScope(callerOf(context), type, action)) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: DOMAIN,
          message: `You may not ${action} a payment.`,
        });
    }

    /** The part of each allocation that leaves in cash: the discount is left out. */
    const cashShare = (
      allocations: readonly Allocation[],
      discount: number,
    ): number => {
      const total = allocations.reduce((sum, one) => sum + one.amount, 0);
      return total ? Math.max(0, total - discount) / total : 1;
    };

    /** What paying these in cash would lose: the invoices, and the costs still owed among them. */
    async function warningOf(
      supplier: string,
      allocations: readonly Allocation[],
      discount: number,
      date: string,
    ) {
      const share = cashShare(allocations, discount);
      const costs = allocations.flatMap((one) =>
        isChargeDebtType(one.type)
          ? [{ type: one.type, id: one.id, amount: one.amount * share }]
          : [],
      );
      const debts = costs.length
        ? await chargeDebts(connection(), {
            supplier,
            vouchers: costs,
            all: true,
          })
        : [];
      return cashWarning(
        connection(),
        supplier,
        planned(allocations, discount, date),
        {
          costs: costs.map((one) => {
            const debt = debts.find(
              (own) => own.type === one.type && own.id === one.id,
            );
            return {
              number: debt?.number ?? one.id,
              amount: one.amount,
              total: debt?.total ?? one.amount,
              date,
            };
          }),
        },
      );
    }

    /** The invoices of an allocation, the discount left out of what is paid in cash. */
    const planned = (
      allocations: readonly Allocation[],
      discount: number,
      date: string,
    ): PlannedCash[] => {
      const invoices = allocations.filter(
        (one) => one.type === 'purchaseInvoice',
      );
      const share = cashShare(allocations, discount);
      return invoices.map((one) => ({
        invoiceId: one.id,
        amount: one.amount * share,
        date,
      }));
    };

    async function open(context: Context, supplier: string) {
      const company = (await readCompany(connection())).defaultCurrency;
      const [invoiceScope, orderScope, receiptScope, costScope] = [
        await scopeOf(context, 'purchaseInvoice', 'view'),
        await scopeOf(context, 'purchaseOrder', 'view'),
        await scopeOf(context, 'purchaseReceipt', 'view'),
        await scopeOf(context, 'landedCostVoucher', 'view'),
      ];
      const today = todayOf();
      const visible = {
        purchaseInvoice:
          invoiceScope === false ? new Set<string>() : invoiceScope,
        // The receipts and vouchers whose costs are still owed to this supplier.
        purchaseReceipt:
          receiptScope === false ? new Set<string>() : receiptScope,
        landedCostVoucher: costScope === false ? new Set<string>() : costScope,
      };
      const entries = await payableEntries(connection(), {
        today,
        companyCurrency: company,
        supplier,
        visible,
      });
      const prepaid = entries.filter((entry) => entry.kind === 'prepaid');
      // What a return invoice leaves the supplier owing is offered apart from money paid ahead.
      const credits = prepaid.filter(
        (entry) => entry.voucherType === 'purchaseInvoice',
      );
      const pending = await pendingOn(connection(), 'supplier', supplier, 'pay');
      return {
        company,
        today,
        invoices: (
          await openInvoices(connection(), {
            supplier,
            today,
            companyCurrency: company,
            visible,
          })
        ).map((one) => ({ ...one, pending: pending.get(one.id) ?? 0 })),
        orders:
          orderScope === false
            ? []
            : await openOrders(connection(), {
                supplier,
                companyCurrency: company,
                visible: orderScope,
              }),
        advances: await advancesOf(
          prepaid.filter((entry) => entry.voucherType !== 'purchaseInvoice'),
        ),
        credits: await creditsOf(credits),
        balance: balancesOf(entries),
      };
    }

    /** Returns the supplier still owes for, offered for deduction at the next payment. */
    async function creditsOf(
      entries: readonly {
        voucherId: string;
        amount: number;
        currency: string;
        date: string | null;
      }[],
    ) {
      const ids = entries.map((entry) => entry.voucherId);
      const rows = ids.length
        ? await connection()
            .query.selectFrom('purchaseInvoices')
            .select(['id', 'number', 'billNo'])
            .where('id', 'in', ids)
            .where('isReturn', '=', true)
            .execute<Record<string, unknown>>()
        : [];
      const known = new Map(rows.map((row) => [String(row.id), row]));
      return entries.flatMap((entry) => {
        const row = known.get(entry.voucherId);
        return row
          ? [
              {
                invoiceId: entry.voucherId,
                number: text(row.number),
                billNo: text(row.billNo),
                currency: entry.currency,
                amount: Math.abs(entry.amount),
                date: entry.date,
              },
            ]
          : [];
      });
    }

    /** Money paid ahead, with the order it was paid for when it names one. */
    async function advancesOf(
      entries: readonly {
        voucherId: string;
        amount: number;
        currency: string;
        date: string | null;
      }[],
    ) {
      const ids = entries.map((entry) => entry.voucherId);
      const orders = new Map<string, { id: string; number: string | null }>();
      if (ids.length) {
        const knex = await connection().client<Knex>();
        const rows: Record<string, unknown>[] = await knex(
          'payment_entry_references as r',
        )
          .join('purchase_orders as o', 'o.id', 'r.reference_name')
          .whereIn('r.document_id', ids)
          .where('r.reference_doctype', 'purchaseOrder')
          .orderBy('r.sort')
          .select(
            'r.document_id as payment',
            'o.id as id',
            'o.number as number',
          );
        for (const row of rows)
          if (!orders.has(String(row.payment)))
            orders.set(String(row.payment), {
              id: String(row.id),
              number: text(row.number),
            });
      }
      const numbers = new Map(
        ids.length
          ? (
              await connection()
                .query.selectFrom('paymentEntries')
                .select(['id', 'number'])
                .where('id', 'in', ids)
                .execute<Record<string, unknown>>()
            ).map((row) => [String(row.id), text(row.number)])
          : [],
      );
      return entries.map((entry) => ({
        paymentId: entry.voucherId,
        number: numbers.get(entry.voucherId) ?? null,
        currency: entry.currency,
        amount: entry.amount,
        date: entry.date,
        order: orders.get(entry.voucherId) ?? null,
      }));
    }

    router.get(
      '/purchasing/pay/sources',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Where the money of a payment can come from',
        description:
          'Cash and the company’s bank accounts by name, the default account first: read before a supplier is chosen. Needs create on the payment entry.',
        operationId: 'listPurchasingPaySources',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        await need(context, 'create');
        return context.json({
          data: await paySources(
            connection(),
            (await readCompany(connection())).defaultCurrency,
          ),
        });
      },
    );

    router.get(
      '/purchasing/pay/open',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What there is to pay a supplier',
        description:
          'Approved invoices that still owe (not on hold) by due date, orders that can still be paid ahead, money already paid ahead, where the money can come from, the invoices due by the end of the week ticked in advance, and `cashWarning`: what paying those in cash would lose (null when nothing). Needs create on the payment entry.',
        operationId: 'getPurchasingPayOpen',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', OpenQuery),
      async (context) => {
        await need(context, 'create');
        const { supplier } = context.req.valid('query');
        const found = await open(context, supplier);
        const due = chosen(stillFree(found.invoices), 'week', found.today);
        return context.json({
          data: {
            asOf: found.today,
            weekEnd: weekEndOf(found.today),
            currency: found.company,
            currencies: [
              ...new Set(found.invoices.map((invoice) => invoice.currency)),
            ],
            invoices: found.invoices,
            orders: found.orders,
            advances: found.advances,
            credits: found.credits,
            balance: found.balance,
            sources: await paySources(connection(), found.company),
            cashWarning: await warningOf(
              supplier,
              due.map((invoice) => ({
                type: invoice.type,
                id: invoice.id,
                amount: invoice.outstanding,
              })),
              0,
              found.today,
            ),
            suggestion: due.map((invoice) => ({
              type: invoice.type,
              id: invoice.id,
              amount: invoice.outstanding,
            })),
          },
        });
      },
    );

    /** The allocations asked for, held to what is owed; or those an amount or a choice makes. */
    function allocate(
      invoices: readonly OpenInvoice[],
      orders: readonly { id: string; left: number }[],
      input: {
        readonly allocations?: readonly Allocation[] | undefined;
        readonly select?: 'overdue' | 'week' | 'all' | undefined;
        readonly amount?: number | undefined;
        readonly first?: readonly string[] | undefined;
        readonly today: string;
        readonly places: number;
      },
    ): { allocations: Allocation[]; rest: number } {
      if (input.allocations) {
        for (const allocation of input.allocations) {
          const owed =
            allocation.type === 'purchaseOrder'
              ? orders.find((one) => one.id === allocation.id)?.left
              : invoices.find(
                  (one) =>
                    one.id === allocation.id && one.type === allocation.type,
                )?.outstanding;
          if (owed === undefined)
            throw new DocumentError(
              'PURCHASING_PAY_NOTHING',
              'There is nothing to pay on this document.',
              'allocations',
            );
          if (allocation.amount > owed + 1e-9)
            refuse(
              'PURCHASING_PAY_OVER',
              'The payment is more than what is still owed.',
              'allocations',
              {
                number:
                  invoices.find((one) => one.id === allocation.id)?.number ??
                  allocation.id,
              },
            );
        }
        return { allocations: [...input.allocations], rest: 0 };
      }
      // A choice fills what nothing else holds; a typed amount is the person's own and spreads over all that is owed.
      const open = input.amount === undefined ? stillFree(invoices) : invoices;
      const picked = input.select
        ? chosen(open, input.select, input.today)
        : open;
      const amount =
        input.amount ??
        picked.reduce((sum, invoice) => sum + invoice.outstanding, 0);
      // The invoices the person is paying take the money first; the rest goes on by due date.
      const first = input.first ?? [];
      const rank = (id: string): number => {
        const at = first.indexOf(id);
        return at < 0 ? first.length : at;
      };
      return spread(
        [...picked].sort((a, b) => rank(a.id) - rank(b.id)),
        amount,
        input.places,
      );
    }

    router.post(
      '/purchasing/pay/preview',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What a payment would settle, nothing written',
        description:
          'Spreads an amount, or a choice (`overdue`, `week`, `all`), over the invoices by due date, and totals what is paid and what stays owed. With `source` `cash`, `cashWarning` says what VAT and expense the payment would lose. Needs create on the payment entry.',
        operationId: 'previewPurchasingPayment',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', PreviewBody),
      async (context) => {
        await need(context, 'create');
        const body = context.req.valid('json');
        const found = await open(context, body.supplier);
        const currency = body.currency ?? found.company;
        const invoices = found.invoices.filter(
          (invoice) => invoice.currency === currency,
        );
        const places = precisionOf(currency);
        const made = await translate(() =>
          Promise.resolve().then(() =>
            allocate(invoices, found.orders, {
              ...body,
              today: found.today,
              places,
            }),
          ),
        );
        const sum = (list: readonly { amount: number }[]) =>
          roundTo(
            list.reduce((total, one) => total + one.amount, 0),
            places,
          );
        const paidInvoices = made.allocations.filter(
          (one) => one.type !== 'purchaseOrder',
        );
        // Net, as Công nợ phải trả says it: returns not paid back and money paid ahead are already off.
        const balance = found.balance[currency];
        const owed = balance?.owed ?? 0;
        return context.json({
          data: {
            currency,
            allocations: made.allocations,
            ahead: made.rest,
            total: roundTo(sum(made.allocations) + made.rest, places),
            owed: Math.max(0, owed),
            returned: balance?.returned ?? 0,
            advanced: balance?.advanced ?? 0,
            remaining: Math.max(
              0,
              roundTo(
                owed -
                  sum(made.allocations) -
                  made.rest +
                  (body.offset ?? 0),
                places,
              ),
            ),
            cashWarning:
              body.source === 'cash'
                ? await warningOf(
                    body.supplier,
                    made.allocations,
                    body.discount ?? 0,
                    body.date ?? found.today,
                  )
                : null,
            count: paidInvoices.length,
            of: invoices.length,
          },
        });
      },
    );

    router.post(
      '/purchasing/pay',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Pay a supplier',
        description:
          'Writes the payment entry and approves it in one transaction (`draft` keeps it as a draft; `id` writes a draft again). Invoices not named keep their debt; money beyond them is paid ahead. Paying 5 million or more in cash needs `confirmCash` unless it stays a draft. Needs create on the payment entry, its update with `id`, and its submit unless `draft`.' +
          RECEIPT_NOTE,
        operationId: 'payPurchasingSupplier',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', PayBody),
      async (context) => {
        await need(context, 'create');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'purchasing.pay',
          input: body,
          authorize: () => need(context, 'create'),
        });
        const prior = await replayReceipt<unknown>(connection(), call);
        if (prior) {
          markReplayed(context, receipt);
          return context.json({ data: prior.data });
        }
        const data = await translate(async () => {
          const found = await open(context, body.supplier);
          const currency = body.currency ?? found.company;
          const source = (await paySources(connection(), found.company)).find(
            (one) => one.id === body.source,
          );
          if (!source)
            throw new DocumentError(
              'PURCHASING_PAY_SOURCE',
              'Choose cash or a bank account of the company.',
              'source',
            );
          const places = precisionOf(currency);
          const made = body.allocations
            ? allocate(
                found.invoices.filter((one) => one.currency === currency),
                found.orders.filter((one) => one.currency === currency),
                {
                  allocations: body.allocations,
                  today: found.today,
                  places,
                },
              )
            : { allocations: [], rest: 0 };
          // What the supplier owes for returns comes off the invoices paid now.
          const credits = (body.credits ?? []).map((one) => {
            const held = found.credits.find(
              (credit) =>
                credit.invoiceId === one.id && credit.currency === currency,
            );
            if (!held || one.amount > held.amount + 1e-9)
              refuse(
                'PURCHASING_PAY_OVER',
                'More than the supplier owes back.',
                'credits',
                { context: 'total' },
              );
            return one;
          });
          const settled = roundTo(
            made.allocations.reduce((sum, one) => sum + one.amount, 0) -
              credits.reduce((sum, one) => sum + one.amount, 0),
            places,
          );
          const discount = body.discount ?? 0;
          // In one currency what leaves is what arrives; else the debt's side is what the allocations settle.
          const same = source.currency === currency;
          const received = same
            ? body.amount
            : settled - discount || body.amount / (body.exchangeRate ?? 1);
          const warning =
            body.source === 'cash'
              ? await warningOf(
                  body.supplier,
                  made.allocations,
                  discount,
                  body.date,
                )
              : null;
          if (warning && !body.confirmCash && !body.draft)
            refuse(
              'PURCHASING_PAY_CASH_CONFIRM',
              'Paying 5 million or more in cash loses the VAT deduction and the expense: confirm it.',
              'confirmCash',
              { ...warning },
            );
          const values = {
            cashWarning: Boolean(warning && body.confirmCash),
            postingDate: body.date,
            paymentSource: body.source,
            paidAmount: body.amount,
            receivedAmount: received,
            purchaseDiscount: discount,
            ...(same ? {} : { targetExchangeRate: body.exchangeRate }),
            ...(currency === found.company ? {} : { partyCurrency: currency }),
            chequeNo: body.referenceNo ?? null,
            chequeDate: body.referenceDate ?? null,
            payeeName: body.payeeName ?? null,
            // In a project of short forms "Ghi chú" is what a person typed: the payment rules write no sentence of their own.
            ...(body.remarks ||
            (await app.container.resolve(featuresServiceToken).closed()).has(
              'fullEntry',
            )
              ? { remarks: body.remarks ?? '', customRemarks: true }
              : {}),
          };
          // The payment requests of these invoices are named on the rows, so paying settles them.
          const rows = await withPaymentRequests(connection(), [
            ...made.allocations.map((one) => ({
              referenceDoctype: one.type,
              referenceName: one.id,
              allocatedAmount: one.amount,
            })),
            ...credits.map((one) => ({
              referenceDoctype: 'purchaseInvoice',
              referenceName: one.id,
              allocatedAmount: -one.amount,
            })),
          ]);
          const lines = {
            references: rows.map((row) => ({ values: { ...row } })),
          };
          const kind = {
            paymentType: 'pay',
            partyType: 'supplier',
            party: body.supplier,
          };
          return runReceipt(connection(), call, (tx) =>
            documents().join(tx, async () => {
              let paymentId = body.id;
              if (paymentId) {
                const held = await documents().get(caller, PAYMENT, paymentId);
                if (
                  held.paymentType !== 'pay' ||
                  held.partyType !== 'supplier' ||
                  held.party !== body.supplier
                )
                  throw new DocumentError(
                    'PURCHASING_PAY_NOTHING',
                    'This draft is not a payment to this supplier.',
                  );
                await documents().update(
                  caller,
                  PAYMENT,
                  paymentId,
                  values,
                  lines,
                  undefined,
                  undefined,
                  body.mark,
                );
              } else {
                const created = await documents().create(caller, PAYMENT, {
                  values: { ...kind, ...values },
                  lines,
                  ...(body.amendedFrom
                    ? { amendedFrom: body.amendedFrom }
                    : {}),
                });
                paymentId = String(created.id);
              }
              if (!body.draft)
                await documents().transition(
                  caller,
                  PAYMENT,
                  paymentId,
                  'submit',
                );
              const row = await tx.query
                .selectFrom('paymentEntries')
                .select(['number', 'status'])
                .where('id', '=', paymentId)
                .executeTakeFirst<{ number: string | null; status: string }>();
              return {
                id: paymentId,
                number: row?.number ?? null,
                status: row?.status ?? null,
              };
            }),
          );
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/payments',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Payments to suppliers',
        description:
          'Drafts first, then newest, with what each paid and the counts of the tabs. `filter` holds the conditions (supplier name, status, date, amount, reference) and cancelled payments are left out unless `includeCancelled`. Needs view on the payment entry.',
        operationId: 'listPurchasingPayments',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        await need(context, 'view');
        const query = context.req.valid('query');
        const visible = await scopeOf(context, PAYMENT, 'view');
        const data = await listPayments(connection(), {
          visible: visible === false ? new Set() : visible,
          tab: query.tab ?? 'all',
          search: query.search,
          conditions: conditionsOf(query.filter),
          includeCancelled: query.includeCancelled === 'true',
          page: query.page ?? 1,
          pageSize: query.pageSize ?? 50,
        });
        return context.json({ data });
      },
    );

    /** "Bút toán": what was written, or for a draft what confirming would write. Empty with Kế toán off. */
    async function ledgerOf(
      context: Context,
      id: string,
      draft: boolean,
    ): Promise<
      { account: string; name: string; debit: number; credit: number }[] | null
    > {
      const off = (
        await app.container.resolve(featuresServiceToken).closed()
      ).has('accounting');
      if (off) return null;
      if (draft) {
        // A draft still short of something (the bank's reference) has no entries to show; confirming says what is missing.
        const preview = await app.container
          .resolve(postingServiceToken)
          .preview(connection(), {
            type: PAYMENT,
            id,
            actorId: callerOf(context).userId,
          })
          .catch((error: unknown) => {
            if (error instanceof AccountingError) return { lines: [] };
            throw error;
          });
        return preview.lines.map((line) => ({
          account: line.accountNumber ?? '',
          name: line.accountName ?? '',
          debit: line.debit,
          credit: line.credit,
        }));
      }
      const knex = await connection().client<Knex>();
      const rows: Record<string, unknown>[] = await knex('gl_entries as g')
        .join('accounts as a', 'a.id', 'g.account')
        .where({ 'g.voucher_no': id, 'g.is_cancelled': false })
        .orderBy('g.sort')
        .select(
          'a.account_number as number',
          'a.name as name',
          'g.debit as debit',
          'g.credit as credit',
        );
      return rows.map((row) => ({
        account: text(row.number) ?? '',
        name: text(row.name) ?? '',
        debit: numberOf(row.debit),
        credit: numberOf(row.credit),
      }));
    }

    router.get(
      '/purchasing/payments/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'One payment to a supplier',
        description:
          'The head, the invoices and orders it pays (a draft also lists the other open invoices with nothing on them), what the supplier is still owed, money already paid ahead, what paying in cash loses or lost, the entries (`ledger`, null with Kế toán off) and the steps the person may take. Needs view on the payment entry; outside their scope answers 404.',
        operationId: 'getPurchasingPayment',
        responses: {
          '200': dataResponse(anyData),
          ...errors,
          '404': apiErrorResponse(404),
        },
      }),
      async (context) => {
        await need(context, 'view');
        const id = context.req.param('id');
        const caller = callerOf(context);
        const record = await translate(() =>
          documents().get(caller, PAYMENT, id),
        );
        if (record.paymentType !== 'pay' || record.partyType !== 'supplier')
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'RECORD_NOT_FOUND',
            domain: DOMAIN,
            message: 'This is not a payment to a supplier.',
          });
        const supplier = text(record.party) ?? '';
        const found = await open(context, supplier);
        const draft =
          record.status !== 'approved' && record.status !== 'cancelled';
        const refs = await connection()
          .query.selectFrom('paymentEntryReferences')
          .select([
            'referenceDoctype',
            'referenceName',
            'allocatedAmount',
            'outstandingAmount',
          ])
          .where('documentId', '=', id)
          .orderBy('sort')
          .execute<Record<string, unknown>>();
        const paid = (type: string) =>
          new Map(
            refs
              .filter((row) => row.referenceDoctype === type)
              .map((row) => [
                String(row.referenceName),
                numberOf(row.allocatedAmount),
              ]),
          );
        // A row below zero takes a return the supplier owes for off what is paid: it is told apart from the invoices paid.
        const onReferences = new Map([
          ...paid('purchaseInvoice'),
          ...paid('buyingCharge'),
          ...paid('landedCostVoucher'),
        ]);
        // What each line still owed when this payment was validated (kept on the reference itself).
        const owedBefore = new Map(
          refs.map((row) => [
            String(row.referenceName),
            numberOf(row.outstandingAmount),
          ]),
        );
        if (!draft)
          for (const [debtId, owed] of await owedWhenPaid(
            connection(),
            id,
            [...owedBefore.keys()],
          ))
            owedBefore.set(debtId, owed);
        const onInvoices = new Map(
          [...onReferences].filter(([, amount]) => amount >= 0),
        );
        const onCredits = new Map(
          [...onReferences].filter(([, amount]) => amount < 0),
        );
        const credits = onCredits.size
          ? (
              await connection()
                .query.selectFrom('purchaseInvoices')
                .select(['id', 'number', 'billNo'])
                .where('id', 'in', [...onCredits.keys()])
                .execute<Record<string, unknown>>()
            ).map((row) => ({
              invoiceId: String(row.id),
              number: text(row.number),
              billNo: text(row.billNo),
              amount: -(onCredits.get(String(row.id)) ?? 0),
            }))
          : [];
        const onOrders = paid('purchaseOrder');
        const currency = text(record.paidToAccountCurrency) ?? found.company;
        const places = precisionOf(currency);

        // The paid invoices, by name: a settled one is no longer among the open ones.
        const named = onInvoices.size
          ? await connection()
              .query.selectFrom('purchaseInvoices')
              .select([
                'id',
                'number',
                'billNo',
                'billDate',
                'postingDate',
                'dueDate',
                'outstandingAmount',
              ])
              .where('id', 'in', [...onInvoices.keys()])
              .execute<Record<string, unknown>>()
          : [];
        const rows = named.map((row) => {
          const due = dateText(row.dueDate);
          const left = due ? daysBetween(found.today, due) : null;
          return {
            type: 'purchaseInvoice',
            id: String(row.id),
            number: text(row.number),
            billNo: text(row.billNo),
            invoiceDate: dateText(row.billDate) ?? dateText(row.postingDate),
            dueDate: due,
            outstanding: numberOf(row.outstandingAmount),
            amount: onInvoices.get(String(row.id)) ?? 0,
            // Not in force yet: the three figures are about today's debt.
            before: draft
              ? numberOf(row.outstandingAmount)
              : (owedBefore.get(String(row.id)) ?? null),
            bucket: due ? bucketOf(due, found.today) : null,
            overdueDays: left !== null && left < 0 ? -left : 0,
            daysLeft: left !== null && left >= 0 ? left : null,
          };
        });
        // The costs paid, settled ones too.
        const costRefs = refs.flatMap((row) => {
          const type = String(row.referenceDoctype);
          return isChargeDebtType(type)
            ? [{ type, id: String(row.referenceName) }]
            : [];
        });
        for (const debt of await chargeDebts(connection(), {
          supplier,
          vouchers: costRefs,
          all: true,
        })) {
          const left = debt.dueDate
            ? daysBetween(found.today, debt.dueDate)
            : null;
          rows.push({
            type: debt.type,
            id: debt.id,
            number: debt.number,
            billNo: null,
            invoiceDate: debt.postingDate,
            dueDate: debt.dueDate,
            outstanding: debt.outstanding,
            amount: onInvoices.get(debt.id) ?? 0,
            before: draft ? debt.outstanding : (owedBefore.get(debt.id) ?? null),
            bucket: debt.dueDate ? bucketOf(debt.dueDate, found.today) : null,
            overdueDays: left !== null && left < 0 ? -left : 0,
            daysLeft: left !== null && left >= 0 ? left : null,
          });
        }
        if (draft)
          for (const invoice of found.invoices)
            if (invoice.currency === currency && !onInvoices.has(invoice.id))
              rows.push({ ...invoice, amount: 0, before: null });
        rows.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));

        const orders = onOrders.size
          ? await connection()
              .query.selectFrom('purchaseOrders')
              .select([
                'id',
                'number',
                'transactionDate',
                'scheduleDate',
                'baseGrandTotal',
                'grandTotal',
                'advancePaid',
              ])
              .where('id', 'in', [...onOrders.keys()])
              .execute<Record<string, unknown>>()
          : [];
        const sources = await paySources(connection(), found.company);
        const through = paidThrough(record, record.paidFromAccountType);
        const source = sources.find((one) => one.id === through?.id);
        const balance = found.balance[currency];
        const owed = balance?.owed ?? 0;
        const settling = [...onInvoices.values()].reduce(
          (sum, one) => sum + one,
          0,
        );
        const lossRows = await connection()
          .query.selectFrom('purchaseCashLosses')
          .select(['lostVat', 'paidAmount'])
          .where('paymentEntry', '=', id)
          .where('status', '=', 'posted')
          .execute<Record<string, unknown>>();
        const view = await translate(() =>
          documents().processView(caller, PAYMENT, id),
        );
        return context.json({
          data: {
            id,
            number: text(record.number),
            status: record.status,
            supplier: {
              id: supplier,
              name:
                (await supplierNames(connection(), [supplier])).get(supplier) ??
                supplier,
            },
            source: {
              kind: through?.kind ?? null,
              id: through?.id ?? null,
              name: source?.name ?? null,
              accountNo: source?.accountNo ?? null,
            },
            date: dateText(record.postingDate),
            amount: numberOf(record.paidAmount),
            currency: text(record.paidFromAccountCurrency) ?? found.company,
            debtCurrency: currency,
            discount: numberOf(record.purchaseDiscount),
            ahead: numberOf(record.unallocatedAmount),
            exchangeRate: numberOf(record.targetExchangeRate) || null,
            referenceNo: text(record.chequeNo),
            referenceDate: dateText(record.chequeDate),
            payeeName: text(record.payeeName),
            // Only what somebody wrote: the sentences the books compose by themselves stay in the books.
            remarks: flag(record.customRemarks) ? text(record.remarks) : null,
            invoices: rows,
            credits,
            orders: orders.map((row) => ({
              id: String(row.id),
              number: text(row.number),
              orderDate: dateText(row.transactionDate),
              scheduleDate: dateText(row.scheduleDate),
              total: numberOf(row.baseGrandTotal) || numberOf(row.grandTotal),
              amount: onOrders.get(String(row.id)) ?? 0,
            })),
            owed: Math.max(0, owed),
            returned: balance?.returned ?? 0,
            advanced: balance?.advanced ?? 0,
            remaining: Math.max(
              0,
              draft
                ? roundTo(
                    owed -
                      settling -
                      [...onOrders.values()].reduce((sum, one) => sum + one, 0) -
                      numberOf(record.unallocatedAmount) +
                      credits.reduce((sum, one) => sum + one.amount, 0),
                    places,
                  )
                : owed,
            ),
            count: onInvoices.size,
            of: rows.length,
            advances: found.advances.filter((entry) => entry.paymentId !== id),
            cashWarning:
              through?.kind === 'cash' && draft
                ? await warningOf(
                    supplier,
                    refs.flatMap((row) => {
                      const type = String(row.referenceDoctype);
                      return isDebtType(type)
                        ? [
                            {
                              type,
                              id: String(row.referenceName),
                              amount: numberOf(row.allocatedAmount),
                            },
                          ]
                        : [];
                    }),
                    numberOf(record.purchaseDiscount),
                    dateText(record.postingDate) ?? found.today,
                  )
                : null,
            confirmedCash: flag(record.cashWarning),
            lost: lossRows.length
              ? {
                  lostVat: lossRows.reduce(
                    (sum, row) => sum + numberOf(row.lostVat),
                    0,
                  ),
                  disallowed: lossRows.reduce(
                    (sum, row) => sum + numberOf(row.paidAmount),
                    0,
                  ),
                }
              : null,
            ledger: await translate(() => ledgerOf(context, id, draft)),
            version: view.version,
            transitions: view.transitions,
            submitLabel: view.submitLabel,
          },
        });
      },
    );

    return router;
  });
