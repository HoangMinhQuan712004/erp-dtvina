import { roundTo } from '../accounting/posting-math.js';

/** Sharing money to the unit (dot-4 mục 2.2). Pure: no database. */

/**
 * `total` shared in proportion to `bases`, to `places`; the rounding goes to the largest basis, the first of equals, so the
 * parts add up to `total` exactly.
 */
export function splitByBasis(
  total: number,
  bases: readonly number[],
  places: number,
): number[] {
  const sum = bases.reduce((all, one) => all + one, 0);
  if (!(sum > 0)) return bases.map(() => 0);
  let largest = 0;
  bases.forEach((one, index) => {
    if (one > bases[largest]) largest = index;
  });
  const parts = bases.map((one) => roundTo((total * one) / sum, places));
  const given = parts.reduce((all, one) => all + one, 0);
  parts[largest] = roundTo(parts[largest] + total - given, places);
  return parts;
}

/**
 * Which charge each line's part is made of: `[line][charge]`, filled in order so that every line adds up to its part and
 * every charge to its amount. The two lists have the same total.
 */
export function chargeMatrix(
  lineParts: readonly number[],
  charges: readonly number[],
  places: number,
): number[][] {
  const left = [...charges];
  let at = 0;
  return lineParts.map((part) => {
    const row = charges.map(() => 0);
    let need = part;
    while (need > 0 && at < left.length) {
      const take = Math.min(need, left[at]);
      row[at] = roundTo(row[at] + take, places);
      need = roundTo(need - take, places);
      left[at] = roundTo(left[at] - take, places);
      if (left[at] <= 0) at += 1;
    }
    return row;
  });
}
