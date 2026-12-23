/**
 * How much a reorder row asks for now, in the item's stock unit. The one formula: the nightly run (`reorder.ts`) and the
 * item's screens (the client imports this file, so it imports nothing) both read it.
 *
 * With a maximum (owner, 2026-12-22): at or below the minimum, top up to the maximum. Without one, a row asks its
 * quantity each time, plus the shortfall when that alone does not pass the minimum (ERPNext reorder_item.py).
 */
export interface ReorderLevels {
  /** Tối thiểu (`reorderLevel`). */
  readonly level: number;
  /** Tối đa (`maxLevel`); 0 when the row has none. */
  readonly max: number;
  /** Lượng mỗi lần đặt (`reorderQty`), for rows without a maximum. */
  readonly qty: number;
}

const EPSILON = 1e-9;
const round = (value: number): number => Math.round(value * 1e9) / 1e9;

/** `projected` is what `projectedQuantities` counts for the row's warehouse, or its group. */
export function reorderNeed(
  { level, max, qty }: ReorderLevels,
  projected: number,
): number {
  if (!(level > 0) && !(qty > 0) && !(max > 0)) return 0;
  if (projected > level + EPSILON) return 0;
  const need =
    max > 0
      ? max - projected
      : projected + qty <= level + EPSILON
        ? qty + (level - projected)
        : qty;
  return need > EPSILON ? round(need) : 0;
}
