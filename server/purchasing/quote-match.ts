import { numberOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import type { Row } from './shared.js';

export interface RfqLine {
  readonly id: string;
  readonly itemCode: string;
  readonly stockQty: number;
  readonly row: Row;
}

/**
 * The line of the request a quoted line answers: the one it names when that line is of the same item,
 * otherwise the first line of the item not yet answered, preferring the same quantity.
 */
export function rfqLineOf(
  line: Row,
  asked: readonly RfqLine[],
  taken: ReadonlySet<string>,
): RfqLine | null {
  const itemCode = text(line.itemCode);
  const named = text(line.requestForQuotationItem);
  const same = asked.filter((row) => row.itemCode === itemCode);
  const own = same.find((row) => row.id === named);
  if (own) return own;
  const free = same.filter((row) => !taken.has(row.id));
  const stockQty = numberOf(line.stockQty);
  return (
    free.find((row) => Math.abs(row.stockQty - stockQty) < 1e-9) ??
    free[0] ??
    same[0] ??
    null
  );
}
