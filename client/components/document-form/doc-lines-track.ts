import type { DocLineColumn, DocLineRole } from './doc-lines.js';

/**
 * Default tracks. Number columns never cut a figure: the amount column is as wide as its widest figure
 * (`max-content`, at least 8.5rem, room for 15 digits and their dots), and the grid is one grid for every row, so the
 * track is the widest row's. Input columns have fixed widths so the controls stay a size.
 */
const TRACK: Record<DocLineRole, string> = {
  // The text column gives first only what the figures cannot spare, then takes every pixel left: a chosen item or
  // account wraps inside it (a link box grows) rather than being cut, so it must not start narrow.
  name: 'minmax(13rem,3fr)',
  quantity: '6rem',
  rate: '5rem',
  percent: '5.5rem',
  amount: 'minmax(var(--doc-money,5rem),max-content)',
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

/**
 * The name column (the item, the account, the term) is never narrower than 13rem (owner 2026-12-06): the ▸ before the name
 * and the cell's padding take about 3rem, and a picker needs its arrow, a clear button and a few letters before a word of the
 * name fits (a payment schedule's "Điều khoản" column at 768 was 9rem and showed only its two buttons). A `minmax(Nrem, …)`
 * under that is raised to it; the table scrolls inside its frame before this column is squeezed.
 */
export const NAME_COLUMN_MIN_REM = 13;

/** The name column's weight among the flexible columns when a table gives it less. */
export const NAME_COLUMN_WEIGHT = 3;

/**
 * The floor of a money column (a price box, an amount): 5rem, not 7.5rem (coordinator 2026-12-08, a 1166px window leaves a line table
 * about 700px). The column still grows to its widest figure (`max-content`, 15 digits and their dots), so no figure is cut (rule 22).
 */
export const RATE_FLOOR_REM = 5;

/** The floor of a read-only money column: 5rem by a mouse, 6.5rem by a finger (`--doc-money` on the table). */
export const MONEY_FLOOR = 'var(--doc-money,5rem)';

/** The floor of a column with a money INPUT: 7rem by a mouse, 7.5rem by a finger (`--doc-input`), room for "1.000.000.000" and the box padding (coordinator 2026-12-08: "800.000" touched the border at 5rem); the box still grows with a longer figure. */
export const INPUT_FLOOR = 'var(--doc-input,7rem)';

/** The narrowest a percent column is: "100 %" and its padding. */
export const PERCENT_COLUMN_MIN_REM = 5.5;

/** The CSS track of one column. */
export function trackOf(column: DocLineColumn, first = false): string {
  const width = column.width ?? TRACK[column.role];
  // A percent column holds "100 %" and its own padding: a narrower fixed width cut "0 %" to "( %" (owner 2026-12-06).
  if (column.role === 'percent') {
    const fixedPercent = /^([\d.]+)rem$/.exec(width);
    if (fixedPercent && Number(fixedPercent[1]) < PERCENT_COLUMN_MIN_REM)
      return `${PERCENT_COLUMN_MIN_REM}rem`;
  }
  // A price input is as wide as the figure in it (CSS `field-sizing: content` on `[data-doc-role=rate] input`): the fixed
  // width is the least, so a long amount ("11.750.000") is never cut in its box (rule 22).
  if (column.role === 'rate') {
    const fixedRate = /^([\d.]+)rem$/.exec(width);
    // The floor is the default 7.5rem even where a table asks for more (a journal's 9rem): the box grows with its figure (15 digits
    // and their dots), so the room a short figure does not use goes to the name column, which wraps (rule 22; coordinator 2026-12-08,
    // an account name on five lines beside two money columns of 9rem).
    if (fixedRate)
      return `minmax(${Number(fixedRate[1]) < RATE_FLOOR_REM ? `${fixedRate[1]}rem` : INPUT_FLOOR},max-content)`;
  }
  // A quantity may carry its unit ("3 [smoke] Cái"): the fixed width is the least, the figure and its unit stay on one
  // line and the column grows to them rather than breaking the line (rule 23).
  if (column.role === 'quantity') {
    const fixedQuantity = /^([\d.]+)rem$/.exec(width);
    if (fixedQuantity) return `minmax(${fixedQuantity[1]}rem,max-content)`;
  }
  // The first data column is the table's name column whatever its role (a description, a term): it gets the name's floor.
  if (column.role === 'name' || (first && column.role === 'text')) {
    const named = /^minmax\(([\d.]+)rem,(.+)\)$/.exec(width);
    if (named && column.keepFloor) return width;
    // The name column takes the biggest share of what is left: at least three times a text column's (coordinator 2026-12-08, an
    // account name on five lines beside a party column of 11rem).
    const weight = named ? /^([\d.]+)fr$/.exec(named[2]) : null;
    const share =
      named && weight && Number(weight[1]) < NAME_COLUMN_WEIGHT
        ? `${NAME_COLUMN_WEIGHT}fr`
        : named?.[2];
    if (named && Number(named[1]) < NAME_COLUMN_MIN_REM)
      return `minmax(${NAME_COLUMN_MIN_REM}rem,${share})`;
    if (named && share !== named[2]) return `minmax(${named[1]}rem,${share})`;
    const fixedName = /^([\d.]+)rem$/.exec(width);
    if (
      column.role === 'text' &&
      fixedName &&
      Number(fixedName[1]) < NAME_COLUMN_MIN_REM
    )
      return `minmax(${NAME_COLUMN_MIN_REM}rem,1fr)`;
    if (column.role === 'name' || named || fixedName) return width;
  }
  if (column.role !== 'text') return width;
  // A width the page declared is the page's choice (coordinator 2026-12-08: a party column declared 8rem is 8rem); only the default
  // text width is raised to the floor, so the table never starts with a picker too narrow to read.
  if (column.width !== undefined) return width;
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
