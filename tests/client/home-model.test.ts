import { describe, expect, it } from 'vitest';

import {
  afterPaying,
  arrange,
  balancePoints,
  barShares,
  daysBetween,
  dayPart,
  givenName,
  hueOf,
  primaryNearBad,
  profitOf,
  scaleOf,
  yearProfit,
  type Finance,
  type HomeSummary,
} from '../../client/pages/home/model.js';

// The rules of the home page that draw nothing (`client/pages/home/model.ts`): the order of the work, the bar, the near-red
// brand rule and the figures read off the money block.

const figure = (count: number, group: 'overdue' | 'waiting' | 'open') => ({
  count,
  capped: false,
  group,
});

describe('arrange', () => {
  it('keeps the groups the server made, leaves empty ones out, and totals every kind', () => {
    const summary: HomeSummary = {
      overdueSales: figure(12, 'overdue'),
      returned: figure(2, 'waiting'),
      draftSales: figure(3, 'open'),
      groups: {
        overdue: ['overdueSales'],
        waiting: [],
        open: ['draftSales', 'draftPurchase'],
      },
      focus: { key: 'returned' },
    };
    const arranged = arrange(summary);
    expect(arranged.groups).toEqual([
      { group: 'overdue', keys: ['overdueSales'] },
      { group: 'open', keys: ['draftSales'] },
    ]);
    expect(arranged.focus).toBe('returned');
    expect(arranged.total).toBe(17);
    expect(arranged.byGroup).toEqual({ overdue: 12, waiting: 2, open: 3 });
  });

  it('has no focus when nothing waits, and nothing before the answer', () => {
    expect(arrange(undefined).total).toBe(0);
    const none = arrange({ focus: null });
    expect(none.focus).toBeNull();
    expect(none.groups).toEqual([]);
  });
});

describe('barShares', () => {
  it('adds up to a hundred and gives a small group a visible sliver', () => {
    const shares = barShares({ overdue: 16, waiting: 13, open: 1000 });
    expect(shares.reduce((sum, item) => sum + item.percent, 0)).toBeCloseTo(
      100,
    );
    expect(Math.min(...shares.map((item) => item.percent))).toBeGreaterThan(3);
    expect(barShares({ overdue: 0, waiting: 0, open: 0 })).toEqual([]);
    expect(barShares({ overdue: 5, waiting: 0, open: 0 })).toEqual([
      { group: 'overdue', percent: 100 },
    ]);
  });
});

describe('the near-red brand rule', () => {
  const bad = '#ef4444';
  it('is on for orange, which is 21 degrees from the red, and off for the default blue', () => {
    expect(primaryNearBad('#ea580c', bad)).toBe(true);
    expect(primaryNearBad('#1d4ed8', bad)).toBe(false);
  });
  it('wraps round the circle, so a magenta-red is near too', () => {
    expect(primaryNearBad('#e11d74', bad)).toBe(true);
  });
  it('does not judge a grey, which has no hue', () => {
    expect(hueOf('#666666')).toBeNull();
    expect(primaryNearBad('#666666', bad)).toBe(false);
    expect(primaryNearBad('rgb(234 88 12)', bad)).toBe(true);
  });
});

describe('the money block', () => {
  const finance = {
    cash: { amount: 100, accounts: [], monthStart: 80 },
    bank: { amount: 900, accounts: [], monthStart: 950 },
    payable: { outstanding: 400, overdue: 0, notDue: 400, topOverdue: null },
    months: [
      { from: 'a', to: 'b', revenue: 500, expense: 200, current: false },
      { from: 'c', to: 'd', revenue: 300, expense: 400, current: true },
    ],
  } as unknown as Finance;
  it('says what is left once everything payable is paid, negative when it would not be enough', () => {
    expect(afterPaying(finance)).toBe(600);
    expect(
      afterPaying({
        ...finance,
        payable: { ...finance.payable, outstanding: 1500 },
      }),
    ).toBe(-500);
  });
  it('adds the profit of the months so far', () => {
    expect(profitOf(finance.months[1]!)).toBe(-100);
    expect(yearProfit(finance.months)).toBe(200);
  });
  it('puts the daily balance in a box, the highest near the top, and a flat balance in the middle', () => {
    const points = balancePoints([
      { date: '2026-12-01', balance: 100 },
      { date: '2026-12-02', balance: 50 },
      { date: '2026-12-03', balance: 0 },
    ]);
    expect(points.map((p) => p.x)).toEqual([0, 50, 100]);
    expect(points[0]!.y).toBeLessThan(points[1]!.y);
    expect(points[1]!.y).toBeLessThan(points[2]!.y);
    expect(
      balancePoints([
        { date: '2026-12-01', balance: 7 },
        { date: '2026-12-02', balance: 7 },
      ]).map((p) => p.y),
    ).toEqual([50, 50]);
  });
  it('counts whole days between two days', () => {
    expect(daysBetween('2026-11-30', '2026-12-14')).toBe(14);
    expect(daysBetween('2026-12-14', '2026-12-13')).toBe(-1);
  });
  it('writes millions, and billions from a thousand billion', () => {
    expect(scaleOf(5_099_300_000).unit).toBe('million');
    expect(scaleOf(2e12).unit).toBe('billion');
  });
});

describe('the greeting', () => {
  it('is by the hour, and calls a person by the last word of the name', () => {
    expect(dayPart(8)).toBe('morning');
    expect(dayPart(12)).toBe('afternoon');
    expect(dayPart(19)).toBe('evening');
    expect(givenName('Nguyễn Thị Lan')).toBe('Lan');
    expect(givenName('')).toBe('');
  });
});
