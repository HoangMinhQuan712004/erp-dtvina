/**
 * Tổng quan kinh doanh (`client/project/dtvina/overview/`): the cards say what the report of the same days says, and what a person
 * may not see is neither drawn nor asked for. The drawings themselves need a browser, so they are not made here.
 */
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../client/project/dtvina/overview/charts.js', () => ({
  MonthsChart: ({ withProfit }: { readonly withProfit: boolean }) => (
    <p>{withProfit ? 'bars with profit' : 'bars of sales'}</p>
  ),
  GroupsChart: () => <p>ring</p>,
}));

import viVN from '../../client/locales/vi-VN.js';
import { SPECS } from '../../client/pages/reports/specs.js';
import {
  beforeOf,
  monthSpan,
  salesOf,
  shortMoney,
  spanOf,
} from '../../client/project/dtvina/overview/model.js';
import OverviewPage from '../../client/project/dtvina/overview/page.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const SPAN = { from: '2026-10-01', to: '2026-12-30' };
const sale = (
  month: string,
  customer: string,
  amount: number,
  cost: number | null,
  more: object = {},
) => ({
  month,
  current: true,
  customer,
  customerName: `Công ty TNHH ${customer}`,
  item: 'i1',
  name: 'Trục',
  uom: 'Cái',
  group: 'Trục',
  qty: amount / 1_000_000,
  amount,
  costed: cost === null ? null : amount,
  cost,
  ...more,
});
const ROWS = [
  sale('2026-10', 'An', 300_000_000, 200_000_000),
  sale('2026-12', 'Bình', 700_000_000, 500_000_000, { group: 'Bánh răng' }),
  // Sold without a cost, a return, and a line of the period before.
  sale('2026-12', 'An', 100_000_000, null),
  sale('2026-12', 'An', -50_000_000, -20_000_000),
  sale('2026-09', 'An', 500_000_000, 100_000_000, { current: false }),
];

describe('the figures', () => {
  it('add up to the total of the report of the same days', () => {
    const report = SPECS['sales-profit'].figures(ROWS);
    const sales = salesOf(ROWS, SPAN);
    expect(sales).toMatchObject({
      amount: 1_050_000_000,
      before: 500_000_000,
      profit: 270_000_000,
    });
    expect([sales.amount, sales.profit, sales.rate]).toEqual([
      report.amount,
      report.profit,
      report.rate,
    ]);
    for (const parts of [sales.months, sales.groups, sales.customers])
      expect(parts.reduce((total, { amount }) => total + amount, 0)).toBe(
        report.amount,
      );
    expect(sales.months.map(({ month, amount }) => [month, amount])).toEqual([
      ['2026-10', 300_000_000],
      ['2026-11', 0],
      ['2026-12', 750_000_000],
    ]);
  });

  it('take the days of a period', () => {
    expect(spanOf('month', '2026-12-30')?.from).toBe('2026-12-01');
    expect(spanOf('months6', '2027-02-10')?.from).toBe('2026-09-01');
    expect(spanOf('year', '2026-12-30')?.from).toBe('2026-01-01');
    expect(spanOf('range', '2026-12-30', '2026-12-02', '2026-12-01')).toBe(
      undefined,
    );
    expect(spanOf('range', '2026-12-30', '2026-02-30', '2026-12-01')).toBe(
      undefined,
    );
    expect(beforeOf({ from: '2026-12-01', to: '2026-12-30' })).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(monthSpan('2026-12', SPAN)).toEqual({
      from: '2026-12-01',
      to: '2026-12-30',
    });
    expect(monthSpan('2026-11', SPAN).to).toBe('2026-11-30');
  });

  it('write a large amount short', () => {
    expect(
      [1_050_000_000, 999_960_000, 270_000_000, 950_000].map((value) =>
        shortMoney(value, 'vi-VN'),
      ),
    ).toEqual(['1,05 tỷ', '1 tỷ', '270 triệu', '950.000']);
  });
});

interface Scene {
  readonly tabs?: readonly string[];
  readonly cost?: boolean;
  readonly rows?: readonly object[];
}
const show = async ({
  tabs = ['sales-profit', 'sales-orders', 'sales-debt'],
  cost = true,
  rows = ROWS,
}: Scene = {}) => {
  const asked: string[] = [];
  const money = tabs.includes('sales-profit');
  const answer = (facts: readonly object[]) => ({
    data: {
      rows: facts,
      span: SPAN,
      before: null,
      today: SPAN.to,
      can: { money, cost, create: false },
    },
  });
  await renderWithApp(<OverviewPage />, {
    route: '/sales/overview?period=range&from=2026-10-01&to=2026-12-30',
    locale: 'vi-VN',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: { ...viVN } },
    fetch: answerApi(({ path }) => {
      asked.push(path);
      if (path.startsWith('reports/sales-profit')) return answer(rows);
      if (path.startsWith('reports/sales-debt'))
        return answer([
          {
            customer: 'An',
            customerName: 'An',
            opening: 0,
            owed: 80_000_000,
            paid: 25_000_000,
          },
        ]);
      if (path.startsWith('reports/sales-orders'))
        return answer([
          {
            doc: 'o1',
            number: 'DBH-1',
            customerName: 'An',
            uom: 'Cái',
            due: '2020-01-01',
            left: 1,
            value: money ? 5_000_000 : null,
          },
        ]);
      if (path.startsWith('documents/salesOrder/records'))
        return {
          data: {
            items: [
              {
                id: 'o1',
                transactionDate: '2026-12-01',
                ...(money ? { baseNetTotal: 40_000_000 } : {}),
              },
            ],
            hasMore: false,
          },
        };
      return { data: tabs, cost };
    }),
  });
  return asked;
};
const words = viVN.dtvOverview;

// The stand-in is made before a page asks: two loads at once gave one of them the real drawings, which need a browser.
beforeAll(() => import('../../client/project/dtvina/overview/charts.js'));
beforeEach(() => localStorage.clear());

describe('the page', () => {
  it('has the seven cards, each a way to its report or list', async () => {
    await show();
    const sales = await screen.findByRole('link', {
      name: new RegExp(words.cards.sales, 'u'),
    });
    expect(await within(sales).findByText('1,05 tỷ')).toBeInTheDocument();
    expect(sales).toHaveAttribute(
      'href',
      '/sales/reports/profit?period=range&from=2026-10-01&to=2026-12-30',
    );
    for (const card of Object.values(words.cards))
      expect(screen.getByText(card)).toBeInTheDocument();
    expect(await screen.findByText('80 triệu')).toBeInTheDocument();
    expect(await screen.findByText('25 triệu')).toBeInTheDocument();
    expect(await screen.findByText('40 triệu')).toBeInTheDocument();
    expect(await screen.findByText('DBH-1')).toBeInTheDocument();
    expect(await screen.findByText('bars with profit')).toBeInTheDocument();
    expect(await screen.findByText('ring')).toBeInTheDocument();
  });

  it('leaves the profit out without the right to the cost', async () => {
    await show({ cost: false });
    expect(await screen.findByText('bars of sales')).toBeInTheDocument();
    expect(screen.queryByText(words.cards.margin)).toBeNull();
  });

  it('shows and asks for no money without the right to the price', async () => {
    const asked = await show({ tabs: ['sales-orders'], cost: false });
    expect(await screen.findByText('DBH-1')).toBeInTheDocument();
    expect(await screen.findByText(words.noMoney)).toBeInTheDocument();
    for (const card of [
      'sales',
      'average',
      'quantity',
      'margin',
      'collected',
      'debt',
    ] as const)
      expect(screen.queryByText(words.cards[card])).toBeNull();
    expect(asked.filter((path) => /sales-(profit|debt)/u.test(path))).toEqual(
      [],
    );
  });

  it('says so when nothing was sold, with no empty drawing', async () => {
    await show({ rows: [] });
    expect(
      await screen.findAllByText(
        'Chưa xuất bán hàng nào từ 01/10/2026 đến 30/12/2026.',
      ),
    ).toHaveLength(3);
    expect(screen.queryByText('ring')).toBeNull();
  });
});
