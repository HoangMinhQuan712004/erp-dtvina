// The arithmetic of the Khoá sổ and Sơ đồ tài khoản tabs (docs/design/accounting-ui.md, "Tab Khoá sổ", "Tab Sơ đồ tài khoản"):
// the months of a fiscal year, how a month shows against the saved and the draft closing date, the three quick dates,
// what saving would do, and how two previews of a chart compare.
import { describe, expect, it } from 'vitest';

import {
  compareErrors,
  errorCount,
  type PreviewErrors,
} from '../../client/pages/settings/accounting/chart-model.js';
import {
  closingChange,
  endOfMonth,
  monthState,
  monthsOf,
  nextDay,
  quickDates,
  wholeMonths,
} from '../../client/pages/settings/accounting/closing-model.js';

describe('months of a fiscal year', () => {
  it('cuts a calendar year into twelve months and gives February its leap day', () => {
    const cells = monthsOf('2028-01-01', '2028-12-31');
    expect(cells).toHaveLength(12);
    expect(cells[1]).toEqual({
      year: 2028,
      month: 2,
      start: '2028-02-01',
      end: '2028-02-29',
    });
    expect(endOfMonth(2026, 2)).toBe('2026-02-28');
    expect(endOfMonth(2100, 2)).toBe('2100-02-28');
    expect(endOfMonth(2000, 2)).toBe('2000-02-29');
  });

  it('follows a year that crosses the new year, and clips a short year to its own span', () => {
    const crossing = monthsOf('2026-04-01', '2027-03-31');
    expect(crossing.map((cell) => cell.month)).toEqual([
      4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3,
    ]);
    expect(crossing[9]?.year).toBe(2027);
    const short = monthsOf('2026-03-15', '2026-07-10');
    expect(short.map((cell) => [cell.month, cell.start, cell.end])).toEqual([
      [3, '2026-03-15', '2026-03-31'],
      [4, '2026-04-01', '2026-04-30'],
      [5, '2026-05-01', '2026-05-31'],
      [6, '2026-06-01', '2026-06-30'],
      [7, '2026-07-01', '2026-07-10'],
    ]);
    expect(monthsOf('nonsense', '2026-12-31')).toEqual([]);
    expect(monthsOf('2026-12-31', '2026-01-01')).toEqual([]);
  });
});

describe('how a month shows', () => {
  const [, , , , , , , , , october, november, december] = monthsOf(
    '2026-01-01',
    '2026-12-31',
  );
  it('is locked while the saved and the draft date both cover it', () => {
    expect(monthState(october!, '2026-10-31', '2026-10-31')).toBe('locked');
    expect(monthState(november!, '2026-10-31', '2026-10-31')).toBe('open');
  });
  it('is striped violet when only the draft closes it, amber when only the draft opens it', () => {
    expect(monthState(november!, '2026-10-31', '2026-11-30')).toBe('willLock');
    expect(monthState(december!, '2026-10-31', '2026-11-30')).toBe('open');
    expect(monthState(october!, '2026-10-31', '2026-09-30')).toBe('willReopen');
    // Clearing the date reopens every closed month; nothing saved closes none.
    expect(monthState(october!, '2026-10-31', '')).toBe('willReopen');
    expect(monthState(october!, '', '')).toBe('open');
  });
  it('is partial when the date falls inside the month', () => {
    expect(monthState(october!, '2026-10-15', '2026-10-15')).toBe('partial');
  });
});

describe('quick dates', () => {
  it('end last month, last quarter and last year, counted from today', () => {
    expect(quickDates('2026-11-28')).toEqual({
      lastMonth: '2026-10-31',
      lastQuarter: '2026-09-30',
      lastYear: '2025-12-31',
      lastYearNumber: 2025,
    });
  });
  it('cross the new year and know a leap February', () => {
    expect(quickDates('2026-01-10')).toMatchObject({
      lastMonth: '2025-12-31',
      lastQuarter: '2025-12-31',
    });
    expect(quickDates('2028-03-05')).toMatchObject({
      lastMonth: '2028-02-29',
      lastQuarter: '2027-12-31',
    });
    expect(quickDates('2026-04-01')).toMatchObject({
      lastMonth: '2026-03-31',
      lastQuarter: '2026-03-31',
    });
    expect(quickDates('not a day')).toBeUndefined();
  });
});

describe('what saving does to the closing date', () => {
  it('names the days that close, the days that open, and the first closing', () => {
    expect(closingChange('2026-10-31', '2026-10-31')).toEqual({ kind: 'none' });
    expect(closingChange('2026-10-31', '2026-11-30')).toEqual({
      kind: 'lock',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(closingChange('2026-10-31', '2026-09-30')).toEqual({
      kind: 'reopen',
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(closingChange('', '2026-10-31')).toEqual({
      kind: 'first',
      to: '2026-10-31',
    });
    expect(closingChange('2026-10-31', '')).toEqual({
      kind: 'clear',
      to: '2026-10-31',
    });
  });
  it('reads a range of whole months back as months', () => {
    expect(wholeMonths('2026-11-01', '2026-11-30')).toEqual({
      first: { year: 2026, month: 11 },
      last: { year: 2026, month: 11 },
    });
    expect(wholeMonths('2026-11-02', '2026-11-30')).toBeUndefined();
    expect(nextDay('2028-02-29')).toBe('2028-03-01');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
  });
});

describe('comparing two previews of a chart', () => {
  const preview = (
    lines: readonly number[],
    extra: Partial<PreviewErrors> = {},
  ): PreviewErrors => ({
    problems: lines.map((line) => ({
      line,
      code: 'noRootType',
      account: `A${line}`,
    })),
    missingRoots: [],
    missingTypes: [],
    file: null,
    refusal: null,
    ...extra,
  });
  it('says nothing when the earlier preview had no error', () => {
    expect(compareErrors(preview([]), preview([5]))).toBeUndefined();
  });
  it('counts fixed, remaining and new by line and sentence', () => {
    expect(compareErrors(preview([52, 117]), preview([]))).toEqual({
      before: 2,
      remaining: 0,
      fixed: 2,
      added: 0,
    });
    expect(compareErrors(preview([52, 117]), preview([117, 200]))).toEqual({
      before: 2,
      remaining: 2,
      fixed: 1,
      added: 1,
    });
    expect(
      errorCount(preview([1], { missingRoots: ['asset'], file: 'columns' })),
    ).toBe(3);
  });
});
