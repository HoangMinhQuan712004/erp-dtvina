import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { reachesParty, type PartyReach } from '../documents/party-reach.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import {
  addDays,
  daysBetween,
  inChunks,
  weekEndOf,
} from '../purchasing/payables.js';
import type { Row } from './shared.js';

/**
 * What customers owe, read from the payment ledger (docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md 1 and `cong-no.html`):
 * the invoices that still owe by due date, the returns not yet paid back (below zero) and the money received ahead. The same ledger
 * is written with Kế toán off, so the figures are the same either way. Each customer and currency is a line of its own; every figure
 * is also in the company's currency, taken at the rate the debt was last revalued at (docs/design/ngoai-te.md, decision 2).
 */

export type ReceivableKind = 'debt' | 'return' | 'advance';

/** The week of a due date, or how late it is. `w1` is the rest of this week (to Sunday). */
export type ReceivableBucket =
  | 'notDue'
  | 'w1'
  | 'w2'
  | 'w3'
  | 'overdue1_30'
  | 'overdue31_60'
  | 'overdue61_90'
  | 'overdue90+';

export const RECEIVABLE_BUCKETS: readonly ReceivableBucket[] = [
  'overdue90+',
  'overdue61_90',
  'overdue31_60',
  'overdue1_30',
  'w1',
  'w2',
  'w3',
  'notDue',
];

export const isOverdueBucket = (bucket: ReceivableBucket | null): boolean =>
  bucket !== null && bucket.startsWith('overdue');

export function receivableBucket(due: string, today: string): ReceivableBucket {
  if (due < today) {
    const late = daysBetween(due, today);
    if (late <= 30) return 'overdue1_30';
    if (late <= 60) return 'overdue31_60';
    if (late <= 90) return 'overdue61_90';
    return 'overdue90+';
  }
  const end = weekEndOf(today);
  if (due <= end) return 'w1';
  if (due <= addDays(end, 7)) return 'w2';
  return due <= addDays(end, 14) ? 'w3' : 'notDue';
}

export interface ReceivableEntry {
  /** Whether the person may open the voucher: a party's debt counts it either way (`party-reach.ts`). */
  readonly listed: boolean;
  readonly customer: string;
  readonly currency: string;
  readonly kind: ReceivableKind;
  readonly voucherType: string;
  readonly voucherId: string;
  /** Owed: positive for a debt, below zero for a return not paid back and for money received ahead. In `currency`. */
  readonly outstanding: number;
  /** The same, in the company's currency, at the book rate of the debt (revaluations included). */
  readonly outstandingBase: number;
  readonly date: string | null;
  readonly dueDate: string | null;
  readonly bucket: ReceivableBucket | null;
  readonly daysOverdue: number;
  readonly daysLeft: number | null;
}

/** The invoices the person may read: all, or these. */
export type VisibleInvoices = ReadonlySet<string> | true;

export interface EntryInput {
  readonly today: string;
  readonly companyCurrency: string;
  readonly customer?: string | undefined;
  readonly visible: VisibleInvoices;
  /** Given: whose debts are read, each in full; `visible` and `vouchers` then only say what is listed. */
  readonly reach?: PartyReach;
}

/** The open vouchers of customers: the ledger of those `receivable_open_items` names, in one grouped statement. */
export async function receivableEntries(
  connection: DatabaseConnection,
  input: EntryInput,
): Promise<ReceivableEntry[]> {
  const knex = await connection.client<Knex>();
  const sums = () => [
    knex.raw('SUM(p.amount_in_account_currency) as doc'),
    knex.raw('SUM(p.amount) as base'),
    knex.raw(
      'MAX(CASE WHEN p.voucher_no = p.against_voucher_no THEN p.due_date END) as due',
    ),
    knex.raw('MIN(p.posting_date) as date'),
  ];
  const ledgerOf = (from: Knex.QueryBuilder) =>
    from
      .whereRaw('p.against_voucher_no = o.against_voucher_no')
      .whereRaw('p.against_voucher_type = o.against_voucher_type')
      .whereRaw('p.party = o.party')
      .whereRaw("COALESCE(p.account_currency, '') = o.account_currency")
      .where('p.delinked', false)
      .where('p.party_type', 'customer')
      .where('p.account_type', 'receivable');
  const open =
    'ABS(SUM(p.amount_in_account_currency)) > 0.004 OR ABS(SUM(p.amount)) > 0.004';
  const keys = [
    'o.party as party',
    'o.account_currency as currency',
    'o.against_voucher_type as type',
    'o.against_voucher_no as id',
  ];
  // Read by voucher: a lateral sum on PostgreSQL (see `payableEntries`), a grouped join on SQLite that has no LATERAL.
  const query =
    connection.dialect === 'postgres'
      ? knex('receivable_open_items as o')
          .joinRaw('CROSS JOIN LATERAL (?) as s', [
            ledgerOf(
              knex('payment_ledger_entries as p').select(sums()),
            ).havingRaw(open) as unknown as Knex.Value,
          ])
          .select(...keys, 's.*')
      : ledgerOf(
          knex('receivable_open_items as o').join(
            'payment_ledger_entries as p',
            (join) => {
              join.on('p.against_voucher_no', 'o.against_voucher_no');
            },
          ),
        )
          .groupBy(
            'o.party',
            'o.account_currency',
            'o.against_voucher_type',
            'o.against_voucher_no',
          )
          .havingRaw(open)
          .select(...keys)
          .select(sums());
  void query.where('o.is_open', true);
  if (input.customer) void query.where('o.party', input.customer);
  const rows = (await query) as Row[];
  const basePlaces = precisionOf(input.companyCurrency);
  const out: ReceivableEntry[] = [];
  for (const row of rows) {
    const voucherType = String(row.type);
    const voucherId = String(row.id);
    const visible =
      voucherType === 'salesInvoice'
        ? input.visible
        : (input.reach?.vouchers ?? true);
    const listed = visible === true || visible.has(voucherId);
    if (input.reach) {
      if (!reachesParty(input.reach, String(row.party))) continue;
    } else if (!listed) continue;
    const currency = text(row.currency) ?? input.companyCurrency;
    const doc = roundTo(numberOf(row.doc), precisionOf(currency));
    const base = roundTo(numberOf(row.base), basePlaces);
    const owed = (doc || base) > 0;
    const kind: ReceivableKind = owed
      ? 'debt'
      : voucherType === 'salesInvoice'
        ? 'return'
        : 'advance';
    const date = dateText(row.date);
    const due = kind === 'debt' ? (dateText(row.due) ?? date) : null;
    const left = due ? daysBetween(input.today, due) : null;
    out.push({
      listed,
      customer: String(row.party),
      currency,
      kind,
      voucherType,
      voucherId,
      outstanding: doc,
      outstandingBase: base,
      date,
      dueDate: due,
      bucket: due ? receivableBucket(due, input.today) : null,
      daysOverdue: left !== null && left < 0 ? -left : 0,
      daysLeft: left !== null && left >= 0 ? left : null,
    });
  }
  return out;
}

/** What the screens and the export say about an invoice or a payment beside its amount. */
export interface ReceivableLabel {
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly postingDate: string | null;
  readonly grandTotal: number;
  readonly salesOrder: string | null;
  readonly salesOrderNumber: string | null;
  readonly deliveryNote: string | null;
  readonly deliveryNoteNumber: string | null;
  readonly isReturn: boolean;
  readonly customerGroup: string | null;
  readonly territory: string | null;
}

const TABLES: Readonly<Record<string, string>> = {
  salesInvoice: 'salesInvoices',
  paymentEntry: 'paymentEntries',
  journalEntry: 'journalEntries',
};

/** The numbers and words of the vouchers on one page, a fixed number of statements. */
export async function receivableLabels(
  connection: DatabaseConnection,
  entries: readonly ReceivableEntry[],
): Promise<Map<string, ReceivableLabel>> {
  const out = new Map<string, ReceivableLabel>();
  const byType = new Map<string, string[]>();
  for (const entry of entries) {
    const list = byType.get(entry.voucherType) ?? [];
    list.push(entry.voucherId);
    byType.set(entry.voucherType, list);
  }
  const orders = new Set<string>();
  const notes = new Set<string>();
  for (const [type, ids] of byType) {
    const collection = TABLES[type];
    if (!collection) continue;
    for (const part of inChunks(ids)) {
      const rows = await connection.query
        .selectFrom(collection)
        .selectAll()
        .where('id', 'in', part)
        .execute<Row>();
      for (const row of rows) {
        const order = type === 'salesInvoice' ? text(row.salesOrder) : null;
        const note = type === 'salesInvoice' ? text(row.deliveryNote) : null;
        if (order) orders.add(order);
        if (note) notes.add(note);
        out.set(String(row.id), {
          number: text(row.number),
          einvoiceNumber: text(row.einvoiceNumber),
          postingDate: dateText(row.postingDate),
          grandTotal: numberOf(row.roundedTotal) || numberOf(row.grandTotal),
          salesOrder: order,
          salesOrderNumber: null,
          deliveryNote: note,
          deliveryNoteNumber: null,
          isReturn: flag(row.isReturn),
          customerGroup: text(row.customerGroup),
          territory: text(row.territory),
        });
      }
    }
  }
  const numbers = async (table: string, ids: ReadonlySet<string>) => {
    const found = new Map<string, string | null>();
    for (const part of inChunks([...ids])) {
      const rows = await connection.query
        .selectFrom(table)
        .select(['id', 'number'])
        .where('id', 'in', part)
        .execute<Row>();
      for (const row of rows) found.set(String(row.id), text(row.number));
    }
    return found;
  };
  const orderNumbers = await numbers('salesOrders', orders);
  const noteNumbers = await numbers('deliveryNotes', notes);
  for (const [id, label] of out)
    out.set(id, {
      ...label,
      salesOrderNumber: label.salesOrder
        ? (orderNumbers.get(label.salesOrder) ?? null)
        : null,
      deliveryNoteNumber: label.deliveryNote
        ? (noteNumbers.get(label.deliveryNote) ?? null)
        : null,
    });
  return out;
}

export async function customerNames(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<
  Map<string, { name: string; group: string | null; territory: string | null }>
> {
  const out = new Map<
    string,
    { name: string; group: string | null; territory: string | null }
  >();
  for (const part of inChunks([...new Set(ids)])) {
    const rows = await connection.query
      .selectFrom('customers')
      .select(['id', 'name', 'customerGroup', 'territory'])
      .where('id', 'in', part)
      .execute<Row>();
    for (const row of rows)
      out.set(String(row.id), {
        name: String(row.name),
        group: text(row.customerGroup),
        territory: text(row.territory),
      });
  }
  return out;
}

export interface ReceivableFigures {
  /** Overdue and due up to Sunday together; `overdue` is the part already late. */
  thisWeek: number;
  overdue: number;
  nextWeek: number;
  /** The week after next and later. */
  later: number;
  /** What the invoices owe, in all. */
  debt: number;
  /** Returns not paid back, below zero. */
  returns: number;
  /** Money received ahead, below zero. */
  advances: number;
  /** `debt + returns + advances`: what the customer owes at all. */
  total: number;
}

export const emptyFigures = (): ReceivableFigures => ({
  thisWeek: 0,
  overdue: 0,
  nextWeek: 0,
  later: 0,
  debt: 0,
  returns: 0,
  advances: 0,
  total: 0,
});

export function addTo(
  figures: ReceivableFigures,
  entry: ReceivableEntry,
  value: number,
): void {
  figures.total += value;
  if (entry.kind === 'advance') figures.advances += value;
  else if (entry.kind === 'return') figures.returns += value;
  else {
    figures.debt += value;
    if (isOverdueBucket(entry.bucket)) {
      figures.overdue += value;
      figures.thisWeek += value;
    } else if (entry.bucket === 'w1') figures.thisWeek += value;
    else if (entry.bucket === 'w2') figures.nextWeek += value;
    else figures.later += value;
  }
}

export const roundFigures = (
  figures: ReceivableFigures,
  places: number,
): ReceivableFigures =>
  Object.fromEntries(
    Object.entries(figures).map(([key, value]) => [
      key,
      roundTo(value as number, places),
    ]),
  ) as unknown as ReceivableFigures;

/** The words under "Đến hết tuần này": what is late, else what falls first. */
export type DueNote =
  | {
      readonly kind: 'overdue';
      readonly amount: number;
      readonly days: number;
      readonly invoices: number;
    }
  | { readonly kind: 'due'; readonly date: string; readonly daysLeft: number }
  | null;

export function dueNote(entries: readonly ReceivableEntry[]): DueNote {
  const debts = entries.filter((entry) => entry.kind === 'debt');
  const late = debts.filter((entry) => isOverdueBucket(entry.bucket));
  if (late.length)
    return {
      kind: 'overdue',
      amount: late.reduce((sum, entry) => sum + entry.outstandingBase, 0),
      days: Math.max(...late.map((entry) => entry.daysOverdue)),
      invoices: late.length,
    };
  const soon = debts
    .filter((entry) => entry.bucket === 'w1')
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];
  return soon?.dueDate
    ? { kind: 'due', date: soon.dueDate, daysLeft: soon.daysLeft ?? 0 }
    : null;
}

export interface CustomerLine {
  readonly customer: string;
  readonly name: string;
  readonly currency: string;
  /** In the debt's own currency and in the company's. */
  readonly own: ReceivableFigures;
  readonly base: ReceivableFigures;
  readonly invoices: number;
  readonly note: DueNote;
  readonly hasDue: boolean;
}

/** One row for each customer and currency, the most urgent first: what the screen and the export show. */
export function customerLines(
  entries: readonly ReceivableEntry[],
  names: ReadonlyMap<string, { name: string }>,
  places: number,
): CustomerLine[] {
  const groups = new Map<string, ReceivableEntry[]>();
  for (const entry of entries) {
    const key = `${entry.customer}|${entry.currency}`;
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }
  const rows = [...groups.values()].map((list) => {
    const own = emptyFigures();
    const base = emptyFigures();
    for (const entry of list) {
      addTo(own, entry, entry.outstanding);
      addTo(base, entry, entry.outstandingBase);
    }
    const code = list[0].currency;
    return {
      customer: list[0].customer,
      name: names.get(list[0].customer)?.name ?? list[0].customer,
      currency: code,
      own: roundFigures(own, precisionOf(code)),
      base: roundFigures(base, places),
      invoices: list.filter((entry) => entry.kind === 'debt').length,
      note: dueNote(list),
      hasDue: base.thisWeek > 0,
    };
  });
  return rows.sort(
    (a, b) =>
      b.base.overdue - a.base.overdue ||
      b.base.thisWeek - a.base.thisWeek ||
      b.base.debt - a.base.debt ||
      a.name.localeCompare(b.name, 'vi'),
  );
}

/** The cursor of the page that starts after `offset` rows. */
export const cursorAt = (offset: number): string =>
  Buffer.from(`o${offset}`).toString('base64url');

/**
 * The page after `cursor` of rows kept in a fixed order. The cursor is opaque to the client: it says how far the last page went, so
 * a row that is paid between two pages only moves the rest up, and a bad cursor answers `null` (the caller refuses it).
 */
export function pageAfter<T>(
  rows: readonly T[],
  cursor: string | undefined,
  limit: number,
): { rows: T[]; next: string | null } | null {
  let from = 0;
  if (cursor) {
    const match = /^o(\d{1,9})$/u.exec(
      Buffer.from(cursor, 'base64url').toString(),
    );
    if (!match) return null;
    from = Number(match[1]);
  }
  const end = from + limit;
  return {
    rows: rows.slice(from, end),
    next: end < rows.length ? cursorAt(end) : null,
  };
}
