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
import { AccountingError } from '../accounting/errors.js';
import { getDatedExchangeRate } from '../accounting/fx.js';
import { todayOf } from '../accounting/invoice-build.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { postingServiceToken } from '../accounting/posting.js';
import { reconciliationServiceToken } from '../accounting/reconciliation.js';
import { dateText, flag, text } from '../accounting/records.js';
import { SentMarkInput, type SentMark } from '../documents/content-mark.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { asSystemWrite } from '../documents/system-write.js';
import { featuresServiceToken } from '../features/service.js';
import { weekEndOf, daysBetween } from '../purchasing/payables.js';
import {
  chosen,
  listReceipts,
  openOf,
  openOrders,
  ordersFreedByReceipt,
  paymentSources,
  RECEIPT_FILTER_FIELDS,
  spread,
  type Allocation,
  type OpenInvoice,
  type OpenOrder,
  type OpenReturn,
} from '../sales/collect.js';
import {
  owedWhenPaid,
  paidThrough,
  pendingOn,
  stillFree,
} from '../purchasing/pay.js';
import { receivableBucket } from '../sales/receivables.js';
import { refuseReceipt } from '../sales/receipt-errors.js';
import {
  markReplayed,
  operationReceipt,
  receiptCall,
  RECEIPT_NOTE,
  replayReceipt,
  runReceipt,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Sales'];
const DOMAIN = 'sales';
const PAYMENT = 'paymentEntry';
const id = z.string().min(1).max(64);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const money = z.number().finite().min(0);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const anyData = z.record(z.string(), z.unknown());
const Allocations = z
  .array(
    z
      .object({
        type: z.enum(['salesInvoice', 'salesOrder']),
        id,
        amount: z.number().finite().positive(),
      })
      .strict(),
  )
  .max(500);
const Returns = z
  .array(z.object({ id, amount: z.number().finite().positive() }).strict())
  .max(100);

const OffsetBody = z
  .object({
    customer: id,
    /** The day the note is made on; left out, today. */
    date: day.optional(),
    pairs: z
      .array(
        z
          .object({
            /** The invoice that owes. */
            invoice: id,
            /** The return the customer is owed for, taken off that invoice. */
            return: id,
            amount: z.number().finite().positive(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
const OpenQuery = z.object({ customer: id }).strict();
const PreviewBody = z
  .object({
    customer: id,
    currency: z.string().max(16).optional(),
    select: z.enum(['overdue', 'week', 'all']).optional(),
    /** Sent with every read by the form; the preview does not depend on them. */
    source: id.optional(),
    date: day.optional(),
    amount: money.optional(),
    /** Invoices a typed amount goes to before the others, in this order: the ones the person is paying. */
    first: z.array(id).max(500).optional(),
    allocations: Allocations.optional(),
    credits: Returns.optional(),
  })
  .strict();
const CollectBody = z
  .object({
    customer: id,
    /** `cash` or a bank account of the company. */
    source: id,
    date: day,
    /** What lands in the cash or the bank account, in its currency. */
    amount: z.number().finite().positive(),
    allocations: Allocations.optional(),
    /** Returns the customer is owed for, taken off what is collected now. */
    credits: Returns.optional(),
    /** For a debt in another currency: that currency and the rate collected at. */
    currency: z.string().max(16).optional(),
    exchangeRate: z.number().finite().positive().optional(),
    referenceNo: z.string().max(140).optional(),
    referenceDate: day.optional(),
    payerName: z.string().max(140).optional(),
    remarks: z.string().max(500).optional(),
    draft: z.boolean().optional(),
    /** A draft of the screen to write again (with `draft: true` it stays one, else it is approved). */
    id: id.optional(),
    /** Sửa đổi: the cancelled receipt this new one amends. */
    mark: SentMarkInput.optional(),
    amendedFrom: id.optional(),
  })
  .strict();
const RefundBody = z
  .object({
    customer: id,
    source: id,
    date: day,
    returns: Returns.min(1),
    /** Left out, it is the sum of the returns. */
    amount: z.number().finite().positive().optional(),
    currency: z.string().max(16).optional(),
    exchangeRate: z.number().finite().positive().optional(),
    referenceNo: z.string().max(140).optional(),
    referenceDate: day.optional(),
    payeeName: z.string().max(140).optional(),
    remarks: z.string().max(500).optional(),
    draft: z.boolean().optional(),
    id: id.optional(),
    mark: SentMarkInput.optional(),
    amendedFrom: id.optional(),
  })
  .strict();
const Scalar = z.union([z.string().max(140), z.number()]);
const Conditions = z
  .array(
    z
      .object({
        field: z.enum(RECEIPT_FILTER_FIELDS),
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

/** Collecting from customers in Bán hàng: open with Kế toán on or off; the person's own rights on the payment entry. */
export const salesCollectRoutes: AppApiRouteContribution<Application> =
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
          message: `You may not ${action} a receipt.`,
        });
    }

    async function withPending(
      customer: string,
      invoices: readonly OpenInvoice[],
    ): Promise<OpenInvoice[]> {
      const pending = await pendingOn(
        connection(),
        'customer',
        customer,
        'receive',
      );
      return invoices.map((one) => ({
        ...one,
        pending: pending.get(one.id) ?? 0,
      }));
    }

    async function open(context: Context, customer: string) {
      const company = (await readCompany(connection())).defaultCurrency;
      const today = todayOf();
      const [invoiceScope, orderScope] = [
        await scopeOf(context, 'salesInvoice', 'view'),
        await scopeOf(context, 'salesOrder', 'view'),
      ];
      const found = await openOf(connection(), {
        customer,
        today,
        companyCurrency: company,
        visible: invoiceScope === false ? new Set<string>() : invoiceScope,
      });
      return {
        company,
        today,
        ...found,
        invoices: await withPending(customer, found.invoices),
        orders:
          orderScope === false
            ? ([] as OpenOrder[])
            : await openOrders(connection(), {
                customer,
                companyCurrency: company,
                visible: orderScope,
              }),
      };
    }

    /** Why a voucher is not among what is open: another customer's, closed, or in another currency. */
    async function whyNot(
      type: 'salesInvoice' | 'salesOrder',
      voucher: string,
      customer: string,
      currency: string,
    ): Promise<never> {
      const row = await connection()
        .query.selectFrom(
          type === 'salesOrder' ? 'salesOrders' : 'salesInvoices',
        )
        .selectAll()
        .where('id', '=', voucher)
        .executeTakeFirst<Record<string, unknown>>();
      const number = text(row?.number) ?? voucher;
      if (!row || text(row.customer) !== customer)
        return refuseReceipt(
          'SALES_RECEIPT_CUSTOMER_MISMATCH',
          'This document is not the customer’s.',
          'allocations',
          { number },
        );
      if (type === 'salesOrder') {
        const total = text(row.partyAccountCurrency) ?? text(row.currency);
        if (
          !['approved', 'active'].includes(String(row.status)) ||
          numberOf(row.progressInvoiced) >= 100
        )
          return refuseReceipt(
            'SALES_RECEIPT_ORDER_CLOSED',
            'The order is closed, cancelled or fully invoiced: nothing is collected ahead for it.',
            'allocations',
            { number },
          );
        if (total && total !== currency)
          return refuseReceipt(
            'SALES_RECEIPT_CURRENCY_MISMATCH',
            'The order is in another currency than the receipt.',
            'allocations',
            { number },
          );
      } else if (
        (text(row.partyAccountCurrency) ?? text(row.currency)) !== currency
      )
        return refuseReceipt(
          'SALES_RECEIPT_CURRENCY_MISMATCH',
          'The invoice is in another currency than the receipt.',
          'allocations',
          { number },
        );
      return refuseReceipt(
        'SALES_RECEIPT_EXCEEDS_OUTSTANDING',
        'The invoice owes nothing more.',
        'allocations',
        { number },
      );
    }

    /** The allocations asked for, held to what is owed; or those an amount or a choice makes. */
    async function allocate(
      invoices: readonly OpenInvoice[],
      orders: readonly OpenOrder[],
      input: {
        readonly customer: string;
        readonly currency: string;
        readonly allocations?: readonly Allocation[] | undefined;
        readonly select?: 'overdue' | 'week' | 'all' | undefined;
        readonly amount?: number | undefined;
        readonly first?: readonly string[] | undefined;
        readonly today: string;
        readonly places: number;
      },
    ): Promise<{ allocations: Allocation[]; rest: number }> {
      if (input.allocations) {
        for (const allocation of input.allocations) {
          const owed =
            allocation.type === 'salesOrder'
              ? orders.find((one) => one.id === allocation.id)?.left
              : invoices.find((one) => one.id === allocation.id)?.outstanding;
          if (owed === undefined)
            await whyNot(
              allocation.type,
              allocation.id,
              input.customer,
              input.currency,
            );
          if (allocation.amount > (owed as number) + 1e-9)
            refuseReceipt(
              'SALES_RECEIPT_EXCEEDS_OUTSTANDING',
              'The receipt is more than what is still owed.',
              'allocations',
              {
                number:
                  invoices.find((one) => one.id === allocation.id)?.number ??
                  orders.find((one) => one.id === allocation.id)?.number ??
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

    /** The returns named, each held to what the customer is owed for it. */
    function takeOff(
      held: readonly OpenReturn[],
      asked: readonly { id: string; amount: number }[],
    ): { id: string; amount: number }[] {
      return asked.map((one) => {
        const credit = held.find((own) => own.invoiceId === one.id);
        if (!credit)
          return refuseReceipt(
            'SALES_RECEIPT_RETURN_EXCEEDS',
            'The customer is owed nothing for this return.',
            'credits',
          );
        if (one.amount > credit.amount + 1e-9)
          return refuseReceipt(
            'SALES_RECEIPT_RETURN_EXCEEDS',
            'More than the customer is owed for this return.',
            'credits',
            { number: credit.number ?? one.id },
          );
        return one;
      });
    }

    router.get(
      '/sales/collect/sources',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Where the money of a receipt can land',
        description:
          'The cash and the bank accounts, read before a customer is chosen. Needs create on the payment entry.',
        operationId: 'listSalesCollectSources',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        await need(context, 'create');
        const company = await readCompany(connection());
        return context.json({
          data: {
            sources: await paymentSources(
              connection(),
              company.defaultCurrency,
            ),
          },
        });
      },
    );

    router.get(
      '/sales/collect/open',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What there is to collect from a customer',
        description:
          'Invoices that still owe by due date (overdue first), returns the customer is still owed for, orders that can be collected ahead, money already received ahead, where the money can land, and the invoices due by the end of the week ticked in advance. Needs create on the payment entry.',
        operationId: 'getSalesCollectOpen',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', OpenQuery),
      async (context) => {
        await need(context, 'create');
        const { customer } = context.req.valid('query');
        const found = await open(context, customer);
        const due = chosen(stillFree(found.invoices), 'week', found.today).filter(
          (invoice) => invoice.currency === found.company,
        );
        return context.json({
          data: {
            asOf: found.today,
            weekEnd: weekEndOf(found.today),
            currency: found.company,
            currencies: [
              ...new Set(found.invoices.map((invoice) => invoice.currency)),
            ],
            invoices: found.invoices,
            credits: found.credits,
            balance: found.balance,
            orders: found.orders,
            advances: found.advances,
            sources: await paymentSources(connection(), found.company),
            suggestion: due.map((invoice) => ({
              type: invoice.type,
              id: invoice.id,
              amount: invoice.outstanding,
            })),
          },
        });
      },
    );

    router.post(
      '/sales/collect/preview',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What a receipt would settle, nothing written',
        description:
          'Spreads an amount, or a choice (`overdue`, `week`, `all`), over the invoices by due date (overdue first, oldest first), and totals what is collected and what stays owed; the part beyond the invoices is collected ahead (`ahead`). Needs create on the payment entry.',
        operationId: 'previewSalesCollect',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', PreviewBody),
      async (context) => {
        await need(context, 'create');
        const body = context.req.valid('json');
        const found = await open(context, body.customer);
        const currency = body.currency ?? found.company;
        const invoices = found.invoices.filter(
          (invoice) => invoice.currency === currency,
        );
        const places = precisionOf(currency);
        const credits = takeOff(
          found.credits.filter((credit) => credit.currency === currency),
          body.credits ?? [],
        );
        // A receipt of an amount: what it settles is its amount plus what the returns take off.
        const off = credits.reduce((sum, one) => sum + one.amount, 0);
        const made = await translate(() =>
          allocate(
            invoices,
            found.orders.filter((order) => order.currency === currency),
            {
              ...body,
              customer: body.customer,
              currency,
              ...(body.amount !== undefined
                ? { amount: body.amount + off }
                : {}),
              today: found.today,
              places,
            },
          ),
        );
        const sum = (list: readonly { amount: number }[]) =>
          roundTo(
            list.reduce((total, one) => total + one.amount, 0),
            places,
          );
        const paidInvoices = made.allocations.filter(
          (one) => one.type === 'salesInvoice',
        );
        // Net, as Công nợ phải thu says it: returns not paid back and money held are already off.
        const balance = found.balance[currency];
        const owed = balance?.owed ?? 0;
        // Named invoices with an amount: what the amount holds beyond them is received ahead, as collecting does.
        const rest =
          body.allocations && body.amount !== undefined
            ? roundTo(
                Math.max(0, body.amount - (sum(made.allocations) - off)),
                places,
              )
            : made.rest;
        const received = roundTo(sum(made.allocations) - off + rest, places);
        const accountingOff = (
          await app.container.resolve(featuresServiceToken).closed()
        ).has('accounting');
        const entries =
          accountingOff || currency !== found.company || !body.source
            ? []
            : await entriesOf(context, {
                customer: body.customer,
                values: {
                  postingDate: body.date ?? found.today,
                  paymentSource: body.source,
                  paidAmount: received,
                  receivedAmount: received,
                  // The bank's reference is typed when the money arrives; the entries do not depend on it, and nothing is kept.
                  chequeNo: '-',
                  chequeDate: body.date ?? found.today,
                },
                rows: receiptRows(made.allocations, credits),
                received,
              });
        return context.json({
          data: {
            currency,
            allocations: made.allocations,
            credits,
            ahead: rest,
            total: received,
            owed: Math.max(0, owed),
            returned: balance?.returned ?? 0,
            advanced: balance?.advanced ?? 0,
            remaining: Math.max(0, roundTo(owed - received, places)),
            count: paidInvoices.length,
            of: invoices.length,
            // What confirming would write, from the server's accounts; empty with Kế toán off or in another currency.
            entries,
            // Orders held back by the credit limit that this receipt lets through (company currency only).
            frees:
              currency === found.company
                ? await ordersFreedByReceipt(
                    connection(),
                    body.customer,
                    sum(made.allocations) - off,
                  )
                : [],
          },
        });
      },
    );

    /** The reference rows of a receipt: what it settles, and the returns it takes off. One builder for the write and the preview. */
    function receiptRows(
      allocations: readonly { type: string; id: string; amount: number }[],
      credits: readonly { id: string; amount: number }[],
    ) {
      return [
        ...allocations.map((one) => ({
          referenceDoctype: one.type,
          referenceName: one.id,
          allocatedAmount: one.amount,
        })),
        ...credits.map((one) => ({
          referenceDoctype: 'salesInvoice',
          referenceName: one.id,
          allocatedAmount: -one.amount,
        })),
      ];
    }

    /**
     * "Bút toán khi xác nhận" of a receipt not saved yet. It is not worked out here: the receipt is written as a draft by the
     * same document service the collect route uses and read by the posting service's own `preview` (the accounts that
     * `payment-rules.ts` picks, the advance account when the company books advances apart, the entries of `payments`), then
     * the whole transaction is rolled back, so nothing stays: no row, no number, no audit line. A receipt the books would refuse
     * has no entries to show (confirming says why).
     */
    async function entriesOf(
      context: Context,
      input: {
        readonly customer: string;
        readonly values: Record<string, unknown>;
        readonly rows: readonly Record<string, unknown>[];
        readonly received: number;
      },
    ): Promise<
      { account: string; name: string; debit: number; credit: number }[]
    > {
      if (!(input.received > 0)) return [];
      const caller = callerOf(context);
      class Seen extends Error {
        constructor(
          readonly lines: {
            account: string;
            name: string;
            debit: number;
            credit: number;
          }[],
        ) {
          super('rolled back on purpose');
        }
      }
      try {
        await connection().transaction((tx) =>
          documents().join(tx, async () => {
            const created = await documents().create(caller, PAYMENT, {
              values: {
                paymentType: 'receive',
                partyType: 'customer',
                party: input.customer,
                ...input.values,
              },
              lines: {
                references: input.rows.map((row) => ({ values: { ...row } })),
              },
            });
            const preview = await app.container
              .resolve(postingServiceToken)
              .preview(tx, {
                type: PAYMENT,
                id: String(created.id),
                actorId: caller.userId,
              });
            // One line to an account and side, as the ledger tab prints them: the advance and the invoices share 131.
            const merged = new Map<
              string,
              { account: string; name: string; debit: number; credit: number }
            >();
            for (const line of preview.lines) {
              const side = line.debit > 0 ? 'D' : 'C';
              const key = `${line.accountNumber ?? ''} ${side}`;
              const held = merged.get(key) ?? {
                account: line.accountNumber ?? '',
                name: line.accountName ?? '',
                debit: 0,
                credit: 0,
              };
              held.debit += line.debit;
              held.credit += line.credit;
              merged.set(key, held);
            }
            // Debits first, as the ledger tab and the printed voucher read.
            throw new Seen(
              [...merged.values()].sort(
                (a, b) => Number(b.debit > 0) - Number(a.debit > 0),
              ),
            );
          }),
        );
      } catch (error) {
        if (error instanceof Seen) return error.lines;
        if (error instanceof AccountingError || error instanceof ApiError)
          return [];
        throw error;
      }
      return [];
    }

    /** The money side the receipt names: cash, or an active bank account of the company. */
    async function sourceOf(source: string, company: string) {
      const found = (await paymentSources(connection(), company)).find(
        (one) => one.id === source,
      );
      if (!found)
        refuseReceipt(
          'SALES_RECEIPT_SOURCE',
          'Choose cash or a bank account of the company.',
          'source',
        );
      return found;
    }

    /** Writes the payment and approves it in one transaction (a draft stays one, or is written again by its `id`). */
    async function writePayment(
      context: Context,
      call: ReturnType<typeof receiptCall>,
      input: {
        readonly kind: 'receive' | 'pay';
        readonly customer: string;
        readonly id?: string | undefined;
        readonly draft?: boolean | undefined;
        readonly amendedFrom?: string | undefined;
        readonly mark?: SentMark;
        readonly values: Record<string, unknown>;
        readonly rows: readonly Record<string, unknown>[];
      },
    ) {
      const caller = callerOf(context);
      const lines = {
        references: input.rows.map((row) => ({ values: { ...row } })),
      };
      const kind = {
        paymentType: input.kind,
        partyType: 'customer',
        party: input.customer,
      };
      return runReceipt(connection(), call, (tx) =>
        documents().join(tx, async () => {
          let paymentId = input.id;
          if (paymentId) {
            const held = await documents().get(caller, PAYMENT, paymentId);
            if (
              held.paymentType !== input.kind ||
              held.partyType !== 'customer' ||
              held.party !== input.customer
            )
              refuseReceipt(
                'SALES_RECEIPT_NOT_OF_CUSTOMER',
                'This draft is not a receipt of this customer.',
                'id',
              );
            await documents().update(
              caller,
              PAYMENT,
              paymentId,
              input.values,
              lines,
              undefined,
              undefined,
              input.mark,
            );
          } else {
            const created = await documents().create(caller, PAYMENT, {
              values: { ...kind, ...input.values },
              lines,
              ...(input.amendedFrom ? { amendedFrom: input.amendedFrom } : {}),
            });
            paymentId = String(created.id);
          }
          if (!input.draft)
            await documents().transition(caller, PAYMENT, paymentId, 'submit');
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
    }

    /** The rate of a foreign currency into the company's: the one typed, else the day's. */
    async function rateOf(
      currency: string,
      company: string,
      date: string,
      typed: number | undefined,
    ): Promise<number> {
      if (typed) return typed;
      const found = await getDatedExchangeRate(
        connection(),
        currency,
        company,
        date,
        'forBuying',
      );
      if (!(found.rate > 0))
        refuseReceipt(
          'SALES_RECEIPT_CURRENCY_MISMATCH',
          'There is no exchange rate for this currency: type one.',
          'exchangeRate',
        );
      return found.rate;
    }

    router.post(
      '/sales/collect',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Collect money from a customer',
        description:
          'Writes the receipt (Nợ 111/112, Có 131) and approves it in one transaction (`draft` keeps it as a draft; `id` writes a draft again). Invoices not named keep their debt; returns named take their amount off; an order named takes the money ahead; money beyond them is received ahead on the customer. Needs create on the payment entry, its update with `id`, and its submit unless `draft`.' +
          RECEIPT_NOTE,
        operationId: 'collectSalesReceipt',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', CollectBody),
      async (context) => {
        await need(context, 'create');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'sales.collect',
          input: body,
          authorize: () => need(context, 'create'),
        });
        const prior = await replayReceipt<unknown>(connection(), call);
        if (prior) {
          markReplayed(context, receipt);
          return context.json({ data: prior.data });
        }
        const data = await translate(async () => {
          const found = await open(context, body.customer);
          const currency = body.currency ?? found.company;
          const source = await sourceOf(body.source, found.company);
          const places = precisionOf(currency);
          const credits = takeOff(
            found.credits.filter((credit) => credit.currency === currency),
            body.credits ?? [],
          );
          const made = body.allocations
            ? await allocate(
                found.invoices.filter((one) => one.currency === currency),
                found.orders.filter((one) => one.currency === currency),
                {
                  customer: body.customer,
                  currency,
                  allocations: body.allocations,
                  today: found.today,
                  places,
                },
              )
            : { allocations: [], rest: 0 };
          const settled = roundTo(
            made.allocations.reduce((sum, one) => sum + one.amount, 0) -
              credits.reduce((sum, one) => sum + one.amount, 0),
            places,
          );
          if (!made.allocations.length && !body.amount)
            refuseReceipt(
              'SALES_RECEIPT_NOTHING',
              'Nothing is named to collect.',
              'allocations',
            );
          // In one currency what lands is what the customer paid; else the debt is in a foreign currency and the money in the company's.
          const same = source.currency === currency;
          if (!same && currency === found.company)
            refuseReceipt(
              'SALES_RECEIPT_CURRENCY_MISMATCH',
              'The money lands in another currency than the debt, and neither is the company’s.',
              'source',
            );
          if (!same && source.currency !== found.company)
            refuseReceipt(
              'SALES_RECEIPT_CURRENCY_MISMATCH',
              'The money lands in another currency than the debt, and neither is the company’s.',
              'source',
            );
          const rate = same
            ? 1
            : await rateOf(
                currency,
                found.company,
                body.date,
                body.exchangeRate,
              );
          // What the customer pays, in the currency of the debt.
          const paid = same ? body.amount : roundTo(body.amount / rate, places);
          if (paid < settled - 10 ** -places / 2)
            refuseReceipt(
              'SALES_RECEIPT_AMOUNT_SHORT',
              'The money is less than what the invoices settle.',
              'amount',
            );
          const values = {
            postingDate: body.date,
            paymentSource: body.source,
            paidAmount: paid,
            receivedAmount: body.amount,
            ...(same ? {} : { sourceExchangeRate: rate }),
            ...(currency === found.company ? {} : { partyCurrency: currency }),
            chequeNo: body.referenceNo ?? null,
            chequeDate: body.referenceDate ?? null,
            payeeName: body.payerName ?? null,
            ...(body.remarks
              ? { remarks: body.remarks, customRemarks: true }
              : {}),
          };
          const rows = receiptRows(made.allocations, credits);
          return writePayment(context, call, {
            kind: 'receive',
            customer: body.customer,
            id: body.id,
            draft: body.draft,
            amendedFrom: body.amendedFrom,
            mark: body.mark,
            values,
            rows,
          });
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/sales/collect/refund',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Pay a customer back for returned goods',
        description:
          'Writes the payment out (Nợ 131, Có 111/112) against the return invoices named and approves it in one transaction (`draft` keeps it as a draft). Each return is held to what the customer is still owed for it. Needs create on the payment entry, its update with `id`, and its submit unless `draft`.' +
          RECEIPT_NOTE,
        operationId: 'refundSalesCustomer',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', RefundBody),
      async (context) => {
        await need(context, 'create');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'sales.refund',
          input: body,
          authorize: () => need(context, 'create'),
        });
        const prior = await replayReceipt<unknown>(connection(), call);
        if (prior) {
          markReplayed(context, receipt);
          return context.json({ data: prior.data });
        }
        const data = await translate(async () => {
          const found = await open(context, body.customer);
          const currency = body.currency ?? found.company;
          const places = precisionOf(currency);
          const source = await sourceOf(body.source, found.company);
          const held = found.credits.filter(
            (credit) => credit.currency === currency,
          );
          for (const one of body.returns)
            if (!held.some((credit) => credit.invoiceId === one.id)) {
              const row = await connection()
                .query.selectFrom('salesInvoices')
                .select(['number', 'customer'])
                .where('id', '=', one.id)
                .executeTakeFirst<Record<string, unknown>>();
              if (!row || text(row.customer) !== body.customer)
                refuseReceipt(
                  'SALES_RECEIPT_CUSTOMER_MISMATCH',
                  'This return is not the customer’s.',
                  'returns',
                  { number: text(row?.number) ?? one.id },
                );
            }
          const returns = takeOff(held, body.returns);
          const total = roundTo(
            returns.reduce((sum, one) => sum + one.amount, 0),
            places,
          );
          if (body.amount !== undefined && Math.abs(body.amount - total) > 1e-9)
            refuseReceipt(
              body.amount > total
                ? 'SALES_RECEIPT_RETURN_EXCEEDS'
                : 'SALES_RECEIPT_AMOUNT_SHORT',
              'A refund pays back exactly the returns named.',
              'amount',
            );
          const same = source.currency === currency;
          if (
            !same &&
            (currency === found.company || source.currency !== found.company)
          )
            refuseReceipt(
              'SALES_RECEIPT_CURRENCY_MISMATCH',
              'The money leaves in another currency than the debt, and neither is the company’s.',
              'source',
            );
          const rate = same
            ? 1
            : await rateOf(
                currency,
                found.company,
                body.date,
                body.exchangeRate,
              );
          const values = {
            postingDate: body.date,
            paymentSource: body.source,
            // What leaves the cash or the bank account, and what the customer is paid back on their account.
            paidAmount: same
              ? total
              : roundTo(total * rate, precisionOf(found.company)),
            receivedAmount: total,
            ...(same ? {} : { targetExchangeRate: rate }),
            ...(currency === found.company ? {} : { partyCurrency: currency }),
            chequeNo: body.referenceNo ?? null,
            chequeDate: body.referenceDate ?? null,
            payeeName: body.payeeName ?? null,
            ...(body.remarks
              ? { remarks: body.remarks, customRemarks: true }
              : {}),
          };
          // A negative allocation on a return is the refund: the engine puts it on the customer's account the other way round.
          const rows = returns.map((one) => ({
            referenceDoctype: 'salesInvoice',
            referenceName: one.id,
            allocatedAmount: -one.amount,
          }));
          return writePayment(context, call, {
            kind: 'pay',
            customer: body.customer,
            id: body.id,
            draft: body.draft,
            amendedFrom: body.amendedFrom,
            mark: body.mark,
            values,
            rows,
          });
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/sales/collect/offset',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Take a return off an invoice of the same customer, no money',
        description:
          'Sets the return invoices the customer is owed for against the invoices they owe, with no cash or bank line: the way of Payment Reconciliation in ERPNext (`reconcile_dr_cr_note`, payment_reconciliation.py:877), a Journal Entry of type Credit Note with two lines on the receivable account (Nợ 131 on the return, Có 131 on the invoice, the same amount) that nets to nothing in the books and closes both in the payment ledger. Each pair is held to what the invoice owes and what the return is still owed. Needs create on the payment entry.' +
          RECEIPT_NOTE,
        operationId: 'offsetSalesReturns',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', OffsetBody),
      async (context) => {
        await need(context, 'create');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'sales.offset',
          input: body,
          authorize: () => need(context, 'create'),
        });
        const prior = await replayReceipt<unknown>(connection(), call);
        if (prior) {
          markReplayed(context, receipt);
          return context.json({ data: prior.data });
        }
        const data = await translate(async () => {
          const found = await open(context, body.customer);
          const today = body.date ?? found.today;
          for (const pair of body.pairs) {
            const invoice = found.invoices.find(
              (one) => one.id === pair.invoice,
            );
            const credit = found.credits.find(
              (one) => one.invoiceId === pair.return,
            );
            if (!credit)
              refuseReceipt(
                'SALES_RECEIPT_RETURN_EXCEEDS',
                'The customer is owed nothing for this return.',
                'pairs',
              );
            if (!invoice)
              await whyNot(
                'salesInvoice',
                pair.invoice,
                body.customer,
                found.company,
              );
            if (invoice && credit && invoice.currency !== credit.currency)
              refuseReceipt(
                'SALES_RECEIPT_CURRENCY_MISMATCH',
                'The invoice and the return are in other currencies.',
                'pairs',
              );
            if (invoice && pair.amount > invoice.outstanding + 1e-9)
              refuseReceipt(
                'SALES_RECEIPT_EXCEEDS_OUTSTANDING',
                'The pair takes off more than the invoice still owes.',
                'pairs',
                { number: invoice.number ?? invoice.id },
              );
            if (credit && pair.amount > credit.amount + 1e-9)
              refuseReceipt(
                'SALES_RECEIPT_RETURN_EXCEEDS',
                'More than the customer is owed for this return.',
                'pairs',
              );
          }
          // The receivable account the invoices were booked on.
          const knex = await connection().client<Knex>();
          const row = (await knex('sales_invoices')
            .select('debit_to')
            .where('id', body.pairs[0]?.invoice ?? '')
            .first()) as { debit_to?: string } | undefined;
          if (!row?.debit_to)
            refuseReceipt(
              'SALES_RECEIPT_NOTHING',
              'The invoice names no receivable account.',
              'pairs',
            );
          const made = await asSystemWrite(['journalEntry'], () =>
            app.container.resolve(reconciliationServiceToken).reconcile(
              caller,
              {
                partyType: 'customer',
                party: body.customer,
                receivablePayableAccount: row.debit_to!,
                allocations: body.pairs.map((pair) => ({
                  referenceType: 'salesInvoice' as const,
                  referenceName: pair.return,
                  invoiceType: 'salesInvoice' as const,
                  invoiceNumber: pair.invoice,
                  allocatedAmount: pair.amount,
                  debitOrCreditNotePostingDate: today,
                })),
              },
              call,
            ),
          );
          return { notes: made.notes, count: made.allocations };
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/sales/receipts',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Receipts and refunds of customers',
        description:
          'Drafts first, then newest, with what each settled and the counts of the tabs. `filter` holds the conditions (customer name, status, date, amount, reference) and cancelled ones are left out unless `includeCancelled`. Needs view on the payment entry.',
        operationId: 'listSalesReceipts',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        await need(context, 'view');
        const query = context.req.valid('query');
        const visible = await scopeOf(context, PAYMENT, 'view');
        const data = await listReceipts(connection(), {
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
      paymentId: string,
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
            id: paymentId,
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
        .where({ 'g.voucher_no': paymentId, 'g.is_cancelled': false })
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
      '/sales/receipts/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'One receipt or refund of a customer',
        description:
          'The head, the invoices and orders it settles and the returns it takes off (a draft also lists the other open invoices with nothing on them), what the customer still owes, money already received ahead, the entries (`ledger`, null with Kế toán off) and the steps the person may take. Needs view on the payment entry; outside their scope answers 404.',
        operationId: 'getSalesReceipt',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        await need(context, 'view');
        const paymentId = context.req.param('id');
        const caller = callerOf(context);
        const record = await translate(() =>
          documents().get(caller, PAYMENT, paymentId),
        );
        if (
          record.partyType !== 'customer' ||
          record.paymentType === 'internalTransfer'
        )
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'RECORD_NOT_FOUND',
            domain: DOMAIN,
            message: 'This is not a receipt of a customer.',
          });
        const refund = record.paymentType === 'pay';
        const customer = text(record.party) ?? '';
        const found = await open(context, customer);
        const draft =
          record.status !== 'approved' && record.status !== 'cancelled';
        const refs = await connection()
          .query.selectFrom('paymentEntryReferences')
          .select(['referenceDoctype', 'referenceName', 'allocatedAmount', 'outstandingAmount'])
          .where('documentId', '=', paymentId)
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
        // What each invoice still owed when this paper was written (ERPNext keeps it on the reference).
        const owedBefore = new Map(
          refs
            .filter((row) => row.referenceDoctype === 'salesInvoice')
            .map((row) => [String(row.referenceName), numberOf(row.outstandingAmount)]),
        );
        if (!draft)
          for (const [debtId, owed] of await owedWhenPaid(
            connection(),
            paymentId,
            [...owedBefore.keys()],
          ))
            owedBefore.set(debtId, owed);
        // A row below zero on an invoice is a return: taken off a receipt, or paid back by a refund.
        const onInvoiceRows = paid('salesInvoice');
        const onInvoices = new Map(
          [...onInvoiceRows].filter(([, amount]) => amount >= 0),
        );
        const onReturns = new Map(
          [...onInvoiceRows].filter(([, amount]) => amount < 0),
        );
        const onOrders = paid('salesOrder');
        const currency =
          text(record.partyCurrency) ??
          text(
            refund
              ? record.paidToAccountCurrency
              : record.paidFromAccountCurrency,
          ) ??
          found.company;
        const places = precisionOf(currency);
        const named = onInvoices.size
          ? await connection()
              .query.selectFrom('salesInvoices')
              .select([
                'id',
                'number',
                'einvoiceNumber',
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
            type: 'salesInvoice',
            id: String(row.id),
            number: text(row.number),
            einvoiceNumber: text(row.einvoiceNumber),
            invoiceDate: dateText(row.postingDate),
            dueDate: due,
            outstanding: numberOf(row.outstandingAmount),
            // A draft has changed nothing yet: what the invoice owes now is what it owes before this receipt.
            before: draft ? numberOf(row.outstandingAmount) : (owedBefore.get(String(row.id)) ?? null),
            amount: onInvoices.get(String(row.id)) ?? 0,
            bucket: due ? receivableBucket(due, found.today) : null,
            daysOverdue: left !== null && left < 0 ? -left : 0,
            daysLeft: left !== null && left >= 0 ? left : null,
          };
        });
        if (draft && !refund)
          for (const invoice of found.invoices)
            if (invoice.currency === currency && !onInvoices.has(invoice.id))
              rows.push({ ...invoice, before: invoice.outstanding, amount: 0 });
        rows.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
        const returnRows = onReturns.size
          ? (
              await connection()
                .query.selectFrom('salesInvoices')
                .select(['id', 'number', 'einvoiceNumber', 'postingDate'])
                .where('id', 'in', [...onReturns.keys()])
                .execute<Record<string, unknown>>()
            ).map((row) => ({
              invoiceId: String(row.id),
              number: text(row.number),
              einvoiceNumber: text(row.einvoiceNumber),
              date: dateText(row.postingDate),
              amount: -(onReturns.get(String(row.id)) ?? 0),
              // What the customer was still owed back on this return when the paper was written.
              before: draft || !owedBefore.has(String(row.id)) ? null : -owedBefore.get(String(row.id))!,
            }))
          : [];
        const orders = onOrders.size
          ? await connection()
              .query.selectFrom('salesOrders')
              .select([
                'id',
                'number',
                'transactionDate',
                'deliveryDate',
                'baseGrandTotal',
                'grandTotal',
                'advancePaid',
              ])
              .where('id', 'in', [...onOrders.keys()])
              .execute<Record<string, unknown>>()
          : [];
        const sources = await paymentSources(connection(), found.company);
        const through = paidThrough(
          record,
          refund ? record.paidFromAccountType : record.paidToAccountType,
        );
        const source = sources.find((one) => one.id === through?.id);
        const balance = found.balance[currency];
        const owed = balance?.owed ?? 0;
        const settling = [...onInvoices.values()].reduce(
          (sum, one) => sum + one,
          0,
        );
        const taken = returnRows.reduce((sum, one) => sum + one.amount, 0);
        const view = await translate(() =>
          documents().processView(caller, PAYMENT, paymentId),
        );
        return context.json({
          data: {
            id: paymentId,
            number: text(record.number),
            kind: refund ? 'refund' : 'receipt',
            status: record.status,
            customer: {
              id: customer,
              name: text(record.partyName) ?? customer,
            },
            source: {
              kind: through?.kind ?? null,
              id: through?.id ?? null,
              name: source?.name ?? null,
              accountNo: source?.accountNo ?? null,
            },
            date: dateText(record.postingDate),
            /** What lands in (receipt) or leaves (refund) the cash or the bank account, in its currency. */
            amount: numberOf(
              refund ? record.paidAmount : record.receivedAmount,
            ),
            currency: refund
              ? (text(record.paidFromAccountCurrency) ?? found.company)
              : (text(record.paidToAccountCurrency) ?? found.company),
            debtCurrency: currency,
            ahead: refund ? 0 : numberOf(record.unallocatedAmount),
            exchangeRate:
              numberOf(
                refund ? record.targetExchangeRate : record.sourceExchangeRate,
              ) || null,
            referenceNo: text(record.chequeNo),
            referenceDate: dateText(record.chequeDate),
            payeeName: text(record.payeeName),
            // Only what somebody wrote: the sentences the books compose by themselves stay in the books.
            remarks: flag(record.customRemarks) ? text(record.remarks) : null,
            invoices: rows,
            returns: returnRows,
            // A draft also lists the returns still owed, ticked or not.
            credits: draft
              ? found.credits.filter(
                  (credit) =>
                    credit.currency === currency &&
                    !onReturns.has(credit.invoiceId),
                )
              : [],
            orders: orders.map((row) => ({
              id: String(row.id),
              number: text(row.number),
              orderDate: dateText(row.transactionDate),
              deliveryDate: dateText(row.deliveryDate),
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
                      settling +
                      taken -
                      [...onOrders.values()].reduce((sum, one) => sum + one, 0) -
                      (refund ? 0 : numberOf(record.unallocatedAmount)),
                    places,
                  )
                : owed,
            ),
            count: onInvoices.size,
            of: rows.length,
            advances: found.advances.filter(
              (entry) => entry.paymentId !== paymentId,
            ),
            ledger: await translate(() => ledgerOf(context, paymentId, draft)),
            version: view.version,
            transitions: view.transitions,
            submitLabel: view.submitLabel,
          },
        });
      },
    );

    return router;
  });
