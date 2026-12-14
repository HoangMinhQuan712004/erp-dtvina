/**
 * "Today" on the screen is the company's day, never the browser's or UTC's. The server decides every rule by `companyToday()`
 * (`server/accounting/company-today.ts`); a default taken from the `toISOString()` of now, cut to ten characters, is the UTC day, which from
 * 00:00 to 07:00 in Vietnam is still yesterday, and one taken from the browser's calendar differs for a person abroad. Every
 * "today" default of the client comes from here (rule in `.agents/rules/components.md`, "Ngày hôm nay"); a test guards the sources.
 */
export const COMPANY_TIME_ZONE = 'Asia/Ho_Chi_Minh';

// Application change (perf-load, 2026-12-14): built on first use, not when the module loads. Creating an
// `Intl.DateTimeFormat` with a time zone loads the zone's data (about 28 ms in the start-up profile) and the entry
// module ran it before the first draw, although only some pages ask for the day.
let format: Intl.DateTimeFormat | undefined;
const formatter = (): Intl.DateTimeFormat =>
  (format ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPANY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }));

/** `YYYY-MM-DD` of the instant `now` in the company's calendar. */
export const companyToday = (now: Date = new Date()): string =>
  formatter().format(now);

/**
 * The company's day of `now` as a local-midnight `Date`, so code that reads `getFullYear()`, `getMonth()` and `getDate()` (the
 * period pickers, month ranges) sees the company's calendar. Use it for a `now` default; use `companyToday()` for a text day.
 */
export function companyDate(now: Date = new Date()): Date {
  const [year, month, day] = companyToday(now).split('-').map(Number);
  return new Date(year, month - 1, day);
}
