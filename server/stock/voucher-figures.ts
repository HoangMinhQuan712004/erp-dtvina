/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-misused-promises -- raw knex rows, narrowed by text() and numberOf() */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { reconciliationVoucher } from './count.js';
import {
  STOCK_ENTRY,
  STOCK_ENTRY_COLLECTION,
  STOCK_ENTRY_ITEMS_COLLECTION,
  STOCK_RECONCILIATION,
  STOCK_RECONCILIATION_COLLECTION,
  STOCK_RECONCILIATION_ITEMS_COLLECTION,
} from './documents.js';
import { methodOfItem, readStockContext } from './context.js';
import { entryVoucher } from './entry.js';
import { stockError } from './errors.js';
import { buildStockGl } from './gl.js';
import type { StockLedgerService, WrittenRow } from './ledger.js';
import {
  dateText,
  numberOf,
  roundTo,
  text,
  type Row,
} from './voucher-common.js';

/**
 * The figures the screens of the vouchers read, one call per voucher (performance.md): what the source warehouse holds and what the other
 * warehouses hold, the cost an issue is estimated at (and whether it is only provisional), the shortage per line, the other drafts that
 * touch the same warehouse, the list a count fetches from a warehouse, the progress of a count, and the entries a draft would make.
 */

export interface ContextLine {
  readonly itemCode: string;
  readonly warehouse?: string | null;
  readonly qty?: number | null;
}

/** Past this many rows a fetch of a count is cut (the screen says so): a count of more is done by warehouse and group. */
export const FETCH_LIMIT = 2000;

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

export interface ContextView {
  readonly itemCode: string;
  readonly warehouse: string | null;
  readonly onHand: number;
  readonly otherWarehouses: readonly {
    readonly warehouse: string;
    readonly qty: number;
  }[];
  readonly estimatedRate: number;
  readonly provisional: boolean;
  readonly shortBy: number;
  readonly drafts: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly type: string;
    readonly qty: number;
  }[];
}

export async function entryContext(
  connection: DatabaseConnection,
  input: {
    readonly lines: readonly ContextLine[];
    readonly excludeId?: string | null;
  },
): Promise<{ readonly lines: readonly ContextView[] }> {
  const knex = await connection.client<Knex>();
  const codes = [...new Set(input.lines.map((line) => line.itemCode))];
  if (!codes.length) return { lines: [] };
  const bins = await knex('stock_bins')
    .whereIn('item_code', codes)
    .where('actual_qty', '<>', 0)
    .select('item_code', 'warehouse', 'actual_qty', 'valuation_rate');
  const items = await knex('items')
    .whereIn('id', codes)
    .select('id', 'valuation_rate', 'valuation_method');
  const itemRate = new Map(
    items.map((row) => [String(row.id), numberOf(row.valuation_rate)]),
  );
  // Every item follows the method of the company (owner order 20/12/2026); an older item may carry its own.
  const stockContext = await readStockContext(connection);
  const method = new Map(
    items.map((row) => [
      String(row.id),
      methodOfItem(
        { valuationMethod: text(row.valuation_method) },
        stockContext,
      ),
    ]),
  );
  // The drafts of entries and counts that touch the same item and warehouse, other than the one being edited.
  const warehouses = [
    ...new Set(
      input.lines
        .map((line) => line.warehouse)
        .filter((id): id is string => !!id),
    ),
  ];
  const drafts: Row[] = [];
  if (warehouses.length) {
    const entryRows = await knex(`${snake(STOCK_ENTRY_ITEMS_COLLECTION)} as i`)
      .join(`${snake(STOCK_ENTRY_COLLECTION)} as h`, 'h.id', 'i.document_id')
      .where('h.status', 'draft')
      .whereIn('i.item_code', codes)
      .where((q) =>
        q
          .whereIn('i.s_warehouse', warehouses)
          .orWhereIn('i.t_warehouse', warehouses),
      )
      .modify((q) => {
        if (input.excludeId) q.whereNot('h.id', input.excludeId);
      })
      .select(
        'h.id as id',
        'h.number as number',
        'i.item_code as item',
        'i.s_warehouse as s',
        'i.t_warehouse as t',
        // Stock figures are in the stock unit, whatever unit the draft line is written in.
        knex.raw('coalesce(i.transfer_qty, i.qty) as qty'),
      );
    for (const row of entryRows) {
      for (const warehouse of [text(row.s), text(row.t)])
        if (warehouse) drafts.push({ ...row, type: STOCK_ENTRY, warehouse });
    }
    const countRows = await knex(
      `${snake(STOCK_RECONCILIATION_ITEMS_COLLECTION)} as i`,
    )
      .join(
        `${snake(STOCK_RECONCILIATION_COLLECTION)} as h`,
        'h.id',
        'i.document_id',
      )
      .where('h.status', 'draft')
      .whereIn('i.item_code', codes)
      .whereIn('i.warehouse', warehouses)
      .modify((q) => {
        if (input.excludeId) q.whereNot('h.id', input.excludeId);
      })
      .select(
        'h.id as id',
        'h.number as number',
        'i.item_code as item',
        'i.warehouse as warehouse',
        'i.qty as qty',
      );
    for (const row of countRows)
      drafts.push({ ...row, type: STOCK_RECONCILIATION });
  }
  return {
    lines: input.lines.map((line) => {
      const mine = bins.filter((bin) => bin.item_code === line.itemCode);
      const here = mine.find((bin) => bin.warehouse === line.warehouse);
      const onHand = numberOf(here?.actual_qty);
      const binRate = numberOf(here?.valuation_rate);
      const estimated =
        binRate > 0 ? binRate : (itemRate.get(line.itemCode) ?? 0);
      // The estimate is firm only for a running average; FIFO and the period methods settle it at posting.
      const provisional =
        !(binRate > 0) ||
        (method.get(line.itemCode) ?? 'Moving Average') !== 'Moving Average';
      const qty = line.qty ?? 0;
      return {
        itemCode: line.itemCode,
        warehouse: line.warehouse ?? null,
        onHand,
        otherWarehouses: mine
          .filter((bin) => bin.warehouse !== line.warehouse)
          .map((bin) => ({
            warehouse: String(bin.warehouse),
            qty: numberOf(bin.actual_qty),
          })),
        estimatedRate: roundTo(estimated, 6),
        provisional,
        shortBy: line.warehouse && qty > onHand ? roundTo(qty - onHand, 9) : 0,
        drafts: drafts
          .filter(
            (row) =>
              row.item === line.itemCode && row.warehouse === line.warehouse,
          )
          .map((row) => ({
            id: String(row.id),
            number: text(row.number),
            type: String(row.type),
            qty: numberOf(row.qty),
          })),
      };
    }),
  };
}

/** What a list of stock entries shows besides the header: the warehouses the lines touch and, for a draft, how many lines are short. */
export interface EntryListFigures {
  readonly fromWarehouses: readonly string[];
  readonly toWarehouses: readonly string[];
  readonly shortLines: number;
}

/**
 * The figures for the vouchers of ONE page of the entry list, in one query however many vouchers there are (performance.md): the lines of
 * the vouchers joined to the bin of their source warehouse. A line is short when its source warehouse holds less than it takes; a voucher
 * that is not a draft has none (its stock is posted). Warehouses come from the lines, so an entry whose header has none still shows them.
 */
export async function entryListFigures(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<Record<string, EntryListFigures>> {
  const found: Record<string, EntryListFigures> = {};
  const unique = [...new Set(ids)];
  if (!unique.length) return found;
  const knex = await connection.client<Knex>();
  const rows = await knex(`${snake(STOCK_ENTRY_ITEMS_COLLECTION)} as i`)
    .join(`${snake(STOCK_ENTRY_COLLECTION)} as h`, 'h.id', 'i.document_id')
    .leftJoin('stock_bins as b', function join() {
      this.on('b.item_code', 'i.item_code').andOn(
        'b.warehouse',
        'i.s_warehouse',
      );
    })
    .whereIn('h.id', unique)
    .select(
      'h.id as id',
      'h.status as status',
      'i.s_warehouse as s',
      'i.t_warehouse as t',
      knex.raw('coalesce(i.transfer_qty, i.qty) as qty'),
      'b.actual_qty as onHand',
    );
  const from = new Map<string, Set<string>>();
  const to = new Map<string, Set<string>>();
  const short = new Map<string, number>();
  for (const row of rows) {
    const id = String(row.id);
    if (text(row.s))
      (from.get(id) ?? from.set(id, new Set()).get(id)!).add(text(row.s)!);
    if (text(row.t))
      (to.get(id) ?? to.set(id, new Set()).get(id)!).add(text(row.t)!);
    if (
      row.status === 'draft' &&
      text(row.s) &&
      numberOf(row.qty) > numberOf(row.onHand)
    )
      short.set(id, (short.get(id) ?? 0) + 1);
  }
  for (const id of unique)
    found[id] = {
      fromWarehouses: [...(from.get(id) ?? [])],
      toWarehouses: [...(to.get(id) ?? [])],
      shortLines: short.get(id) ?? 0,
    };
  return found;
}

export interface ResolvedOpeningRow {
  readonly itemCode: string | null;
  readonly itemName: string | null;
  readonly stockUom: string | null;
  readonly warehouse: string | null;
  readonly warehouseName: string | null;
  /** The day of the first movement of the pair, when it has moved: an opening stock cannot go on it. */
  readonly since: string | null;
}

/**
 * Rows pasted from a sheet into an opening stock: each item (by code or by name) and each warehouse (by id or by name) is found, and the
 * day of the first movement of every pair is given, in three queries however many rows (performance.md). A text that matches nothing, or
 * more than one name, comes back null: the screen says which rows it could not place.
 */
export async function resolveOpeningRows(
  connection: DatabaseConnection,
  rows: readonly {
    readonly item: string;
    readonly warehouse?: string | null;
  }[],
): Promise<{ readonly rows: readonly ResolvedOpeningRow[] }> {
  const knex = await connection.client<Knex>();
  const lower = (value: string): string => value.trim().toLowerCase();
  const itemKeys = [
    ...new Set(rows.map((row) => row.item.trim()).filter(Boolean)),
  ];
  const houseKeys = [
    ...new Set(rows.map((row) => (row.warehouse ?? '').trim()).filter(Boolean)),
  ];
  const items = itemKeys.length
    ? await knex('items')
        .where('is_stock_item', true)
        .where((q) =>
          q
            .whereIn('id', itemKeys)
            .orWhereIn('code', itemKeys)
            .orWhereIn(knex.raw('lower(name)') as never, itemKeys.map(lower)),
        )
        .select('id', 'name', 'uom')
    : [];
  const houses = houseKeys.length
    ? await knex('warehouses')
        .where((q) =>
          q
            .whereIn('id', houseKeys)
            .orWhereIn(knex.raw('lower(name)') as never, houseKeys.map(lower)),
        )
        .select('id', 'name')
    : [];
  const pick = (list: readonly Row[], key: string): Row | undefined => {
    const byId = list.find(
      (row) => String(row.id) === key.trim() || text(row.code) === key.trim(),
    );
    if (byId) return byId;
    const named = list.filter(
      (row) => lower(String(text(row.name) ?? '')) === lower(key),
    );
    return named.length === 1 ? named[0] : undefined;
  };
  const placed = rows.map((row) => ({
    item: pick(items, row.item),
    warehouse: row.warehouse ? pick(houses, row.warehouse) : undefined,
  }));
  const codes = [
    ...new Set(
      placed
        .map((row) => (row.item ? String(row.item.id) : ''))
        .filter(Boolean),
    ),
  ];
  const ids = [
    ...new Set(
      placed
        .map((row) => (row.warehouse ? String(row.warehouse.id) : ''))
        .filter(Boolean),
    ),
  ];
  const moved = new Map<string, string>();
  if (codes.length && ids.length) {
    const firsts = await knex('stock_ledger_entries')
      .whereIn('item_code', codes)
      .whereIn('warehouse', ids)
      .where('is_cancelled', false)
      .groupBy('item_code', 'warehouse')
      .select('item_code', 'warehouse')
      .min('posting_date as since');
    for (const row of firsts)
      moved.set(
        `${String(row.item_code)}\u0000${String(row.warehouse)}`,
        dateText(row.since) ?? '',
      );
  }
  return {
    rows: placed.map((row) => ({
      itemCode: row.item ? String(row.item.id) : null,
      itemName: row.item ? text(row.item.name) : null,
      stockUom: row.item ? text(row.item.uom) : null,
      warehouse: row.warehouse ? String(row.warehouse.id) : null,
      warehouseName: row.warehouse ? text(row.warehouse.name) : null,
      since:
        row.item && row.warehouse
          ? (moved.get(
              `${String(row.item.id)}\u0000${String(row.warehouse.id)}`,
            ) ?? null)
          : null,
    })),
  };
}

/** "Lấy hàng từ kho": the items a warehouse holds (of a group, or the ones named), with their book figure, for a count to start from. */
export async function fetchForCount(
  connection: DatabaseConnection,
  input: {
    readonly warehouse: string;
    readonly itemGroup?: string | null;
    readonly items?: readonly string[];
    readonly skipZero?: boolean;
  },
): Promise<{
  readonly rows: readonly {
    readonly itemCode: string;
    readonly itemName: string;
    readonly warehouse: string;
    readonly bookQty: number;
    readonly valuationRate: number;
    readonly stockUom: string | null;
    /** An item kept by batch comes one row per batch (ERPNext `get_items` of the Stock Reconciliation). */
    readonly batchNo: string | null;
  }[];
  readonly truncated: boolean;
  readonly drafts: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly type: string;
  }[];
}> {
  const knex = await connection.client<Knex>();
  const query = knex('stock_bins as b')
    .join('items as i', 'i.id', 'b.item_code')
    .where('b.warehouse', input.warehouse)
    .where('i.is_stock_item', true)
    .orderBy('i.name')
    .orderBy('b.item_code')
    .limit(FETCH_LIMIT + 1)
    .select(
      'b.item_code as code',
      'i.name as name',
      'b.actual_qty as qty',
      'b.valuation_rate as rate',
      'i.uom as uom',
      'i.has_batch_no as batched',
    );
  if (input.skipZero) query.where('b.actual_qty', '<>', 0);
  if (input.itemGroup) query.where('i.item_group', input.itemGroup);
  if (input.items?.length) query.whereIn('b.item_code', [...input.items]);
  const bins = (await query) as Row[];
  // An item kept by batch: one row per batch of the warehouse, with the batch's own quantity and cost; none when the warehouse holds no batch.
  const batched = bins.filter(
    (row) => row.batched === true || row.batched === 1,
  );
  const perBatch = new Map<string, Row[]>();
  if (batched.length) {
    const lots = await knex('stock_batch_bins')
      .where('warehouse', input.warehouse)
      .whereIn(
        'item_code',
        batched.map((row) => String(row.code)),
      )
      .orderBy('batch_no')
      .select('item_code', 'batch_no', 'actual_qty', 'valuation_rate');
    for (const lot of lots) {
      if (input.skipZero && numberOf(lot.actual_qty) === 0) continue;
      const key = String(lot.item_code);
      perBatch.set(key, [...(perBatch.get(key) ?? []), lot]);
    }
  }
  const found: Row[] = bins.flatMap((row) =>
    row.batched === true || row.batched === 1
      ? (perBatch.get(String(row.code)) ?? []).map((lot) => ({
          ...row,
          qty: lot.actual_qty,
          rate: lot.valuation_rate,
          batch_no: lot.batch_no,
        }))
      : [row],
  );
  const entryDrafts = await knex('stock_entry_items as i')
    .join('stock_entries as h', 'h.id', 'i.document_id')
    .where('h.status', 'draft')
    .where((q) =>
      q
        .where('i.s_warehouse', input.warehouse)
        .orWhere('i.t_warehouse', input.warehouse),
    )
    .distinct('h.id as id', 'h.number as number');
  const countDrafts = await knex('stock_reconciliation_items as i')
    .join('stock_reconciliations as h', 'h.id', 'i.document_id')
    .where('h.status', 'draft')
    .where('i.warehouse', input.warehouse)
    .distinct('h.id as id', 'h.number as number');
  return {
    truncated: found.length > FETCH_LIMIT,
    rows: found.slice(0, FETCH_LIMIT).map((row) => ({
      itemCode: String(row.code),
      itemName: String(text(row.name) ?? ''),
      warehouse: input.warehouse,
      bookQty: numberOf(row.qty),
      valuationRate: numberOf(row.rate),
      stockUom: text(row.uom),
      batchNo: text(row.batch_no),
    })),
    drafts: [
      ...entryDrafts.map((row) => ({
        id: String(row.id),
        number: text(row.number),
        type: STOCK_ENTRY,
      })),
      ...countDrafts.map((row) => ({
        id: String(row.id),
        number: text(row.number),
        type: STOCK_RECONCILIATION,
      })),
    ],
  };
}

/** The progress and the difference of a count: lines counted of all, shortage and surplus (quantity and value), the net. */
export async function countSummary(connection: DatabaseConnection, id: string) {
  const header = await connection.query
    .selectFrom(STOCK_RECONCILIATION_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw stockError(
      'ACCOUNTING_STOCK_EMPTY',
      'The count does not exist.',
      'id',
    );
  const lines = await connection.query
    .selectFrom(STOCK_RECONCILIATION_ITEMS_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .execute<Row>();
  let counted = 0;
  const shortage = { lines: 0, qty: 0, value: 0 };
  const surplus = { lines: 0, qty: 0, value: 0 };
  for (const line of lines) {
    if (line.qty === null || line.qty === undefined) continue;
    counted += 1;
    const qtyDiff = numberOf(line.qty) - numberOf(line.currentQty);
    const valueDiff = numberOf(line.amountDifference);
    const side =
      valueDiff < 0 || (valueDiff === 0 && qtyDiff < 0)
        ? shortage
        : valueDiff > 0 || qtyDiff > 0
          ? surplus
          : null;
    if (side) {
      side.lines += 1;
      side.qty = roundTo(side.qty + Math.abs(qtyDiff), 9);
      side.value = roundTo(side.value + Math.abs(valueDiff), 2);
    }
  }
  return {
    status: String(text(header.status) ?? 'draft'),
    purpose: String(header.purpose),
    lines: lines.length,
    counted,
    uncounted: lines.length - counted,
    shortage,
    surplus,
    net: roundTo(numberOf(header.differenceAmount), 2),
  };
}

/** A receipt of an entry in transit, as a draft: the lines still to receive, from the transit warehouse to the one they are bound for. */
export async function receiveDraft(
  connection: DatabaseConnection,
  outgoingId: string,
) {
  const header = await connection.query
    .selectFrom(STOCK_ENTRY_COLLECTION)
    .selectAll()
    .where('id', '=', outgoingId)
    .executeTakeFirst<Row>();
  if (!header || header.status !== 'approved' || !header.addToTransit)
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_RECEIPT',
      'Only an approved transfer in two steps can be received.',
      'outgoingStockEntry',
    );
  const lines = await connection.query
    .selectFrom(STOCK_ENTRY_ITEMS_COLLECTION)
    .selectAll()
    .where('documentId', '=', outgoingId)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const standard = await connection.query
    .selectFrom('stockEntryTypes')
    .select('id')
    .where('purpose', '=', 'materialTransfer')
    .where('addToTransit', '=', false)
    .where('isStandard', '=', true)
    .executeTakeFirst<Row>();
  return {
    header: {
      stockEntryType: standard ? String(standard.id) : null,
      outgoingStockEntry: outgoingId,
      toWarehouse: text(header.toWarehouse),
      costCenter: text(header.costCenter),
      project: text(header.project),
    },
    items: lines
      .map((line) => ({
        itemCode: String(line.itemCode),
        sWarehouse: text(line.tWarehouse),
        tWarehouse: text(header.toWarehouse),
        qty: roundTo(numberOf(line.qty) - numberOf(line.transferredQty), 9),
        // The receipt is written in the unit the goods left in, at the same factor.
        uom: text(line.uom),
        conversionFactor: numberOf(line.conversionFactor) || 1,
        stockUom: text(line.stockUom),
        againstStockEntry: outgoingId,
        steDetail: String(line.id),
        // The lot and the serial numbers go on with the goods (K57b).
        batchNo: text(line.batchNo),
        serialNo: text(line.serialNo),
      }))
      .filter((line) => line.qty > 0),
  };
}

/** A row of the stock ledger as the "Sổ kho" tab of a voucher reads it, with the names of its item and warehouse. */
export interface VoucherLedgerRow {
  readonly id: string;
  readonly itemCode: string;
  readonly itemName: string;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly voucherDetailNo: string | null;
  /** The batch of the row (K1c), or `null` for an item not kept by batch. */
  readonly batchNo: string | null;
  readonly actualQty: number;
  readonly stockValueDifference: number;
  readonly valuationRate: number;
  readonly qtyAfterTransaction: number;
  readonly stockValue: number;
  readonly stockUom: string | null;
  readonly isCancelled: boolean;
  readonly postingDate: string | null;
  /** The unit's name, the batch's card and the day it expires: what the tab shows beside the figures. */
  readonly uomName: string | null;
  readonly batchId: string | null;
  readonly expiryDate: string | null;
}

/** The names of the items, warehouses, units and batches of some rows, in four reads however many rows there are. */
async function namesOf(
  connection: DatabaseConnection,
  rows: readonly {
    readonly itemCode: string;
    readonly warehouse: string;
    readonly batchNo?: string | null;
  }[],
): Promise<{
  item: Map<string, string>;
  warehouse: Map<string, string>;
  uom: Map<string, string>;
  batch: Map<string, { id: string; expiryDate: string | null }>;
}> {
  const knex = await connection.client<Knex>();
  const itemIds = [...new Set(rows.map((row) => row.itemCode))];
  const warehouseIds = [...new Set(rows.map((row) => row.warehouse))];
  const batchNames = [
    ...new Set(rows.flatMap((row) => (row.batchNo ? [row.batchNo] : []))),
  ];
  const items = itemIds.length
    ? await knex('items').whereIn('id', itemIds).select('id', 'name', 'uom')
    : [];
  const warehouses = warehouseIds.length
    ? await knex('warehouses').whereIn('id', warehouseIds).select('id', 'name')
    : [];
  const uomIds = [
    ...new Set(items.flatMap((row) => (row.uom ? [String(row.uom)] : []))),
  ];
  const uoms = uomIds.length
    ? await knex('uoms').whereIn('id', uomIds).select('id', 'name')
    : [];
  const batches = batchNames.length
    ? await knex('batches')
        .whereIn('item_code', itemIds)
        .whereIn('name', batchNames)
        .select('id', 'item_code', 'name', 'expiry_date')
    : [];
  const uomName = new Map(
    uoms.map((row) => [String(row.id), String(text(row.name) ?? row.id)]),
  );
  return {
    item: new Map(
      items.map((row) => [String(row.id), String(text(row.name) ?? row.id)]),
    ),
    warehouse: new Map(
      warehouses.map((row) => [
        String(row.id),
        String(text(row.name) ?? row.id),
      ]),
    ),
    uom: new Map(
      items.flatMap((row) => {
        const name = uomName.get(String(row.uom));
        return name ? [[String(row.id), name] as const] : [];
      }),
    ),
    batch: new Map(
      batches.map((row) => [
        `${String(row.item_code)}\n${String(row.name)}`,
        { id: String(row.id), expiryDate: dateText(row.expiry_date) },
      ]),
    ),
  };
}

const extrasOf = (
  names: Awaited<ReturnType<typeof namesOf>>,
  itemCode: string,
  batchNo: string | null | undefined,
) => {
  const batch = batchNo
    ? names.batch.get(`${itemCode}\n${batchNo}`)
    : undefined;
  return {
    uomName: names.uom.get(itemCode) ?? null,
    batchId: batch?.id ?? null,
    expiryDate: batch?.expiryDate ?? null,
  };
};

/** Where each voucher type keeps its lines, to read the order they are written in on the paper. */
const LINE_TABLES: Readonly<Record<string, string>> = {
  stockEntry: 'stock_entry_items',
  stockReconciliation: 'stock_reconciliation_items',
  purchaseReceipt: 'purchase_receipt_items',
  deliveryNote: 'delivery_note_items',
  salesInvoice: 'sales_invoice_items',
  purchaseInvoice: 'purchase_invoice_items',
  manufactureTransfer: 'manufacture_transfer_items',
  manufactureEntry: 'manufacture_entry_items',
  manufactureConsumption: 'manufacture_consumption_items',
};

/**
 * The rows as the paper reads: line by line, and within a line what goes out before what comes in (#297). Rows of no line
 * keep their place after the others; a cancelled voucher stays as written, with its reversals after it.
 */
async function inLineOrder<
  T extends {
    readonly voucherDetailNo: string | null;
    readonly actualQty: number;
    readonly isCancelled?: boolean;
  },
>(
  connection: DatabaseConnection,
  type: string,
  rows: readonly T[],
): Promise<readonly T[]> {
  const table = LINE_TABLES[type];
  const ids = [
    ...new Set(
      rows.flatMap((row) => (row.voucherDetailNo ? [row.voucherDetailNo] : [])),
    ),
  ];
  if (!table || !ids.length || rows.some((row) => row.isCancelled)) return rows;
  const knex = await connection.client<Knex>();
  const lines: readonly { id?: unknown; sort?: unknown }[] = await knex(table)
    .whereIn('id', ids)
    .select('id', 'sort');
  const place = new Map(
    lines.map((line) => [String(line.id), numberOf(line.sort)]),
  );
  const at = (row: T): number =>
    place.get(row.voucherDetailNo ?? '') ?? Number.MAX_SAFE_INTEGER;
  // Lines of one place (an id of its own each) stay together.
  return [...rows].sort(
    (a, b) =>
      at(a) - at(b) ||
      String(a.voucherDetailNo).localeCompare(String(b.voucherDetailNo)) ||
      Number(a.actualQty > 0) - Number(b.actualQty > 0),
  );
}

/**
 * The ledger rows a voucher wrote (a cancelled voucher's rows and their reversals both stay), oldest first, for the "Sổ kho" tab of an
 * approved or cancelled voucher. One read of the voucher's index and two for the names.
 */
export async function voucherLedger(
  connection: DatabaseConnection,
  input: { readonly type: string; readonly id: string },
): Promise<{ readonly rows: readonly VoucherLedgerRow[] }> {
  const knex = await connection.client<Knex>();
  const found = await knex('stock_ledger_entries')
    .where({ voucher_type: input.type, voucher_no: input.id })
    .orderBy('posting_datetime')
    .orderBy('seq')
    .select(
      'id',
      'item_code',
      'warehouse',
      'voucher_detail_no',
      'batch_no',
      'actual_qty',
      'stock_value_difference',
      'valuation_rate',
      'qty_after_transaction',
      'stock_value',
      'stock_uom',
      'is_cancelled',
      'posting_date',
    );
  const names = await namesOf(
    connection,
    found.map((row) => ({
      itemCode: String(row.item_code),
      warehouse: String(row.warehouse),
      batchNo: text(row.batch_no),
    })),
  );
  return {
    rows: await inLineOrder(
      connection,
      input.type,
      found.map((row) => ({
        id: String(row.id),
        itemCode: String(row.item_code),
        itemName:
          names.item.get(String(row.item_code)) ?? String(row.item_code),
        warehouse: String(row.warehouse),
        warehouseName:
          names.warehouse.get(String(row.warehouse)) ?? String(row.warehouse),
        voucherDetailNo: text(row.voucher_detail_no),
        batchNo: text(row.batch_no),
        actualQty: numberOf(row.actual_qty),
        stockValueDifference: numberOf(row.stock_value_difference),
        valuationRate: numberOf(row.valuation_rate),
        qtyAfterTransaction: numberOf(row.qty_after_transaction),
        stockValue: numberOf(row.stock_value),
        stockUom: text(row.stock_uom),
        isCancelled: row.is_cancelled === true || row.is_cancelled === 1,
        postingDate: text(row.posting_date),
        ...extrasOf(names, String(row.item_code), text(row.batch_no)),
      })),
    ),
  };
}

/** What a draft's preview rows say with names added, so the tab reads like the ledger of an approved voucher. */
export async function previewWithNames(
  connection: DatabaseConnection,
  view: PreviewView,
): Promise<{
  readonly rows: readonly (WrittenRow & {
    readonly itemName: string;
    readonly warehouseName: string;
    readonly uomName: string | null;
    readonly batchId: string | null;
    readonly expiryDate: string | null;
  })[];
  readonly entries: PreviewView['entries'];
}> {
  const names = await namesOf(connection, view.rows);
  return {
    entries: view.entries,
    rows: view.rows.map((row) => ({
      ...row,
      itemName: names.item.get(row.itemCode) ?? row.itemCode,
      warehouseName: names.warehouse.get(row.warehouse) ?? row.warehouse,
      ...extrasOf(names, row.itemCode, row.batchNo),
    })),
  };
}

export interface PreviewView {
  readonly rows: readonly WrittenRow[];
  readonly entries: readonly {
    readonly account: string;
    readonly debit: number;
    readonly credit: number;
    readonly against: string | null;
  }[];
}

class PreviewDone extends Error {
  constructor(readonly view: PreviewView) {
    super('preview');
  }
}

/**
 * The ledger rows and the entries an approval would make for a saved draft, worked out by the real posting and then rolled back:
 * nothing is kept (the ledger is the only place a stock figure is worked out).
 */
export async function previewVoucher(
  connection: DatabaseConnection,
  stock: StockLedgerService,
  input: {
    readonly type: string;
    readonly id: string;
    readonly actorId: string | null;
  },
): Promise<PreviewView> {
  try {
    await connection.transaction(async (tx) => {
      const voucher =
        input.type === STOCK_ENTRY
          ? await entryVoucher(tx, input.id)
          : await reconciliationVoucher(tx, input.id);
      const rows = await stock.post(tx, { ...voucher, actorId: input.actorId });
      const lines = await buildStockGl(tx, { type: input.type, id: input.id });
      throw new PreviewDone({
        rows: await inLineOrder(tx, input.type, rows),
        entries: lines.map((line) => ({
          account: line.account,
          debit: line.debit,
          credit: line.credit,
          against: line.against ?? null,
        })),
      });
    });
  } catch (error) {
    if (error instanceof PreviewDone) return error.view;
    throw error;
  }
  throw new Error('The preview did not finish.');
}

/** The keys under which the answers of a voucher carry a buying price or a cost. */
const COST_KEYS = [
  'stockValueDifference',
  'valuationRate',
  'stockValue',
  'estimatedRate',
  'basicRate',
  'basicAmount',
  'additionalCost',
  'additionalCosts',
  'amount',
  'currentValuationRate',
  'currentAmount',
  'amountDifference',
  'totalIncomingValue',
  'totalOutgoingValue',
  'valueDifference',
  'totalAdditionalCosts',
  'totalAmount',
  'differenceAmount',
];

/**
 * An answer of a voucher route for a person without "Giá mua, giá vốn": the money is taken out, key and all, and the
 * ledger entries with it. `keys` names what else is money in this answer.
 */
export function withoutCost<T>(value: T, keys: readonly string[] = []): T {
  const gone = new Set([...COST_KEYS, ...keys]);
  const strip = (part: unknown): unknown => {
    if (Array.isArray(part)) return part.map(strip);
    if (!part || typeof part !== 'object' || part instanceof Date) return part;
    return Object.fromEntries(
      Object.entries(part)
        .filter(([key]) => !gone.has(key))
        .map(([key, inner]) => [key, key === 'entries' ? [] : strip(inner)]),
    );
  };
  return strip(value) as T;
}
