import { describe, expect, it } from 'vitest';

import {
  addDays,
  addMonths,
  addToDate,
  dateDiff,
  lastDayOfMonth,
  monthDiff,
  relativeParts,
  weekday,
} from '../../server/accounting/date-math.js';
import {
  isCompleted,
  nextScheduleDate,
  repeatSchedule,
  statusOf,
  type RepeatSchedule,
} from '../../server/accounting/auto-repeat.js';
import {
  currentInvoiceEnd,
  currentInvoiceStart,
  cycleData,
  invoicePostingDate,
  monthlyRate,
  prorataFactor,
  subscriptionStatus,
  triggerDate,
  updatePeriod,
  type PeriodState,
  type StatusFacts,
} from '../../server/accounting/subscription.js';

/**
 * The date arithmetic of the auto repeat and the subscription, with the expected values worked out from the ERPNext code
 * (`frappe.utils.data`, `auto_repeat.py`, `subscription.py`). No database: every date is passed in.
 */
describe('date math (relativedelta)', () => {
  it('adds months and cuts the day to the length of the month reached', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-15', -3)).toBe('2025-12-15');
    expect(addMonths('2026-01-10', 1, 31)).toBe('2026-02-28');
    expect(addMonths('2026-01-10', 0, null, 1)).toBe('2027-01-10');
  });

  it('adds days across month ends and counts them back', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dateDiff('2026-03-01', '2026-02-01')).toBe(28);
    expect(dateDiff('2026-02-01', '2026-03-01')).toBe(-28);
    expect(lastDayOfMonth('2026-02-10')).toBe('2026-02-28');
  });

  it('add_to_date takes the months first, then the days', () => {
    expect(addToDate('2026-01-31', { months: 1, days: -1 })).toBe('2026-02-27');
    expect(addToDate('2026-01-01', { months: 1, days: -1 })).toBe('2026-01-31');
    expect(addToDate('2026-01-01', { years: 1, days: -1 })).toBe('2026-12-31');
  });

  it('month_diff counts both months, weekday starts on Monday, relativedelta splits years, months and days', () => {
    expect(monthDiff('2026-03-05', '2026-01-20')).toBe(3);
    expect(weekday('2026-11-30')).toBe(0);
    expect(weekday('2026-12-06')).toBe(6);
    expect(relativeParts('2027-03-14', '2026-01-10')).toEqual({ years: 1, months: 2, days: 4 });
    expect(relativeParts('2026-03-31', '2026-03-01')).toEqual({ years: 0, months: 0, days: 30 });
  });
});

const schedule = (extra: Partial<RepeatSchedule>): RepeatSchedule => ({
  frequency: 'monthly',
  startDate: '2026-01-31',
  endDate: null,
  repeatOnDay: null,
  repeatOnLastDay: false,
  repeatOnDays: [],
  ...extra,
});

describe('auto repeat dates (get_next_schedule_date)', () => {
  it('a monthly repeat started on the 31st lands on the last day of each shorter month and returns to the start day', () => {
    const s = schedule({});
    expect(nextScheduleDate(s, '2026-01-31', '2026-01-01', true)).toBe('2026-02-28');
    expect(nextScheduleDate(s, '2026-02-28', '2026-01-01', true)).toBe('2026-03-31');
    expect(nextScheduleDate(s, '2026-03-31', '2026-01-01', true)).toBe('2026-04-30');
  });

  it('repeat on a fixed day, and on the last day', () => {
    const fixed = schedule({ startDate: '2026-01-10', repeatOnDay: 5 });
    expect(nextScheduleDate(fixed, '2026-01-10', '2026-01-01', true)).toBe('2026-02-05');
    const last = schedule({ startDate: '2026-01-10', repeatOnLastDay: true });
    expect(nextScheduleDate(last, '2026-01-10', '2026-01-01', true)).toBe('2026-02-28');
  });

  it('quarterly, half-yearly, yearly step 3, 6 and 12 months', () => {
    expect(nextScheduleDate(schedule({ frequency: 'quarterly', startDate: '2026-01-15' }), '2026-01-15', '2026-01-01', true)).toBe('2026-04-15');
    expect(nextScheduleDate(schedule({ frequency: 'halfYearly', startDate: '2026-01-15' }), '2026-01-15', '2026-01-01', true)).toBe('2026-07-15');
    expect(nextScheduleDate(schedule({ frequency: 'yearly', startDate: '2026-02-28' }), '2026-02-28', '2026-01-01', true)).toBe('2027-02-28');
  });

  it('daily, weekly (a week, or the next chosen weekday) and fortnightly', () => {
    expect(nextScheduleDate(schedule({ frequency: 'daily', startDate: '2026-03-01' }), '2026-03-01', '2026-01-01', true)).toBe('2026-03-02');
    expect(nextScheduleDate(schedule({ frequency: 'weekly', startDate: '2026-03-02' }), '2026-03-02', '2026-01-01', true)).toBe('2026-03-09');
    // Monday 2026-03-02; repeat on Wednesday and Friday: the next is Wednesday.
    const days = schedule({ frequency: 'weekly', startDate: '2026-03-02', repeatOnDays: ['wednesday', 'friday'] });
    expect(nextScheduleDate(days, '2026-03-02', '2026-01-01', true)).toBe('2026-03-04');
    expect(nextScheduleDate(days, '2026-03-04', '2026-01-01', true)).toBe('2026-03-06');
    // Friday: the next chosen weekday, going round the week, is Wednesday the 11th.
    expect(nextScheduleDate(days, '2026-03-06', '2026-01-01', true)).toBe('2026-03-11');
    expect(nextScheduleDate(schedule({ frequency: 'fortnightly', startDate: '2026-03-02' }), '2026-03-02', '2026-01-01', true)).toBe('2026-03-16');
  });

  it('without the full schedule, a date in the past is moved on to the first one not before today, and stays when it passes the end', () => {
    const s = schedule({ frequency: 'daily', startDate: '2026-03-01' });
    expect(nextScheduleDate(s, '2026-03-01', '2026-03-10')).toBe('2026-03-10');
    const ended = schedule({ frequency: 'daily', startDate: '2026-03-01', endDate: '2026-03-05' });
    expect(nextScheduleDate(ended, '2026-03-01', '2026-03-10')).toBe('2026-03-01');
  });

  it('get_auto_repeat_schedule lists every date to the end date, or only the next one', () => {
    const s = schedule({ frequency: 'monthly', startDate: '2026-01-31', endDate: '2026-05-31' });
    expect(repeatSchedule(s, '2026-01-01')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(repeatSchedule(schedule({ frequency: 'daily', startDate: '2026-03-01' }), '2026-03-01')).toEqual(['2026-03-02']);
  });

  it('the status follows disabled and the end date', () => {
    expect(statusOf(true, null, '2026-03-01')).toBe('disabled');
    expect(statusOf(false, '2026-02-28', '2026-03-01')).toBe('completed');
    expect(statusOf(false, '2026-03-01', '2026-03-01')).toBe('active');
    expect(isCompleted('2026-02-28', '2026-03-01')).toBe(true);
  });
});

const period = (extra: Partial<PeriodState> = {}): PeriodState => ({
  startDate: '2026-01-01',
  endDate: null,
  trialPeriodStart: null,
  trialPeriodEnd: null,
  nextBillingPeriodStart: null,
  nextBillingPeriodEnd: null,
  followCalendarMonths: false,
  generateInvoiceAt: 'endOfPeriod',
  numberOfDays: 0,
  ...extra,
});

describe('subscription periods (update_subscription_period)', () => {
  it('the cycle data of each interval', () => {
    expect(cycleData({ interval: 'day', count: 10 })).toEqual({ days: 9 });
    expect(cycleData({ interval: 'week', count: 2 })).toEqual({ days: 13 });
    expect(cycleData({ interval: 'month', count: 1 })).toEqual({ months: 1, days: -1 });
    expect(cycleData({ interval: 'year', count: 1 })).toEqual({ years: 1, days: -1 });
    expect(cycleData(null)).toBeNull();
  });

  it('a monthly subscription starting on the 1st bills the calendar month', () => {
    expect(updatePeriod(period(), '2026-01-01', { interval: 'month', count: 1 }, '2026-01-01')).toEqual({ start: '2026-01-01', end: '2026-01-31' });
  });

  it('a monthly subscription starting mid month runs to the day before the same day next month', () => {
    const state = period({ startDate: '2026-01-15' });
    expect(updatePeriod(state, '2026-01-15', { interval: 'month', count: 1 }, '2026-01-15')).toEqual({ start: '2026-01-15', end: '2026-02-14' });
  });

  it('the next period starts the day after the last and is counted from the start date', () => {
    const state = period({ startDate: '2026-01-15', nextBillingPeriodStart: '2026-01-15', nextBillingPeriodEnd: '2026-02-14' });
    expect(updatePeriod(state, '2026-02-15', { interval: 'month', count: 1 }, '2026-02-15')).toEqual({ start: '2026-02-15', end: '2026-03-14' });
  });

  it('follow calendar months cuts the first period at the end of the month', () => {
    const state = period({ startDate: '2026-01-17', endDate: '2026-12-31', followCalendarMonths: true });
    expect(updatePeriod(state, '2026-01-17', { interval: 'month', count: 1 }, '2026-01-17')).toEqual({ start: '2026-01-17', end: '2026-01-31' });
  });

  it('the end date caps the period', () => {
    const state = period({ endDate: '2026-02-10', nextBillingPeriodEnd: '2026-01-31' });
    expect(currentInvoiceEnd(state, '2026-02-01', { interval: 'month', count: 1 }, '2026-02-01')).toBe('2026-02-10');
  });

  it('a trial starts the first invoice after it, and bills only to its end while it lasts', () => {
    const state = period({ trialPeriodStart: '2026-01-01', trialPeriodEnd: '2026-01-14' });
    expect(currentInvoiceStart(state, '2026-01-01', '2026-01-05')).toBe('2026-01-15');
    expect(currentInvoiceEnd(state, '2026-01-05', { interval: 'month', count: 1 }, '2026-01-05')).toBe('2026-01-14');
  });

  it('with no plan the period ends on the last day of the month', () => {
    expect(currentInvoiceEnd(period(), '2026-02-10', null, '2026-02-10')).toBe('2026-02-28');
  });

  it('when the invoice is made: at the end, at the beginning, or N days before the period', () => {
    expect(triggerDate(period(), '2026-02-01', '2026-02-28')).toBe('2026-02-28');
    expect(triggerDate(period({ generateInvoiceAt: 'beginningOfPeriod' }), '2026-02-01', '2026-02-28')).toBe('2026-02-01');
    expect(triggerDate(period({ generateInvoiceAt: 'daysBefore', numberOfDays: 5 }), '2026-02-01', '2026-02-28')).toBe('2026-01-27');
    expect(invoicePostingDate(period(), '2026-02-01', '2026-02-28', null)).toBe('2026-02-28');
    expect(invoicePostingDate(period({ generateInvoiceAt: 'daysBefore' }), '2026-02-01', '2026-02-28', '2026-01-27')).toBe('2026-01-27');
  });
});

describe('subscription prices', () => {
  it('the prorata factor is the share of the period gone, and 1 when prepaid', () => {
    expect(prorataFactor('2026-01-31', '2026-01-01', false, '2026-01-16')).toBeCloseTo(16 / 31);
    expect(prorataFactor('2026-01-31', '2026-01-01', true, '2026-01-16')).toBe(1);
  });

  it('the monthly rate counts the months and takes off the days not used when prorating', () => {
    expect(monthlyRate(100, '2026-01-01', '2026-03-31', true)).toBe(300);
    expect(monthlyRate(100, '2026-01-01', '2026-03-31', false)).toBe(300);
    // 16 January to 15 February: relativedelta gives 0 months and 30 days, so one month, less 15/31 and 13/28 of a month when prorating.
    expect(monthlyRate(100, '2026-01-16', '2026-02-15', false)).toBe(100);
    expect(monthlyRate(100, '2026-01-16', '2026-02-15', true)).toBeCloseTo(100 - 100 * (15 / 31 + 13 / 28));
  });
});

const facts = (extra: Partial<StatusFacts> = {}): StatusFacts => ({
  status: 'active',
  endDate: null,
  trialling: false,
  hasOutstanding: false,
  fullyRefunded: false,
  current: null,
  graceDays: 1,
  cancelAfterGrace: false,
  ...extra,
});

describe('subscription status (set_subscription_status)', () => {
  it('no invoice outstanding is active; a trial is trialing; a cancelled one stays cancelled', () => {
    expect(subscriptionStatus(facts(), '2026-03-01', '2026-03-01').status).toBe('active');
    expect(subscriptionStatus(facts({ trialling: true }), '2026-03-01', '2026-03-01').status).toBe('trialing');
    expect(subscriptionStatus(facts({ status: 'cancelled' }), '2026-03-01', '2026-03-01').status).toBe('cancelled');
  });

  it('an unpaid invoice past its due date is in the grace period, then unpaid, then cancelled when the setting says so', () => {
    const current = { dueDate: '2026-03-10', paid: false };
    const base = facts({ hasOutstanding: true, current });
    expect(subscriptionStatus(base, '2026-03-10', '2026-03-10').status).toBe('active');
    expect(subscriptionStatus(base, '2026-03-11', '2026-03-11').status).toBe('gracePeriod');
    expect(subscriptionStatus(base, '2026-03-12', '2026-03-12').status).toBe('unpaid');
    const cancels = subscriptionStatus({ ...base, cancelAfterGrace: true }, '2026-03-12', '2026-03-12');
    expect(cancels).toEqual({ status: 'cancelled', cancelationDate: '2026-03-12' });
  });

  it('after the end date with nothing outstanding it is completed; fully credited unpaid invoices make it refunded', () => {
    expect(subscriptionStatus(facts({ endDate: '2026-03-31' }), '2026-04-01', '2026-04-01').status).toBe('completed');
    expect(subscriptionStatus(facts({ hasOutstanding: true, fullyRefunded: true, current: { dueDate: null, paid: false } }), '2026-04-01', '2026-04-01').status).toBe('refunded');
  });
});
