import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { factorOf, toStock } from '../catalogs/uom.js';
import { materialError } from './material-errors.js';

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
  return { head, items, operations };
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

/** What a work order row still has to take: `required x (1 + extra%) - transferred`, in the stock unit (`get_allowed_transfer_qty`). */
export const allowedTransfer = (item: Row, extraPercentage: number): number =>
  roundTo(
    numberOf(item.requiredStockQty) * (1 + extraPercentage / 100) -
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
