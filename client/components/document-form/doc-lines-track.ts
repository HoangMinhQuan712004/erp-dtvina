import type { DocLineColumn, DocLineRole } from './doc-lines.js';

/**
 * Default tracks. Number columns never cut a figure: the amount column is as wide as its widest figure
 * (`max-content`, at least 8.5rem, room for 15 digits and their dots), and the grid is one grid for every row, so the
 * track is the widest row's. Input columns have fixed widths so the controls stay a size.
 */
const TRACK: Record<DocLineRole, string> = {
  // The text column gives first only what the figures cannot spare, then takes every pixel left: a chosen item or
  // account wraps inside it (a link box grows) rather than being cut, so it must not start narrow.
  name: 'minmax(13rem,1fr)',
  quantity: '6rem',
  rate: '7.5rem',
  percent: '3.25rem',
  amount: 'minmax(7.5rem,max-content)',
  text: '8rem',
};


/**
 * The actions column holds its buttons and never cuts one (owner 2026-12-05: the arrow was a sliver beside the bin). A
 * button is 28px, 44px under a finger (`IconAction`: `size-7`, `pointer-coarse:size-11`); two sit 2px apart (`gap-0.5`) in
 * a cell of 4px side padding (`px-1`). The track is worked out from those numbers, never typed: `tests/client/doc-lines-actions-track.test.ts`
 * holds the classes of `IconAction` and the cell to them.
 */
export const ACTION_BUTTON_REM = 1.75;
export const ACTION_BUTTON_TOUCH_REM = 2.75;
export const ACTION_GAP_REM = 0.125;
export const ACTION_PAD_REM = 0.25;
/** The cell's own left column line (`border-l`) is inside its width. */
export const ACTION_BORDER_REM = 0.0625;

/** The width in rem of an actions column of `buttons` buttons. */
export function actionsWidthRem(buttons: number, touch: boolean): number {
  if (buttons <= 0) return 0;
  const button = touch ? ACTION_BUTTON_TOUCH_REM : ACTION_BUTTON_REM;
  return (
    buttons * button +
    (buttons - 1) * ACTION_GAP_REM +
    2 * ACTION_PAD_REM +
    ACTION_BORDER_REM
  );
}

/** The CSS track of the actions column (`--doc-action` is the button's size, set on the table by the pointer). */
export function actionsTrack(buttons: number): string {
  return `calc(${buttons} * var(--doc-action) + ${(buttons - 1) * ACTION_GAP_REM + 2 * ACTION_PAD_REM + ACTION_BORDER_REM}rem)`;
}

/**
 * A text column is where a chosen account, a tax basis ("Trên số tiền chi ra") or a state sits in a box of its own, so it is
 * never narrower than 11rem (owner 2026-12-05 sweep: an account in a 9rem column wrapped to eleven lines of one word, a
 * select showed "Trên số tiền chi ra" as "Trên số tiền chi r…"). A fixed or `minmax` width under that is raised to it.
 */
export const TEXT_COLUMN_MIN_REM = 11;

/** The CSS track of one column. */
export function trackOf(column: DocLineColumn): string {
  const width = column.width ?? TRACK[column.role];
  if (column.role !== 'text') return width;
  const fixed = /^([\d.]+)rem$/.exec(width);
  if (fixed)
    return Number(fixed[1]) >= TEXT_COLUMN_MIN_REM
      ? width
      : `minmax(${TEXT_COLUMN_MIN_REM}rem,1fr)`;
  const range = /^minmax\(([\d.]+)rem,(.+)\)$/.exec(width);
  if (range && Number(range[1]) < TEXT_COLUMN_MIN_REM)
    return `minmax(${TEXT_COLUMN_MIN_REM}rem,${range[2]})`;
  return width;
}
