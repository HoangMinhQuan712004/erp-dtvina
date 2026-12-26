import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { flag } from '../accounting/records.js';
import { weightedPercent } from '../purchasing/progress.js';

type Row = Record<string, unknown>;

/** Whether the stock is switched off for this transaction: with it off nothing is delivered, so a line is done when it is invoiced. */
export type StockSwitch = (tx: DatabaseConnection) => Promise<boolean>;

/**
 * "Đã đặt" of a quotation: Σ of the stock quantity of its lines that approved orders took, weighed by the money of each line
 * (quotation.py `get_ordered_status`:193; the weighting is the one the purchase order's progress uses).
 */
export async function orderedPercent(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const rows = await tx.query
    .selectFrom('quotationItems')
    .select(['documentId', 'qty', 'orderedQty', 'baseNetAmount'])
    .where('documentId', 'in', [...ids])
    .execute<Row>();
  return new Map(
    ids.map((id) => [
      id,
      weightedPercent(
        rows
          .filter((row) => String(row.documentId) === id)
          .map((row) => ({
            qty: numberOf(row.qty),
            done: numberOf(row.orderedQty),
            amount: numberOf(row.baseNetAmount),
          })),
      ),
    ]),
  );
}

/**
 * The lines of each order with what was done of them. A line counts as delivered when it is invoiced if it is a service or the order
 * skips the delivery note, or the stock is off (status_updater.py:47-68, sales_order.py `reset_skip_delivery_note`).
 */
async function percentOf(
  tx: DatabaseConnection,
  ids: readonly string[],
  column: 'deliveredQty' | 'invoicedQty',
  stockOff: boolean,
): Promise<ReadonlyMap<string, number>> {
  const rows = await tx.query
    .selectFrom('salesOrderItems')
    .select([
      'documentId',
      'itemCode',
      'qty',
      'amount',
      'deliveredQty',
      'invoicedQty',
      'returnedQty',
    ])
    .where('documentId', 'in', [...ids])
    .execute<Row>();
  const heads = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'skipDeliveryNote'])
    .where('id', 'in', [...ids])
    .execute<Row>();
  const skipping = new Set(
    heads
      .filter((row) => flag(row.skipDeliveryNote))
      .map((row) => String(row.id)),
  );
  const services = new Set<string>();
  if (column === 'deliveredQty' && rows.length) {
    const items = await tx.query
      .selectFrom('items')
      .select(['id', 'isStockItem'])
      .where('id', 'in', [...new Set(rows.map((row) => String(row.itemCode)))])
      .execute<Row>();
    for (const item of items)
      if (!flag(item.isStockItem)) services.add(String(item.id));
  }
  return new Map(
    ids.map((id) => [
      id,
      weightedPercent(
        rows
          .filter((row) => String(row.documentId) === id)
          // What is delivered is counted on the goods alone; an order with nothing but services is counted by its bills.
          .filter(
            (row, _at, own) =>
              column !== 'deliveredQty' ||
              stockOff ||
              skipping.has(id) ||
              !services.has(String(row.itemCode)) ||
              own.every((one) => services.has(String(one.itemCode))),
          )
          .map((row) => {
            const qty = numberOf(row.qty);
            const byInvoice =
              column === 'deliveredQty' &&
              (stockOff ||
                skipping.has(id) ||
                services.has(String(row.itemCode)));
            // sales_order.py `get_qty_net_of_returns`: what is returned lowers what is left to invoice, never below what was delivered.
            const net =
              column === 'invoicedQty'
                ? Math.min(
                    qty,
                    Math.max(
                      qty - numberOf(row.returnedQty),
                      numberOf(row.deliveredQty),
                    ),
                  )
                : qty;
            return {
              qty: net,
              done: numberOf(byInvoice ? row.invoicedQty : row[column]),
              amount: numberOf(row.amount),
            };
          }),
      ),
    ]),
  );
}

export const deliveredPercent =
  (stock: StockSwitch) =>
  async (
    tx: DatabaseConnection,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, number>> =>
    percentOf(tx, ids, 'deliveredQty', await stock(tx));

export const invoicedPercent = (
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> =>
  percentOf(tx, ids, 'invoicedQty', false);
