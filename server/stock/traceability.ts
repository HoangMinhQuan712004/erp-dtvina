/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call --
   Like the ledger, this reads with raw knex (the tables are the system's, the rows are untyped); each value is narrowed where read. */
 
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { readStockContext, methodOfItem } from './context.js';
import { restrict, type Reach } from './reports-shared.js';
import { netMoves, voucherMoves } from './movements.js';
import { readLotSettings } from './lot-settings.js';
import { SERIAL_MOVE_TABLE, SERIAL_TABLE } from './serials.js';

/**
 * Lots, serials and tracing (K57b; docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, parts 2 to 4). Everything here only reads: the
 * ledger, the batch bins, the batches and the serial moves are written by `StockLedgerService`. ERPNext's reports it follows:
 * `batch_item_expiry_status` (Lô sắp hết hạn), `batch_wise_balance_history` (Tồn theo lô), `serial_no_ledger` (Sổ sê-ri),
 * `serial_no_and_batch_traceability` (Truy vết), and `get_expired_batch_items` (the button "Expired Batches" of a Material Issue).
 * Every function takes the `reach` of the caller and cuts the items and warehouses it may not open (reports-shared `restrict`).
 */

const LEDGER = 'stock_ledger_entries';
const DAY = 86_400_000;
export const TRACE_CAP = 500;

const day = (value: string): number => Date.parse(`${value}T00:00:00.000Z`);
export const daysBetween = (from: string, to: string): number =>
  Math.round((day(to) - day(from)) / DAY);
/**
 * What leaves each item a day, over the last 30 days: only what went out of the company or into production. A voucher that
 * brings the same quantity back elsewhere (a transfer) and a stock count take nothing.
 */
export async function outflowPerDay(knex: Knex, items: readonly string[], today: string): Promise<Map<string, number>> {
  const found = new Map<string, number>();
  if (!items.length) return found;
  const moves = await voucherMoves(
    knex,
    knex(LEDGER)
      .whereIn('item_code', [...items])
      .where('is_cancelled', false)
      .whereNot('voucher_type', 'stockReconciliation')
      .where('posting_date', '>=', plusDays(today, -30)),
  );
  for (const move of netMoves(moves, undefined, true))
    if (move.qty < 0) found.set(move.item, (found.get(move.item) ?? 0) - move.qty / 30);
  return found;
}

const plusDays = (value: string, days: number): string =>
  new Date(day(value) + days * DAY).toISOString().slice(0, 10);

type Row = Record<string, unknown>;

async function knexOf(connection: DatabaseConnection): Promise<Knex> {
  return connection.client<Knex>();
}

/** What a row says about its item besides the name: the code people know it by and the name of its unit (`items.id` and `uoms.id` are keys). */
async function labelsOf(
  knex: Knex,
  itemIds: readonly string[],
  uomIds: readonly (string | null)[],
): Promise<{ readonly code: (id: string) => string | null; readonly uom: (id: string | null) => string | null }> {
  const items = await namesOf(knex, 'items', itemIds, ['code']);
  const wanted = [...new Set(uomIds.filter((id): id is string => Boolean(id)))];
  const units = new Map<string, string>();
  for (let at = 0; at < wanted.length; at += 500)
    for (const row of (await knex('uoms').whereIn('id', wanted.slice(at, at + 500)).select('id', 'name')))
      units.set(String(row.id), String(row.name));
  return {
    code: (id) => {
      const code = items.get(id)?.code;
      return typeof code === 'string' && code ? code : null;
    },
    uom: (id) => (id ? (units.get(id) ?? null) : null),
  };
}

/** The names the lists show: items (name, unit) and warehouses (name), in one read each. */
async function namesOf(
  knex: Knex,
  table: 'items' | 'warehouses',
  ids: readonly string[],
  columns: readonly string[],
): Promise<Map<string, Row>> {
  const found = new Map<string, Row>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let at = 0; at < unique.length; at += 500)
    for (const row of (await knex(table)
      .whereIn('id', unique.slice(at, at + 500))
      .select('id', ...columns)))
      found.set(String(row.id), row);
  return found;
}

const nameOf = (names: Map<string, Row>, id: string): string =>
  ((name) => (typeof name === 'string' ? name : id))(names.get(id)?.name);

// ---------------------------------------------------------------------------------------------------------------- batches of an item

export interface BatchLine {
  readonly batchNo: string;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly qty: number;
  readonly manufacturingDate: string | null;
  readonly expiryDate: string | null;
  /** Days from today to the expiry: negative is past it. `null` when the batch has no expiry date. */
  readonly daysLeft: number | null;
  readonly unitCost: number;
  readonly active: boolean;
  readonly receiptVoucherType: string | null;
  readonly receiptVoucherNo: string | null;
  /** The id of the voucher that brought the lot in (the link of "Chứng từ nhập"); the number above is what it reads. */
  readonly receiptVoucherId: string | null;
}

export interface BatchHints {
  /** The lots past their expiry that still hold stock: what to throw away. */
  readonly expired: { readonly qty: number; readonly lots: number; readonly warehouse: string | null } | null;
  /** The lot that expires first within 30 days, with how fast the item went out in the last 30 days. */
  readonly soon: {
    readonly batchNo: string;
    readonly qty: number;
    readonly daysLeft: number;
    readonly perDay: number;
    /** Days the lot lasts at that speed; `null` when nothing went out. */
    readonly coverDays: number | null;
  } | null;
}

/** The "Lô" tab of an item: each batch in each warehouse it is held in, with its dates, and the two things worth doing about them. */
export async function batchesOfItem(
  connection: DatabaseConnection,
  reach: Reach,
  itemCode: string,
): Promise<{
  readonly rows: readonly BatchLine[];
  readonly hints: BatchHints;
  readonly today: string;
  readonly uomName: string | null;
}> {
  const knex = await knexOf(connection);
  const today = companyToday();
  const batches = (await knex('batches')
    .where({ item_code: itemCode })
    .orderBy('created_at', 'desc')
    .limit(2000)
    .select(
      'name',
      'unit_cost',
      'active',
      'manufacturing_date',
      'expiry_date',
      'receipt_voucher_type',
      'receipt_voucher_no',
    ));
  const bins = (await restrict(
    knex('stock_batch_bins').where({ item_code: itemCode }),
    reach,
  ).select('warehouse', 'batch_no', 'actual_qty'));
  const warehouses = await namesOf(
    knex,
    'warehouses',
    bins.map((bin: Row) => String(bin.warehouse)),
    ['name'],
  );
  const byName = new Map(batches.map((batch) => [String(batch.name), batch]));
  // The voucher a lot came in by: the first ledger row that put stock in it.
  const firstIn = new Map<string, { type: string; id: string }>();
  const names = [...byName.keys()];
  for (let at = 0; at < names.length; at += 500) {
      const entries: Row[] = await knex(LEDGER)
        .where({ item_code: itemCode, is_cancelled: false })
        .whereIn('batch_no', names.slice(at, at + 500))
        .where('actual_qty', '>', 0)
        .orderBy('posting_datetime', 'desc')
        .select('batch_no', 'voucher_type', 'voucher_no');
      for (const entry of entries)
        firstIn.set(String(entry.batch_no), { type: String(entry.voucher_type), id: String(entry.voucher_no) });
    }
  const itemRows = await namesOf(knex, 'items', [itemCode], ['uom']);
  const unit = await labelsOf(knex, [itemCode], [(itemRows.get(itemCode)?.uom as string | null) ?? null]);
  const rows: BatchLine[] = [];
  for (const bin of bins) {
    const qty = numberOf(bin.actual_qty);
    const batch = byName.get(String(bin.batch_no));
    if (!batch || qty === 0) continue;
    const expiry = dateText(batch.expiry_date);
    rows.push({
      batchNo: String(batch.name),
      warehouse: String(bin.warehouse),
      warehouseName: nameOf(warehouses, String(bin.warehouse)),
      qty,
      manufacturingDate: dateText(batch.manufacturing_date),
      expiryDate: expiry,
      daysLeft: expiry ? daysBetween(today, expiry) : null,
      unitCost: numberOf(batch.unit_cost),
      active: batch.active === true || batch.active === 1,
      receiptVoucherType: (batch.receipt_voucher_type as string | null) ?? null,
      receiptVoucherNo: (batch.receipt_voucher_no as string | null) ?? null,
      receiptVoucherId: firstIn.get(String(batch.name))?.id ?? null,
    });
  }
  rows.sort(
    (a, b) =>
      (a.expiryDate ?? '9999-12-31').localeCompare(b.expiryDate ?? '9999-12-31') ||
      a.batchNo.localeCompare(b.batchNo),
  );
  const expired = rows.filter((row) => row.daysLeft !== null && row.daysLeft < 0 && row.qty > 0);
  const soon = rows.find((row) => row.daysLeft !== null && row.daysLeft >= 0 && row.daysLeft <= 30 && row.qty > 0);
  let soonHint: BatchHints['soon'] = null;
  if (soon) {
    const perDay = (await outflowPerDay(knex, [itemCode], today)).get(itemCode) ?? 0;
    soonHint = {
      batchNo: soon.batchNo,
      qty: soon.qty,
      daysLeft: soon.daysLeft!,
      perDay,
      coverDays: perDay > 0 ? Math.round(soon.qty / perDay) : null,
    };
  }
  return {
    rows,
    today,
    uomName: unit.uom((itemRows.get(itemCode)?.uom as string | null) ?? null),
    hints: {
      expired: expired.length
        ? {
            qty: expired.reduce((all, row) => all + row.qty, 0),
            lots: new Set(expired.map((row) => row.batchNo)).size,
            warehouse: expired.length === 1 ? expired[0].warehouse : null,
          }
        : null,
      soon: soonHint,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- the batch to take first

export interface Pick {
  readonly batchNo: string;
  readonly qty: number;
  readonly expiryDate: string | null;
  /** Days from today to the expiry (never negative here: a lot past its end is not offered); null with no expiry date. */
  readonly daysLeft: number | null;
  readonly held: number;
}
export interface Suggestion {
  readonly itemCode: string;
  readonly itemName: string;
  readonly uomName: string | null;
  readonly wanted: number;
  readonly picks: readonly Pick[];
  /** How much of the quantity no lot in the warehouse can give. */
  readonly short: number;
  /** `specific`: a lot is chosen on purpose for an item priced by lot (the law's act of naming it), so none is suggested. */
  readonly skipped: 'specific' | 'notBatch' | null;
  readonly by: 'expiry' | 'received';
}

/**
 * The lots to take for what a voucher issues, the one that expires first first (ERPNext `get_auto_batch_nos`, `Expiry`; `FIFO` for an item
 * with no expiry date). It only suggests: the person confirms, and an item priced by lot (Specific Identification) gets none, because
 * naming the lot is the act the circular asks for (k5-k6 "Điều phối đã chốt" 1). A lot past its expiry or switched off is never offered.
 */
export async function suggestBatches(
  connection: DatabaseConnection,
  reach: Reach,
  input: { readonly warehouse: string; readonly lines: readonly { itemCode: string; qty: number }[] },
): Promise<readonly Suggestion[]> {
  const knex = await knexOf(connection);
  const context = await readStockContext(connection);
  const today = companyToday();
  const out: Suggestion[] = [];
  // Thiết lập kho, "Đề xuất lô khi xuất theo": the lot that expires first, or the one that came in first.
  const pickBy = (await readLotSettings(knex)).pickBatchBy;
  for (const line of input.lines) {
    const item = (await knex('items')
      .where({ id: line.itemCode })
      .first('id', 'name', 'uom', 'has_batch_no', 'has_expiry_date', 'valuation_method'));
    const unit = await labelsOf(knex, [line.itemCode], [(item?.uom as string | null | undefined) ?? null]);
    const base = {
      itemCode: line.itemCode,
      itemName: String(item?.name ?? line.itemCode),
      uomName: unit.uom((item?.uom as string | null | undefined) ?? null),
      wanted: line.qty,
    };
    const by = pickBy === 'expiry' && (item?.has_expiry_date === true || item?.has_expiry_date === 1) ? 'expiry' : 'received';
    if (!item || !(item.has_batch_no === true || item.has_batch_no === 1)) {
      out.push({ ...base, picks: [], short: line.qty, skipped: 'notBatch', by });
      continue;
    }
    if (
      methodOfItem(
        { id: line.itemCode, valuationMethod: (item.valuation_method as string | null) ?? null },
        context,
        today,
      ) === 'Specific Identification'
    ) {
      out.push({ ...base, picks: [], short: line.qty, skipped: 'specific', by });
      continue;
    }
    const bins = (await restrict(
      knex('stock_batch_bins as s')
        .join('batches as b', function join() {
          this.on('b.item_code', 's.item_code').andOn('b.name', 's.batch_no');
        })
        .where({ 's.item_code': line.itemCode, 's.warehouse': input.warehouse })
        .where('s.actual_qty', '>', 0)
        .where('b.active', true),
      reach,
      's',
    )
      .select('s.batch_no', 's.actual_qty', 'b.expiry_date', 'b.created_at')
      .limit(2000)) as Row[];
    const usable = bins
      .map((bin) => ({
        batchNo: String(bin.batch_no),
        held: numberOf(bin.actual_qty),
        expiryDate: dateText(bin.expiry_date),
        created: String(bin.created_at),
      }))
      .filter((bin) => !bin.expiryDate || bin.expiryDate >= today);
    usable.sort((a, b) =>
      by === 'expiry'
        ? (a.expiryDate ?? '9999-12-31').localeCompare(b.expiryDate ?? '9999-12-31') || a.created.localeCompare(b.created)
        : a.created.localeCompare(b.created) || a.batchNo.localeCompare(b.batchNo),
    );
    let left = line.qty;
    const picks: Pick[] = [];
    for (const bin of usable) {
      if (left <= 1e-9) break;
      const take = Math.min(left, bin.held);
      picks.push({
        batchNo: bin.batchNo,
        qty: take,
        expiryDate: bin.expiryDate,
        daysLeft: bin.expiryDate ? daysBetween(today, bin.expiryDate) : null,
        held: bin.held,
      });
      left -= take;
    }
    out.push({ ...base, picks, short: Math.max(0, Math.round(left * 1e9) / 1e9), skipped: null, by });
  }
  return out;
}

export interface ExpiredLot {
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string | null;
  readonly uomName: string | null;
  readonly itemNumber: string | null;
  readonly warehouse: string;
  readonly batchNo: string;
  readonly qty: number;
  readonly expiryDate: string;
  readonly daysLate: number;
}

/** The lots past their expiry that still hold stock in a warehouse: what "Lấy lô hết hạn" puts on a disposal voucher. */
export async function expiredLots(
  connection: DatabaseConnection,
  reach: Reach,
  input: { readonly warehouse: string },
): Promise<readonly ExpiredLot[]> {
  const knex = await knexOf(connection);
  const today = companyToday();
  const rows = (await restrict(
    knex('stock_batch_bins as s')
      .join('batches as b', function join() {
        this.on('b.item_code', 's.item_code').andOn('b.name', 's.batch_no');
      })
      .join('items as i', 'i.id', 's.item_code')
      .where('s.warehouse', input.warehouse)
      .where('s.actual_qty', '>', 0)
      .where('b.expiry_date', '<', today),
    reach,
    's',
  )
    .select('s.item_code', 'i.name as item_name', 'i.uom', 's.warehouse', 's.batch_no', 's.actual_qty', 'b.expiry_date')
    .orderBy('b.expiry_date')
    .limit(500)) as Row[];
  const label = await labelsOf(knex, rows.map((row) => String(row.item_code)), rows.map((row) => (row.uom as string | null) ?? null));
  return rows.map((row) => ({
    itemCode: String(row.item_code),
    itemNumber: label.code(String(row.item_code)),
    itemName: String(row.item_name),
    uom: (row.uom as string | null) ?? null,
    uomName: label.uom((row.uom as string | null) ?? null),
    warehouse: String(row.warehouse),
    batchNo: String(row.batch_no),
    qty: numberOf(row.actual_qty),
    expiryDate: dateText(row.expiry_date)!,
    daysLate: daysBetween(dateText(row.expiry_date)!, today),
  }));
}

// ---------------------------------------------------------------------------------------------------------------- Tồn theo lô

export interface BalanceQuery {
  readonly from: string;
  readonly to: string;
  readonly itemCode?: string | undefined;
  readonly warehouse?: string | undefined;
  readonly batchNo?: string | undefined;
  /** "Ẩn lô hết hàng": the lots that closed at nothing and moved nothing are left out. */
  readonly hideEmpty: boolean;
}

/** ERPNext `Batch-Wise Balance History`: per item, warehouse and lot, what it held at the start, what went in and out, and what is left. */
export async function batchBalance(
  connection: DatabaseConnection,
  reach: Reach,
  query: BalanceQuery,
): Promise<{
  readonly rows: readonly Row[];
  readonly showExpiry: boolean;
  readonly capped: boolean;
}> {
  const knex = await knexOf(connection);
  const today = companyToday();
  const base = restrict(
    knex(LEDGER)
      .where({ is_cancelled: false })
      .whereNotNull('batch_no')
      .where('posting_date', '<=', query.to),
    reach,
  );
  if (query.itemCode) void base.where({ item_code: query.itemCode });
  if (query.warehouse) void base.where({ warehouse: query.warehouse });
  if (query.batchNo) void base.where({ batch_no: query.batchNo });
  const sums = (await base
    .groupBy('item_code', 'warehouse', 'batch_no')
    .select('item_code', 'warehouse', 'batch_no')
    .select(
      knex.raw('sum(case when posting_date < ? then actual_qty else 0 end) as opening', [query.from]),
      knex.raw('sum(case when posting_date >= ? and actual_qty > 0 then actual_qty else 0 end) as qty_in', [query.from]),
      knex.raw('sum(case when posting_date >= ? and actual_qty < 0 then -actual_qty else 0 end) as qty_out', [query.from]),
      knex.raw('sum(actual_qty) as closing'),
      knex.raw('sum(stock_value_difference) as closing_value'),
    )
    .limit(5001)) as Row[];
  const capped = sums.length > 5000;
  const rows = sums
    .slice(0, 5000)
    .map((row) => ({
      itemCode: String(row.item_code),
      warehouse: String(row.warehouse),
      batchNo: String(row.batch_no),
      opening: numberOf(row.opening),
      qtyIn: numberOf(row.qty_in),
      qtyOut: numberOf(row.qty_out),
      closing: numberOf(row.closing),
      closingValue: numberOf(row.closing_value),
    }))
    .filter(
      (row) =>
        !query.hideEmpty ||
        Math.abs(row.closing) > 1e-9 ||
        Math.abs(row.opening) > 1e-9 ||
        row.qtyIn > 0 ||
        row.qtyOut > 0,
    )
    .filter((row) => !query.hideEmpty || Math.abs(row.closing) > 1e-9);
  const items = await namesOf(knex, 'items', rows.map((row) => row.itemCode), ['name', 'uom']);
  const label = await labelsOf(
    knex,
    rows.map((row) => row.itemCode),
    rows.map((row) => (items.get(row.itemCode)?.uom as string | null) ?? null),
  );
  const warehouses = await namesOf(knex, 'warehouses', rows.map((row) => row.warehouse), ['name']);
  const dates = new Map<string, { expiryDate: string | null; manufacturingDate: string | null }>();
  const batchNames = [...new Set(rows.map((row) => row.batchNo))];
  for (let at = 0; at < batchNames.length; at += 500)
    for (const batch of (await knex('batches')
      .whereIn('name', batchNames.slice(at, at + 500))
      .select('item_code', 'name', 'expiry_date', 'manufacturing_date')))
      dates.set(`${String(batch.item_code)}\u0000${String(batch.name)}`, {
        expiryDate: dateText(batch.expiry_date),
        manufacturingDate: dateText(batch.manufacturing_date),
      });
  const showExpiry = [...dates.values()].some((entry) => entry.expiryDate);
  const out = rows.map((row) => {
    const entry = dates.get(`${row.itemCode}\u0000${row.batchNo}`);
    const expiry = entry?.expiryDate ?? null;
    return {
      ...row,
      itemName: nameOf(items, row.itemCode),
      uom: (items.get(row.itemCode)?.uom as string | null) ?? null,
      uomName: label.uom((items.get(row.itemCode)?.uom as string | null) ?? null),
      itemNumber: label.code(row.itemCode),
      warehouseName: nameOf(warehouses, row.warehouse),
      expiryDate: expiry,
      daysLeft: expiry ? daysBetween(today, expiry) : null,
    };
  });
  out.sort(
    (a, b) =>
      a.itemName.localeCompare(b.itemName, 'vi') ||
      (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') ||
      a.batchNo.localeCompare(b.batchNo),
  );
  return { rows: out, showExpiry, capped };
}

// ---------------------------------------------------------------------------------------------------------------- Lô sắp hết hạn

export interface ExpiryQuery {
  readonly from: string;
  readonly to: string;
  readonly itemCode?: string | undefined;
}

/** ERPNext `Batch Item Expiry Status`, with a column of what to do: a lot past its date is thrown away, one that will not go before it is moved or used first. */
export async function expiryReport(
  connection: DatabaseConnection,
  reach: Reach,
  query: ExpiryQuery,
): Promise<{
  readonly rows: readonly Row[];
  readonly counts: { readonly expired: number; readonly within30: number; readonly within90: number };
  readonly today: string;
}> {
  const knex = await knexOf(connection);
  const today = companyToday();
  const held = (await restrict(
    knex('stock_batch_bins as s')
      .join('batches as b', function join() {
        this.on('b.item_code', 's.item_code').andOn('b.name', 's.batch_no');
      })
      .join('items as i', 'i.id', 's.item_code')
      .where('s.actual_qty', '>', 0)
      .where('b.active', true)
      .whereNotNull('b.expiry_date'),
    reach,
    's',
  )
    .groupBy('s.item_code', 's.batch_no', 'i.name', 'i.uom', 'b.expiry_date')
    .select('s.item_code', 's.batch_no', 'i.name as item_name', 'i.uom', 'b.expiry_date')
    .sum({ qty: 's.actual_qty' })
    .limit(5000)) as Row[];
  const label = await labelsOf(knex, held.map((row) => String(row.item_code)), held.map((row) => (row.uom as string | null) ?? null));
  const lots = held.map((row) => ({
    itemCode: String(row.item_code),
    itemNumber: label.code(String(row.item_code)),
    itemName: String(row.item_name),
    uom: (row.uom as string | null) ?? null,
    uomName: label.uom((row.uom as string | null) ?? null),
    batchNo: String(row.batch_no),
    qty: numberOf(row.qty),
    expiryDate: dateText(row.expiry_date)!,
    daysLeft: daysBetween(today, dateText(row.expiry_date)!),
  }));
  const counts = {
    expired: lots.filter((lot) => lot.daysLeft < 0).length,
    within30: lots.filter((lot) => lot.daysLeft >= 0 && lot.daysLeft <= 30).length,
    within90: lots.filter((lot) => lot.daysLeft >= 31 && lot.daysLeft <= 90).length,
  };
  const shown = lots
    .filter((lot) => lot.expiryDate >= query.from && lot.expiryDate <= query.to)
    .filter((lot) => !query.itemCode || lot.itemCode === query.itemCode)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.batchNo.localeCompare(b.batchNo));
  const speeds = await outflowPerDay(knex, [...new Set(shown.map((lot) => lot.itemCode))], today);
  const rows = shown.map((lot) => {
    const perDay = speeds.get(lot.itemCode) ?? 0;
    const cover = perDay > 0 ? Math.round(lot.qty / perDay) : null;
    const todo =
      lot.daysLeft < 0 ? 'dispose' : cover !== null && cover > lot.daysLeft ? 'move' : cover === null ? 'idle' : 'ok';
    return { ...lot, perDay, coverDays: cover, todo };
  });
  return { rows, counts, today };
}

// ---------------------------------------------------------------------------------------------------------------- Truy vết

export interface TraceQuery {
  readonly itemCode?: string | undefined;
  readonly batchNo?: string | undefined;
  readonly serialNo?: string | undefined;
  readonly direction: 'back' | 'forward' | 'both';
}

const VOUCHER_TABLE: Readonly<Record<string, { table: string; party: string | null }>> = {
  stockEntry: { table: 'stock_entries', party: null },
  stockReconciliation: { table: 'stock_reconciliations', party: null },
  purchaseReceipt: { table: 'purchase_receipts', party: 'supplier' },
  purchaseInvoice: { table: 'purchase_invoices', party: 'supplier' },
  // Bán hàng: the customer is not a supplier, so the number shows and the party stays empty.
  deliveryNote: { table: 'delivery_notes', party: null },
  salesInvoice: { table: 'sales_invoices', party: null },
};

interface Moved {
  readonly at: string;
  readonly date: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly warehouse: string;
  readonly qty: number;
  readonly serialNo: string | null;
}

/**
 * ERPNext `Serial and Batch Traceability`: the vouchers a lot or a serial went through, from the one that brought it in (and who from) to
 * the ones that moved it on, with what was left of it after each. The sale step is the delivery note of Bán hàng, which is not there yet:
 * the answer says where it will come (`salesHook`). Past `TRACE_CAP` vouchers it answers `tooMany` and offers the lots that hold stock.
 */
export async function traceReport(
  connection: DatabaseConnection,
  reach: Reach,
  query: TraceQuery,
): Promise<Row> {
  const knex = await knexOf(connection);
  const today = companyToday();
  let itemCode = query.itemCode ?? null;
  let moves: Moved[];
  let expiryDate: string | null = null;
  let manufacturingDate: string | null = null;
  let active = true;
  const batchNo = query.batchNo ?? null;
  const serialNo = query.serialNo ?? null;

  if (serialNo) {
    const serial = (await knex(SERIAL_TABLE)
      .where('name_lower', serialNo.trim().toLowerCase())
      .modify((q) => {
        if (itemCode) void q.where({ item_code: itemCode });
      })
      .first('item_code', 'batch_no'));
    if (!serial) return { found: false, subject: { kind: 'serial', serialNo } };
    itemCode = String(serial.item_code);
    const rows = (await restrict(
      knex(SERIAL_MOVE_TABLE).where({ item_code: itemCode, serial_no_lower: serialNo.trim().toLowerCase(), is_cancelled: false }),
      reach,
    )
      .orderBy('posting_datetime')
      .orderBy('created_at')
      .orderBy('seq')
      .limit(TRACE_CAP + 1)) as Row[];
    moves = rows.map((row) => ({
      at: String(row.posting_datetime),
      date: dateText(row.posting_date)!,
      voucherType: String(row.voucher_type),
      voucherId: String(row.voucher_id),
      warehouse: String(row.warehouse),
      qty: numberOf(row.qty),
      serialNo: String(row.serial_no),
    }));
  } else if (batchNo && itemCode) {
    const batch = (await knex('batches').where({ item_code: itemCode, name: batchNo }).first('expiry_date', 'manufacturing_date', 'active'));
    if (!batch) return { found: false, subject: { kind: 'batch', itemCode, batchNo } };
    expiryDate = dateText(batch.expiry_date);
    manufacturingDate = dateText(batch.manufacturing_date);
    active = batch.active === true || batch.active === 1;
    const rows = (await restrict(
      knex(LEDGER).where({ item_code: itemCode, batch_no: batchNo, is_cancelled: false }),
      reach,
    )
      .where('actual_qty', '<>', 0)
      .orderBy('posting_datetime')
      .orderBy('seq')
      .limit(TRACE_CAP * 4 + 1)) as Row[];
    moves = rows.map((row) => ({
      at: String(row.posting_datetime),
      date: dateText(row.posting_date)!,
      voucherType: String(row.voucher_type),
      voucherId: String(row.voucher_no),
      warehouse: String(row.warehouse),
      qty: numberOf(row.actual_qty),
      serialNo: null,
    }));
  } else {
    return { found: false, subject: { kind: 'none' } };
  }
  const item = (await knex('items').where({ id: itemCode }).first('id', 'name', 'uom'));
  const keys = new Map<string, { number: string | null; party: string | null }>();
  const byType = new Map<string, Set<string>>();
  for (const move of moves) {
    const set = byType.get(move.voucherType) ?? new Set<string>();
    set.add(move.voucherId);
    byType.set(move.voucherType, set);
  }
  for (const [type, ids] of byType) {
    const spec = VOUCHER_TABLE[type];
    if (!spec) continue;
    const list = [...ids];
    for (let at = 0; at < list.length; at += 500)
      for (const row of (await knex(spec.table)
        .whereIn('id', list.slice(at, at + 500))
        .select('id', 'number', ...(spec.party ? [spec.party] : []))))
        keys.set(`${type}\u0000${String(row.id)}`, {
          number: (row.number as string | null) ?? null,
          party: spec.party ? ((row[spec.party] as string | null) ?? null) : null,
        });
  }
  const supplierIds = [...new Set([...keys.values()].map((one) => one.party).filter(Boolean))] as string[];
  const suppliers = new Map<string, string>();
  for (let at = 0; at < supplierIds.length; at += 500)
    for (const row of (await knex('suppliers').whereIn('id', supplierIds.slice(at, at + 500)).select('id', 'name')))
      suppliers.set(String(row.id), String(row.name));
  const warehouses = await namesOf(knex, 'warehouses', moves.map((move) => move.warehouse), ['name']);
  // The type of entry says whether a stock entry is a receipt, an issue, a transfer or a disposal.
  const entryIds = [...(byType.get('stockEntry') ?? [])];
  const purposes = new Map<string, { purpose: string; typeName: string | null; disposal: boolean }>();
  for (let at = 0; at < entryIds.length; at += 500)
    for (const row of (await knex('stock_entries as e')
      .leftJoin('stock_entry_types as t', 't.id', 'e.stock_entry_type')
      .whereIn('e.id', entryIds.slice(at, at + 500))
      .select('e.id', 'e.purpose', 't.name as type_name', 't.is_disposal')))
      purposes.set(String(row.id), {
        purpose: String(row.purpose ?? ''),
        typeName: (row.type_name as string | null) ?? null,
        disposal: row.is_disposal === true || row.is_disposal === 1,
      });

  let running = 0;
  const all = moves.map((move) => {
    running += move.qty;
    const key = keys.get(`${move.voucherType}\u0000${move.voucherId}`);
    const purpose = move.voucherType === 'stockEntry' ? purposes.get(move.voucherId) : undefined;
    return {
      date: move.date,
      voucherType: move.voucherType,
      voucherId: move.voucherId,
      voucherNumber: key?.number ?? null,
      purpose: purpose?.purpose ?? null,
      entryType: purpose?.typeName ?? null,
      disposal: purpose?.disposal ?? false,
      warehouse: move.warehouse,
      warehouseName: nameOf(warehouses, move.warehouse),
      qty: move.qty,
      remaining: running,
      supplier: key?.party ? (suppliers.get(key.party) ?? key.party) : null,
      serialNo: move.serialNo,
      // `inward` and `outward` of the whole chain; the two legs of a transfer are both shown.
      step: move.qty > 0 ? 'in' : 'out',
    };
  });
  const rows = all.filter(
    (row) => query.direction === 'both' || (query.direction === 'back' ? row.step === 'in' : row.step === 'out'),
  );
  const received = all.filter((row) => row.step === 'in' && row.purpose !== 'materialTransfer').reduce((sum, row) => sum + row.qty, 0);
  const issued = all.filter((row) => row.step === 'out' && row.purpose !== 'materialTransfer').reduce((sum, row) => sum - row.qty, 0);
  const tooMany = rows.length > TRACE_CAP;
  const where = (await restrict(knex('stock_batch_bins').where({ item_code: itemCode }), reach).select('warehouse', 'batch_no', 'actual_qty'));
  const remaining = batchNo
    ? where.filter((bin: Row) => bin.batch_no === batchNo).reduce((sum: number, bin: Row) => sum + numberOf(bin.actual_qty), 0)
    : serialNo
      ? all.at(-1)?.remaining ?? 0
      : 0;
  const result: Row = {
    found: true,
    today,
    subject: {
      kind: serialNo ? 'serial' : 'batch',
      itemCode,
      itemName: String(item?.name ?? itemCode),
      uom: (item?.uom as string | null) ?? null,
      uomName: (await labelsOf(knex, [], [(item?.uom as string | null) ?? null])).uom((item?.uom as string | null) ?? null),
      itemNumber: itemCode ? (await labelsOf(knex, [itemCode], [])).code(itemCode) : null,
      batchNo,
      serialNo,
      expiryDate,
      manufacturingDate,
      daysLeft: expiryDate ? daysBetween(today, expiryDate) : null,
      active,
    },
    summary: {
      received,
      issued,
      remaining,
      suppliers: [...new Set(all.map((row) => row.supplier).filter(Boolean))],
      warehouses: [...new Set(where.filter((bin: Row) => numberOf(bin.actual_qty) > 0 && (!batchNo || bin.batch_no === batchNo)).map((bin: Row) => String(bin.warehouse)))],
    },
    tooMany,
    rows: tooMany ? [] : rows,
    count: rows.length,
    // Bán hàng: the delivery note will add its step after the issue (the step "Bán cho khách" of the chain is drawn dashed until then).
    salesHook: 'deliveryNote',
  };
  if (tooMany) {
    result.candidates = await lotsWithStock(connection, reach, itemCode);
    return result;
  }
  return result;
}

/** The lots of an item that still hold stock: what a trace that is too wide offers instead. */
async function lotsWithStock(connection: DatabaseConnection, reach: Reach, itemCode: string | null): Promise<readonly Row[]> {
  if (!itemCode) return [];
  const knex = await knexOf(connection);
  const rows = (await restrict(knex('stock_batch_bins').where({ item_code: itemCode }).where('actual_qty', '>', 0), reach)
    .groupBy('batch_no')
    .select('batch_no')
    .sum({ qty: 'actual_qty' })
    .limit(50)) as Row[];
  return rows.map((row) => ({ batchNo: String(row.batch_no), qty: numberOf(row.qty) }));
}

// ---------------------------------------------------------------------------------------------------------------- serials

/** The serials of an item that can be issued from a warehouse, the earliest received first (ERPNext `FIFO` for serials). */
export async function availableSerials(
  connection: DatabaseConnection,
  reach: Reach,
  input: { readonly itemCode: string; readonly warehouse: string; readonly q?: string | undefined; readonly limit: number },
): Promise<{ readonly rows: readonly Row[]; readonly total: number }> {
  const knex = await knexOf(connection);
  const base = () => {
    const query = restrict(
      knex(SERIAL_TABLE).where({ item_code: input.itemCode, warehouse: input.warehouse, status: 'Active' }),
      { items: reach.items, warehouses: reach.warehouses },
    );
    if (input.q) void query.where('name_lower', 'like', `%${input.q.toLowerCase().replace(/[\\%_]/gu, (c) => `\\${c}`)}%`);
    return query;
  };
  const rows = (await base().orderBy('posting_date').orderBy('name_lower').limit(input.limit).select('name', 'batch_no', 'posting_date', 'purchase_rate', 'reference_no'));
  const total = numberOf(((await base().count({ n: '*' }).first()) as Row | undefined)?.n);
  return {
    total,
    rows: rows.map((row: Row) => ({
      serialNo: String(row.name),
      batchNo: (row.batch_no as string | null) ?? null,
      postingDate: dateText(row.posting_date),
      purchaseRate: numberOf(row.purchase_rate),
      referenceNo: (row.reference_no as string | null) ?? null,
    })),
  };
}

/** What the item page and the list say about the serials of an item: the next number of the series and how many serials are in each state. */
export async function serialOverview(
  connection: DatabaseConnection,
  reach: Reach,
  itemCode: string,
): Promise<Row> {
  const knex = await knexOf(connection);
  const counts = (await restrict(knex(SERIAL_TABLE).where({ item_code: itemCode }), { items: reach.items, warehouses: null })
    .groupBy('status')
    .select('status')
    .count({ n: '*' }));
  const by: Record<string, number> = {};
  for (const row of counts) by[String(row.status)] = numberOf(row.n);
  return { itemCode, counts: by };
}

/** ERPNext `Serial No Ledger`: every move of the serials of an item, with who it came from. */
export async function serialLedger(
  connection: DatabaseConnection,
  reach: Reach,
  query: { readonly itemCode: string; readonly warehouse?: string | undefined; readonly serialNo?: string | undefined; readonly until?: string | undefined },
): Promise<{ readonly rows: readonly Row[]; readonly summary: Row; readonly capped: boolean }> {
  const knex = await knexOf(connection);
  const base = restrict(knex(SERIAL_MOVE_TABLE).where({ item_code: query.itemCode, is_cancelled: false }), reach);
  if (query.warehouse) void base.where({ warehouse: query.warehouse });
  if (query.serialNo) void base.where('serial_no_lower', 'like', `%${query.serialNo.toLowerCase().replace(/[\\%_]/gu, (c) => `\\${c}`)}%`);
  if (query.until) void base.where('posting_date', '<=', query.until);
  const moves = (await base.orderBy('posting_datetime', 'desc').orderBy('created_at', 'desc').orderBy('seq', 'desc').limit(2001)) as Row[];
  const capped = moves.length > 2000;
  const list = moves.slice(0, 2000);
  const warehouses = await namesOf(knex, 'warehouses', list.map((row) => String(row.warehouse)), ['name']);
  const parties = new Map<string, string | null>();
  for (const type of ['purchaseReceipt', 'purchaseInvoice'] as const) {
    const ids = [...new Set(list.filter((row) => row.voucher_type === type).map((row) => String(row.voucher_id)))];
    const table = VOUCHER_TABLE[type].table;
    for (let at = 0; at < ids.length; at += 500)
      for (const row of (await knex(table).whereIn('id', ids.slice(at, at + 500)).select('id', 'supplier')))
        parties.set(`${type}\u0000${String(row.id)}`, (row.supplier as string | null) ?? null);
  }
  const supplierIds = [...new Set([...parties.values()].filter(Boolean))] as string[];
  const suppliers = new Map<string, string>();
  for (let at = 0; at < supplierIds.length; at += 500)
    for (const row of (await knex('suppliers').whereIn('id', supplierIds.slice(at, at + 500)).select('id', 'name')))
      suppliers.set(String(row.id), String(row.name));
  const states = (await restrict(knex(SERIAL_TABLE).where({ item_code: query.itemCode }), { items: reach.items, warehouses: null })
    .groupBy('status')
    .select('status')
    .count({ n: '*' }));
  const summary: Row = { total: 0 };
  for (const row of states) {
    summary[String(row.status)] = numberOf(row.n);
    summary.total = numberOf(summary.total) + numberOf(row.n);
  }
  return {
    capped,
    summary,
    rows: list.map((row) => {
      const party = parties.get(`${String(row.voucher_type)}\u0000${String(row.voucher_id)}`);
      return {
        date: dateText(row.posting_date),
        voucherType: String(row.voucher_type),
        voucherId: String(row.voucher_id),
        voucherNumber: (row.voucher_number as string | null) ?? null,
        warehouse: String(row.warehouse),
        warehouseName: nameOf(warehouses, String(row.warehouse)),
        serialNo: String(row.serial_no),
        batchNo: (row.batch_no as string | null) ?? null,
        qty: numberOf(row.qty),
        rate: numberOf(row.rate),
        supplier: party ? (suppliers.get(party) ?? party) : null,
      };
    }),
  };
}

/** The history of one serial (the tab "Lịch sử" of its page): every live move, the latest first. */
export async function serialHistory(
  connection: DatabaseConnection,
  reach: Reach,
  serialId: string,
): Promise<{ readonly serial: Row; readonly moves: readonly Row[] } | null> {
  const knex = await knexOf(connection);
  const serial = (await knex(SERIAL_TABLE).where({ id: serialId }).first()) as Row | undefined;
  if (!serial) return null;
  if (reach.items && !reach.items.has(String(serial.item_code))) return null;
  const moves = (await restrict(
    knex(SERIAL_MOVE_TABLE).where({ item_code: serial.item_code, serial_no_lower: serial.name_lower, is_cancelled: false }),
    { items: null, warehouses: reach.warehouses },
  ).orderBy('posting_datetime', 'desc').orderBy('created_at', 'desc').orderBy('seq', 'desc')) as Row[];
  const warehouses = await namesOf(knex, 'warehouses', moves.map((row) => String(row.warehouse)), ['name']);
  return {
    serial: {
      id: String(serial.id),
      serialNo: String(serial.name),
      itemCode: String(serial.item_code),
      warehouse: (serial.warehouse) ?? null,
      batchNo: (serial.batch_no) ?? null,
      status: String(serial.status),
      postingDate: dateText(serial.posting_date),
      purchaseRate: numberOf(serial.purchase_rate),
      referenceNo: (serial.reference_no) ?? null,
      warrantyPeriod: serial.warranty_period === null ? null : numberOf(serial.warranty_period),
    },
    moves: moves.map((row) => ({
      date: dateText(row.posting_date),
      voucherType: String(row.voucher_type),
      voucherId: String(row.voucher_id),
      voucherNumber: (row.voucher_number as string | null) ?? null,
      warehouse: String(row.warehouse),
      warehouseName: nameOf(warehouses, String(row.warehouse)),
      qty: numberOf(row.qty),
    })),
  };
}

/** The days of warning the expiry report opens with (Thiết lập kho, "Báo lô sắp hết hạn trước"). */
export async function expiryAlertDays(connection: DatabaseConnection): Promise<number> {
  return (await readLotSettings(await knexOf(connection))).batchExpiryAlertDays;
}
