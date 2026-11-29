import { NUMBERING_TIME_ZONE } from '../numbering/service.js';

/**
 * `YYYY-MM-DD` of `now` in the company's calendar (`Asia/Ho_Chi_Minh`, the numbering time zone). "Today" of a rule is the
 * company's day, never the UTC day: between 00:00 and 07:00 in Vietnam the UTC date is still yesterday, so a date taken from
 * `toISOString()` made a period ending "today" look like a future date (B19 step 0, `accounting.md`). Pass `now` in tests.
 */
export const companyToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: NUMBERING_TIME_ZONE }).format(
    now,
  );

/**
 * Monday 00:00 of the week `now` falls in, in the company's calendar, as the instant it is (Vietnam has no daylight saving,
 * so the offset is fixed at +07:00). A server in UTC would otherwise start the week at 07:00 Vietnam time.
 */
export const companyWeekStart = (now: Date = new Date()): Date => {
  const day = companyToday(now);
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const monday = new Date(`${day}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((weekday + 6) % 7));
  return new Date(`${monday.toISOString().slice(0, 10)}T00:00:00+07:00`);
};
