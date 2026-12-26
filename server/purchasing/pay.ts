import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { isChargeDebtType } from '../accounting/payment-types.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import {
  inChunks,
  payableEntries,
  voucherLabels,
  weekEndOf,
  type PayableEntry,
  type Visible,
} from './payables.js';
import type { Row } from './shared.js';

/**
 * Paying a supplier (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4.5 and `tra-tien.html`): what is there to
 * pay, how one amount spreads over it by due date, and the payments already made. The payment itself is a
 * `paymentEntry`, written and approved through the document service.
 */

/** A debt a payment can settle: an invoice, or a cost still owed (on a receipt or a buying cost voucher). */
export type DebtType = 'purchaseInvoice' | 'buyingCharge' | 'landedCostVoucher';

export const isDebtType = (type: string): type is DebtType =>
  type === 'purchaseInvoice' || isChargeDebtType(type);

export interface OpenInvoice {
  /** What payments still being approved will already take off it. */
  readonly pending?: number;
  readonly type: DebtType;
  readonly id: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly outstanding: number;
  readonly bucket: PayableEntry['bucket'];
  readonly overdueDays: number;
  readonly daysLeft: number | null;
}

export interface OpenOrder {
  readonly id: string;
  readonly number: string | null;
  readonly orderDate: string | null;
  readonly scheduleDate: string | null;
  readonly currency: string;
  readonly total: number;
  readonly advancePaid: number;
  readonly left: number;
  /** What the order's terms ask before the goods: its share and what of it is still to pay; null without such terms. */
  readonly advance: {
    readonly percent: number;
    readonly amount: number;
  } | null;
}

/** What is owed to a supplier in one currency: debts netted with the returns and the money ahead, named beside. */
export interface Balance {
  owed: number;
  returned: number;
  advanced: number;
}

export function balancesOf(
  entries: readonly PayableEntry[],
): Record<string, Balance> {
  const out: Record<string, Balance> = {};
  for (const entry of entries) {
    // Goods received and not yet invoiced are not on the payables list either.
    if (entry.kind === 'unbilled') continue;
    const one = (out[entry.currency] ??= {
      owed: 0,
      returned: 0,
      advanced: 0,
    });
    if (entry.kind === 'debt') one.owed += entry.amount;
    else {
      one.owed -= entry.amount;
      if (entry.voucherType === 'purchaseInvoice') one.returned += entry.amount;
      else one.advanced += entry.amount;
    }
  }
  for (const [currency, one] of Object.entries(out)) {
    const places = precisionOf(currency);
    one.owed = roundTo(one.owed, places);
    one.returned = roundTo(one.returned, places);
    one.advanced = roundTo(one.advanced, places);
  }
  return out;
}

/** Approved invoices that still owe and may be paid: one on hold is left out. */
export async function openInvoices(
  connection: DatabaseConnection,
  input: {
    readonly supplier: string;
    readonly today: string;
    readonly companyCurrency: string;
    readonly visible: Visible;
  },
): Promise<OpenInvoice[]> {
  const entries = (
    await payableEntries(connection, {
      today: input.today,
      companyCurrency: input.companyCurrency,
      supplier: input.supplier,
      visible: input.visible,
    })
  ).filter((entry) => entry.kind === 'debt' && isDebtType(entry.voucherType));
  const held = new Set<string>();
  for (const part of inChunks(
    entries
      .filter((entry) => entry.voucherType === 'purchaseInvoice')
      .map((entry) => entry.voucherId),
  )) {
    const rows = await connection.query
      .selectFrom('purchaseInvoices')
      .select(['id', 'onHold', 'releaseDate'])
      .where('id', 'in', part)
      .execute<Row>();
    for (const row of rows) {
      const release = dateText(row.releaseDate);
      if (flag(row.onHold) && (!release || release > input.today))
        held.add(String(row.id));
    }
  }
  const open = entries.filter((entry) => !held.has(entry.voucherId));
  const labels = await voucherLabels(connection, open);
  return open
    .map((entry) => ({
      type: entry.voucherType as DebtType,
      id: entry.voucherId,
      number: labels.get(entry.voucherId)?.number ?? null,
      billNo: labels.get(entry.voucherId)?.billNo ?? null,
      invoiceDate:
        labels.get(entry.voucherId)?.billDate ??
        labels.get(entry.voucherId)?.postingDate ??
        entry.date,
      dueDate: entry.dueDate,
      currency: entry.currency,
      outstanding: entry.amount,
      bucket: entry.bucket,
      overdueDays: entry.overdueDays,
      daysLeft: entry.daysLeft,
    }))
    .sort(
      (a, b) =>
        String(a.dueDate).localeCompare(String(b.dueDate)) ||
        String(a.number).localeCompare(String(b.number)),
    );
}

/** Approved orders that can still be paid ahead. */
export async function openOrders(
  connection: DatabaseConnection,
  input: {
    readonly supplier: string;
    readonly companyCurrency: string;
    readonly visible: ReadonlySet<string> | true;
  },
): Promise<OpenOrder[]> {
  const rows = await connection.query
    .selectFrom('purchaseOrders')
    .select([
      'id',
      'number',
      'transactionDate',
      'scheduleDate',
      'currency',
      'grandTotal',
      'roundedTotal',
      'advancePaid',
      'baseGrandTotal',
      'progressInvoiced',
      'partyAccountCurrency',
    ])
    .where('supplier', '=', input.supplier)
    .where('status', 'in', ['approved', 'active'])
    .orderBy('scheduleDate')
    .execute<Row>();
  const open = rows.filter(
    (row) =>
      (input.visible === true || input.visible.has(String(row.id))) &&
      numberOf(row.progressInvoiced) < 100,
  );
  // The first term of an order with more than one is what is paid ahead.
  const terms = new Map<string, Row[]>();
  for (const part of inChunks(open.map((row) => String(row.id)))) {
    const found = await connection.query
      .selectFrom('purchaseOrderPaymentSchedules')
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
      // What was paid ahead is kept in the currency of the debt.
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
        scheduleDate: dateText(row.scheduleDate),
        currency,
        total,
        advancePaid,
        left: roundTo(total - advancePaid, places),
        advance: percent > 0 && ahead > 0 ? { percent, amount: ahead } : null,
      };
    })
    .filter((order) => order.left > 0);
}

export interface PaySource {
  /** `cash`, or a bank account of the company. */
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  /** The bank's name (with the last four digits when two accounts share it), for a list cell. */
  readonly short: string | null;
  readonly currency: string;
}

/**
 * Where a payment's money came from or went to, from what was chosen (`paymentSource`: `cash` or a bank account). With
 * Kế toán off the account fields are hidden from reads, so the account's type is only the fallback. `undefined` when the
 * record says neither: the screen must not guess.
 */
export function paidThrough(
  record: Readonly<Record<string, unknown>>,
  accountType: unknown,
): { kind: 'cash' | 'bank'; id: string | null } | undefined {
  const chosen = text(record.paymentSource);
  if (chosen === 'cash' || (!chosen && accountType === 'cash'))
    return { kind: 'cash', id: 'cash' };
  const bank = chosen ?? text(record.bankAccount) ?? null;
  return bank || accountType === 'bank'
    ? { kind: 'bank', id: bank }
    : undefined;
}

/** What the payments still being approved hold on each invoice or cost of one party. */
export async function pendingOn(
  connection: DatabaseConnection,
  partyType: 'supplier' | 'customer',
  party: string,
  paymentType: 'pay' | 'receive',
): Promise<ReadonlyMap<string, number>> {
  const waiting = await connection.query
    .selectFrom('paymentEntries')
    .select(['id'])
    .where('partyType', '=', partyType)
    .where('party', '=', party)
    .where('paymentType', '=', paymentType)
    .where('status', '=', 'review')
    .execute<{ id: string }>();
  const held = new Map<string, number>();
  if (waiting.length === 0) return held;
  const rows = await connection.query
    .selectFrom('paymentEntryReferences')
    .select(['referenceName', 'allocatedAmount'])
    .where(
      'documentId',
      'in',
      waiting.map((one) => one.id),
    )
    .execute<Record<string, unknown>>();
  for (const row of rows) {
    const amount = numberOf(row.allocatedAmount);
    const name = String(row.referenceName);
    if (amount > 0) held.set(name, (held.get(name) ?? 0) + amount);
  }
  return held;
}

/** The invoices as a new payment would fill them: what waits for approval is taken off, the fully held ones left out. */
export const stillFree = <T extends { outstanding: number; pending?: number }>(
  invoices: readonly T[],
): T[] =>
  invoices
    .map((one) => ({
      ...one,
      outstanding: Math.max(
        roundTo(one.outstanding - (one.pending ?? 0), 2),
        0,
      ),
    }))
    .filter((one) => one.outstanding > 0);

export async function paySources(
  connection: DatabaseConnection,
  companyCurrency: string,
): Promise<PaySource[]> {
  const banks = await connection.query
    .selectFrom('bankAccounts')
    .select([
      'id',
      'name',
      'bank',
      'bankAccountNo',
      'currency',
      'isDefaultAccount',
    ])
    .where('isCompanyAccount', '=', true)
    .where('active', '=', true)
    .orderBy('name')
    .execute<Row>();
  const bankNames = new Map(
    (
      await connection.query
        .selectFrom('banks')
        .select(['id', 'name'])
        .execute<Row>()
    ).map((row) => [String(row.id), text(row.name)]),
  );
  // The short name of a list cell: the bank; two accounts of one bank take the last four digits too.
  const bankOf = (row: Row): string =>
    bankNames.get(String(row.bank)) ?? text(row.name) ?? '';
  const shortOf = (row: Row): string =>
    banks.filter((other) => bankOf(other) === bankOf(row)).length > 1
      ? `${bankOf(row)} ${(text(row.bankAccountNo) ?? '').slice(-4)}`.trim()
      : bankOf(row);
  return [
    {
      id: 'cash',
      name: null,
      accountNo: null,
      short: null,
      currency: companyCurrency,
    },
    ...banks
      .sort(
        (a, b) =>
          Number(flag(b.isDefaultAccount)) - Number(flag(a.isDefaultAccount)),
      )
      .map((row) => ({
        id: String(row.id),
        name: text(row.name),
        accountNo: text(row.bankAccountNo),
        short: shortOf(row),
        currency: text(row.currency) ?? companyCurrency,
      })),
  ];
}

export type Choice = 'overdue' | 'week' | 'all';

export interface Allocation {
  readonly type: DebtType | 'purchaseOrder';
  readonly id: string;
  readonly amount: number;
}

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

/** An amount over the invoices, the earliest due first; what is left over is paid ahead. */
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
      type: invoice.type,
      id: invoice.id,
      amount: roundTo(take, places),
    });
    left = roundTo(left - take, places);
  }
  return { allocations, rest: Math.max(left, 0) };
}

export interface PaymentRow {
  readonly id: string;
  readonly number: string | null;
  readonly supplier: string | null;
  readonly supplierName: string | null;
  readonly status: string;
  readonly date: string | null;
  /** `cash`, or the bank account and its name. */
  readonly source: {
    readonly kind: 'cash' | 'bank';
    readonly name: string | null;
    readonly short: string | null;
  };
  /** What it paid: invoices and orders by number; `ahead` is money with nothing named. */
  readonly invoices: readonly string[];
  readonly orders: readonly string[];
  readonly ahead: number;
  readonly amount: number;
  readonly currency: string | null;
}

export type PaymentTab = 'all' | 'draft' | 'ahead' | 'cash' | 'bank';

/** What "Lọc" of the list may name, and the column each is. */
const PAYMENT_FILTERS = {
  supplierName: 'p.party_name',
  status: 'p.status',
  date: 'p.posting_date',
  amount: 'p.paid_amount',
  referenceNo: 'p.cheque_no',
} as const;

export const PAYMENT_FILTER_FIELDS = [
  'supplierName',
  'status',
  'date',
  'amount',
  'referenceNo',
] as const satisfies readonly (keyof typeof PAYMENT_FILTERS)[];

export interface PaymentCondition {
  readonly field: keyof typeof PAYMENT_FILTERS;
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
  { field, op, value }: PaymentCondition,
): void {
  const column = PAYMENT_FILTERS[field];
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

/** The payments to suppliers, drafts first and then the newest, with the counts of the tabs. */
export async function listPayments(
  connection: DatabaseConnection,
  input: {
    readonly visible: ReadonlySet<string> | true;
    readonly tab: PaymentTab;
    readonly search?: string | undefined;
    readonly conditions?: readonly PaymentCondition[];
    /** Cancelled payments are left out unless asked for. */
    readonly includeCancelled?: boolean;
    readonly page: number;
    readonly pageSize: number;
  },
): Promise<{
  total: number;
  all: number;
  counts: Record<PaymentTab, number>;
  rows: PaymentRow[];
}> {
  const knex = await connection.client<Knex>();
  const visible = input.visible;
  const base = () => {
    const query = knex('payment_entries as p')
      .where('p.payment_type', 'pay')
      .where('p.party_type', 'supplier');
    if (!input.includeCancelled) void query.whereNot('p.status', 'cancelled');
    if (visible !== true) void query.whereIn('p.id', [...visible]);
    for (const condition of input.conditions ?? [])
      whereCondition(knex, query, condition);
    return query;
  };
  const tabbed = (query: Knex.QueryBuilder, tab: PaymentTab) => {
    if (tab === 'draft') void query.where('p.status', 'draft');
    if (tab === 'cash') void query.where('p.paid_from_account_type', 'cash');
    if (tab === 'bank') void query.where('p.paid_from_account_type', 'bank');
    if (tab === 'ahead')
      void query.where((where) => {
        void where
          .where('p.unallocated_amount', '>', 0)
          .orWhereExists(
            knex('payment_entry_references as o')
              .select(knex.raw('1'))
              .whereRaw('o.document_id = p.id')
              .where('o.reference_doctype', 'purchaseOrder'),
          );
      });
    return query;
  };
  const counted = async (query: Knex.QueryBuilder): Promise<number> => {
    const [row]: Row[] = await query.count({ n: '*' });
    return numberOf(row?.n);
  };
  const counts = {} as Record<PaymentTab, number>;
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
              .join('purchase_invoices as i', 'i.id', 'r.reference_name')
              .select(knex.raw('1'))
              .whereRaw('r.document_id = p.id')
              .where((or) => {
                void or
                  .whereRaw(matches('i.number'))
                  .orWhereRaw(matches('i.bill_no'));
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
      'p.party as party',
      'p.party_name as partyName',
      'p.status',
      'p.posting_date as date',
      'p.paid_from_account_type as fromType',
      'p.bank_account as bankAccount',
      'p.paid_amount as amount',
      'p.paid_from_account_currency as currency',
      'p.unallocated_amount as ahead',
    );
  const refs: Row[] = rows.length
    ? await knex('payment_entry_references as r')
        .leftJoin('purchase_invoices as i', 'i.id', 'r.reference_name')
        .leftJoin('purchase_orders as o', 'o.id', 'r.reference_name')
        .leftJoin('purchase_receipts as pr', 'pr.id', 'r.reference_name')
        .leftJoin('landed_cost_vouchers as lc', 'lc.id', 'r.reference_name')
        .whereIn(
          'r.document_id',
          rows.map((row) => String(row.id)),
        )
        .orderBy('r.sort')
        .select(
          'r.document_id as payment',
          'r.reference_doctype as type',
          'i.number as invoice',
          'i.bill_no as billNo',
          'o.number as order',
          'pr.number as receipt',
          'lc.number as costs',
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
      const cash = row.fromType === 'cash';
      return {
        id: String(row.id),
        number: text(row.number),
        supplier: text(row.party),
        supplierName: text(row.partyName),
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
        // Costs still owed are paid like invoices: named by the voucher they stand on.
        invoices: own.flatMap((ref) =>
          ref.type === 'purchaseInvoice'
            ? (text(ref.invoice) ?? text(ref.billNo) ?? [])
            : isChargeDebtType(String(ref.type))
              ? (text(ref.receipt) ?? text(ref.costs) ?? [])
              : [],
        ),
        orders: own.flatMap((ref) =>
          ref.type === 'purchaseOrder' ? (text(ref.order) ?? []) : [],
        ),
        ahead: numberOf(row.ahead),
        amount: numberOf(row.amount),
        currency: text(row.currency),
      };
    }),
  };
}

/**
 * What each debt still owed at the moment a payment took effect, read from the payment ledger: everything written against it
 * before that payment's own lines. The figure kept on the reference is the one of the day the draft was written, and another
 * payment may have been approved in between. A debt the payment wrote nothing against (a draft) is left out.
 */
export async function owedWhenPaid(
  connection: DatabaseConnection,
  paymentId: string,
  debtIds: readonly string[],
): Promise<Map<string, number>> {
  const owed = new Map<string, number>();
  if (!debtIds.length) return owed;
  const rows = await connection.query
    .selectFrom('paymentLedgerEntries')
    .select([
      'againstVoucherNo',
      'voucherNo',
      'amountInAccountCurrency',
      'createdAt',
    ])
    .where('againstVoucherNo', 'in', [...debtIds])
    .where('delinked', '=', false)
    .execute<Row>();
  // SQLite hands a moment back as its milliseconds written as text ("1798108373666.0"), Postgres as a date.
  const at = (row: Row): number => {
    const value = row.createdAt as string | number | Date;
    return Number.isFinite(Number(value))
      ? Number(value)
      : new Date(value).getTime();
  };
  for (const id of debtIds) {
    const own = rows.filter((row) => row.againstVoucherNo === id);
    const mine = own.filter((row) => row.voucherNo === paymentId);
    if (!mine.length) continue;
    const then = Math.min(...mine.map(at));
    owed.set(
      id,
      roundTo(
        own
          .filter((row) => row.voucherNo !== paymentId && at(row) <= then)
          .reduce((sum, row) => sum + numberOf(row.amountInAccountCurrency), 0),
        2,
      ),
    );
  }
  return owed;
}
