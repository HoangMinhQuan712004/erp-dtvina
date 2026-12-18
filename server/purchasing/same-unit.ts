import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';

/**
 * Quantities of different items added up (the split "by quantity"). A line's quantity is already in the item's stock unit;
 * it counts in another unit when the item has its own factor for that unit, or the common table converts the two. The
 * unit is the first stock unit, in the order of the lines, that every line can be counted in.
 */

export interface Counted {
  /** The item's id. */
  readonly item: string;
  /** Its stock unit; a line without one counts as it is. */
  readonly unit: string | null;
  readonly qty: number;
}

export async function inOneUnit(
  tx: DatabaseConnection,
  lines: readonly Counted[],
): Promise<{
  readonly quantities: number[];
  /** The names of the units that cannot be added; null when they can. */
  readonly odd: string | null;
}> {
  const units = [...new Set(lines.flatMap((line) => line.unit ?? []))];
  if (units.length < 2)
    return { quantities: lines.map((line) => line.qty), odd: null };

  // Two statements whatever the number of lines.
  const own = new Map<string, number>();
  for (const row of await tx.query
    .selectFrom('itemUoms')
    .select(['documentId', 'uom', 'conversionFactor'])
    .where('documentId', 'in', [...new Set(lines.map((line) => line.item))])
    .where('uom', 'in', units)
    .execute<Record<string, unknown>>())
    own.set(
      `${String(row.documentId)}\u0001${String(row.uom)}`,
      numberOf(row.conversionFactor),
    );
  const common = new Map<string, number>();
  for (const row of await tx.query
    .selectFrom('uomConversions')
    .select(['fromUom', 'toUom', 'factor'])
    .where('fromUom', 'in', units)
    .where('toUom', 'in', units)
    .execute<Record<string, unknown>>())
    common.set(
      `${String(row.fromUom)}\u0001${String(row.toUom)}`,
      numberOf(row.factor),
    );

  const count = (line: Counted, target: string): number | null => {
    if (!line.unit || line.unit === target) return line.qty;
    // 1 target = `held` stock units of this item.
    const held = own.get(`${line.item}\u0001${target}`);
    if (held) return line.qty / held;
    const direct = common.get(`${line.unit}\u0001${target}`);
    if (direct) return line.qty * direct;
    const inverse = common.get(`${target}\u0001${line.unit}`);
    return inverse ? line.qty / inverse : null;
  };
  for (const target of units) {
    const quantities = lines.map((line) => count(line, target));
    if (quantities.every((one) => one !== null))
      return { quantities, odd: null };
  }

  const target = units[0];
  const odd = new Set(
    lines.flatMap((line) =>
      count(line, target) === null && line.unit ? [line.unit] : [],
    ),
  );
  const names = await tx.query
    .selectFrom('uoms')
    .select(['name'])
    .where('id', 'in', [target, ...odd])
    .execute<Record<string, unknown>>();
  return {
    quantities: lines.map((line) => count(line, target) ?? 0),
    odd: names.map((row) => text(row.name)).join(', '),
  };
}
