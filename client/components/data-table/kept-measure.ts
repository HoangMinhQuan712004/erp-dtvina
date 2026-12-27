/**
 * What a table measured the last time it was shown (column widths, what each column needs, the place, the row heights),
 * kept while the app is open so that a list comes back with its columns right on the first frame instead of laying out
 * every row twice again (.agents/rules/performance.md). Dropped when another person signs in (`forgetAnswers`).
 */
import { recall, remember } from '#lib/remembered-answers';

/** The widths worked out for one set of columns in one place, with one font. */
export interface KeptWidths {
  readonly widths: Readonly<Record<string, number>>;
  /** The columns with nothing in any row that was measured: drawn rows with something in one ask for a new measure. */
  readonly empty: readonly string[];
}

/** What a table is shown with before it measures anything. */
export interface KeptTable {
  readonly place: number;
  readonly naturals: Readonly<Record<string, number>>;
  /** The height of each row drawn so far, by row key, for the room kept for rows that are not drawn. */
  readonly heights: Map<string, number>;
}

const OWNER = {};
const LIMIT = 100;
const keys: string[] = [];

export function recallMeasure<T extends KeptTable | KeptWidths>(
  key: string | undefined,
): T | undefined {
  return key === undefined ? undefined : recall<T>(OWNER, key);
}

export function keepMeasure(
  key: string | undefined,
  value: KeptTable | KeptWidths,
): void {
  if (key === undefined) return;
  if (!keys.includes(key)) {
    keys.push(key);
    if (keys.length > LIMIT) remember(OWNER, keys.shift()!, undefined);
  }
  remember(OWNER, key, value);
}
