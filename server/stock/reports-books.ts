/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-base-to-string --
   Raw knex rows, narrowed where they are read (as in `panels.ts`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { GL_TABLE } from '../accounting/ledger-sql.js';
import { readStockContext, type StockContext } from './context.js';
import {
  BINS,
  LEDGER,
  accountMap,
  balancesAt,
  dateOf,
  isReceipt,
  moneyOf,
  namesOf,
  restrict,
  shiftDay,
  text,
  warehouseTree,
  type AccountMap,
  type Reach,
  type Row,
  type StockAccount,
} from './reports-shared.js';

/**
 * The books of stock the circulars name and the check against the general ledger (K3; `.agents/rules/stock.md`, "K3"):
 * Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá (TT99 S10-DN, TT133 S06-DNN), Bảng tổng hợp chi tiết (S11-DN, S07-DNN) and ERPNext's
 * `stock_and_account_value_comparison`. A company that counts stock by period (`periodic`) shows no value of an issue before the period
 * is closed (k1-phuong-phap.md 4.8): the row says so instead.
 */

export const BOOK_ROW_CAP = 5000;

// --------------------------------------------------------------------------------------------- Sổ chi tiết (S10 / S06)

export interface BookQuery {
  readonly item: string;
  readonly warehouse: string;
  readonly from: string;
  readonly to: string;
  readonly reach: Reach;
}

export interface BookLine {
  readonly kind: 'voucher' | 'monthTotal';
  readonly voucherType: string | null;
  readonly voucherNo: string | null;
  readonly number: string | null;
  readonly date: string | null;
  readonly description: string | null;
  /** The accounts the voucher posted against the stock account, as the circular's column D. */
  readonly counterAccounts: string;
  readonly rate: number | null;
  readonly inQty: number;
  readonly inValue: number;
  readonly outQty: number;
  /** `null` when the value is not known yet (a period company before the close). */
  readonly outValue: number | null;
  readonly qtyAfter: number | null;
  readonly valueAfter: number | null;
  readonly month: string | null;
  readonly pending: boolean;
}

export interface Book {
  readonly framework: string;
  readonly perpetual: boolean;
  readonly from: string;
  readonly to: string;
  readonly item: {
    readonly id: string;
    readonly code: string | null;
    readonly name: string | null;
    readonly uomName: string | null;
  };
  readonly warehouse: { readonly id: string; readonly name: string | null };
  readonly account: StockAccount | null;
  readonly opening: { readonly qty: number; readonly value: number };
  readonly lines: readonly BookLine[];
  readonly totals: {
    readonly inQty: number;
    readonly inValue: number;
    readonly outQty: number;
    readonly outValue: number | null;
    readonly closingQty: number;
    readonly closingValue: number | null;
  };
  readonly truncated: boolean;
}

const VOUCHER_WORDS: Readonly<Record<string, string>> = {
  salesInvoice: 'Hóa đơn bán hàng',
  purchaseInvoice: 'Hóa đơn mua hàng',
  stockReconciliation: 'Kiểm kê',
  stockEntry: 'Phiếu kho',
};
const ENTRY_WORDS: Readonly<Record<string, string>> = {
  materialReceipt: 'Phiếu nhập kho',
  materialIssue: 'Phiếu xuất kho',
  materialTransfer: 'Phiếu chuyển kho',
};
const COUNT_WORDS: Readonly<Record<string, string>> = {
  openingStock: 'Tồn đầu kỳ',
  stockReconciliation: 'Kiểm kê',
};

async function describe(
  knex: Knex,
  rows: readonly Row[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = (type: string): string[] => [
    ...new Set(
      rows
        .filter((row) => row.voucher_type === type)
        .map((row) => String(row.voucher_no)),
    ),
  ];
  const entries = ids('stockEntry');
  if (entries.length)
    for (const row of await knex<Row>('stock_entries')
      .whereIn('id', entries)
      .select('id', 'purpose', 'remarks'))
      out.set(
        `stockEntry\u0000${String(row.id)}`,
        text(row.remarks) ??
          ENTRY_WORDS[String(row.purpose)] ??
          VOUCHER_WORDS.stockEntry,
      );
  const counts = ids('stockReconciliation');
  if (counts.length)
    for (const row of await knex<Row>('stock_reconciliations')
      .whereIn('id', counts)
      .select('id', 'purpose', 'remarks'))
      out.set(
        `stockReconciliation\u0000${String(row.id)}`,
        text(row.remarks) ??
          COUNT_WORDS[String(row.purpose)] ??
          VOUCHER_WORDS.stockReconciliation,
      );
  return out;
}

/** The accounts each voucher posted opposite the stock account(s), by `type\0no`. */
async function counterAccounts(
  knex: Knex,
  rows: readonly Row[],
  stockAccounts: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const keys = [
    ...new Set(
      rows.map(
        (row) => `${String(row.voucher_type)}\u0000${String(row.voucher_no)}`,
      ),
    ),
  ];
  if (!keys.length) return out;
  const numbers = new Map<string, string>(
    (await knex<Row>('accounts').select('id', 'account_number')).map((row) => [
      String(row.id),
      String(row.account_number ?? ''),
    ]),
  );
  for (let at = 0; at < keys.length; at += 200) {
    const chunk = keys.slice(at, at + 200);
    const found: Row[] = await knex(GL_TABLE)
      .where('is_cancelled', false)
      .whereIn(
        'voucher_no',
        chunk.map((key) => key.split('\u0000')[1]),
      )
      .select('voucher_type', 'voucher_no', 'account');
    const sets = new Map<string, Set<string>>();
    for (const row of found) {
      const key = `${String(row.voucher_type)}\u0000${String(row.voucher_no)}`;
      if (stockAccounts.has(String(row.account))) continue;
      const number = numbers.get(String(row.account));
      if (!number) continue;
      sets.set(key, (sets.get(key) ?? new Set()).add(number));
    }
    for (const [key, set] of sets) out.set(key, [...set].sort().join(', '));
  }
  return out;
}

export async function bookDetail(
  connection: DatabaseConnection,
  query: BookQuery,
): Promise<Book> {
  const knex = await connection.client<Knex>();
  const context = await readStockContext(connection);
  const accounts = await accountMap(knex, context);
  const account = accounts.of(query.item, query.warehouse);
  const names = await namesOf(knex, [query.item], [query.warehouse]);
  const item = names.items.get(query.item);
  const base = (): Knex.QueryBuilder =>
    restrict(knex<Row>(LEDGER), query.reach).where({
      item_code: query.item,
      warehouse: query.warehouse,
      is_cancelled: false,
    });
  const before = await base()
    .where('posting_date', '<', query.from)
    .orderBy('posting_datetime', 'desc')
    .orderBy('seq', 'desc')
    .first('qty_after_transaction', 'stock_value');
  const rows: Row[] = await base()
    .whereBetween('posting_date', [query.from, query.to])
    .orderBy('posting_datetime')
    .orderBy('seq')
    .limit(BOOK_ROW_CAP + 1);
  const truncated = rows.length > BOOK_ROW_CAP;
  const used = truncated ? rows.slice(0, BOOK_ROW_CAP) : rows;
  const words = await describe(knex, used);
  const counters = context.company.perpetual
    ? await counterAccounts(knex, used, new Set(account ? [account.id] : []))
    : new Map<string, string>();
  const opening = {
    qty: moneyOf(before?.qty_after_transaction),
    value: moneyOf(before?.stock_value),
  };
  const lines: BookLine[] = [];
  const totals = { inQty: 0, inValue: 0, outQty: 0, outValue: 0 };
  let month = {
    key: '',
    inQty: 0,
    inValue: 0,
    outQty: 0,
    outValue: 0,
    waits: false,
  };
  let unknown = false;
  let last = { qty: opening.qty, value: opening.value as number | null };
  const flush = (): void => {
    if (!month.key) return;
    lines.push({
      kind: 'monthTotal',
      voucherType: null,
      voucherNo: null,
      number: null,
      date: null,
      description: null,
      counterAccounts: '',
      rate: null,
      inQty: moneyOf(month.inQty),
      inValue: moneyOf(month.inValue),
      outQty: moneyOf(month.outQty),
      outValue: month.waits ? null : moneyOf(month.outValue),
      qtyAfter: null,
      valueAfter: null,
      month: month.key,
      pending: month.waits,
    });
  };
  for (const row of used) {
    const qty = moneyOf(row.actual_qty);
    const value = moneyOf(row.stock_value_difference);
    const key = (dateOf(row.posting_date) ?? '').slice(0, 7);
    if (key !== month.key) {
      flush();
      month = {
        key,
        inQty: 0,
        inValue: 0,
        outQty: 0,
        outValue: 0,
        waits: false,
      };
    }
    const receipt = isReceipt(qty, value);
    const provisional =
      row.is_provisional_rate === true || row.is_provisional_rate === 1;
    // A period company's issue has no value until the close (4.8): the quantity is the book's, the money waits.
    const pending = !context.company.perpetual && !receipt && provisional;
    if (pending) {
      unknown = true;
      month.waits = true;
    }
    const inQty = receipt ? Math.max(qty, 0) : 0;
    const inValue = receipt ? value : 0;
    const outQty = receipt ? 0 : Math.max(-qty, 0);
    const outValue = receipt ? 0 : -value;
    totals.inQty += inQty;
    totals.inValue += inValue;
    totals.outQty += outQty;
    month.inQty += inQty;
    month.inValue += inValue;
    month.outQty += outQty;
    if (!pending) {
      totals.outValue += outValue;
      month.outValue += outValue;
    }
    last = {
      qty: moneyOf(row.qty_after_transaction),
      value: unknown ? null : moneyOf(row.stock_value),
    };
    const typeKey = String(row.voucher_type);
    const refKey = `${typeKey}\u0000${String(row.voucher_no)}`;
    lines.push({
      kind: 'voucher',
      voucherType: typeKey,
      voucherNo: String(row.voucher_no),
      number: text(row.voucher_number),
      date: dateOf(row.posting_date),
      description: words.get(refKey) ?? VOUCHER_WORDS[typeKey] ?? typeKey,
      counterAccounts: counters.get(refKey) ?? '',
      rate: qty ? moneyOf(Math.abs(value / qty)) : moneyOf(row.valuation_rate),
      inQty,
      inValue: moneyOf(inValue),
      outQty,
      outValue: pending ? null : moneyOf(outValue),
      qtyAfter: last.qty,
      valueAfter: pending ? null : last.value,
      month: key,
      pending,
    });
  }
  flush();
  return {
    framework: context.company.framework,
    perpetual: context.company.perpetual,
    from: query.from,
    to: query.to,
    item: {
      id: query.item,
      code: item?.code ?? null,
      name: item?.name ?? null,
      uomName: item?.uomName ?? null,
    },
    warehouse: {
      id: query.warehouse,
      name: names.warehouses.get(query.warehouse) ?? null,
    },
    account,
    opening,
    lines,
    totals: {
      inQty: moneyOf(totals.inQty),
      inValue: moneyOf(totals.inValue),
      outQty: moneyOf(totals.outQty),
      outValue: unknown ? null : moneyOf(totals.outValue),
      closingQty: last.qty,
      closingValue: last.value,
    },
    truncated,
  };
}

// ------------------------------------------------------------------------------------ Bảng tổng hợp chi tiết (S11 / S07)

export interface SummaryQuery {
  readonly account?: string | undefined;
  /** Every item whatever account holds it, with no account named and no ledger beside: Kế toán is off. */
  readonly everyAccount?: boolean | undefined;
  readonly warehouse?: string | undefined;
  readonly from: string;
  readonly to: string;
  readonly reach: Reach;
}

export interface SummaryRow {
  readonly itemCode: string;
  readonly number: string | null;
  readonly name: string | null;
  readonly opening: number;
  readonly inValue: number;
  readonly outValue: number;
  readonly closing: number;
}

export interface GlCheck {
  /** The general ledger's figures for the account over the same days (the circular's "đối chiếu với Sổ Cái"). */
  readonly opening: number;
  readonly debit: number;
  readonly credit: number;
  readonly closing: number;
  readonly differences: {
    readonly opening: number;
    readonly debit: number;
    readonly credit: number;
    readonly closing: number;
  };
}

export interface Summary {
  readonly framework: string;
  readonly perpetual: boolean;
  readonly from: string;
  readonly to: string;
  readonly account: StockAccount | null;
  readonly accounts: readonly StockAccount[];
  readonly rows: readonly SummaryRow[];
  readonly totals: {
    readonly opening: number;
    readonly inValue: number;
    readonly outValue: number;
    readonly closing: number;
  };
  readonly check: GlCheck | null;
  readonly truncated: boolean;
}

async function glFigures(
  knex: Knex,
  account: string,
  from: string,
  to: string,
): Promise<{
  opening: number;
  debit: number;
  credit: number;
  closing: number;
}> {
  const read = async (
    where: (query: Knex.QueryBuilder) => void,
  ): Promise<{ debit: number; credit: number }> => {
    const query = knex(GL_TABLE)
      .where({ account, is_cancelled: false })
      .select(
        knex.raw('coalesce(sum(debit), 0) as debit'),
        knex.raw('coalesce(sum(credit), 0) as credit'),
      );
    where(query);
    const row = await query.first();
    return { debit: moneyOf(row.debit), credit: moneyOf(row.credit) };
  };
  const before = await read(
    (query) => void query.where('posting_date', '<', from),
  );
  const within = await read(
    (query) => void query.whereBetween('posting_date', [from, to]),
  );
  const opening = moneyOf(before.debit - before.credit);
  return {
    opening,
    debit: within.debit,
    credit: within.credit,
    closing: moneyOf(opening + within.debit - within.credit),
  };
}

export async function bookSummary(
  connection: DatabaseConnection,
  query: SummaryQuery,
): Promise<Summary> {
  const knex = await connection.client<Knex>();
  const context = await readStockContext(connection);
  const accounts = await accountMap(knex, context);
  const all = accounts.all();
  const chosen = query.everyAccount
    ? null
    : (all.find((candidate) => candidate.id === query.account) ??
      all[0] ??
      null);
  const warehouses = query.warehouse
    ? await warehouseTree(knex, query.warehouse)
    : undefined;
  const inAccount = (item: string, warehouse: string): boolean =>
    query.everyAccount === true ||
    (accounts.of(item, warehouse)?.id ?? null) === (chosen?.id ?? null);
  const opening = await balancesAt(knex, shiftDay(query.from, -1), {
    reach: query.reach,
    warehouses,
  });
  const sums: Row[] = await restrict(knex<Row>(LEDGER), query.reach)
    .where('is_cancelled', false)
    .whereBetween('posting_date', [query.from, query.to])
    .modify((builder) => {
      if (warehouses) builder.whereIn('warehouse', warehouses);
    })
    .groupBy('item_code', 'warehouse')
    .select(
      'item_code',
      'warehouse',
      knex.raw(
        'coalesce(sum(case when actual_qty > 0 or (actual_qty = 0 and stock_value_difference > 0) then stock_value_difference else 0 end), 0) as in_value',
      ),
      knex.raw(
        'coalesce(sum(case when actual_qty > 0 or (actual_qty = 0 and stock_value_difference > 0) then 0 else -stock_value_difference end), 0) as out_value',
      ),
    );
  const byItem = new Map<
    string,
    { opening: number; inValue: number; outValue: number }
  >();
  const slot = (item: string) => {
    const found = byItem.get(item) ?? { opening: 0, inValue: 0, outValue: 0 };
    byItem.set(item, found);
    return found;
  };
  for (const pair of opening)
    if (inAccount(pair.itemCode, pair.warehouse))
      slot(pair.itemCode).opening += pair.value;
  for (const row of sums)
    if (inAccount(String(row.item_code), String(row.warehouse))) {
      const entry = slot(String(row.item_code));
      entry.inValue += moneyOf(row.in_value);
      entry.outValue += moneyOf(row.out_value);
    }
  const names = await namesOf(knex, [...byItem.keys()], []);
  const rows = [...byItem.entries()]
    .map(([code, entry]): SummaryRow => {
      const item = names.items.get(code);
      return {
        itemCode: code,
        number: item?.code ?? null,
        name: item?.name ?? null,
        opening: moneyOf(entry.opening),
        inValue: moneyOf(entry.inValue),
        outValue: moneyOf(entry.outValue),
        closing: moneyOf(entry.opening + entry.inValue - entry.outValue),
      };
    })
    .filter(
      (row) =>
        row.opening !== 0 ||
        row.inValue !== 0 ||
        row.outValue !== 0 ||
        row.closing !== 0,
    )
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'vi'));
  const truncated = rows.length > BOOK_ROW_CAP;
  const kept = truncated ? rows.slice(0, BOOK_ROW_CAP) : rows;
  const sum = (field: keyof Omit<SummaryRow, 'itemCode' | 'number' | 'name'>) =>
    moneyOf(rows.reduce((total, row) => total + row[field], 0));
  const totals = {
    opening: sum('opening'),
    inValue: sum('inValue'),
    outValue: sum('outValue'),
    closing: sum('closing'),
  };
  let check: GlCheck | null = null;
  if (chosen && !query.warehouse) {
    const gl = await glFigures(knex, chosen.id, query.from, query.to);
    check = {
      ...gl,
      differences: {
        opening: moneyOf(totals.opening - gl.opening),
        debit: moneyOf(totals.inValue - gl.debit),
        credit: moneyOf(totals.outValue - gl.credit),
        closing: moneyOf(totals.closing - gl.closing),
      },
    };
  }
  return {
    framework: context.company.framework,
    perpetual: context.company.perpetual,
    from: query.from,
    to: query.to,
    account: chosen,
    accounts: query.everyAccount ? [] : all,
    rows: kept,
    totals,
    check,
    truncated,
  };
}

// ------------------------------------------------------------------------------- Giá trị kho so với sổ cái (ERPNext)

export interface ComparisonQuery {
  readonly account?: string | undefined;
  readonly from?: string | undefined;
  readonly asOf: string;
  readonly offset: number;
  readonly limit: number;
  readonly maxPage?: number | undefined;
  readonly reach: Reach;
}

export interface ComparisonRow {
  readonly kind: 'stock' | 'ledger';
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly number: string | null;
  readonly date: string | null;
  readonly stockValue: number;
  readonly accountValue: number;
  readonly difference: number;
}

export interface AccountDifference {
  readonly account: StockAccount;
  readonly stockValue: number;
  readonly glBalance: number;
  readonly difference: number;
}

export interface Comparison {
  readonly available: boolean;
  readonly reason?: 'periodic';
  readonly asOf: string;
  readonly account: StockAccount | null;
  readonly accounts: readonly StockAccount[];
  readonly byAccount: readonly AccountDifference[];
  readonly rows: readonly ComparisonRow[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly truncated: boolean;
}

/** The value the stock holds per stock account, and what the general ledger shows for it, as of a day. */
export async function accountDifferences(
  knex: Knex,
  context: StockContext,
  accounts: AccountMap,
  asOf: string,
  reach: Reach,
): Promise<AccountDifference[]> {
  const stock = new Map<string, number>();
  const pairs =
    asOf >= context.today
      ? (
          await restrict(knex<Row>(BINS), reach).select<Row[]>(
            'item_code',
            'warehouse',
            'stock_value',
          )
        ).map((row) => ({
          itemCode: String(row.item_code),
          warehouse: String(row.warehouse),
          value: moneyOf(row.stock_value),
        }))
      : await balancesAt(knex, asOf, { reach });
  for (const pair of pairs) {
    const account = accounts.of(pair.itemCode, pair.warehouse);
    if (account)
      stock.set(account.id, (stock.get(account.id) ?? 0) + pair.value);
  }
  const out: AccountDifference[] = [];
  for (const account of accounts.all()) {
    const gl = await knex(GL_TABLE)
      .where({ account: account.id, is_cancelled: false })
      .where('posting_date', '<=', asOf)
      .select(
        knex.raw('coalesce(sum(debit), 0) as debit'),
        knex.raw('coalesce(sum(credit), 0) as credit'),
      )
      .first();
    const glBalance = moneyOf(moneyOf(gl.debit) - moneyOf(gl.credit));
    const stockValue = moneyOf(stock.get(account.id) ?? 0);
    out.push({
      account,
      stockValue,
      glBalance,
      difference: moneyOf(stockValue - glBalance),
    });
  }
  return out;
}

export async function valueComparison(
  connection: DatabaseConnection,
  query: ComparisonQuery,
): Promise<Comparison> {
  const knex = await connection.client<Knex>();
  const context = await readStockContext(connection);
  const accounts = await accountMap(knex, context);
  const all = accounts.all();
  const chosen =
    all.find((candidate) => candidate.id === query.account) ?? null;
  const base: Comparison = {
    available: true,
    asOf: query.asOf,
    account: chosen,
    accounts: all,
    byAccount: [],
    rows: [],
    total: 0,
    offset: query.offset,
    limit: query.limit,
    truncated: false,
  };
  // ERPNext needs perpetual inventory; a period company can compare only after the period is closed (k1-phuong-phap.md 4.8).
  if (!context.company.perpetual)
    return { ...base, available: false, reason: 'periodic' };
  const byAccount = await accountDifferences(
    knex,
    context,
    accounts,
    query.asOf,
    query.reach,
  );
  const stockAccounts = chosen ? [chosen.id] : all.map((account) => account.id);
  const warehouses = chosen ? accounts.warehousesOf(chosen.id) : undefined;
  const stockQuery = restrict(knex<Row>(LEDGER), query.reach)
    .where('is_cancelled', false)
    .where('posting_date', '<=', query.asOf)
    .groupBy('voucher_type', 'voucher_no')
    .select(
      'voucher_type',
      'voucher_no',
      knex.raw('max(voucher_number) as number'),
      knex.raw('max(posting_date) as date'),
      knex.raw('coalesce(sum(stock_value_difference), 0) as value'),
    );
  if (query.from) stockQuery.where('posting_date', '>=', query.from);
  if (warehouses) stockQuery.whereIn('warehouse', warehouses);
  const glQuery = knex(GL_TABLE)
    .where('is_cancelled', false)
    .whereIn('account', stockAccounts)
    .where('posting_date', '<=', query.asOf)
    .groupBy('voucher_type', 'voucher_no')
    .select(
      'voucher_type',
      'voucher_no',
      knex.raw('max(voucher_number) as number'),
      knex.raw('max(posting_date) as date'),
      knex.raw('coalesce(sum(debit), 0) - coalesce(sum(credit), 0) as value'),
    );
  if (query.from) glQuery.where('posting_date', '>=', query.from);
  const [stockRows, glRows] = (await Promise.all([stockQuery, glQuery])) as [
    Row[],
    Row[],
  ];
  const glBy = new Map<string, Row>(
    glRows.map((row) => [
      `${String(row.voucher_type)}\u0000${String(row.voucher_no)}`,
      row,
    ]),
  );
  const found: ComparisonRow[] = [];
  for (const row of stockRows) {
    const key = `${String(row.voucher_type)}\u0000${String(row.voucher_no)}`;
    const gl = glBy.get(key);
    glBy.delete(key);
    const stockValue = moneyOf(row.value);
    const accountValue = moneyOf(gl?.value);
    // ERPNext lists a voucher whose two sides differ by more than 0.1.
    if (Math.abs(stockValue - accountValue) > 0.1)
      found.push({
        kind: 'stock',
        voucherType: String(row.voucher_type),
        voucherNo: String(row.voucher_no),
        number: text(row.number),
        date: dateOf(row.date),
        stockValue,
        accountValue,
        difference: moneyOf(stockValue - accountValue),
      });
  }
  for (const row of glBy.values())
    found.push({
      kind: 'ledger',
      voucherType: String(row.voucher_type),
      voucherNo: String(row.voucher_no),
      number: text(row.number),
      date: dateOf(row.date),
      stockValue: 0,
      accountValue: moneyOf(row.value),
      difference: moneyOf(-moneyOf(row.value)),
    });
  found.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const limit = Math.min(Math.max(query.limit, 1), query.maxPage ?? 200);
  return {
    ...base,
    byAccount: chosen
      ? byAccount.filter((entry) => entry.account.id === chosen.id)
      : byAccount,
    rows: found.slice(query.offset, query.offset + limit),
    total: found.length,
    limit,
    truncated: false,
  };
}
