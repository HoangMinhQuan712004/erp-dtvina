import type { DatabaseConnection } from '@nocobase/db';

import { roundTo } from '../accounting/posting-math.js';
import { usableParts, type UsablePart } from '../stock/usable.js';

/**
 * Tồn dự kiến (dot-3, mục 2.2 and 9.3; ERPNext `projected_qty`), in stock units, for every (item, warehouse) of the items that have a
 * reorder level: what `stock/usable.ts` counts as usable, plus what was asked for and not ordered. The reorder and the item's screen
 * read it.
 */
export async function projectedParts(
  tx: DatabaseConnection,
): Promise<UsablePart[]> {
  return usableParts(tx, (knex) => knex('item_reorders').select('document_id'));
}

/** Keyed `item|warehouse`. */
export function projectedOf(
  parts: readonly UsablePart[],
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const part of parts) {
    if (!part.warehouse) continue;
    const key = `${part.item}|${part.warehouse}`;
    const sign = part.kind === 'promised' || part.kind === 'reserved' ? -1 : 1;
    totals.set(key, roundTo((totals.get(key) ?? 0) + sign * part.qty, 9));
  }
  return totals;
}

export async function projectedQuantities(
  tx: DatabaseConnection,
): Promise<Map<string, number>> {
  return projectedOf(await projectedParts(tx));
}
