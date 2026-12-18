import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { weightedPercent } from './progress.js';

type Row = Record<string, unknown>;

/** "Đã báo giá" of a request for quotation: the suppliers who answered with an approved quotation. */
export async function quotedPercent(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const rows = await tx.query
    .selectFrom('requestForQuotationSuppliers')
    .select(['documentId', 'quoteStatus'])
    .where('documentId', 'in', [...ids])
    .execute<Row>();
  return new Map(
    ids.map((id) => {
      const own = rows.filter((row) => String(row.documentId) === id);
      const done = own.filter((row) => row.quoteStatus === 'received').length;
      return [id, own.length ? roundTo((done / own.length) * 100, 2) : 0];
    }),
  );
}

/** "Đã đặt" of a quotation: weighted by money, as the purchase order's progress is. */
export async function orderedPercent(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const rows = await tx.query
    .selectFrom('supplierQuotationItems')
    .select(['documentId', 'stockQty', 'orderedQty', 'baseNetAmount'])
    .where('documentId', 'in', [...ids])
    .execute<Row>();
  return new Map(
    ids.map((id) => [
      id,
      weightedPercent(
        rows
          .filter((row) => String(row.documentId) === id)
          .map((row) => ({
            qty: numberOf(row.stockQty),
            done: numberOf(row.orderedQty),
            amount: numberOf(row.baseNetAmount),
          })),
      ),
    ]),
  );
}
