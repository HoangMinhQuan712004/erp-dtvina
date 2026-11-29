/**
 * Calendar arithmetic of Python's `dateutil.relativedelta` and Frappe's `frappe.utils.data`, on `YYYY-MM-DD` text, so the auto repeat
 * and the subscription count dates exactly as ERPNext does. Pure; no clock.
 */

const parse = (date: string): Date => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};
const text = (date: Date): string => date.toISOString().slice(0, 10);
const monthLength = (year: number, month: number): number =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** `add_days`. */
export function addDays(date: string, days: number): string {
  const result = parse(date);
  result.setUTCDate(result.getUTCDate() + days);
  return text(result);
}

/** `date_diff(end, start)`: whole days from `start` to `end` (negative when `end` is earlier). */
export function dateDiff(end: string, start: string): number {
  return Math.round(
    (parse(end).getTime() - parse(start).getTime()) / 86_400_000,
  );
}

/** `get_last_day`. */
export function lastDayOfMonth(date: string): string {
  const start = parse(date);
  return text(
    new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)),
  );
}

/** `get_first_day`. */
export const firstDayOfMonth = (date: string): string =>
  `${date.slice(0, 8)}01`;

/**
 * `date + relativedelta(years=, months=, day=)`: the months are added first, then the day of the month is set to `day` (or kept),
 * both cut down to the length of the month reached, so 31 January plus one month is 28 (or 29) February.
 */
export function addMonths(
  date: string,
  months: number,
  day?: number | null,
  years = 0,
): string {
  const start = parse(date);
  const total =
    start.getUTCFullYear() * 12 + start.getUTCMonth() + months + years * 12;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const wanted = day ?? start.getUTCDate();
  return text(
    new Date(Date.UTC(year, month, Math.min(wanted, monthLength(year, month)))),
  );
}

/** `add_to_date(date, years, months, days)`: years and months as `relativedelta`, then the days. */
export function addToDate(
  date: string,
  parts: { years?: number; months?: number; days?: number },
): string {
  return addDays(
    addMonths(date, parts.months ?? 0, null, parts.years ?? 0),
    parts.days ?? 0,
  );
}

/** Frappe's `month_diff(end, start)`: the calendar months from the month of `start` to that of `end`, counting both ends (so +1). */
export function monthDiff(end: string, start: string): number {
  const a = parse(end);
  const b = parse(start);
  return (
    (a.getUTCFullYear() - b.getUTCFullYear()) * 12 +
    a.getUTCMonth() -
    b.getUTCMonth() +
    1
  );
}

/** Python's `date.weekday()`: Monday 0 to Sunday 6. */
export function weekday(date: string): number {
  return (parse(date).getUTCDay() + 6) % 7;
}

/** `relativedelta(end, start)` as whole years, months and days; `end` later than `start`. */
export function relativeParts(
  end: string,
  start: string,
): { years: number; months: number; days: number } {
  let months = monthDiff(end, start) - 1;
  let probe = addMonths(start, months);
  if (probe > end) {
    months -= 1;
    probe = addMonths(start, months);
  }
  return {
    years: Math.trunc(months / 12),
    months: months % 12,
    days: dateDiff(end, probe),
  };
}
