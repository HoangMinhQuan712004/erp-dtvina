import type { DatabaseConnection } from '@nocobase/db';
import { upWhole } from '../catalogs/uom.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { factorOf, toStock } from '../catalogs/uom.js';
import { companyToday } from '../accounting/company-today.js';
import { timeNow } from '../stock/voucher-common.js';
import { wallClock } from '../stock/wall-clock.js';
import { materialError } from './material-errors.js';
import { WORK_ORDER } from './work-order-types.js';

export type Row = Record<string, unknown>;
export { numberOf, roundTo, text };

/** The statuses a work order takes new material and finished goods in: "Chưa bắt đầu" and "Đang làm" (the others are not open). */
export const ORDER_OPEN: readonly string[] = ['approved', 'active'];
/** The statuses it takes components back in (material_transfer.py:345). */
export const ORDER_FINISHED: readonly string[] = ['completed', 'closed'];

export interface Order {
  readonly head: Row;
  readonly items: Row[];
  readonly operations: Row[];
  /** The finished good rows of an order of several items, and each one's part of the materials (`work-order-products.ts`). */
  readonly products?: Row[];
  readonly shares?: Row[];
  /** Set on a slice: the finished good it is the order of. */
  readonly productId?: string;
}

/**
 * Held until the approval ends: what was already issued or made is read after it, so of two papers of one order confirmed at once the
 * second waits and counts the first.
 */
export async function lockOrder(
  tx: DatabaseConnection,
  orderId: string | null,
): Promise<void> {
  if (orderId) await lockEntries(tx, [docKey(WORK_ORDER, orderId)]);
}

/** The work order with its material rows (in their order) and operation rows. */
export async function readOrder(
  tx: DatabaseConnection,
  id: string | null,
): Promise<Order> {
  const head = id
    ? await tx.query
        .selectFrom('workOrders')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Row>()
    : undefined;
  if (!head)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_WO_MISSING',
      'The work order of this paper does not exist.',
      'workOrderId',
    );
  const items = await tx.query
    .selectFrom('workOrderItems')
    .selectAll()
    .where('documentId', '=', id!)
    .orderBy('sort')
    .execute<Row>();
  const operations = await tx.query
    .selectFrom('workOrderOperations')
    .selectAll()
    .where('documentId', '=', id!)
    .orderBy('sort')
    .execute<Row>();
  const products = await tx.query
    .selectFrom('workOrderProducts')
    .selectAll()
    .where('documentId', '=', id!)
    .orderBy('sort')
    .execute<Row>();
  if (!products.length) return { head, items, operations };
  const shares = await tx.query
    .selectFrom('workOrderItemShares')
    .selectAll()
    .where('documentId', '=', id!)
    .execute<Row>();
  return { head, items, operations, products, shares };
}

/** The rows of a paper's line table, in their order. */
export const rowsOf = (
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<Row[]> =>
  tx.query
    .selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

/** The quantity of a row in the stock unit: the stored `stockQty`, else `qty` times the factor (the factor 1 when none is kept). */
export const stockQtyOf = (row: Row): number =>
  numberOf(row.stockQty) ||
  numberOf(row.qty) * (numberOf(row.conversionFactor) || 1);

/**
 * The unit a row is written in and what it comes to in the stock unit (stock_entry `set_transfer_qty`): the unit of the item when none is
 * given, the factor of that unit, and `stockQty = qty x factor`; a unit that counts whole things takes a whole quantity.
 */
export async function fillUnit(
  tx: DatabaseConnection,
  row: Row,
  field: string,
): Promise<void> {
  const itemId = text(row.itemId);
  if (!itemId) return;
  const item = await tx.query
    .selectFrom('items')
    .select(['name', 'uom'])
    .where('id', '=', itemId)
    .executeTakeFirst<Row>();
  if (!item)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_ITEM',
      'The item of this row does not exist.',
      field,
    );
  const stockUom = text(item.uom);
  if (!stockUom) return;
  const uomId = text(row.uomId) ?? stockUom;
  const { factor } = await factorOf(tx, itemId, uomId, field);
  row.uomId = uomId;
  row.conversionFactor = factor;
  row.itemName ??= text(item.name);
  row.stockQty = await toStock(
    tx,
    numberOf(row.qty),
    factor,
    { uom: uomId, stockUom },
    field,
  );
}

/**
 * The most that may be issued for a need: with the extra percentage, and up to the next whole one in a unit that counts
 * whole things. Rounded on the total of the order, never paper by paper (#307).
 */
export const issueCap = (
  required: number,
  extraPercentage: number,
  whole: boolean,
): number => upWhole(roundTo(required * (1 + extraPercentage / 100), 9), whole);

/** What a material still waits for, after what was issued: 5,04 tins with 5 out is 1 more, not 0,04. */
export const leftToIssue = (
  required: number,
  issued: number,
  whole: boolean,
): number => Math.max(roundTo(upWhole(required, whole) - issued, 9), 0);

/** What a work order row may still take: its cap less what was issued, in the stock unit (`get_allowed_transfer_qty`). */
export const allowedTransfer = (
  item: Row,
  extraPercentage: number,
  whole: boolean,
): number =>
  roundTo(
    issueCap(numberOf(item.requiredStockQty), extraPercentage, whole) -
      numberOf(item.transferredQty),
    9,
  );

/** What a work order's rows have taken for the finished goods the order makes (`material_transferred_for_manufacturing`). */
export function transferredFor(order: Order): {
  readonly transferred: number;
  readonly additional: number;
} {
  const qty = numberOf(order.head.qty);
  const rows = order.items.filter(
    (item) =>
      item.includeItemInManufacturing !== false &&
      numberOf(item.requiredStockQty) > 0,
  );
  if (!rows.length || qty <= 0) return { transferred: 0, additional: 0 };
  // The fewest finished goods any one material covers: the order is only ready as far as its scarcest material.
  const covered = Math.min(
    ...rows.map(
      (item) =>
        ((numberOf(item.transferredQty) - numberOf(item.returnedQty)) /
          numberOf(item.requiredStockQty)) *
        qty,
    ),
  );
  const transferred = roundTo(Math.max(0, Math.min(covered, qty)), 9);
  const additional = roundTo(Math.max(0, covered - qty), 9);
  return { transferred, additional };
}

/** The work order's own figures after a paper: what its rows hold and the quantities the progress reads. */
export async function writeOrderTransfer(
  tx: DatabaseConnection,
  orderId: string,
): Promise<void> {
  const order = await readOrder(tx, orderId);
  const { transferred, additional } = transferredFor(order);
  await tx.query
    .updateTable('workOrders')
    .set({
      materialTransferredForManufacturing: transferred,
      additionalTransferredQty: additional,
    })
    .where('id', '=', orderId)
    .execute();
}

/**
 * The day and time a paper's ledger rows are written at, when it is approved (ERPNext `validate_posting_time`: without "Edit
 * Posting Date and Time" the document takes the moment it is submitted). A draft keeps the day and time of its creation until then; a
 * draft opened before the material went out would otherwise be written before that issue and find the lot it picked empty (qt-mold
 * re-check, item 7). The papers have no such switch, so a day the person moved away from the creation day was chosen on purpose and
 * stays, with its time.
 */
export async function settlePostingMoment(
  tx: DatabaseConnection,
  table: string,
  head: Row,
): Promise<{ readonly date: string; readonly time: string | null }> {
  const stored = dateText(head.postingDate);
  const created = head.createdAt;
  const made =
    created instanceof Date
      ? wallClock(created).slice(0, 10)
      : (text(created)?.slice(0, 10) ?? null);
  const today = companyToday();
  if (stored !== null && made !== null && stored !== made)
    return { date: stored, time: text(head.postingTime) };
  const time = timeNow();
  await tx.query
    .updateTable(table)
    .set({ postingDate: today, postingTime: time })
    .where('id', '=', String(head.id))
    .execute();
  return { date: today, time };
}
