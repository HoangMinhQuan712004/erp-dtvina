/** The width a column needs, in px. */
const COLUMN = 88;
/** The columns before the age ranges: day, voucher, party, due day, outstanding, age. */
const DETAIL_BASE = 520;
const DETAIL_EXTRA = 3 * COLUMN + 120;
const SUMMARY_BASE = 420;
const SUMMARY_EXTRA = 4 * COLUMN;

export interface AgingLayout {
  readonly cards: boolean;
  /** Extra amount columns fit. */
  readonly full: boolean;
}

/** What a width allows: `ranges` is the number of age ranges (one more column for the open last one). */
export function agingLayout(
  width: number,
  mode: 'detail' | 'summary',
  ranges: number,
  glBalance: boolean,
): AgingLayout {
  // Not laid out (a test without layout): the table.
  if (width === 0) return { cards: false, full: false };
  const slices = (ranges + 1) * COLUMN;
  const base = mode === 'detail' ? DETAIL_BASE : SUMMARY_BASE;
  const extra =
    mode === 'detail'
      ? DETAIL_EXTRA
      : SUMMARY_EXTRA + (glBalance ? 2 * COLUMN : 0);
  return {
    cards: width < base + slices,
    full: width >= base + slices + extra,
  };
}
