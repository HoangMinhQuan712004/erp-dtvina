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
  return new Map(
    rows.map((row) => {
      const qty = numberOf(row.qty);
      const done = numberOf(row.producedQty) + numberOf(row.processLossQty);
      return [String(row.id), qty > 0 ? roundTo((done / qty) * 100, 2) : 0];
    }),
  );
};
