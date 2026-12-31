/** The two drawings of the page. Loaded apart from it, for they bring echarts in. */
import type { EChartsCoreOption } from 'echarts/core';
import type { ReactElement } from 'react';

import { FONT, LINE, TOOLTIP } from '../chart-style.js';
import { Chart } from '../chart.js';
import { GROUP_COLORS, PROFIT_COLOR, SALES_COLOR } from './colors.js';
import type { Month, Named } from './model.js';

export interface MonthsChartProps {
  readonly months: readonly Month[];
  readonly words: { readonly amount: string; readonly profit: string };
  readonly label: string;
  readonly withProfit: boolean;
  readonly short: (value: number) => string;
  readonly money: (value: number) => string;
  readonly onPick: (month: string) => void;
}

export function MonthsChart({
  months,
  words,
  label,
  withProfit,
  short,
  money,
  onPick,
}: MonthsChartProps): ReactElement {
  const bars = (
    name: string,
    color: string,
    data: readonly (number | null)[],
  ) => ({
    type: 'bar',
    name,
    data,
    barMaxWidth: 24,
    barGap: '12%',
    itemStyle: { color, borderRadius: [4, 4, 0, 0] },
  });
  const option: EChartsCoreOption = {
    animation: false,
    textStyle: FONT,
    grid: {
      // Room besides what is measured: a font that is still loading measures short.
      left: 12,
      right: 16,
      top: withProfit ? 40 : 16,
      bottom: 4,
      containLabel: true,
    },
    ...(withProfit
      ? {
          legend: {
            right: 12,
            top: 0,
            icon: 'circle',
            itemWidth: 8,
            itemHeight: 8,
            textStyle: FONT,
          },
        }
      : {}),
    tooltip: {
      ...TOOLTIP,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: LINE } },
      valueFormatter: (value: unknown) =>
        typeof value === 'number' ? money(value) : '',
    },
    xAxis: {
      type: 'category',
      data: months.map(({ month }) => `${month.slice(5)}/${month.slice(0, 4)}`),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#d2d2d7' } },
      axisLabel: { ...FONT, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      splitNumber: 4,
      splitLine: { lineStyle: { color: LINE } },
      axisLabel: { ...FONT, formatter: short },
    },
    series: [
      bars(
        words.amount,
        SALES_COLOR,
        months.map(({ amount }) => amount),
      ),
      ...(withProfit
        ? [
            bars(
              words.profit,
              PROFIT_COLOR,
              months.map(({ profit }) => profit),
            ),
          ]
        : []),
    ],
  };
  return (
    <Chart
      option={option}
      label={label}
      className='h-72 w-full'
      onPick={(index) => onPick(months[index].month)}
    />
  );
}

export interface GroupsChartProps {
  readonly groups: readonly Named[];
  readonly label: string;
  readonly money: (value: number) => string;
  readonly onPick: () => void;
}

/** The ring; the names and the amounts are in the list beside it (`page.tsx`). */
export function GroupsChart({
  groups,
  label,
  money,
  onPick,
}: GroupsChartProps): ReactElement {
  const option: EChartsCoreOption = {
    animation: false,
    textStyle: FONT,
    tooltip: {
      ...TOOLTIP,
      trigger: 'item',
      valueFormatter: (value: unknown) =>
        typeof value === 'number' ? money(value) : '',
    },
    series: [
      {
        type: 'pie',
        radius: ['66%', '94%'],
        label: { show: false },
        itemStyle: { borderColor: '#ffffff', borderWidth: 2 },
        // A group that took back more than it sold has no part of a ring.
        data: groups.map(({ name, amount }, index) => ({
          name,
          value: Math.max(amount, 0),
          itemStyle: { color: GROUP_COLORS[index] },
        })),
      },
    ],
  };
  return (
    <Chart
      option={option}
      label={label}
      className='mx-auto size-44'
      onPick={onPick}
    />
  );
}
