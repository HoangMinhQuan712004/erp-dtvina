/** The lots issued to the order written on the rows of a saved draft that have none, as a new paper starts with them. */
import { textOf, type LineDraft } from '../../catalogs/form-model.js';
import { newLineKey, numberOf } from '../../purchasing/model.js';

/** `paperDefaults.lots`: by the order's material row, in its stock unit, the earliest issued first. */
export type IssuedLots = Readonly<
  Record<string, readonly { readonly batchNo: string; readonly qty: number }[]>
>;

const round = (value: number): number => Math.round(value * 1e9) / 1e9;

/** The same array when no row changes. A row the lots do not cover keeps what is left of it, with no lot. */
export function lotted(
  rows: readonly LineDraft[],
  lots: IssuedLots,
): readonly LineDraft[] {
  const left = new Map(
    Object.entries(lots).map(([id, held]) => [
      id,
      held.map((lot) => ({ ...lot })),
    ]),
  );
  let changed = false;
  const out = rows.flatMap((row, index): LineDraft[] => {
    const held = left.get(textOf(row.values.workOrderItemId));
    if (!held?.length || row.values.batchNo) return [row];
    const factor = numberOf(row.values.conversionFactor) || 1;
    let rest = round(numberOf(row.values.qty) * factor);
    const parts: LineDraft[] = [];
    const part = (qty: number, batchNo: string): void => {
      parts.push({
        ...row,
        key: parts.length
          ? newLineKey(rows.length + index * 50 + parts.length)
          : row.key,
        values: { ...row.values, qty: String(round(qty / factor)), batchNo },
      });
    };
    for (const lot of held) {
      if (rest <= 0) break;
      const take = Math.min(lot.qty, rest);
      if (take <= 0) continue;
      part(take, lot.batchNo);
      lot.qty = round(lot.qty - take);
      rest = round(rest - take);
    }
    if (!parts.length) return [row];
    if (rest > 0) part(rest, '');
    changed = true;
    return parts;
  });
  return changed ? out : rows;
}
