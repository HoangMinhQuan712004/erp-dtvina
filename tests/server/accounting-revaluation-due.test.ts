import { describe, expect, it } from 'vitest';

import { isDue } from '../../server/accounting/revaluation-auto.js';

/** The scheduler of ERPNext (frappe CRON_MAP): daily "0 0 * * *", weekly "0 0 * * 0" (Sunday), monthly "0 0 1 * *". */
describe('the day an automatic revaluation is due', () => {
  it('runs a daily one every day', () => {
    expect(isDue('Daily', '2026-11-30')).toBe(true);
    expect(isDue('Daily', '2026-12-01')).toBe(true);
  });

  it('runs a weekly one on Sunday only', () => {
    expect(isDue('Weekly', '2026-11-29')).toBe(true); // a Sunday
    expect(isDue('Weekly', '2026-11-30')).toBe(false);
    expect(isDue('Weekly', '2026-12-05')).toBe(false);
  });

  it('runs a monthly one on the 1st only', () => {
    expect(isDue('Monthly', '2026-12-01')).toBe(true);
    expect(isDue('Monthly', '2026-11-30')).toBe(false);
  });

  it('runs nothing for another word', () => {
    expect(isDue('Hourly', '2026-12-01')).toBe(false);
  });
});
