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
