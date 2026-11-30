import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { companyDate, companyToday } from '../../client/lib/company-day.js';
import { todayText } from '../../client/pages/accounting/bank/model.js';
import { today } from '../../client/pages/accounting/invoices/draft.js';
import {
  previousMonthStart,
  todayKey,
  yearStart,
} from '../../client/pages/accounting/reports/model.js';

/** "Today" is the company's day (UTC+7): the two sides of its midnight, which is 17:00 UTC. */

const justBefore = new Date('2026-11-29T16:59:59Z'); // 23:59:59 on 29/11 in Vietnam
const justAfter = new Date('2026-11-29T17:00:00Z'); // 00:00:00 on 30/11 in Vietnam

describe('the company day on the client', () => {
  it('is still the same day one second before Vietnamese midnight, and the next day on it', () => {
    expect(companyToday(justBefore)).toBe('2026-11-29');
    expect(companyToday(justAfter)).toBe('2026-11-30');
    // The UTC day would be 29/11 on both sides; this is the mistake the helper replaces.
    expect(justAfter.toISOString().slice(0, 10)).toBe('2026-11-29');
  });

  it('crosses the month and the year with the company', () => {
    expect(companyToday(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
    expect(companyToday(new Date('2026-12-31T16:59:59Z'))).toBe('2026-12-31');
  });

  it('gives a Date whose local fields read the company day', () => {
    const date = companyDate(justAfter);
    expect([date.getFullYear(), date.getMonth() + 1, date.getDate()]).toEqual([
      2026, 11, 30,
    ]);
  });

  it('feeds the models that default to today', () => {
    expect(todayText(justBefore)).toBe('2026-11-29');
    expect(todayText(justAfter)).toBe('2026-11-30');
    expect(todayKey(companyDate(justAfter))).toBe('2026-11-30');
    expect(previousMonthStart(companyDate(justAfter))).toBe('2026-10-01');
    expect(yearStart(companyDate(new Date('2026-12-31T17:00:00Z')))).toBe(
      '2027-01-01',
    );
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'ui' || name === 'locales' ? [] : sources(path);
    return /\.(ts|tsx)$/u.test(name) ? [path] : [];
  });
}

describe('no client source takes "today" from UTC', () => {
  it('never writes new Date().toISOString().slice(0, 10)', () => {
    const offenders = sources(join(process.cwd(), 'client')).filter((path) =>
      /new Date\(\)\s*\.toISOString\(\)\s*\.slice\(0,\s*10\)/u.test(
        readFileSync(path, 'utf8'),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
