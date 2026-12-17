import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';

type Row = Record<string, unknown>;

export interface ProgressLine {
  readonly qty: number;
  readonly done: number;
  readonly amount: number;
}

/**
 * Percent of an order's lines that is done, weighed by the money of each line (quyết định 6 của điều phối,
 * dot-1-don-va-nhan.md): equal weights when no line has a price. 100 only when every line is full, so a percent that
 * rounds up never ends the order early; no line at all counts as full (quyết định 3: an order of services only).
 */
export function weightedPercent(lines: readonly ProgressLine[]): number {
  if (!lines.length) return 100;
  if (lines.every((line) => line.done >= line.qty - 1e-9)) return 100;
  const priced = lines.some((line) => line.amount > 0);
  let total = 0;
  let done = 0;
  for (const line of lines) {
    const weight = priced ? line.amount : 1;
    total += weight;
    if (line.qty > 0)
      done += weight * Math.min(Math.max(line.done / line.qty, 0), 1);
  }
  return total > 0 ? Math.min(roundTo((done / total) * 100, 2), 99.99) : 0;
}

/** The lines of each order, with what has been done of them; `received` leaves service lines out. */
async function percentOf(
  tx: DatabaseConnection,
  ids: readonly string[],
  column: 'receivedQty' | 'invoicedQty',
): Promise<ReadonlyMap<string, number>> {
  const rows = await tx.query
    .selectFrom('purchaseOrderItems')
    .select(['documentId', 'itemCode', 'qty', 'amount', column])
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
      if (!item.isStockItem || item.isStockItem === 'f')
        services.add(String(item.id));
  }
  return new Map(
    ids.map((id) => [
      id,
      weightedPercent(
        rows
          .filter(
            (row) =>
              String(row.documentId) === id &&
              !services.has(String(row.itemCode)),
          )
          .map((row) => ({
            qty: numberOf(row.qty),
            done: numberOf(row[column]),
            amount: numberOf(row.amount),
          })),
      ),
    ]),
  );
}

export const receivedPercent = (
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> => percentOf(tx, ids, 'receivedQty');

export const invoicedPercent = (
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, number>> => percentOf(tx, ids, 'invoicedQty');
