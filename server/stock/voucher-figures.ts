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
import { entryVoucher } from './entry.js';
import { stockError } from './errors.js';
import { buildStockGl } from './gl.js';
import type { StockLedgerService, WrittenRow } from './ledger.js';
import { numberOf, roundTo, text, type Row } from './voucher-common.js';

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

const snake = (name: string): string => name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

export interface ContextView {
  readonly itemCode: string;
  readonly warehouse: string | null;
  readonly onHand: number;
  readonly otherWarehouses: readonly { readonly warehouse: string; readonly qty: number }[];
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
  input: { readonly lines: readonly ContextLine[]; readonly excludeId?: string | null },
): Promise<{ readonly lines: readonly ContextView[] }> {
  const knex = await connection.client<Knex>();
  const codes = [...new Set(input.lines.map((line) => line.itemCode))];
  if (!codes.length) return { lines: [] };
  const bins = (await knex('stock_bins')
    .whereIn('item_code', codes)
    .where('actual_qty', '<>', 0)
    .select('item_code', 'warehouse', 'actual_qty', 'valuation_rate'));
  const items = (await knex('items')
    .whereIn('id', codes)
    .select('id', 'valuation_rate', 'valuation_method'));
  const itemRate = new Map(items.map((row) => [String(row.id), numberOf(row.valuation_rate)]));
  const method = new Map(items.map((row) => [String(row.id), text(row.valuation_method)]));
  // The drafts of entries and counts that touch the same item and warehouse, other than the one being edited.
  const warehouses = [
    ...new Set(input.lines.map((line) => line.warehouse).filter((id): id is string => !!id)),
  ];
  const drafts: Row[] = [];
  if (warehouses.length) {
    const entryRows = (await knex(`${snake(STOCK_ENTRY_ITEMS_COLLECTION)} as i`)
      .join(`${snake(STOCK_ENTRY_COLLECTION)} as h`, 'h.id', 'i.document_id')
      .where('h.status', 'draft')
      .whereIn('i.item_code', codes)
      .where((q) => q.whereIn('i.s_warehouse', warehouses).orWhereIn('i.t_warehouse', warehouses))
      .modify((q) => {
        if (input.excludeId) q.whereNot('h.id', input.excludeId);
      })
      .select(
        'h.id as id',
        'h.number as number',
        'i.item_code as item',
        'i.s_warehouse as s',
        'i.t_warehouse as t',
        'i.qty as qty',
      ));
    for (const row of entryRows) {
      for (const warehouse of [text(row.s), text(row.t)])
        if (warehouse) drafts.push({ ...row, type: STOCK_ENTRY, warehouse });
    }
    const countRows = (await knex(`${snake(STOCK_RECONCILIATION_ITEMS_COLLECTION)} as i`)
      .join(`${snake(STOCK_RECONCILIATION_COLLECTION)} as h`, 'h.id', 'i.document_id')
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
      ));
    for (const row of countRows) drafts.push({ ...row, type: STOCK_RECONCILIATION });
  }
  return {
    lines: input.lines.map((line) => {
      const mine = bins.filter((bin) => bin.item_code === line.itemCode);
      const here = mine.find((bin) => bin.warehouse === line.warehouse);
      const onHand = numberOf(here?.actual_qty);
      const binRate = numberOf(here?.valuation_rate);
      const estimated = binRate > 0 ? binRate : (itemRate.get(line.itemCode) ?? 0);
      // The estimate is firm only for a running average; FIFO and the period methods settle it at posting.
      const provisional =
        !(binRate > 0) || (method.get(line.itemCode) ?? 'movingAverage') !== 'movingAverage';
      const qty = line.qty ?? 0;
      return {
        itemCode: line.itemCode,
        warehouse: line.warehouse ?? null,
        onHand,
        otherWarehouses: mine
          .filter((bin) => bin.warehouse !== line.warehouse)
          .map((bin) => ({ warehouse: String(bin.warehouse), qty: numberOf(bin.actual_qty) })),
        estimatedRate: roundTo(estimated, 6),
        provisional,
        shortBy: line.warehouse && qty > onHand ? roundTo(qty - onHand, 9) : 0,
        drafts: drafts
          .filter((row) => row.item === line.itemCode && row.warehouse === line.warehouse)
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
  }[];
  readonly truncated: boolean;
  readonly drafts: readonly { readonly id: string; readonly number: string | null; readonly type: string }[];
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
    );
  if (input.skipZero) query.where('b.actual_qty', '<>', 0);
  if (input.itemGroup) query.where('i.item_group', input.itemGroup);
  if (input.items?.length) query.whereIn('b.item_code', [...input.items]);
  const found = (await query) as Row[];
  const entryDrafts = (await knex('stock_entry_items as i')
    .join('stock_entries as h', 'h.id', 'i.document_id')
    .where('h.status', 'draft')
    .where((q) => q.where('i.s_warehouse', input.warehouse).orWhere('i.t_warehouse', input.warehouse))
    .distinct('h.id as id', 'h.number as number'));
  const countDrafts = (await knex('stock_reconciliation_items as i')
    .join('stock_reconciliations as h', 'h.id', 'i.document_id')
    .where('h.status', 'draft')
    .where('i.warehouse', input.warehouse)
    .distinct('h.id as id', 'h.number as number'));
  return {
    truncated: found.length > FETCH_LIMIT,
    rows: found.slice(0, FETCH_LIMIT).map((row) => ({
      itemCode: String(row.code),
      itemName: String(text(row.name) ?? ''),
      warehouse: input.warehouse,
      bookQty: numberOf(row.qty),
      valuationRate: numberOf(row.rate),
      stockUom: text(row.uom),
    })),
    drafts: [
      ...entryDrafts.map((row) => ({ id: String(row.id), number: text(row.number), type: STOCK_ENTRY })),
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
  if (!header) throw stockError('ACCOUNTING_STOCK_EMPTY', 'The count does not exist.', 'id');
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
export async function receiveDraft(connection: DatabaseConnection, outgoingId: string) {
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
        againstStockEntry: outgoingId,
        steDetail: String(line.id),
      }))
      .filter((line) => line.qty > 0),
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
  input: { readonly type: string; readonly id: string; readonly actorId: string | null },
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
        rows,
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
