import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import {
  creditLimitOf,
  customerOutstanding,
} from '../accounting/credit-limit.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { inChunks, weekEndOf } from '../purchasing/payables.js';
import { paySources } from '../purchasing/pay.js';
import {
  receivableEntries,
  receivableLabels,
  type ReceivableBucket,
  type ReceivableEntry,
  type VisibleInvoices,
} from './receivables.js';
import type { Row } from './shared.js';

/**
 * Collecting from a customer (docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md 2 to 4 and `thu-tien.html`): what there is to
 * collect, how one amount spreads over it by due date, the receipts already made. The receipt itself is a `paymentEntry` of
 * Kế toán, written and approved through the document service (`server/routes/sales-collect.ts`); nothing here posts.
 */

export const paymentSources = paySources;

/** An invoice that still owes and may be collected. */
export interface OpenInvoice {
  /** What receipts still being approved will already take off it. */
  readonly pending?: number;
  readonly type: 'salesInvoice';
  readonly id: string;
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly outstanding: number;
  readonly bucket: ReceivableBucket | null;
  readonly daysOverdue: number;
  readonly daysLeft: number | null;
  readonly salesOrder: string | null;
  readonly salesOrderNumber: string | null;
}

/** A return the customer is still owed for: it takes off what is collected, or is paid back. */
export interface OpenReturn {
  readonly invoiceId: string;
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly currency: string;
  /** Positive: what the customer is owed. */
  readonly amount: number;
  readonly date: string | null;
  /** The order the returned goods were sold on, when there is one. */
  readonly salesOrder: string | null;
  readonly salesOrderNumber: string | null;
}

export interface OpenOrder {
  readonly id: string;
  readonly number: string | null;
  readonly orderDate: string | null;
  readonly deliveryDate: string | null;
  readonly currency: string;
  readonly total: number;
  readonly advancePaid: number;
  readonly left: number;
  /** What the order's terms ask before the goods: its share and what of it is still to collect; null without such terms. */
  readonly advance: {
    readonly percent: number;
    readonly amount: number;
  } | null;
}

export interface Advance {
  readonly paymentId: string;
  readonly number: string | null;
  readonly currency: string;
  /** Positive: what the customer holds with us. */
  readonly amount: number;
  readonly date: string | null;
  readonly order: {
    readonly id: string;
    readonly number: string | null;
  } | null;
}

const toInvoice = (
  entry: ReceivableEntry,
  label: Awaited<ReturnType<typeof receivableLabels>> extends Map<
    string,
    infer V
  >
    ? V | undefined
    : never,
): OpenInvoice => ({
  type: 'salesInvoice',
  id: entry.voucherId,
  number: label?.number ?? null,
  einvoiceNumber: label?.einvoiceNumber ?? null,
  invoiceDate: label?.postingDate ?? entry.date,
  dueDate: entry.dueDate,
  currency: entry.currency,
  outstanding: entry.outstanding,
  bucket: entry.bucket,
  daysOverdue: entry.daysOverdue,
  daysLeft: entry.daysLeft,
  salesOrder: label?.salesOrder ?? null,
  salesOrderNumber: label?.salesOrderNumber ?? null,
});

export interface OpenInput {
  readonly customer: string;
  readonly today: string;
  readonly companyCurrency: string;
  readonly visible: VisibleInvoices;
}

/** What a party owes in one currency: everything open netted, with the returns and the money ahead it already counts. */
export interface Balance {
  owed: number;
  returned: number;
  advanced: number;
}

function balancesOf(
  entries: readonly ReceivableEntry[],
): Record<string, Balance> {
  const out: Record<string, Balance> = {};
  for (const entry of entries) {
    const one = (out[entry.currency] ??= {
      owed: 0,
      returned: 0,
      advanced: 0,
    });
    one.owed += entry.outstanding;
    if (entry.kind === 'return') one.returned -= entry.outstanding;
    else if (entry.kind === 'advance') one.advanced -= entry.outstanding;
  }
  for (const [currency, one] of Object.entries(out)) {
    const places = precisionOf(currency);
    one.owed = roundTo(one.owed, places);
    one.returned = roundTo(one.returned, places);
    one.advanced = roundTo(one.advanced, places);
  }
  return out;
}

/** What is open on a customer: the invoices owed (due first), the returns not paid back, the money held. */
export async function openOf(
  connection: DatabaseConnection,
  input: OpenInput,
): Promise<{
  invoices: OpenInvoice[];
  credits: OpenReturn[];
  advances: Advance[];
  balance: Record<string, Balance>;
}> {
  const entries = await receivableEntries(connection, input);
  const labels = await receivableLabels(connection, entries);
  const invoices = entries
    .filter(
      (entry) => entry.kind === 'debt' && entry.voucherType === 'salesInvoice',
    )
    .map((entry) => toInvoice(entry, labels.get(entry.voucherId)))
    .sort(
      (a, b) =>
        String(a.dueDate).localeCompare(String(b.dueDate)) ||
        String(a.number).localeCompare(String(b.number)),
    );
  const credits = entries
    .filter(
      (entry) =>
        entry.kind === 'return' && labels.get(entry.voucherId)?.isReturn,
    )
    .map((entry) => ({
      invoiceId: entry.voucherId,
      number: labels.get(entry.voucherId)?.number ?? null,
      einvoiceNumber: labels.get(entry.voucherId)?.einvoiceNumber ?? null,
      currency: entry.currency,
      amount: Math.abs(entry.outstanding),
      date: labels.get(entry.voucherId)?.postingDate ?? entry.date,
      salesOrder: labels.get(entry.voucherId)?.salesOrder ?? null,
      salesOrderNumber: labels.get(entry.voucherId)?.salesOrderNumber ?? null,
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const ahead = entries.filter(
    (entry) => entry.kind === 'advance' && entry.voucherType === 'paymentEntry',
  );
  return {
    invoices,
    credits,
    advances: await advancesOf(connection, ahead, labels),
    balance: balancesOf(entries),
  };
}

/** Money received ahead, with the order it was received for when it names one. */
async function advancesOf(
  connection: DatabaseConnection,
  entries: readonly ReceivableEntry[],
  labels: Awaited<ReturnType<typeof receivableLabels>>,
): Promise<Advance[]> {
  const ids = entries.map((entry) => entry.voucherId);
  const orders = new Map<string, { id: string; number: string | null }>();
  if (ids.length) {
    const knex = await connection.client<Knex>();
    const rows: Row[] = await knex('payment_entry_references as r')
      .join('sales_orders as o', 'o.id', 'r.reference_name')
      .whereIn('r.document_id', ids)
      .where('r.reference_doctype', 'salesOrder')
      .orderBy('r.sort')
      .select('r.document_id as payment', 'o.id as id', 'o.number as number');
    for (const row of rows)
      if (!orders.has(String(row.payment)))
        orders.set(String(row.payment), {
          id: String(row.id),
          number: text(row.number),
        });
  }
  return entries.map((entry) => ({
    paymentId: entry.voucherId,
    number: labels.get(entry.voucherId)?.number ?? null,
    currency: entry.currency,
    amount: Math.abs(entry.outstanding),
    date: entry.date,
    order: orders.get(entry.voucherId) ?? null,
  }));
}

/** Confirmed orders that can still be collected ahead. */
export async function openOrders(
  connection: DatabaseConnection,
  input: {
    readonly customer: string;
    readonly companyCurrency: string;
    readonly visible: ReadonlySet<string> | true;
  },
): Promise<OpenOrder[]> {
  const rows = await connection.query
    .selectFrom('salesOrders')
    .select([
      'id',
      'number',
      'transactionDate',
      'deliveryDate',
      'currency',
      'grandTotal',
      'roundedTotal',
      'advancePaid',
      'baseGrandTotal',
      'progressInvoiced',
      'partyAccountCurrency',
    ])
    .where('customer', '=', input.customer)
    .where('status', 'in', ['approved', 'active'])
    .orderBy('transactionDate')
    .execute<Row>();
  const open = rows.filter(
    (row) =>
      (input.visible === true || input.visible.has(String(row.id))) &&
      numberOf(row.progressInvoiced) < 100,
  );
  // The first term of an order with more than one is what is collected ahead.
  const terms = new Map<string, Row[]>();
  for (const part of inChunks(open.map((row) => String(row.id)))) {
    const found = await connection.query
      .selectFrom('salesOrderPaymentSchedules')
      .select(['documentId', 'invoicePortion', 'sort'])
      .where('documentId', 'in', part)
      .orderBy('sort')
      .execute<Row>();
    for (const row of found) {
      const key = String(row.documentId);
      terms.set(key, [...(terms.get(key) ?? []), row]);
    }
  }
  return open
    .map((row) => {
      // What was collected ahead is kept in the currency of the debt.
      const currency =
        text(row.partyAccountCurrency) ??
        text(row.currency) ??
        input.companyCurrency;
      const total =
        currency === input.companyCurrency
          ? numberOf(row.baseGrandTotal)
          : numberOf(row.roundedTotal) || numberOf(row.grandTotal);
      const advancePaid = numberOf(row.advancePaid);
      const places = precisionOf(currency);
      const own = terms.get(String(row.id)) ?? [];
      const percent = own.length > 1 ? numberOf(own[0].invoicePortion) : 0;
      const ahead = roundTo((total * percent) / 100 - advancePaid, places);
      return {
        id: String(row.id),
        number: text(row.number),
        orderDate: dateText(row.transactionDate),
        deliveryDate: dateText(row.deliveryDate),
        currency,
        total,
        advancePaid,
        left: roundTo(total - advancePaid, places),
        advance: percent > 0 && ahead > 0 ? { percent, amount: ahead } : null,
      };
    })
    .filter((order) => order.left > 0);
}

export type Choice = 'overdue' | 'week' | 'all';

export interface Allocation {
  readonly type: 'salesInvoice' | 'salesOrder';
  readonly id: string;
  readonly amount: number;
}

/** The invoices a choice names: what is late, what falls by Sunday (late ones too), or all. */
export function chosen(
  invoices: readonly OpenInvoice[],
  choice: Choice,
  today: string,
): OpenInvoice[] {
  if (choice === 'all') return [...invoices];
  const end = choice === 'week' ? weekEndOf(today) : today;
  return invoices.filter((invoice) =>
    choice === 'week'
      ? String(invoice.dueDate) <= end
      : String(invoice.dueDate) < end,
  );
}

/** An amount over the invoices, the earliest due first; what is left over is collected ahead. */
export function spread(
  invoices: readonly OpenInvoice[],
  amount: number,
  places: number,
): { allocations: Allocation[]; rest: number } {
  let left = roundTo(amount, places);
  const allocations: Allocation[] = [];
  for (const invoice of invoices) {
    if (left <= 0) break;
    const take = Math.min(left, invoice.outstanding);
    if (take <= 0) continue;
    allocations.push({
      type: 'salesInvoice',
      id: invoice.id,
      amount: roundTo(take, places),
    });
    left = roundTo(left - take, places);
  }
  return { allocations, rest: Math.max(left, 0) };
}

export interface ReceiptRow {
  readonly id: string;
  readonly number: string | null;
  /** `receipt` takes money from the customer, `refund` pays a return back. */
  readonly kind: 'receipt' | 'refund';
  readonly customer: string | null;
  readonly customerName: string | null;
  readonly status: string;
  readonly date: string | null;
  readonly source: {
    readonly kind: 'cash' | 'bank';
    readonly name: string | null;
    readonly short: string | null;
  };
  /** What it settled: invoices and orders by number, the returns taken off, and money with nothing named. */
  readonly invoices: readonly string[];
  readonly returns: readonly string[];
  readonly orders: readonly string[];
  readonly ahead: number;
  readonly amount: number;
  readonly currency: string | null;
}

export type ReceiptTab = 'all' | 'draft' | 'ahead' | 'cash' | 'bank';

/** What "Lọc" of the list may name, and the column each is. */
const RECEIPT_FILTERS = {
  customerName: 'p.party_name',
  status: 'p.status',
  date: 'p.posting_date',
  amount: 'p.paid_amount',
  referenceNo: 'p.cheque_no',
} as const;

export const RECEIPT_FILTER_FIELDS = [
  'customerName',
  'status',
  'date',
  'amount',
  'referenceNo',
] as const satisfies readonly (keyof typeof RECEIPT_FILTERS)[];

export interface ReceiptCondition {
  readonly field: keyof typeof RECEIPT_FILTERS;
  readonly op:
    | 'contains'
    | 'eq'
    | 'ne'
    | 'gt'
    | 'gte'
    | 'lt'
    | 'lte'
    | 'in'
    | 'notIn'
    | 'empty'
    | 'notEmpty';
  readonly value?: string | number | readonly (string | number)[] | undefined;
}

function whereCondition(
  knex: Knex,
  query: Knex.QueryBuilder,
  { field, op, value }: ReceiptCondition,
): void {
  const column = RECEIPT_FILTERS[field];
  const list = (
    Array.isArray(value) ? [...(value as readonly unknown[])] : [value ?? '']
  ) as string[];
  const one = list[0] ?? '';
  // `column` is one of the fixed names above, never anything the request sent.
  const marks = list.map(() => '?').join(', ');
  if (op === 'empty') void query.whereRaw(`${column} is null`);
  else if (op === 'notEmpty') void query.whereRaw(`${column} is not null`);
  else if (op === 'in' || op === 'notIn')
    void query.whereRaw(
      `${column} ${op === 'in' ? 'in' : 'not in'} (${marks})`,
      [...list],
    );
  else if (op === 'contains')
    void query.where(
      knex.raw(`lower(${column}) like ? escape '\\'`, [
        `%${String(one)
          .toLocaleLowerCase('vi')
          .replace(/[\\%_]/gu, '\\$&')}%`,
      ]),
    );
  else {
    const sign = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
    void query.whereRaw(`${column} ${sign[op]} ?`, [one]);
  }
}

/** The receipts and refunds of customers, drafts first and then the newest, with the counts of the tabs. */
export async function listReceipts(
  connection: DatabaseConnection,
  input: {
    readonly visible: ReadonlySet<string> | true;
    readonly tab: ReceiptTab;
    readonly search?: string | undefined;
    readonly conditions?: readonly ReceiptCondition[];
    /** Cancelled ones are left out unless asked for. */
    readonly includeCancelled?: boolean;
    readonly page: number;
    readonly pageSize: number;
  },
): Promise<{
  total: number;
  all: number;
  counts: Record<ReceiptTab, number>;
  rows: ReceiptRow[];
}> {
  const knex = await connection.client<Knex>();
  const visible = input.visible;
  const base = () => {
    const query = knex('payment_entries as p')
      .whereIn('p.payment_type', ['receive', 'pay'])
      .where('p.party_type', 'customer');
    if (!input.includeCancelled) void query.whereNot('p.status', 'cancelled');
    if (visible !== true) void query.whereIn('p.id', [...visible]);
    for (const condition of input.conditions ?? [])
      whereCondition(knex, query, condition);
    return query;
  };
  const tabbed = (query: Knex.QueryBuilder, tab: ReceiptTab) => {
    if (tab === 'draft') void query.where('p.status', 'draft');
    // The money side: a receipt lands in `paid_to`, a refund leaves from `paid_from`.
    if (tab === 'cash')
      void query.where((where) => {
        void where
          // With Kế toán off no account type is stored: the choice made says it.
          .where('p.payment_source', 'cash')
          .orWhere((own) => {
            void own
              .where('p.payment_type', 'receive')
              .where('p.paid_to_account_type', 'cash');
          })
          .orWhere((own) => {
            void own
              .where('p.payment_type', 'pay')
              .where('p.paid_from_account_type', 'cash');
          });
      });
    if (tab === 'bank')
      void query.where((where) => {
        void where
          .where((own) => {
            void own
              .whereNotNull('p.payment_source')
              .whereNot('p.payment_source', 'cash');
          })
          .orWhere((own) => {
            void own
              .where('p.payment_type', 'receive')
              .where('p.paid_to_account_type', 'bank');
          })
          .orWhere((own) => {
            void own
              .where('p.payment_type', 'pay')
              .where('p.paid_from_account_type', 'bank');
          });
      });
    if (tab === 'ahead')
      void query.where((where) => {
        void where
          .where((own) => {
            void own
              .where('p.payment_type', 'receive')
              .where('p.unallocated_amount', '>', 0);
          })
          .orWhereExists(
            knex('payment_entry_references as o')
              .select(knex.raw('1'))
              .whereRaw('o.document_id = p.id')
              .where('o.reference_doctype', 'salesOrder'),
          );
      });
    return query;
  };
  const counted = async (query: Knex.QueryBuilder): Promise<number> => {
    const [row]: Row[] = await query.count({ n: '*' });
    return numberOf(row?.n);
  };
  const counts = {} as Record<ReceiptTab, number>;
  for (const tab of ['all', 'draft', 'ahead', 'cash', 'bank'] as const)
    counts[tab] = await counted(tabbed(base(), tab));
  const found = () => {
    const query = tabbed(base(), input.tab);
    const words = input.search?.trim().toLocaleLowerCase('vi');
    if (words) {
      const like = `%${words.replace(/[\\%_]/gu, '\\$&')}%`;
      const matches = (column: string) =>
        knex.raw(`lower(${column}) like ? escape '\\'`, [like]);
      void query.where((where) => {
        void where
          .whereRaw(matches('p.number'))
          .orWhereRaw(matches('p.party_name'))
          .orWhereExists(
            knex('payment_entry_references as r')
              .join('sales_invoices as i', 'i.id', 'r.reference_name')
              .select(knex.raw('1'))
              .whereRaw('r.document_id = p.id')
              .where((or) => {
                void or
                  .whereRaw(matches('i.number'))
                  .orWhereRaw(matches('i.einvoice_number'));
              }),
          );
      });
    }
    return query;
  };
  const total = await counted(found());
  const rows: Row[] = await found()
    .orderByRaw(`CASE WHEN p.status = 'draft' THEN 0 ELSE 1 END`)
    .orderBy('p.posting_date', 'desc')
    .orderBy('p.created_at', 'desc')
    .orderBy('p.id')
    .limit(input.pageSize)
    .offset((input.page - 1) * input.pageSize)
    .select(
      'p.id',
      'p.number',
      'p.payment_type as paymentType',
      'p.party as party',
      'p.party_name as partyName',
      'p.status',
      'p.posting_date as date',
      'p.paid_from_account_type as fromType',
      'p.paid_to_account_type as toType',
      'p.bank_account as bankAccount',
      'p.payment_source as paymentSource',
      'p.paid_amount as amount',
      'p.paid_from_account_currency as fromCurrency',
      'p.paid_to_account_currency as toCurrency',
      'p.unallocated_amount as ahead',
    );
  const refs: Row[] = rows.length
    ? await knex('payment_entry_references as r')
        .leftJoin('sales_invoices as i', 'i.id', 'r.reference_name')
        .leftJoin('sales_orders as o', 'o.id', 'r.reference_name')
        .whereIn(
          'r.document_id',
          rows.map((row) => String(row.id)),
        )
        .orderBy('r.sort')
        .select(
          'r.document_id as payment',
          'r.reference_doctype as type',
          'r.allocated_amount as allocated',
          'i.number as invoice',
          'o.number as order',
        )
    : [];
  const banks = new Map(
    (await paySources(connection, '')).map((one) => [one.id, one]),
  );
  return {
    total,
    all: counts.all,
    counts,
    rows: rows.map((row) => {
      const own = refs.filter((ref) => ref.payment === row.id);
      const refund = row.paymentType === 'pay';
      // With Kế toán off no account is resolved, so the choice the person made says it (`paymentSource`).
      const cash =
        row.paymentSource === 'cash' ||
        (refund ? row.fromType : row.toType) === 'cash';
      return {
        id: String(row.id),
        number: text(row.number),
        kind: refund ? ('refund' as const) : ('receipt' as const),
        customer: text(row.party),
        customerName: text(row.partyName),
        status: String(row.status),
        date: dateText(row.date),
        source: {
          kind: cash ? ('cash' as const) : ('bank' as const),
          name: cash
            ? null
            : (banks.get(String(row.bankAccount))?.name ?? null),
          short: cash
            ? null
            : (banks.get(String(row.bankAccount))?.short ?? null),
        },
        // A row below zero takes a return off what is collected: it is told apart from the invoices settled.
        invoices: own.flatMap((ref) =>
          ref.type === 'salesInvoice' && numberOf(ref.allocated) >= 0
            ? (text(ref.invoice) ?? [])
            : [],
        ),
        returns: own.flatMap((ref) =>
          ref.type === 'salesInvoice' && numberOf(ref.allocated) < 0
            ? (text(ref.invoice) ?? [])
            : [],
        ),
        orders: own.flatMap((ref) =>
          ref.type === 'salesOrder' ? (text(ref.order) ?? []) : [],
        ),
        ahead: refund ? 0 : numberOf(row.ahead),
        amount: numberOf(row.amount),
        currency: text(refund ? row.fromCurrency : row.toCurrency),
      };
    }),
  };
}

/**
 * The orders of a customer that wait because they would take the customer over the credit limit, and that this receipt lets
 * through: draft, returned or in review, over the limit now and within it once `paid` (company currency) is collected. The
 * receipt screen says "order X waits for the limit and can be confirmed after this". Nothing is changed here.
 */
export async function ordersFreedByReceipt(
  connection: DatabaseConnection,
  customer: string,
  paid: number,
): Promise<{ id: string; number: string | null }[]> {
  const limit = await creditLimitOf(connection, customer);
  if (!(limit > 0) || !(paid > 0)) return [];
  const owed = await customerOutstanding(connection, customer);
  const waiting = await connection.query
    .selectFrom('salesOrders')
    .select(['id', 'number', 'baseGrandTotal'])
    .where('customer', '=', customer)
    .where('status', 'in', ['draft', 'returned', 'review'])
    .orderBy('createdAt', 'desc')
    .limit(20)
    .execute<Row>();
  return waiting
    .filter((order) => {
      const total = numberOf(order.baseGrandTotal);
      return owed + total > limit && owed - paid + total <= limit;
    })
    .map((order) => ({ id: text(order.id) ?? '', number: text(order.number) }));
}
