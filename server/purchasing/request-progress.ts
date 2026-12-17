import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { flag } from '../accounting/records.js';
import { weightedPercent } from './progress.js';

type Row = Record<string, unknown>;

/**
 * "Đã đặt" and "Đã nhận" of a request: the average of each line's share, none above 100% (mục 9.1). A service line is
 * never received; a request of services only is received when it is ordered.
 */
async function percentOf(
  tx: DatabaseConnection,
  ids: readonly string[],
  column: 'orderedQty' | 'receivedQty',
): Promise<ReadonlyMap<string, number>> {
  const rows = await tx.query
    .selectFrom('materialRequestItems')
    .select(['documentId', 'itemCode', 'stockQty', 'orderedQty', 'receivedQty'])
    .where('documentId', 'in', [...ids])
    .execute<Row>();
  const services = new Set<string>();
  if (column === 'receivedQty' && rows.length) {
    const items = await tx.query
      .selectFrom('items')
      .select(['id', 'isStockItem'])
      .where('id', 'in', [...new Set(rows.map((row) => String(row.itemCode)))])
      .execute<Row>();
    for (const item of items)
      if (!flag(item.isStockItem)) services.add(String(item.id));
  }
  const of = (list: readonly Row[], from: 'orderedQty' | 'receivedQty') =>
    weightedPercent(
      list.map((row) => ({
        qty: numberOf(row.stockQty),
        done: numberOf(row[from]),
        amount: 0,
      })),
    );
  return new Map(
    ids.map((id) => {
      const own = rows.filter((row) => String(row.documentId) === id);
      const counted = own.filter((row) => !services.has(String(row.itemCode)));
      return [
        id,
        column === 'receivedQty' && !counted.length
          ? of(own, 'orderedQty')
          : of(counted, column),
      ];
    }),
  );
}

export const requestedPercent = (
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> => percentOf(tx, ids, 'orderedQty');

export const stockedPercent = (
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> => percentOf(tx, ids, 'receivedQty');
