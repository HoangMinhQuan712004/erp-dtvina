import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import {
  inChunks,
  payableEntries,
  type PayableEntry,
  type Visible,
} from './payables.js';
import type { Row } from './shared.js';

/**
 * The reports of Mua hàng that read open work and history (dot-4 4): `openOrders`, `openRequests`, `unbilledReceipts`,
 * `itemHistory`, `analysis`, `quotationComparison`. Every report answers `{ rows, total, capped, nextCursor, totals }`:
 *
 * - at most `REPORT_CAP` rows are ever counted or written (`capped` says the list went on), so a report of years of
 *   history costs the same as one of a month;
 * - a page is `limit` rows after a `cursor`. The reports read straight from a table are paged by a keyset (the sort value
 *   and the id of the last row), so page 500 costs what page 1 does; the two that are folded in memory (`unbilledReceipts`,
 *   `analysis`) are paged by the position in the sorted result;
 * - a column that is a price is `null` for a person without the "Giá" group of the document it comes from, and a total
 *   built from prices is `null` with it;
 * - a record outside the person's view scope is not read at all.
 */

export const REPORT_KEYS = [
  'openOrders',
  'openRequests',
  'unbilledReceipts',
  'itemHistory',
  'analysis',
  'quotationComparison',
] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

/** Rows counted and written at most. */
export const REPORT_CAP = 10_000;
export const REPORT_PAGE = 100;

/** The documents a report reads: which records the person may view and whether they see prices of each. */
export type ScopeKey =
  | 'purchaseOrder'
  | 'materialRequest'
  | 'supplierQuotation'
  | 'purchaseInvoice'
  | 'purchaseReceipt'
  | 'landedCostVoucher';
export interface ReportAccess {
  readonly visible: Readonly<Record<ScopeKey, ReadonlySet<string> | true>>;
  readonly prices: Readonly<Record<ScopeKey, boolean>>;
}

export interface ReportFilters {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly supplier?: string | undefined;
  readonly item?: string | undefined;
  readonly itemGroup?: string | undefined;
  /** `analysis`: what each row is. */
  readonly by?: 'supplier' | 'supplierGroup' | 'item' | 'itemGroup' | undefined;
  /** `analysis`: the columns. */
  readonly period?: 'month' | 'quarter' | 'year' | undefined;
  /** `analysis`: the document whose lines are added up (default the invoice). */
  readonly docType?: AnalysisDocument | undefined;
  /** `analysis`: the money of the lines or their quantity in the stock unit (default the money). */
  readonly measure?: 'value' | 'qty' | undefined;
  /** `openOrders`, `unbilledReceipts`, `openRequests`: the warehouse of the line. */
  readonly warehouse?: string | undefined;
  /** `openOrders`: only the lines past their required date and still to receive. */
  readonly onlyLate?: boolean | undefined;
  /** `openRequests`: the purpose of the request (default the purchase). */
  readonly purpose?: string | undefined;
  /** `itemHistory`: the purchases of the one `item` instead of one row per item. */
  readonly detail?: boolean | undefined;
}
export type AnalysisDocument =
  'purchaseOrder' | 'purchaseReceipt' | 'purchaseInvoice';

export interface ReportInput {
  readonly access: ReportAccess;
  readonly filters: ReportFilters;
  readonly cursor?: string | undefined;
  readonly limit: number;
  readonly today: string;
  readonly companyCurrency: string;
  /** Every row up to the cap instead of a page: the export. */
  readonly all?: boolean;
}

export interface ReportResult {
  readonly rows: Row[];
  /** Rows the filters reach, up to `REPORT_CAP`. */
  readonly total: number;
  readonly capped: boolean;
  readonly nextCursor: string | null;
  /** Sums of the whole result (not of the page); price sums are `null` without the price group. */
  readonly totals: Record<string, number | null>;
  /** `analysis`: the heads of the period columns, in order. */
  readonly columns?: string[];
}

const num = (value: unknown): number => numberOf(value);

/** The rows a query answers, typed once here. */
async function rowsOf(query: Knex.QueryBuilder): Promise<Row[]> {
  const found: unknown = await query;
  return Array.isArray(found) ? (found as Row[]) : [];
}
const str = (value: unknown): string | null => text(value);

/** An opaque cursor. */
const encode = (...parts: (string | number)[]): string =>
  Buffer.from(JSON.stringify(parts)).toString('base64url');
function decode(cursor: string | undefined): (string | number)[] | null {
  if (!cursor) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    return Array.isArray(parsed) ? (parsed as (string | number)[]) : null;
  } catch {
    return null;
  }
}

function scoped(
  query: Knex.QueryBuilder,
  column: string,
  own: ReadonlySet<string> | true,
): void {
  if (own === true) return;
  void query.whereIn(column, [...own]);
}

/** Keyset: rows after (`sort`, `id`) when read in ascending order of both. */
function after(
  query: Knex.QueryBuilder,
  sortColumn: string,
  idColumn: string,
  cursor: (string | number)[] | null,
): void {
  if (!cursor || cursor.length < 2) return;
  const [sort, id] = cursor;
  void query.where((inner) => {
    void inner.where(sortColumn, '>', String(sort)).orWhere((same) => {
      void same
        .where(sortColumn, String(sort))
        .andWhere(idColumn, '>', String(id));
    });
  });
}

interface Paged {
  readonly rows: Row[];
  readonly nextCursor: string | null;
}

/** Reads one page by keyset: `query` carries the filters, the order is (`sort`, `id`). */
async function keysetPage(
  query: Knex.QueryBuilder,
  input: ReportInput,
  sortColumn: string,
  idColumn: string,
  keyOf: (row: Row) => [string, string],
): Promise<Paged> {
  const limit = input.all ? REPORT_CAP : input.limit;
  void query
    .orderBy(sortColumn)
    .orderBy(idColumn)
    .limit(limit + 1);
  after(query, sortColumn, idColumn, decode(input.cursor));
  const found = (await query) as Row[];
  const more = found.length > limit;
  const rows = more ? found.slice(0, limit) : found;
  const last = rows[rows.length - 1];
  return {
    rows,
    nextCursor: more && last ? encode(...keyOf(last)) : null,
  };
}

/** How many rows the filters reach, up to the cap, in one statement. */
async function cappedCount(
  knex: Knex,
  build: () => Knex.QueryBuilder,
): Promise<{ total: number; capped: boolean }> {
  const counted = await rowsOf(
    knex
      .from(
        build()
          .select(knex.raw('1 as one'))
          .limit(REPORT_CAP + 1)
          .as('c'),
      )
      .count({ n: '*' }),
  );
  const n = num(counted[0]?.n);
  return { total: Math.min(n, REPORT_CAP), capped: n > REPORT_CAP };
}

const dateRange = (
  query: Knex.QueryBuilder,
  column: string,
  filters: ReportFilters,
): void => {
  if (filters.from) void query.where(column, '>=', filters.from);
  if (filters.to) void query.where(column, '<=', filters.to);
};

const OPEN = ['approved', 'active'];

const DAY_MS = 86_400_000;
/** Whole days from `from` to `to` (both `YYYY-MM-DD`), never below zero. */
const daysBetween = (from: string, to: string): number =>
  Math.max(
    0,
    Math.round(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
        DAY_MS,
    ),
  );

/** The names of records by id (one statement per hundred ids). */
async function namesOf(
  knex: Knex,
  table: string,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  for (const part of inChunks(wanted)) {
    const found: Row[] = await knex(table)
      .whereIn('id', part)
      .select('id', 'name');
    for (const row of found) out.set(String(row.id), String(row.name));
  }
  return out;
}

/** "Đơn mua còn mở": every line of an open order not yet received (stock items) or not yet invoiced. */
async function openOrders(
  knex: Knex,
  input: ReportInput,
): Promise<ReportResult> {
  const { access, filters } = input;
  const prices = access.prices.purchaseOrder;
  const build = (): Knex.QueryBuilder => {
    const query = knex('purchase_order_items as i')
      .join('purchase_orders as o', 'o.id', 'i.document_id')
      .leftJoin('items as it', 'it.id', 'i.item_code')
      .whereIn('o.status', OPEN)
      .where((open) => {
        void open
          .whereRaw('(i.qty > i.received_qty and it.is_stock_item = ?)', [true])
          .orWhereRaw('i.qty > i.invoiced_qty');
      });
    scoped(query, 'o.id', access.visible.purchaseOrder);
    dateRange(query, 'o.transaction_date', filters);
    if (filters.supplier) void query.where('o.supplier', filters.supplier);
    if (filters.item) void query.where('i.item_code', filters.item);
    if (filters.itemGroup) void query.where('i.item_group', filters.itemGroup);
    if (filters.warehouse) void query.where('i.warehouse', filters.warehouse);
    if (filters.onlyLate)
      void query
        .where('i.schedule_date', '<', input.today)
        .whereRaw('(i.qty > i.received_qty and it.is_stock_item = ?)', [true]);
    return query;
  };
  const counted = await cappedCount(knex, build);
  const paged = await keysetPage(
    build().select(
      'i.id as line',
      'i.warehouse',
      'o.id as orderId',
      'o.number',
      'o.supplier',
      'o.supplier_name',
      'o.transaction_date',
      'i.schedule_date',
      'i.item_code',
      'i.item_name',
      'i.uom',
      'i.qty',
      'i.received_qty',
      'i.invoiced_qty',
      'i.base_net_amount',
      'it.is_stock_item',
    ),
    input,
    'o.transaction_date',
    'i.id',
    (row) => [String(dateText(row.transaction_date)), String(row.line)],
  );
  const stores = await namesOf(
    knex,
    'warehouses',
    paged.rows.map((row) => str(row.warehouse)),
  );
  const rows = paged.rows.map((row) => {
    const qty = num(row.qty);
    const toReceive = row.is_stock_item
      ? Math.max(qty - num(row.received_qty), 0)
      : 0;
    const toInvoice = Math.max(qty - num(row.invoiced_qty), 0);
    const unit = qty ? num(row.base_net_amount) / qty : 0;
    return {
      id: String(row.line),
      orderId: String(row.orderId),
      number: str(row.number),
      supplier: str(row.supplier),
      supplierName: str(row.supplier_name),
      date: dateText(row.transaction_date),
      scheduleDate: dateText(row.schedule_date),
      itemCode: str(row.item_code),
      itemName: str(row.item_name),
      uom: str(row.uom),
      qty,
      receivedQty: num(row.received_qty),
      invoicedQty: num(row.invoiced_qty),
      toReceiveQty: toReceive,
      toInvoiceQty: toInvoice,
      warehouse: str(row.warehouse),
      warehouseName: stores.get(String(row.warehouse)) ?? null,
      daysLate:
        dateText(row.schedule_date) &&
        String(dateText(row.schedule_date)) < input.today &&
        toReceive > 0
          ? daysBetween(String(dateText(row.schedule_date)), input.today)
          : 0,
      late:
        !!dateText(row.schedule_date) &&
        String(dateText(row.schedule_date)) < input.today &&
        toReceive > 0,
      amount: prices ? num(row.base_net_amount) : null,
      openValue: prices
        ? roundTo(toInvoice * unit, precisionOf(input.companyCurrency))
        : null,
    };
  });
  return {
    rows,
    ...counted,
    nextCursor: paged.nextCursor,
    totals: {
      openValue: prices ? sumOf(rows, 'openValue') : null,
    },
  };
}

/**
 * "Yêu cầu mua chưa xong" (the way ERPNext's "Requested Items to Order and Receive" counts, apps/erpnext
 * buying/report/requested_items_to_order_and_receive): lines of approved requests not yet received in full, in the stock
 * unit: to order = stock quantity - ordered, to receive = stock quantity - received. The purpose defaults to the
 * purchase, the only one ERPNext lists; a person may pick another.
 */
async function openRequests(
  knex: Knex,
  input: ReportInput,
): Promise<ReportResult> {
  const { access, filters } = input;
  const build = (): Knex.QueryBuilder => {
    const query = knex('material_request_items as i')
      .join('material_requests as m', 'm.id', 'i.document_id')
      .where('m.purpose', filters.purpose ?? 'purchase')
      .whereIn('m.status', OPEN)
      .whereRaw('i.stock_qty > i.received_qty');
    scoped(query, 'm.id', access.visible.materialRequest);
    dateRange(query, 'm.transaction_date', filters);
    if (filters.item) void query.where('i.item_code', filters.item);
    if (filters.itemGroup) void query.where('i.item_group', filters.itemGroup);
    if (filters.warehouse) void query.where('i.warehouse', filters.warehouse);
    return query;
  };
  const counted = await cappedCount(knex, build);
  const paged = await keysetPage(
    build().select(
      'i.id as line',
      'm.id as requestId',
      'm.number',
      'm.purpose',
      'm.transaction_date',
      'i.schedule_date',
      'i.warehouse',
      'i.item_code',
      'i.item_name',
      'i.uom',
      'i.stock_uom',
      'i.qty',
      'i.stock_qty',
      'i.ordered_qty',
      'i.received_qty',
    ),
    input,
    'm.transaction_date',
    'i.id',
    (row) => [String(dateText(row.transaction_date)), String(row.line)],
  );
  const stores = await namesOf(
    knex,
    'warehouses',
    paged.rows.map((row) => str(row.warehouse)),
  );
  const rows = paged.rows.map((row) => {
    const stock = num(row.stock_qty);
    const ordered = num(row.ordered_qty);
    const received = num(row.received_qty);
    const toOrder = roundTo(Math.max(stock - ordered, 0), 6);
    const toReceive = roundTo(Math.max(stock - received, 0), 6);
    return {
      id: String(row.line),
      requestId: String(row.requestId),
      number: str(row.number),
      purpose: str(row.purpose),
      date: dateText(row.transaction_date),
      scheduleDate: dateText(row.schedule_date),
      warehouse: str(row.warehouse),
      warehouseName: stores.get(String(row.warehouse)) ?? null,
      itemCode: str(row.item_code),
      itemName: str(row.item_name),
      uom: str(row.uom),
      stockUom: str(row.stock_uom),
      qty: num(row.qty),
      stockQty: stock,
      orderedQty: ordered,
      receivedQty: received,
      toOrderQty: toOrder,
      toReceiveQty: toReceive,
      late:
        !!dateText(row.schedule_date) &&
        String(dateText(row.schedule_date)) < input.today &&
        toReceive > 0,
    };
  });
  return {
    rows,
    ...counted,
    nextCursor: paged.nextCursor,
    totals: {
      toOrderQty: sumOf(rows, 'toOrderQty'),
      toReceiveQty: sumOf(rows, 'toReceiveQty'),
    },
  };
}

function sumOf(rows: readonly Record<string, unknown>[], key: string): number {
  return roundTo(
    rows.reduce((total, row) => total + num(row[key]), 0),
    6,
  );
}

/**
 * "Hàng đã nhận chưa có hoá đơn": the provisional payable, line by line. The total is the one of the payable
 * (`isProvisional`) because the rows are built from the same open ledger entries: the open amount of a receipt is spread
 * over its lines not yet invoiced by their value, the last line taking the remainder to the đồng; a voucher that is not a
 * receipt (a provisional invoice) is a row of its own.
 */
async function unbilledReceipts(
  connection: DatabaseConnection,
  knex: Knex,
  input: ReportInput,
): Promise<ReportResult> {
  const { access, filters } = input;
  const prices = access.prices.purchaseReceipt;
  const visible: Visible = {
    purchaseInvoice: access.visible.purchaseInvoice,
    purchaseReceipt: access.visible.purchaseReceipt,
    landedCostVoucher: access.visible.landedCostVoucher,
  };
  const entries = (
    await payableEntries(connection, {
      today: input.today,
      companyCurrency: input.companyCurrency,
      supplier: filters.supplier,
      visible,
    })
  ).filter(
    (entry) =>
      entry.kind === 'unbilled' &&
      (!filters.from || (entry.date ?? '') >= filters.from) &&
      (!filters.to || (entry.date ?? '') <= filters.to),
  );
  const places = precisionOf(input.companyCurrency);
  const receiptIds = entries
    .filter((entry) => entry.voucherType === 'purchaseReceipt')
    .map((entry) => entry.voucherId);
  const heads = new Map<string, Row>();
  const lines = new Map<string, Row[]>();
  for (const part of inChunks(receiptIds)) {
    const found: Row[] = await knex('purchase_receipts')
      .whereIn('id', part)
      .select('id', 'number', 'supplier_name', 'posting_date');
    for (const row of found) heads.set(String(row.id), row);
    const items: Row[] = await knex('purchase_receipt_items')
      .whereIn('document_id', part)
      .whereRaw('qty > invoiced_qty + returned_qty')
      .orderBy('sort')
      .orderBy('id')
      .select(
        'id',
        'document_id',
        'item_code',
        'item_name',
        'warehouse',
        'uom',
        'qty',
        'invoiced_qty',
        'returned_qty',
        'base_net_amount',
      );
    for (const row of items) {
      const list = lines.get(String(row.document_id)) ?? [];
      list.push(row);
      lines.set(String(row.document_id), list);
    }
  }
  const out: Row[] = [];
  const names = new Map<string, string | null>();
  for (const entry of entries) {
    const head = heads.get(entry.voucherId);
    const own = lines.get(entry.voucherId) ?? [];
    const base = (entry: PayableEntry): number => entry.base;
    const weights = own.map((line) => {
      const qty = num(line.qty);
      const left = Math.max(
        qty - num(line.invoiced_qty) - num(line.returned_qty),
        0,
      );
      return qty ? (num(line.base_net_amount) * left) / qty : 0;
    });
    const weight = weights.reduce((a, b) => a + b, 0);
    const date = entry.date ?? dateText(head?.posting_date);
    const common = {
      supplier: entry.supplier,
      supplierName: str(head?.supplier_name),
      voucherType: entry.voucherType,
      voucherId: entry.voucherId,
      number: str(head?.number),
      date,
      daysWaiting: date
        ? Math.max(
            0,
            Math.round(
              (Date.parse(`${input.today}T00:00:00Z`) -
                Date.parse(`${date}T00:00:00Z`)) /
                86_400_000,
            ),
          )
        : null,
    };
    names.set(entry.supplier, common.supplierName);
    if (!own.length || !weight) {
      out.push({
        ...common,
        id: `${entry.voucherId}:`,
        itemCode: null,
        itemName: null,
        warehouse: null,
        warehouseName: null,
        uom: null,
        qty: null,
        returnedQty: null,
        invoicedQty: null,
        waitingQty: null,
        amount: prices ? roundTo(base(entry), places) : null,
      });
      continue;
    }
    let left = roundTo(base(entry), places);
    own.forEach((line, at) => {
      const part =
        at === own.length - 1
          ? left
          : roundTo(((weights[at] ?? 0) / weight) * base(entry), places);
      left = roundTo(left - part, places);
      const qty = num(line.qty);
      out.push({
        ...common,
        id: `${entry.voucherId}:${String(line.id)}`,
        itemCode: str(line.item_code),
        itemName: str(line.item_name),
        warehouse: str(line.warehouse),
        uom: str(line.uom),
        qty,
        returnedQty: num(line.returned_qty),
        invoicedQty: num(line.invoiced_qty),
        waitingQty: Math.max(
          qty - num(line.invoiced_qty) - num(line.returned_qty),
          0,
        ),
        amount: prices ? part : null,
      });
    });
  }
  for (let at = out.length - 1; at >= 0; at -= 1) {
    const row = out[at];
    if (
      (filters.item && row?.itemCode !== filters.item) ||
      (filters.warehouse && row?.warehouse !== filters.warehouse)
    )
      out.splice(at, 1);
  }
  const stores = await namesOf(
    knex,
    'warehouses',
    out.map((row) => str(row.warehouse)),
  );
  for (const row of out)
    row.warehouseName = stores.get(String(row.warehouse)) ?? null;
  out.sort(
    (a, b) =>
      (typeof a.date === 'string' ? a.date : '').localeCompare(
        typeof b.date === 'string' ? b.date : '',
      ) || String(a.id).localeCompare(String(b.id)),
  );
  return paged(out, input, {
    amount: prices ? sumOf(out, 'amount') : null,
  });
}

/** Folds a sorted, already built result into a page by position. */
function paged(
  all: Row[],
  input: ReportInput,
  totals: Record<string, number | null>,
): ReportResult {
  const capped = all.length > REPORT_CAP;
  const list = capped ? all.slice(0, REPORT_CAP) : all;
  const start = num(decode(input.cursor)?.[0] ?? 0);
  const limit = input.all ? REPORT_CAP : input.limit;
  const rows = list.slice(start, start + limit);
  return {
    rows,
    total: list.length,
    capped,
    nextCursor: start + limit < list.length ? encode(start + limit) : null,
    totals,
  };
}

type HistoryType = 'purchaseInvoice' | 'purchaseReceipt';

/** The purchases of an item: booked invoice lines (not returns) and the lines of receipts not yet invoiced. */
function historyUnion(
  knex: Knex,
  input: ReportInput,
  narrow?: (query: Knex.QueryBuilder) => void,
): Knex.QueryBuilder {
  const { access, filters } = input;
  const part = (type: HistoryType): Knex.QueryBuilder => {
    const invoice = type === 'purchaseInvoice';
    const query = knex(
      invoice ? 'purchase_invoice_items as i' : 'purchase_receipt_items as i',
    )
      .join(
        invoice ? 'purchase_invoices as h' : 'purchase_receipts as h',
        'h.id',
        'i.document_id',
      )
      .whereIn('h.status', ['approved', 'active', 'completed'])
      .where('h.is_return', false)
      .select(
        knex.raw('? as type', [type]),
        'h.id as doc',
        'h.number',
        'h.posting_date as day',
        'h.created_at as made',
        'h.supplier',
        'h.supplier_name',
        'i.id as line',
        'i.item_code',
        'i.item_name',
        'i.qty',
        'i.stock_qty',
        'i.uom',
        'i.stock_uom',
        'i.conversion_factor',
        'i.base_net_rate',
        'i.base_net_amount',
      );
    if (!invoice) void query.whereRaw('i.qty > i.invoiced_qty');
    // An opening invoice (the balance brought forward) is no purchase, and its lines name no item.
    if (invoice) void query.where('h.is_opening', false);
    void query.whereNotNull('i.item_code');
    scoped(query, 'h.id', access.visible[type]);
    dateRange(query, 'h.posting_date', filters);
    if (filters.supplier) void query.where('h.supplier', filters.supplier);
    if (filters.item) void query.where('i.item_code', filters.item);
    if (filters.itemGroup) void query.where('i.item_group', filters.itemGroup);
    return query;
  };
  const union = knex.unionAll([
    part('purchaseInvoice'),
    part('purchaseReceipt'),
  ]);
  const query = knex.from(union.as('u'));
  narrow?.(query);
  return query;
}

/** Price of a group of lines per stock unit: the money over the stock quantity. */
function perStockUnit(lines: readonly Row[]): number | null {
  const stock = lines.reduce((total, line) => total + num(line.stock_qty), 0);
  const money = lines.reduce(
    (total, line) => total + num(line.base_net_amount),
    0,
  );
  if (stock > 0) return roundTo(money / stock, 6);
  const first = lines[0];
  return first
    ? roundTo(num(first.base_net_rate) / (num(first.conversion_factor) || 1), 6)
    : null;
}

/** The line of the last purchase among some lines (the document with the highest number), and its price per stock unit. */
function lastLineOf(lines: readonly Row[]): Row | undefined {
  return [...lines]
    .sort(
      (a, b) =>
        new Date(a.made as string).getTime() -
          new Date(b.made as string).getTime() ||
        String(a.number).localeCompare(String(b.number)) ||
        String(a.line).localeCompare(String(b.line)),
    )
    .at(-1);
}
const lineRatePerStockUnit = (line: Row | undefined): number | null =>
  line
    ? roundTo(num(line.base_net_rate) / (num(line.conversion_factor) || 1), 6)
    : null;

/** First day of the month `back` months before the one of `day`. */
function monthsBack(day: string, back: number): string {
  const total =
    Number(day.slice(0, 4)) * 12 + (Number(day.slice(5, 7)) - 1) - back;
  const year = Math.floor(total / 12);
  return `${String(year).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

const HISTORY_MONTHS = 6;

/**
 * "Lịch sử mua theo mặt hàng": one row per item with the last date and price (per stock unit), the six monthly prices
 * for the small line, the change against the purchase before it and the cheaper price another supplier gave in those six
 * months. With `detail` the purchases of the item one by one (the row that opens). The six months end at `to` (or today).
 */
async function itemHistory(
  knex: Knex,
  input: ReportInput,
): Promise<ReportResult> {
  const { access, filters } = input;
  if (filters.detail) return itemPurchases(knex, input);
  const prices = access.prices.purchaseInvoice && access.prices.purchaseReceipt;
  const groups = (): Knex.QueryBuilder =>
    knex.from(historyUnion(knex, input).as('g')).groupBy('g.item_code');
  const counted = await cappedCount(knex, groups);
  const limit = input.all ? REPORT_CAP : input.limit;
  const cursor = decode(input.cursor);
  const query = groups()
    .select(
      'g.item_code',
      knex.raw('MAX(g.item_name) as item_name'),
      knex.raw('MAX(g.day) as last_day'),
      // Documents, not their lines: an item twice on one invoice was bought once.
      knex.raw('COUNT(DISTINCT g.doc) as times'),
    )
    .orderBy('g.item_code')
    .limit(limit + 1);
  if (cursor?.[0] !== undefined)
    void query.where('g.item_code', '>', String(cursor[0]));
  const found = (await query) as Row[];
  const more = found.length > limit;
  const page = more ? found.slice(0, limit) : found;
  const lastRow = page[page.length - 1];
  const asOf = filters.to ?? input.today;
  const windowStart = monthsBack(asOf, HISTORY_MONTHS - 1);
  const months = Array.from({ length: HISTORY_MONTHS }, (_, at) =>
    monthsBack(asOf, HISTORY_MONTHS - 1 - at).slice(0, 7),
  );
  const byItem = new Map<string, Row[]>();
  const codes = page.map((row) => String(row.item_code));
  for (const part of inChunks(codes)) {
    const lines = await rowsOf(
      historyUnion(knex, input, (query) => {
        void query
          .whereIn('u.item_code', part)
          .where('u.day', '>=', windowStart);
      }).select('u.*'),
    );
    for (const line of lines) {
      const list = byItem.get(String(line.item_code)) ?? [];
      list.push(line);
      byItem.set(String(line.item_code), list);
    }
  }
  const older = page.filter(
    (row) => String(dateText(row.last_day)) < windowStart,
  );
  const wanted = new Set(
    older.map(
      (row) => `${String(row.item_code)}|${String(dateText(row.last_day))}`,
    ),
  );
  for (const part of inChunks(older.map((row) => String(row.item_code)))) {
    const days = [
      ...new Set(
        older
          .filter((row) => part.includes(String(row.item_code)))
          .map((row) => String(dateText(row.last_day))),
      ),
    ];
    const lines = await rowsOf(
      historyUnion(knex, input, (query) => {
        void query.whereIn('u.item_code', part).whereIn('u.day', days);
      }).select('u.*'),
    );
    for (const line of lines)
      if (
        wanted.has(`${String(line.item_code)}|${String(dateText(line.day))}`)
      ) {
        const list = byItem.get(String(line.item_code)) ?? [];
        list.push(line);
        byItem.set(String(line.item_code), list);
      }
  }
  // The purchase just before the last one, however long ago: the day, then the lines of that day.
  const priorRate = new Map<string, number | null>();
  const lastDayOf = new Map(
    page.map((row) => [String(row.item_code), String(dateText(row.last_day))]),
  );
  for (const part of inChunks(codes)) {
    const bindings = part.flatMap((code) => [code, lastDayOf.get(code) ?? '']);
    const cases = part.map(() => 'when ? then ?').join(' ');
    const days = await rowsOf(
      historyUnion(knex, input, (query) => {
        void query
          .whereIn('u.item_code', part)
          // Compared as text: the case gives the bound day as text, and PostgreSQL has no `date < text` (SQLite keeps days as text).
          .whereRaw(
            `cast(u.day as char(10)) < (case u.item_code ${cases} end)`,
            bindings,
          )
          .groupBy('u.item_code');
      }).select('u.item_code', knex.raw('MAX(u.day) as prior_day')),
    );
    if (!days.length) continue;
    const wantedDays = [
      ...new Set(days.map((row) => String(dateText(row.prior_day)))),
    ];
    const pairs = new Set(
      days.map(
        (row) => `${String(row.item_code)}|${String(dateText(row.prior_day))}`,
      ),
    );
    const found = await rowsOf(
      historyUnion(knex, input, (query) => {
        void query
          .whereIn(
            'u.item_code',
            days.map((row) => String(row.item_code)),
          )
          .whereIn('u.day', wantedDays);
      }).select('u.*'),
    );
    const grouped = new Map<string, Row[]>();
    for (const line of found) {
      const key = `${String(line.item_code)}|${String(dateText(line.day))}`;
      if (!pairs.has(key)) continue;
      grouped.set(key, [...(grouped.get(key) ?? []), line]);
    }
    for (const [key, list] of grouped)
      priorRate.set(
        key.split('|')[0] ?? '',
        lineRatePerStockUnit(lastLineOf(list)),
      );
  }
  const rows = page.map((row) => {
    const code = String(row.item_code);
    const lastDay = String(dateText(row.last_day));
    const lines = byItem.get(code) ?? [];
    const lastLines = lines.filter((line) => dateText(line.day) === lastDay);
    // The last price is the price on the line of the last purchase (of that day, the document with the highest number), per stock
    // unit, whose name goes with it: never an average of the day's lines, and not the money over the quantity.
    const lastLine = lastLineOf(lastLines);
    const lastRate = lineRatePerStockUnit(lastLine);
    const lastSupplier = lastLine ?? lastLines[0];
    const beforeRate = priorRate.get(code) ?? null;
    const series = months.map((month) => {
      const own = lines.filter((line) =>
        String(dateText(line.day)).startsWith(month),
      );
      return own.length ? perStockUnit(own) : null;
    });
    let cheaper: Row | null = null;
    let cheaperRate: number | null = null;
    for (const line of lines) {
      if (line.supplier === lastSupplier?.supplier) continue;
      const rate = perStockUnit([line]);
      if (
        rate !== null &&
        lastRate !== null &&
        rate < lastRate &&
        (cheaperRate === null || rate < cheaperRate)
      ) {
        cheaper = line;
        cheaperRate = rate;
      }
    }
    return {
      id: code,
      itemCode: code,
      itemName: str(row.item_name),
      times: num(row.times),
      lastDate: lastDay,
      lastSupplier: str(lastSupplier?.supplier_name),
      lastNumber: str(lastLine?.number),
      stockUom: str(lastLine?.stock_uom),
      lastRate: prices ? lastRate : null,
      series: prices ? series : null,
      changePercent:
        prices && lastRate !== null && beforeRate
          ? roundTo(((lastRate - beforeRate) / beforeRate) * 100, 2)
          : null,
      cheaperSupplier: prices && cheaper ? str(cheaper.supplier_name) : null,
      cheaperRate: prices && cheaper ? cheaperRate : null,
      cheaperDate: prices && cheaper ? dateText(cheaper.day) : null,
    };
  });
  return {
    rows,
    ...counted,
    nextCursor: more && lastRow ? encode(String(lastRow.item_code)) : null,
    totals: {},
    columns: months,
  };
}

/** The purchases of one item, newest last: the row of `itemHistory` that opens. */
async function itemPurchases(
  knex: Knex,
  input: ReportInput,
): Promise<ReportResult> {
  const { access } = input;
  const build = (): Knex.QueryBuilder => historyUnion(knex, input);
  const counted = await cappedCount(knex, () => build());
  const found = await keysetPage(
    build().select('u.*'),
    input,
    'u.day',
    'u.line',
    (row) => [String(dateText(row.day)), String(row.line)],
  );
  const rows = found.rows.map((row) => {
    const type = String(row.type) as HistoryType;
    const prices = access.prices[type];
    const factor = num(row.conversion_factor) || 1;
    return {
      id: `${String(row.type)}:${String(row.line)}`,
      type,
      documentId: String(row.doc),
      number: str(row.number),
      date: dateText(row.day),
      supplier: str(row.supplier),
      supplierName: str(row.supplier_name),
      itemCode: str(row.item_code),
      itemName: str(row.item_name),
      qty: num(row.qty),
      uom: str(row.uom),
      rate: prices ? num(row.base_net_rate) : null,
      rateByStockUnit: prices
        ? roundTo(num(row.base_net_rate) / factor, 6)
        : null,
      amount: prices ? num(row.base_net_amount) : null,
    };
  });
  const priced = rows.flatMap((row) =>
    row.rateByStockUnit === null ? [] : [row.rateByStockUnit],
  );
  return {
    rows,
    ...counted,
    nextCursor: found.nextCursor,
    totals: {
      lowest: priced.length ? Math.min(...priced) : null,
      highest: priced.length ? Math.max(...priced) : null,
    },
  };
}

interface AnalysisSource {
  readonly items: string;
  readonly head: string;
  readonly date: string;
  readonly statuses: readonly string[];
}
const SOURCES: Readonly<Record<AnalysisDocument, AnalysisSource>> = {
  purchaseOrder: {
    items: 'purchase_order_items',
    head: 'purchase_orders',
    date: 'h.transaction_date',
    statuses: ['approved', 'active', 'completed', 'closed'],
  },
  purchaseReceipt: {
    items: 'purchase_receipt_items',
    head: 'purchase_receipts',
    date: 'h.posting_date',
    statuses: ['approved', 'active', 'completed'],
  },
  purchaseInvoice: {
    items: 'purchase_invoice_items',
    head: 'purchase_invoices',
    date: 'h.posting_date',
    statuses: ['approved', 'active', 'completed'],
  },
};

const BY: Readonly<Record<string, string>> = {
  supplier: 'h.supplier',
  supplierGroup: 's.supplier_group',
  item: 'i.item_code',
  itemGroup: 'i.item_group',
};

const periodOf = (
  month: string,
  period: 'month' | 'quarter' | 'year',
): string => {
  if (period === 'month') return month;
  if (period === 'year') return month.slice(0, 4);
  const quarter = Math.ceil(Number(month.slice(5, 7)) / 3);
  return `${month.slice(0, 4)}-Q${quarter}`;
};

/**
 * "Phân tích mua hàng" (the way ERPNext's "Purchase Analytics" adds up): the approved orders, receipts or invoices (a
 * return takes away from what it returns, an opening invoice is left out) by supplier, supplier group, item or item group,
 * across months, quarters or years, as the net money in the company currency or the quantity in the stock unit. One
 * grouped statement by (row, month), folded to the period in memory.
 */
async function analysis(knex: Knex, input: ReportInput): Promise<ReportResult> {
  const { access, filters } = input;
  const docType = filters.docType ?? 'purchaseInvoice';
  const source = SOURCES[docType];
  const measure = filters.measure ?? 'value';
  const seesMoney = access.prices[docType];
  const money = measure === 'value';
  const hidden = money && !seesMoney;
  const by = filters.by ?? 'supplier';
  const period = filters.period ?? 'month';
  const dimension = BY[by] ?? 'h.supplier';
  const month = `substr(cast(${source.date} as text), 1, 7)`;
  const query = knex(`${source.items} as i`)
    .join(`${source.head} as h`, 'h.id', 'i.document_id')
    .whereIn('h.status', source.statuses);
  if (by === 'supplierGroup')
    void query.leftJoin('suppliers as s', 's.id', 'h.supplier');
  if (docType === 'purchaseInvoice') void query.where('h.is_opening', false);
  scoped(query, 'h.id', access.visible[docType]);
  dateRange(query, source.date, filters);
  if (filters.supplier) void query.where('h.supplier', filters.supplier);
  if (filters.item) void query.where('i.item_code', filters.item);
  if (filters.itemGroup) void query.where('i.item_group', filters.itemGroup);
  // A paper with several items stands on several rows: the total line counts each paper once, not the sum of the rows.
  const count = query
    .clone()
    .select(knex.raw('COUNT(DISTINCT h.id) as documents'));
  const counted = (await count) as Row[];
  void query
    .select(
      knex.raw(`${dimension} as dim`),
      knex.raw(`${month} as month`),
      knex.raw(
        hidden
          ? '0 as amount'
          : `SUM(${money ? 'i.base_net_amount' : 'i.stock_qty'}) as amount`,
      ),
      knex.raw('SUM(i.stock_qty) as qty'),
      knex.raw('COUNT(DISTINCT h.id) as documents'),
    )
    .groupByRaw(`${dimension}, ${month}`);
  const grouped = (await query) as Row[];
  const map = new Map<
    string,
    { amount: Record<string, number>; qty: number; documents: number }
  >();
  const periods = new Set<string>();
  for (const row of grouped) {
    const key = str(row.dim) ?? '';
    const at = periodOf(String(row.month), period);
    periods.add(at);
    const one = map.get(key) ?? { amount: {}, qty: 0, documents: 0 };
    one.amount[at] = roundTo((one.amount[at] ?? 0) + num(row.amount), 6);
    one.qty = roundTo(one.qty + num(row.qty), 6);
    one.documents += num(row.documents);
    map.set(key, one);
  }
  const labels = await labelsOf(knex, by, [...map.keys()]);
  const rows: Row[] = [...map.entries()]
    .map(([key, one]) => ({
      id: key,
      key,
      label: labels.get(key) ?? key,
      amounts: hidden ? null : one.amount,
      total: hidden
        ? null
        : roundTo(
            Object.values(one.amount).reduce((a, b) => a + b, 0),
            6,
          ),
      qty: one.qty,
      documents: one.documents,
    }))
    .sort(
      (a, b) =>
        num(b.total) - num(a.total) ||
        String(a.label).localeCompare(String(b.label), 'vi') ||
        String(a.id).localeCompare(String(b.id)),
    );
  // The total line adds each period as well as the whole, under the period's own key.
  const result = paged(rows, input, {
    total: hidden ? null : sumOf(rows, 'total'),
    documents: num(counted[0]?.documents),
    ...(hidden
      ? {}
      : Object.fromEntries(
          [...periods].map((at) => [
            at,
            roundTo(
              rows.reduce(
                (sum, row) =>
                  sum + num((row.amounts as Record<string, number>)[at]),
                0,
              ),
              6,
            ),
          ]),
        )),
  });
  return { ...result, columns: [...periods].sort() };
}

async function labelsOf(
  knex: Knex,
  by: string,
  keys: readonly string[],
): Promise<Map<string, string>> {
  const table =
    by === 'supplier' || by === 'supplierGroup'
      ? by === 'supplier'
        ? 'suppliers'
        : 'supplier_groups'
      : by === 'item'
        ? 'items'
        : 'item_groups';
  return namesOf(knex, table, keys);
}

/** "So sánh báo giá": the lines of live supplier quotations by item, the lowest price (per stock unit) marked. */
async function quotationComparison(
  knex: Knex,
  input: ReportInput,
): Promise<ReportResult> {
  const { access, filters } = input;
  const prices = access.prices.supplierQuotation;
  const build = (): Knex.QueryBuilder => {
    const query = knex('supplier_quotation_items as i')
      .join('supplier_quotations as q', 'q.id', 'i.document_id')
      .whereIn('q.status', ['approved', 'active', 'completed']);
    scoped(query, 'q.id', access.visible.supplierQuotation);
    dateRange(query, 'q.transaction_date', filters);
    if (filters.supplier) void query.where('q.supplier', filters.supplier);
    if (filters.item) void query.where('i.item_code', filters.item);
    if (filters.itemGroup) void query.where('i.item_group', filters.itemGroup);
    return query;
  };
  const counted = await cappedCount(knex, build);
  const found = await keysetPage(
    build().select(
      'i.id as line',
      'q.id as quotationId',
      'q.number',
      'q.supplier',
      'q.supplier_name',
      'q.transaction_date',
      'q.valid_till',
      'q.delivery_days',
      'i.item_code',
      'i.item_name',
      'i.qty',
      'i.uom',
      'i.conversion_factor',
      'i.base_net_rate',
      'i.base_net_amount',
      'i.lead_time_days',
    ),
    input,
    'i.item_code',
    'i.id',
    (row) => [String(row.item_code), String(row.line)],
  );
  const lowest = new Map<string, number>();
  if (prices) {
    const codes = [...new Set(found.rows.map((row) => String(row.item_code)))];
    for (const part of inChunks(codes)) {
      const mins: Row[] = await build()
        .whereIn('i.item_code', part)
        .groupBy('i.item_code')
        .select(
          'i.item_code',
          knex.raw(
            'MIN(i.base_net_rate / CASE WHEN i.conversion_factor > 0 THEN i.conversion_factor ELSE 1 END) as low',
          ),
        );
      for (const row of mins) lowest.set(String(row.item_code), num(row.low));
    }
  }
  const rows = found.rows.map((row) => {
    const factor = num(row.conversion_factor) || 1;
    const perStock = num(row.base_net_rate) / factor;
    const low = lowest.get(String(row.item_code));
    return {
      id: String(row.line),
      quotationId: String(row.quotationId),
      number: str(row.number),
      supplier: str(row.supplier),
      supplierName: str(row.supplier_name),
      date: dateText(row.transaction_date),
      validTill: dateText(row.valid_till),
      expired:
        !!dateText(row.valid_till) &&
        String(dateText(row.valid_till)) < input.today,
      deliveryDays: row.lead_time_days ?? row.delivery_days ?? null,
      itemCode: str(row.item_code),
      itemName: str(row.item_name),
      qty: num(row.qty),
      uom: str(row.uom),
      rate: prices ? num(row.base_net_rate) : null,
      rateByStockUnit: prices ? roundTo(perStock, 6) : null,
      amount: prices ? num(row.base_net_amount) : null,
      lowest:
        prices && low !== undefined ? Math.abs(perStock - low) < 1e-6 : null,
    };
  });
  return { rows, ...counted, nextCursor: found.nextCursor, totals: {} };
}

/**
 * What a person reads in place of the ids a row carries (MH4f): `itemCode` of a row is the item's id (the filters and the
 * tests use it), so the item's own code goes in `itemNo` and the name of a unit in `uomName` / `stockUomName`.
 */
async function readable(
  knex: Knex,
  result: ReportResult,
): Promise<ReportResult> {
  const items = new Set<string>();
  const units = new Set<string>();
  for (const row of result.rows) {
    if (typeof row.itemCode === 'string' && row.itemCode)
      items.add(row.itemCode);
    for (const key of ['uom', 'stockUom'])
      if (typeof row[key] === 'string' && row[key]) units.add(String(row[key]));
  }
  const codes = new Map<string, string>();
  for (const part of inChunks([...items])) {
    const found: Row[] = await knex('items')
      .whereIn('id', part)
      .select('id', 'code');
    for (const row of found)
      if (typeof row.code === 'string' && row.code)
        codes.set(String(row.id), row.code);
  }
  const unitNames = await namesOf(knex, 'uoms', [...units]);
  for (const row of result.rows) {
    if (typeof row.itemCode === 'string')
      row.itemNo = codes.get(row.itemCode) ?? null;
    if (typeof row.uom === 'string')
      row.uomName = unitNames.get(row.uom) ?? row.uom;
    if (typeof row.stockUom === 'string')
      row.stockUomName = unitNames.get(row.stockUom) ?? row.stockUom;
  }
  return result;
}

/** Runs one report. The caller has already checked `purchasing.reports` and read what the person may see. */
export async function runReport(
  connection: DatabaseConnection,
  key: ReportKey,
  input: ReportInput,
): Promise<ReportResult> {
  const knex = await connection.client<Knex>();
  return readable(knex, await runOne(knex, connection, key, input));
}

async function runOne(
  knex: Knex,
  connection: DatabaseConnection,
  key: ReportKey,
  input: ReportInput,
): Promise<ReportResult> {
  switch (key) {
    case 'openOrders':
      return openOrders(knex, input);
    case 'openRequests':
      return openRequests(knex, input);
    case 'unbilledReceipts':
      return unbilledReceipts(connection, knex, input);
    case 'itemHistory':
      return itemHistory(knex, input);
    case 'analysis':
      return analysis(knex, input);
    case 'quotationComparison':
      return quotationComparison(knex, input);
  }
}
