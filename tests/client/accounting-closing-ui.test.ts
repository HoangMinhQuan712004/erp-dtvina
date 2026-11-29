// B10 screens: what the progress of a period closing voucher says (gd2-so-ky-chieu.md 1.4), and how the accounting period catalog
// is wired into the shared catalog screens (1.1, 1.2).
import { describe, expect, it } from 'vitest';

import {
  canResume,
  closingState,
  dayText,
  dayRows,
  DAYS_SHOWN,
  pollDelay,
  taskStatus,
  unfinishedDays,
  type ClosingProgress,
  type ProgressDay,
} from '../../client/pages/accounting/closing/progress-model.js';
import {
  CATALOG_CONFIGS,
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
} from '../../client/pages/catalogs/config.js';
import { placesOf } from '../../client/pages/catalogs/modules.js';
import { PERIOD_CLOSED_SPEC } from '../../client/pages/catalogs/line-specs.js';

const day = (date: string, status: string): ProgressDay => ({
  date,
  reportType: 'Profit and Loss',
  parentField: 'x',
  status,
  attempts: 0,
});
const progress = (days: ProgressDay[], status = 'running'): ClosingProgress => ({
  status,
  done: days.filter((item) => item.status === 'completed').length,
  total: days.length,
  days,
});

describe('the progress of a period closing voucher', () => {
  it('reads the days: a voucher that says done while a day is not is not shown as done', () => {
    expect(taskStatus('failed', undefined)).toBe('failed');
    expect(taskStatus('failed', progress([day('2026-01-01', 'queued')]))).toBe('failed');
    expect(taskStatus('completed', progress([day('2026-01-01', 'queued')]))).toBe('queued');
    expect(taskStatus('completed', progress([day('2026-01-01', 'completed')]))).toBe('completed');
    // A paused day stops the job: it reads as stopped (with its own word, "Tạm dừng"), never as done.
    expect(taskStatus('completed', progress([day('2026-01-01', 'paused')]))).toBe('failed');
    expect(closingState('completed', progress([day('2026-01-01', 'paused')]))).toBe('paused');
  });

  it('is queued until a day has been taken, then running, then completed when every day is done', () => {
    expect(taskStatus('inProgress', undefined)).toBe('queued');
    expect(taskStatus('inProgress', progress([day('2026-01-01', 'queued')]))).toBe('queued');
    expect(
      taskStatus('inProgress', progress([day('2026-01-01', 'completed'), day('2026-01-02', 'queued')])),
    ).toBe('running');
    expect(
      taskStatus('inProgress', progress([day('2026-01-01', 'completed')])),
    ).toBe('completed');
    expect(taskStatus('inProgress', progress([], 'cancelled'))).toBe('canceled');
  });

  it('lists the days that are not done, the paused ones first', () => {
    const days = [
      day('2026-01-01', 'completed'),
      day('2026-01-02', 'queued'),
      day('2026-01-03', 'paused'),
    ];
    expect(unfinishedDays(days).map((item) => item.date)).toEqual(['2026-01-03', '2026-01-02']);
  });

  it('puts the two lines of a day (profit and loss, balance sheet) in one row, the worst state leading', () => {
    const rows = dayRows([
      { ...day('2026-01-01', 'completed'), reportType: 'profitAndLoss' },
      { ...day('2026-01-01', 'paused'), reportType: 'balanceSheet', attempts: 5 },
      day('2026-01-02', 'queued'),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: '2026-01-01', status: 'paused', attempts: 5 });
  });

  it('offers "Chạy tiếp" only for a failed voucher or a paused day', () => {
    expect(canResume('failed', undefined)).toBe(true);
    expect(canResume('inProgress', progress([day('2026-01-01', 'paused')]))).toBe(true);
    expect(canResume('inProgress', progress([day('2026-01-01', 'queued')]))).toBe(false);
    expect(canResume('completed', progress([day('2026-01-01', 'completed')]))).toBe(false);
  });

  it('polls only while the job is queued or running, and writes days as DD/MM/YYYY', () => {
    expect(pollDelay('running')).toBe(3000);
    expect(pollDelay('queued')).toBe(3000);
    expect(pollDelay('completed')).toBeNull();
    expect(pollDelay('failed')).toBeNull();
    expect(dayText('2026-12-31')).toBe('31/12/2026');
    expect(DAYS_SHOWN).toBe(12);
  });
});

describe('the accounting period catalog', () => {
  it('is switched on in the Kế toán module beside the fiscal years, with a role field for the exempted role', () => {
    const config = CATALOG_CONFIGS.accountingPeriod;
    expect(config).toBeDefined();
    expect(config!.roleFields).toEqual(['exemptedRole']);
    expect(config!.columns.map((column) => column.field)).toEqual([
      'name',
      'startDate',
      'endDate',
      'exemptedRole',
    ]);
    expect(CATALOG_SUBSYSTEM.accountingPeriod).toBe('accounting');
    expect(CATALOG_ICONS.accountingPeriod).toBeDefined();
    expect(placesOf('accountingPeriod').map((place) => place.name)).toEqual([
      'accountingAccountingPeriods',
    ]);
  });

  it('lays out the table of closed documents as the type and a switch for "Đã đóng"', () => {
    expect(PERIOD_CLOSED_SPEC.cells.map((cell) => cell.fields[0])).toEqual([
      'documentType',
      'closed',
    ]);
    expect(PERIOD_CLOSED_SPEC.newLine).toEqual({ closed: 'true' });
  });
});
