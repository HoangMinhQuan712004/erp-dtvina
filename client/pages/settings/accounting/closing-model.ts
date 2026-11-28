/**
 * The arithmetic of the Khoá sổ tab (docs/design/accounting-ui.md, "Tab Khoá sổ"), kept apart from the page so it can be
 * tested without drawing anything. Days are `yyyy-mm-dd` text; a day is never turned into an instant, so no time zone can
 * move it by one.
 */

const pad = (value: number): string => String(value).padStart(2, '0');

/** A calendar day as `yyyy-mm-dd`. */
export const dayText = (year: number, month: number, day: number): string =>
  `${year}-${pad(month)}-${pad(day)}`;

/** The last day of a month (month 1 to 12); February of a leap year has 29. */
export const lastDayOf = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The last day of a month as `yyyy-mm-dd`. */
export const endOfMonth = (year: number, month: number): string =>
  dayText(year, month, lastDayOf(year, month));

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

/** Year, month and day of a `yyyy-mm-dd` text, or `undefined` when it is not a real day. */
export function partsOf(
  value: string,
): { year: number; month: number; day: number } | undefined {
  const match = PATTERN.exec(value);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > lastDayOf(year, month))
    return undefined;
  return { year, month, day };
}

/** The day after a `yyyy-mm-dd` day. */
export function nextDay(value: string): string {
  const parts = partsOf(value);
  if (!parts) return value;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return dayText(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  );
}

/** One month of the fiscal year, clipped to the year's own first and last day. */
export interface MonthCell {
  readonly year: number;
  /** 1 to 12. */
  readonly month: number;
  /** First day of the cell (the 1st, or the year's first day when it starts mid-month). */
  readonly start: string;
  /** Last day of the cell (the month's last day, or the year's last day when it ends mid-month). */
  readonly end: string;
}

/**
 * The months of a fiscal year. A year that does not split into whole months (a short year) is cut by calendar month
 * inside its own span, so the first and last cell may hold fewer days. At most 24 cells, whatever the dates say.
 */
export function monthsOf(yearStart: string, yearEnd: string): MonthCell[] {
  const first = partsOf(yearStart);
  const last = partsOf(yearEnd);
  if (!first || !last || yearStart > yearEnd) return [];
  const cells: MonthCell[] = [];
  let year = first.year;
  let month = first.month;
  while (
    (year < last.year || (year === last.year && month <= last.month)) &&
    cells.length < 24
  ) {
    const monthStart = dayText(year, month, 1);
    const monthEnd = endOfMonth(year, month);
    cells.push({
      year,
      month,
      start: monthStart < yearStart ? yearStart : monthStart,
      end: monthEnd > yearEnd ? yearEnd : monthEnd,
    });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return cells;
}

export type MonthState =
  | 'open'
  /** Closed in the saved state, and stays closed. */
  | 'locked'
  /** Closed only by the draft: "Sẽ khoá khi lưu". */
  | 'willLock'
  /** Closed in the saved state, open in the draft: "Sẽ mở lại khi lưu". */
  | 'willReopen'
  /** The closing date falls inside the month: closed up to it, open after. */
  | 'partial';

/** How a month shows given the saved closing date and the draft one (either may be empty: not closed). */
export function monthState(
  cell: MonthCell,
  saved: string,
  draft: string,
): MonthState {
  const lockedBy = (date: string): boolean => date !== '' && cell.end <= date;
  const wasLocked = lockedBy(saved);
  const willBeLocked = lockedBy(draft);
  if (wasLocked && willBeLocked) return 'locked';
  if (!wasLocked && willBeLocked) return 'willLock';
  if (wasLocked && !willBeLocked) return 'willReopen';
  const inside = (date: string): boolean =>
    date !== '' && date >= cell.start && date < cell.end;
  return inside(saved) || inside(draft) ? 'partial' : 'open';
}

/** The three quick dates, computed from today in the browser. */
export interface QuickDates {
  readonly lastMonth: string;
  readonly lastQuarter: string;
  readonly lastYear: string;
  /** The calendar year the third button names. */
  readonly lastYearNumber: number;
}

/** The end of last month, of last quarter and of last calendar year, counted from `today` (`yyyy-mm-dd`). */
export function quickDates(today: string): QuickDates | undefined {
  const parts = partsOf(today);
  if (!parts) return undefined;
  const monthBefore =
    parts.month === 1
      ? { year: parts.year - 1, month: 12 }
      : { year: parts.year, month: parts.month - 1 };
  const quarterStart = Math.floor((parts.month - 1) / 3) * 3 + 1;
  const quarterEnd =
    quarterStart === 1
      ? { year: parts.year - 1, month: 12 }
      : { year: parts.year, month: quarterStart - 1 };
  return {
    lastMonth: endOfMonth(monthBefore.year, monthBefore.month),
    lastQuarter: endOfMonth(quarterEnd.year, quarterEnd.month),
    lastYear: endOfMonth(parts.year - 1, 12),
    lastYearNumber: parts.year - 1,
  };
}

/** What saving would do to the closing date. */
export type ClosingChange =
  | { readonly kind: 'none' }
  /** No date before, a date now. */
  | { readonly kind: 'first'; readonly to: string }
  /** A later date: the days after the saved one up to the draft close. */
  | { readonly kind: 'lock'; readonly from: string; readonly to: string }
  /** An earlier date: the days after the draft up to the saved date open again. */
  | { readonly kind: 'reopen'; readonly from: string; readonly to: string }
  /** The date is cleared: everything up to the saved date opens. */
  | { readonly kind: 'clear'; readonly to: string };

/** Compares the saved closing date with the draft (empty text is "not closed"). */
export function closingChange(saved: string, draft: string): ClosingChange {
  if (saved === draft) return { kind: 'none' };
  if (saved === '') return { kind: 'first', to: draft };
  if (draft === '') return { kind: 'clear', to: saved };
  return draft > saved
    ? { kind: 'lock', from: nextDay(saved), to: draft }
    : { kind: 'reopen', from: nextDay(draft), to: saved };
}

/**
 * The whole months a range covers, when it starts on the 1st and ends on a month's last day (the range a month button
 * makes); `undefined` for any other range, which the page then writes as dates.
 */
export function wholeMonths(
  from: string,
  to: string,
):
  | {
      first: { year: number; month: number };
      last: { year: number; month: number };
    }
  | undefined {
  const start = partsOf(from);
  const end = partsOf(to);
  if (!start || !end) return undefined;
  if (start.day !== 1 || end.day !== lastDayOf(end.year, end.month))
    return undefined;
  return {
    first: { year: start.year, month: start.month },
    last: { year: end.year, month: end.month },
  };
}

/** The months a reopening names, for the confirmation ("tháng 11/2026"): whole months, or `undefined`. */
export const reopenedMonths = (change: ClosingChange) =>
  change.kind === 'reopen' ? wholeMonths(change.from, change.to) : undefined;
