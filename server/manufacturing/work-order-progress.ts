import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';

type Row = Record<string, unknown>;

/**
 * The progress of the part "Đã nhập kho" of a work order: what was brought in (and lost in the process) against what was asked, in
 * percent (`status.py:_submitted_status`, 154: the order is Completed once `produced_qty + process_loss_qty >= qty`). The papers of
 * dots 3 and 5 write `producedQty`; until then every order reads 0. One statement whatever the number of orders.
 */
export const producedPercent = async (
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> => {
  if (!ids.length) return new Map();
  const rows = await tx.query
    .selectFrom('workOrders')
    .select(['id', 'qty', 'producedQty', 'processLossQty'])
    .where('id', 'in', [...ids])
    .execute<Row>();
  // Several finished goods: the average of each one's share, none above the whole, and never the whole before all are.
  const products = await tx.query
    .selectFrom('workOrderProducts')
    .select(['documentId', 'qty', 'producedQty', 'processLossQty'])
    .where('documentId', 'in', [...ids])
    .execute<Row>();
  const shares = new Map<string, number[]>();
  for (const row of products) {
    const id = String(row.documentId);
    shares.set(id, [...(shares.get(id) ?? []), percentOf(row)]);
  }
  return new Map(
    rows.map((row) => {
      const own = shares.get(String(row.id));
      if (!own) return [String(row.id), roundTo(percentOf(row), 2)];
      const all = own.every((value) => value >= 100);
      const mean =
        own.reduce((sum, value) => sum + Math.min(value, 100), 0) / own.length;
      return [String(row.id), all ? 100 : Math.min(roundTo(mean, 2), 99.99)];
    }),
  );
};

const percentOf = (row: Row): number => {
  const qty = numberOf(row.qty);
  const done = numberOf(row.producedQty) + numberOf(row.processLossQty);
  return qty > 0 ? (done / qty) * 100 : 0;
};
