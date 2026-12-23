import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { reachesParty, type PartyReach } from '../documents/party-reach.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { Row } from './shared.js';

/**
 * What is owed to suppliers, read from the payment ledger (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 6.9
 * and `cong-no.html`): debt on invoices by due date, goods received and not yet invoiced, money paid ahead. Each
 * supplier and currency is a line of its own; every figure also in the company's currency.
 */

export type PayableKind = 'debt' | 'unbilled' | 'prepaid';
export type Bucket = 'overdue' | 'thisWeek' | 'nextWeek' | 'later';

export interface PayableEntry {
  /** Whether the person may open the voucher: a party's debt counts it either way (`party-reach.ts`). */
  readonly listed: boolean;
  readonly supplier: string;
  readonly currency: string;
  readonly kind: PayableKind;
  readonly voucherType: string;
  readonly voucherId: string;
  /** Positive for every kind, in `currency`, and in the company's currency. */
  readonly amount: number;
  readonly base: number;
  /** The part, in the company's currency, the general ledger does not hold yet (goods on their way). */
  readonly outsideLedger: number;
  readonly date: string | null;
  readonly dueDate: string | null;
  readonly bucket: Bucket | null;
  readonly overdueDays: number;
  readonly daysLeft: number | null;
}

/** Which invoices and receipts the person may read: all, or these. */
export interface Visible {
  readonly purchaseInvoice: ReadonlySet<string> | true;
  readonly purchaseReceipt: ReadonlySet<string> | true;
  /** Buying cost vouchers, whose costs still owed are debts of their own. */
  readonly landedCostVoucher: ReadonlySet<string> | true;
}

/** IN lists in parts every dialect takes. */
export const inChunks = <T>(list: readonly T[], size = 500): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, at) =>
    list.slice(at * size, (at + 1) * size),
  );

const DAY = 86_400_000;
const at = (day: string): number => Date.parse(`${day}T00:00:00Z`);
export const daysBetween = (from: string, to: string): number =>
  Math.round((at(to) - at(from)) / DAY);
export const addDays = (day: string, days: number): string =>
  new Date(at(day) + days * DAY).toISOString().slice(0, 10);
/** The Sunday that closes the week of `day`. */
export const weekEndOf = (day: string): string =>
  addDays(day, (7 - new Date(at(day)).getUTCDay()) % 7);

export function bucketOf(due: string, today: string): Bucket {
  if (due < today) return 'overdue';
  const end = weekEndOf(today);
  if (due <= end) return 'thisWeek';
  return due <= addDays(end, 7) ? 'nextWeek' : 'later';
}

/** The open vouchers of suppliers: the ledger of those `payable_open_items` names, in one grouped statement. */
export async function payableEntries(
  connection: DatabaseConnection,
  input: {
    readonly today: string;
    readonly companyCurrency: string;
    readonly supplier?: string | undefined;
    readonly visible: Visible;
    /** Given: whose debts are read, each in full; `visible` and `vouchers` then only say what is listed. */
    readonly reach?: PartyReach;
  },
): Promise<PayableEntry[]> {
  const knex = await connection.client<Knex>();
  const sums = () => [
    knex.raw('SUM(p.amount_in_account_currency) as doc'),
    knex.raw('SUM(p.amount) as base'),
    knex.raw(
      'MAX(CASE WHEN p.voucher_no = p.against_voucher_no THEN p.due_date END) as due',
    ),
    knex.raw('MIN(p.posting_date) as date'),
    knex.raw(
      'MAX(CASE WHEN p.is_provisional THEN 1 ELSE 0 END) as provisional',
    ),
    knex.raw('SUM(CASE WHEN p.outside_gl THEN p.amount ELSE 0 END) as outside'),
  ];
  const ledgerOf = (from: Knex.QueryBuilder) =>
    from
      .whereRaw('p.against_voucher_no = o.against_voucher_no')
      .whereRaw('p.against_voucher_type = o.against_voucher_type')
      .whereRaw('p.party = o.party')
      .whereRaw("COALESCE(p.account_currency, '') = o.account_currency")
      .where('p.delinked', false)
      .where('p.party_type', 'supplier')
      .where('p.account_type', 'payable');
  const open =
    'ABS(SUM(p.amount_in_account_currency)) > 0.004 OR ABS(SUM(p.amount)) > 0.004';
  const keys = [
    'o.party as party',
    'o.account_currency as currency',
    'o.against_voucher_type as type',
    'o.against_voucher_no as id',
  ];
  // PostgreSQL guesses one row for a join on four columns and scans the ledger; a lateral sum reads it by voucher
  // (180 ms against 40 ms at 95,000 ledger rows). SQLite has no LATERAL and reads by voucher anyway.
  const query =
    connection.dialect === 'postgres'
      ? knex('payable_open_items as o')
          .joinRaw('CROSS JOIN LATERAL (?) as s', [
            ledgerOf(
              knex('payment_ledger_entries as p').select(sums()),
            ).havingRaw(open) as unknown as Knex.Value,
          ])
          .select(...keys, 's.*')
      : ledgerOf(
          knex('payable_open_items as o').join(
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
  if (input.supplier) void query.where('o.party', input.supplier);
  const rows = (await query) as Row[];
  const basePlaces = precisionOf(input.companyCurrency);
  const out: PayableEntry[] = [];
  for (const row of rows) {
    const voucherType = String(row.type);
    const voucherId = String(row.id);
    const visible =
      voucherType === 'purchaseInvoice'
        ? input.visible.purchaseInvoice
        : voucherType === 'purchaseReceipt' || voucherType === 'buyingCharge'
          ? input.visible.purchaseReceipt
          : voucherType === 'landedCostVoucher'
            ? input.visible.landedCostVoucher
            : (input.reach?.vouchers ?? true);
    const listed = visible === true || visible.has(voucherId);
    if (input.reach) {
      if (!reachesParty(input.reach, String(row.party))) continue;
    } else if (!listed) continue;
    const currency = text(row.currency) ?? input.companyCurrency;
    const places = precisionOf(currency);
    const doc = roundTo(numberOf(row.doc), places);
    const base = roundTo(numberOf(row.base), basePlaces);
    const sign = (doc || base) < 0 ? -1 : 1;
    const kind: PayableKind =
      numberOf(row.provisional) || voucherType === 'purchaseReceipt'
        ? 'unbilled'
        : sign < 0
          ? 'prepaid'
          : 'debt';
    const date = dateText(row.date);
    const due = kind === 'debt' ? (dateText(row.due) ?? date) : null;
    const left = due ? daysBetween(input.today, due) : null;
    out.push({
      listed,
      supplier: String(row.party),
      currency,
      kind,
      voucherType,
      voucherId,
      amount: kind === 'prepaid' ? -doc : doc,
      base: kind === 'prepaid' ? -base : base,
      outsideLedger: roundTo(numberOf(row.outside), basePlaces),
      date,
      dueDate: due,
      bucket: due ? bucketOf(due, input.today) : null,
      overdueDays: left !== null && left < 0 ? -left : 0,
      daysLeft: left !== null && left >= 0 ? left : null,
    });
  }
  return out;
}

export interface Figures {
  /** Overdue and due up to Sunday together; `overdue` is the part already late. */
  thisWeek: number;
  overdue: number;
  nextWeek: number;
  later: number;
  debt: number;
  unbilled: number;
  prepaid: number;
  /** The part of `prepaid` the supplier owes for goods returned. */
  returned: number;
  outsideLedger: number;
}

export const emptyFigures = (): Figures => ({
  thisWeek: 0,
  overdue: 0,
  nextWeek: 0,
  later: 0,
  debt: 0,
  unbilled: 0,
  prepaid: 0,
  returned: 0,
  outsideLedger: 0,
});

export function addTo(
  figures: Figures,
  entry: PayableEntry,
  value: number,
): void {
  figures.outsideLedger += entry.outsideLedger;
  if (entry.kind === 'unbilled') figures.unbilled += value;
  else if (entry.kind === 'prepaid') {
    figures.prepaid += value;
    if (entry.voucherType === 'purchaseInvoice') figures.returned += value;
  } else {
    figures.debt += value;
    if (entry.bucket === 'overdue') {
      figures.overdue += value;
      figures.thisWeek += value;
    } else if (entry.bucket) figures[entry.bucket] += value;
  }
}

export const roundFigures = (figures: Figures, places: number): Figures =>
  Object.fromEntries(
    Object.entries(figures).map(([key, value]) => [
      key,
      roundTo(value as number, places),
    ]),
  ) as unknown as Figures;

/** The words under "Đến hết tuần này": what is late, else what falls first. */
export type DueNote =
  | { readonly kind: 'overdue'; readonly amount: number; readonly days: number }
  | { readonly kind: 'due'; readonly date: string; readonly daysLeft: number }
  | null;

export function dueNote(entries: readonly PayableEntry[]): DueNote {
  const debts = entries.filter((entry) => entry.kind === 'debt');
  const late = debts.filter((entry) => entry.bucket === 'overdue');
  if (late.length)
    return {
      kind: 'overdue',
      amount: late.reduce((sum, entry) => sum + entry.amount, 0),
      days: Math.max(...late.map((entry) => entry.overdueDays)),
    };
  const soon = debts
    .filter((entry) => entry.bucket === 'thisWeek')
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];
  return soon?.dueDate
    ? { kind: 'due', date: soon.dueDate, daysLeft: soon.daysLeft ?? 0 }
    : null;
}

export interface VoucherLabel {
  readonly number: string | null;
  readonly billNo: string | null;
  readonly billDate: string | null;
  readonly postingDate: string | null;
  /** The goods of a receipt, or the orders a payment ahead is for. */
  readonly detail: string | null;
}

const TABLES: Readonly<Record<string, string>> = {
  purchaseInvoice: 'purchaseInvoices',
  purchaseReceipt: 'purchaseReceipts',
  paymentEntry: 'paymentEntries',
  journalEntry: 'journalEntries',
  // Charges still owed: typed on a receipt, or on a buying cost voucher.
  buyingCharge: 'purchaseReceipts',
  landedCostVoucher: 'landedCostVouchers',
};

/** The numbers and words of the vouchers on one page, a fixed number of statements. */
export async function voucherLabels(
  connection: DatabaseConnection,
  entries: readonly PayableEntry[],
): Promise<Map<string, VoucherLabel>> {
  const out = new Map<string, VoucherLabel>();
  const byType = new Map<string, string[]>();
  for (const entry of entries) {
    const list = byType.get(entry.voucherType) ?? [];
    list.push(entry.voucherId);
    byType.set(entry.voucherType, list);
  }
  for (const [type, ids] of byType) {
    const collection = TABLES[type];
    if (!collection) continue;
    for (const part of inChunks(ids)) {
      const rows = await connection.query
        .selectFrom(collection)
        .selectAll()
        .where('id', 'in', part)
        .execute<Row>();
      for (const row of rows)
        out.set(String(row.id), {
          number: text(row.number),
          billNo: text(row.billNo),
          billDate: dateText(row.billDate),
          postingDate: dateText(row.postingDate),
          detail: null,
        });
    }
  }
  const knex = await connection.client<Knex>();
  const detail = (id: string, words: string[]) => {
    const own = out.get(id);
    if (own && words.length)
      out.set(id, { ...own, detail: [...new Set(words)].join(', ') });
  };
  for (const part of inChunks(byType.get('purchaseReceipt') ?? [])) {
    const rows: Row[] = await knex('purchase_receipt_items as l')
      .join('items as i', 'i.id', 'l.item_code')
      .whereIn('l.document_id', part)
      .orderBy('l.sort')
      .select('l.document_id as id', 'i.name as name');
    const names = new Map<string, string[]>();
    for (const row of rows)
      names.set(String(row.id), [
        ...(names.get(String(row.id)) ?? []),
        String(row.name),
      ]);
    for (const [id, words] of names) detail(id, words);
  }
  for (const part of inChunks(byType.get('paymentEntry') ?? [])) {
    const rows: Row[] = await knex('payment_entry_references as r')
      .join('purchase_orders as o', 'o.id', 'r.reference_name')
      .whereIn('r.document_id', part)
      .where('r.reference_doctype', 'purchaseOrder')
      .select('r.document_id as id', 'o.number as number');
    const names = new Map<string, string[]>();
    for (const row of rows)
      names.set(String(row.id), [
        ...(names.get(String(row.id)) ?? []),
        String(row.number),
      ]);
    for (const [id, words] of names) detail(id, words);
  }
  return out;
}

export async function supplierNames(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const part of inChunks([...new Set(ids)])) {
    const rows = await connection.query
      .selectFrom('suppliers')
      .select(['id', 'name'])
      .where('id', 'in', part)
      .execute<Row>();
    for (const row of rows) out.set(String(row.id), String(row.name));
  }
  return out;
}

/** One row for each supplier and currency, the most urgent first: what the screen and the export show. */
export function supplierLines(
  entries: readonly PayableEntry[],
  names: ReadonlyMap<string, string>,
  places: number,
) {
  const groups = new Map<string, PayableEntry[]>();
  for (const entry of entries) {
    const key = `${entry.supplier}|${entry.currency}`;
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }
  const rows = [...groups.values()].map((list) => {
    const own = emptyFigures();
    const base = emptyFigures();
    for (const entry of list) {
      addTo(own, entry, entry.amount);
      addTo(base, entry, entry.base);
    }
    const code = list[0].currency;
    return {
      supplier: list[0].supplier,
      name: names.get(list[0].supplier) ?? list[0].supplier,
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
