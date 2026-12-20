import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { ProcessEngine } from '../process/engine.js';
import { COUNTED_STATUSES } from '../process/declaration.js';
import { lockEntries } from '../process/progress.js';
import { QUOTATION } from './documents.js';
import type { Row } from './shared.js';

/**
 * `orderedQty` of a quotation's lines (quotation.py `get_ordered_status`:193): the stock quantity of the lines of approved orders that
 * name the line, written under the quotation's lock. The engine does not write it (`takenFrom` leaves the column to the type), so every
 * step that moves an order's lines calls this for the quotations they name: approval, cancel, close and "Sửa đơn".
 */
export async function writeOrdered(
  tx: DatabaseConnection,
  engine: ProcessEngine | null,
  quotationIds: readonly (string | null | undefined)[],
): Promise<void> {
  const ids = [...new Set(quotationIds.flatMap((id) => (id ? [id] : [])))];
  if (!ids.length) return;
  await lockEntries(
    tx,
    ids.map((id) => docKey(QUOTATION, id)),
  );
  for (const id of ids) {
    const lines = await tx.query
      .selectFrom('quotationItems')
      .select(['id', 'orderedQty'])
      .where('documentId', '=', id)
      .execute<Row>();
    if (!lines.length) continue;
    const taken = await tx.query
      .selectFrom('salesOrderItems')
      .innerJoin('salesOrders', 'salesOrders.id', 'salesOrderItems.documentId')
      .select([
        'salesOrderItems.quotationItem as quotationItem',
        'salesOrderItems.qty as qty',
      ])
      .where('salesOrderItems.quotation', '=', id)
      .where('salesOrders.status', 'in', [...COUNTED_STATUSES])
      .execute<Row>();
    const sums = new Map<string, number>();
    for (const row of taken) {
      const key = text(row.quotationItem);
      if (key) sums.set(key, (sums.get(key) ?? 0) + numberOf(row.qty));
    }
    for (const line of lines) {
      const next = roundTo(sums.get(String(line.id)) ?? 0, 9);
      if (Math.abs(next - numberOf(line.orderedQty)) < 1e-9) continue;
      await tx.query
        .updateTable('quotationItems')
        .set({ orderedQty: next })
        .where('id', '=', String(line.id))
        .execute();
    }
  }
  await engine?.settle(
    tx,
    ids.map((id) => docKey(QUOTATION, id)),
  );
}

/** The quotations the lines of an order name. */
export async function quotationsOfOrder(
  tx: DatabaseConnection,
  orderId: string,
): Promise<string[]> {
  const rows = await tx.query
    .selectFrom('salesOrderItems')
    .select(['quotation'])
    .where('documentId', '=', orderId)
    .execute<Row>();
  return [...new Set(rows.flatMap((row) => text(row.quotation) ?? []))];
}
