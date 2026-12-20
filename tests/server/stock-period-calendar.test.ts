// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  CALENDAR_YEARS,
  kindOfPeriod,
  periodBounds,
  periodOf,
  previousPeriod,
  type PeriodCalendar,
} from '../../server/stock/period-calendar.js';

/** The bounds of the month, the quarter and the year, with a calendar year and with a fiscal year that starts on 01/04 (Luật Kế toán Điều 12). */
const APRIL: PeriodCalendar = {
  spans: [
    { start: '2025-04-01', end: '2026-03-31' },
    { start: '2026-04-01', end: '2027-03-31' },
  ],
};

describe('periods of a company', () => {
  it('tells the kind of a label', () => {
    expect(kindOfPeriod('2026-04')).toBe('month');
    expect(kindOfPeriod('2026-Q2')).toBe('quarter');
    expect(kindOfPeriod('2026')).toBe('year');
    expect(kindOfPeriod('2026-Q5')).toBeNull();
    expect(kindOfPeriod('2026-13')).toBeNull();
    expect(kindOfPeriod('2026-H1')).toBeNull();
  });

  it('calendar year: a quarter is three months from January, a year is the calendar year', () => {
    expect(periodBounds('2026-Q1')).toMatchObject({ start: '2026-01-01', end: '2026-03-31', nextStart: '2026-04-01' });
    expect(periodBounds('2026-Q4')).toMatchObject({ start: '2026-10-01', end: '2026-12-31', nextStart: '2027-01-01' });
    expect(periodBounds('2026')).toMatchObject({ start: '2026-01-01', end: '2026-12-31', nextStart: '2027-01-01' });
    expect(periodBounds('2026-02')).toMatchObject({ start: '2026-02-01', end: '2026-02-28' });
    expect(periodBounds('2024-02')).toMatchObject({ end: '2024-02-29' });
  });

  it('fiscal year from 01/04: the first quarter is April to June, the year runs to 31/03', () => {
    expect(periodBounds('2026-Q1', APRIL)).toMatchObject({ start: '2026-04-01', end: '2026-06-30' });
    expect(periodBounds('2026-Q3', APRIL)).toMatchObject({ start: '2026-10-01', end: '2026-12-31' });
    expect(periodBounds('2026-Q4', APRIL)).toMatchObject({ start: '2027-01-01', end: '2027-03-31', nextStart: '2027-04-01' });
    expect(periodBounds('2026', APRIL)).toMatchObject({ start: '2026-04-01', end: '2027-03-31' });
    // A year the company has no row for follows the month the nearest one starts in.
    expect(periodBounds('2027-Q1', APRIL)).toMatchObject({ start: '2027-04-01', end: '2027-06-30' });
    expect(periodBounds('2027', APRIL)).toMatchObject({ start: '2027-04-01', end: '2028-03-31' });
  });

  it('a day falls in the period of its kind, and the period before is the one that ends the day before', () => {
    expect(periodOf('quarter', '2027-02-10', APRIL)).toBe('2026-Q4');
    expect(periodOf('quarter', '2026-04-01', APRIL)).toBe('2026-Q1');
    expect(periodOf('quarter', '2026-03-31', APRIL)).toBe('2025-Q4');
    expect(periodOf('year', '2027-03-31', APRIL)).toBe('2026');
    expect(periodOf('year', '2027-04-01', APRIL)).toBe('2027');
    expect(periodOf('month', '2026-04-30')).toBe('2026-04');
    expect(previousPeriod('2026-Q1', APRIL)).toBe('2025-Q4');
    expect(previousPeriod('2026-Q3', APRIL)).toBe('2026-Q2');
    expect(previousPeriod('2026', APRIL)).toBe('2025');
    expect(previousPeriod('2026-01')).toBe('2025-12');
    expect(previousPeriod('2026-Q1')).toBe('2025-Q4');
    expect(previousPeriod('2026')).toBe('2025');
  });

  it('a short first fiscal year has the quarters it holds and no more', () => {
    const short: PeriodCalendar = { spans: [{ start: '2026-07-01', end: '2026-12-31' }, { start: '2027-01-01', end: '2027-12-31' }] };
    expect(periodBounds('2026-Q2', short)).toMatchObject({ start: '2026-10-01', end: '2026-12-31' });
    expect(() => periodBounds('2026-Q3', short)).toThrow();
    expect(periodBounds('2026', short)).toMatchObject({ start: '2026-07-01', end: '2026-12-31' });
    expect(previousPeriod('2027-Q1', short)).toBe('2026-Q2');
  });

  it('refuses what is not a period', () => {
    for (const bad of ['2026-Q5', '2026-H1', '26', '2026-00', ''])
      expect(() => periodBounds(bad, CALENDAR_YEARS)).toThrow();
  });
});
