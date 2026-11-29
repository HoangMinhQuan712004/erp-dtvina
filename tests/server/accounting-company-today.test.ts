import { afterEach, expect, test, vi } from 'vitest';

import { companyToday } from '../../server/accounting/company-today.js';
import { accountingPeriodRules } from '../../server/accounting/period.js';

afterEach(() => {
  vi.useRealTimers();
});

// Vietnam is UTC+7: 16:59:59 UTC is 23:59:59 on the same day, 17:00:00 UTC is already the next day in the company's calendar.
test('the company day turns over at 17:00 UTC, whatever the process time zone is', () => {
  expect(companyToday(new Date('2026-11-29T16:59:59Z'))).toBe('2026-11-29');
  expect(companyToday(new Date('2026-11-29T17:00:00Z'))).toBe('2026-11-30');
  expect(companyToday(new Date('2026-11-30T00:00:00Z'))).toBe('2026-11-30');
  expect(companyToday(new Date('2026-12-31T17:30:00Z'))).toBe('2027-01-01');
});

test('a period that ends on the company day is not a future date, on both sides of UTC midnight', async () => {
  const rules = accountingPeriodRules({ registry: {} as never });
  // The overlap query is the step after the future check: a `tx` that throws a marker tells that the check passed.
  const tx = {
    query: {
      selectFrom: () => {
        throw new Error('reached the overlap query');
      },
    },
  };
  const create = (endDate: string) =>
    rules.beforeCreate!({ tx } as never, { startDate: '2026-11-01', endDate });
  // 18:00 UTC on the 29th is 01:00 on the 30th in Vietnam (the case of the failing tests); 01:00 UTC on the 30th is 08:00.
  for (const now of ['2026-11-29T18:00:00Z', '2026-11-30T01:00:00Z']) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    await expect(create('2026-11-30')).rejects.toThrow('reached the overlap');
    await expect(create('2026-12-01')).rejects.toMatchObject({
      reason: 'ACCOUNTING_PERIOD_FUTURE',
    });
    vi.useRealTimers();
  }
});
