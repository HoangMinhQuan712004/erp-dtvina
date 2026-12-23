/**
 * The rules of the short delivery note that draw nothing: the stock of each line after the lines above, and what a scan does.
 */
import type { ScanMatch } from '#components/scan-input';

import type { LineDraft } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { serialsNeeded, serialsOf, withSerial } from './delivery-serials.js';
import type { DeliveryRowContext } from './use-delivery-context.js';

export interface RowStock {
  /** What the warehouse of the line still holds for it, after the lines above took theirs; in the line's unit. */
  readonly onHand: number;
  /** What the line takes beyond that, in the line's unit. */
  readonly short: number;
}

/** Stock by line of a note being written: lines of one item from one warehouse add up. */
export function deliveryRowStock(
  rows: readonly LineDraft[],
  context: ReadonlyMap<string, DeliveryRowContext>,
): ReadonlyMap<string, RowStock> {
  const taken = new Map<string, number>();
  const found = new Map<string, RowStock>();
  for (const row of rows) {
    const view = context.get(row.key);
    if (!view?.warehouse) continue;
    const place = `${view.warehouse}:${view.itemCode}`;
    const factor = numberOf(row.values.conversionFactor) || 1;
    const before = taken.get(place) ?? 0;
    const own = numberOf(row.values.qty) * factor;
    taken.set(place, before + own);
    const left = Math.max(view.onHand - before, 0);
    const short = own - left;
    found.set(row.key, {
      onHand: Math.floor((view.onHand / factor) * 1e6) / 1e6,
      short: short > 1e-9 ? Math.ceil((short / factor) * 1e6) / 1e6 : 0,
    });
  }
  return found;
}

// ---- Scan --------------------------------------------------------------------------------------------------------------

export interface ScanOutcome {
  readonly rows: readonly LineDraft[];
  readonly line: number;
  readonly qty: number;
  readonly added: boolean;
}

/**
 * What a scan does to the lines of a delivery note before the usual rule of the scan box (one more on the same line, else a
 * new line). A note made from orders never gains a line: the goods go to the order's line, and an item the order does not
 * have is refused. A lot read onto a line with none fills its "Lô". `undefined` leaves the scan to the usual rule.
 */
export function deliveryScan(
  rows: readonly LineDraft[],
  match: ScanMatch,
  options: {
    readonly fromOrder: boolean;
    readonly serials: boolean;
    readonly words: (key: string, values: Record<string, unknown>) => string;
  },
): ScanOutcome | { readonly error: string } | undefined {
  if (!match.itemCode) return undefined;
  const mine = rows
    .map((row, at) => ({ row, at }))
    .filter(({ row }) => row.values.itemCode === match.itemCode);
  const name = match.itemName ?? match.itemNumber ?? '';
  if (options.fromOrder && !mine.length)
    return { error: options.words('notInOrder', { name }) };
  const put = (
    at: number,
    values: Readonly<Record<string, string>>,
  ): ScanOutcome => ({
    rows: rows.map((row, index) =>
      index === at ? { ...row, values: { ...row.values, ...values } } : row,
    ),
    line: at + 1,
    qty: numberOf(values.qty ?? rows[at].values.qty),
    added: false,
  });
  if (match.kind === 'serial' && match.serialNo) {
    if (!options.serials) return undefined;
    const target =
      mine.find(
        ({ row }) => serialsOf(row.values.serialNo).length < serialsNeeded(row),
      ) ?? mine[0];
    if (target) {
      const next = withSerial(target.row, match.serialNo);
      return put(target.at, { serialNo: next.values.serialNo ?? '' });
    }
    return undefined;
  }
  // A lot read onto a line that has none yet names it; the quantity stays the person's.
  if (match.batchNo) {
    const blank = mine.find(({ row }) => !row.values.batchNo);
    if (blank && !mine.some(({ row }) => row.values.batchNo === match.batchNo))
      return put(blank.at, { batchNo: match.batchNo });
  }
  if (!options.fromOrder) return undefined;
  const target = match.batchNo
    ? mine.find(({ row }) => row.values.batchNo === match.batchNo)
    : mine[0];
  if (!target) return { error: options.words('otherLot', { name }) };
  const factor =
    (match.conversionFactor || 1) /
    (numberOf(target.row.values.conversionFactor) || 1);
  const qty =
    Math.round((numberOf(target.row.values.qty) + factor) * 1e6) / 1e6;
  return put(target.at, { qty: String(qty) });
}
