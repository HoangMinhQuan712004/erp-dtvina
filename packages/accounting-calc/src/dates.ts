/**
 * The date helpers the payment schedule needs (`frappe.utils.add_days`, `add_months`, `get_last_day`) on `YYYY-MM-DD`
 * text, computed in UTC so the machine's time zone never moves a day.
 */

const parse = (date: string): Date => {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};
const text = (date: Date): string => date.toISOString().slice(0, 10);

/** `add_days`. */
export function addDays(date: string, days: number): string {
  const result = parse(date);
  result.setUTCDate(result.getUTCDate() + days);
  return text(result);
}

/** `get_last_day`. */
export function lastDayOfMonth(date: string): string {
  const start = parse(date);
  return text(
    new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)),
  );
}

/** `add_months`: the day is kept, or clamped to the last day of a shorter month. */
export function addMonths(date: string, months: number): string {
  const start = parse(date);
  const target = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1),
  );
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  return text(target);
}
