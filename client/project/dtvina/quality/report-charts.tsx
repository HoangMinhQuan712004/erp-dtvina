/** The two drawings of Báo cáo lỗi. Loaded apart from the page, for they bring echarts in. */
import type { EChartsCoreOption } from 'echarts/core';
import type { ReactElement } from 'react';

import { FONT, LINE, TOOLTIP } from '../chart-style.js';
import { Chart } from '../chart.js';
import type { ParetoRow, Tally } from './report-model.js';

const FIRST = '#ff453a';
const REST = '#8e8e93';
const LINE_COLOR = '#0a7cff';
const MONTHS = '#ff9500';

const base = {
  animation: false,
  textStyle: FONT,
  grid: { left: 12, right: 16, top: 24, bottom: 4, containLabel: true },
};
const names = (rows: readonly { readonly name: string }[]) => ({
  type: 'category',
  data: rows.map(({ name }) => name),
  axisTick: { show: false },
  axisLine: { lineStyle: { color: '#d2d2d7' } },
  axisLabel: { ...FONT, hideOverlap: true },
});
const pieces = (number: (value: number) => string) => ({
  type: 'value',
  splitNumber: 4,
  splitLine: { lineStyle: { color: LINE } },
  axisLabel: { ...FONT, formatter: number },
});

/** The kinds of defect, the most first, and what they come to together; the few that make 80 percent stand out. */
export function ParetoChart({
  rows,
  label,
  words,
  number,
  percent,
  onPick,
}: {
  /** With their names. */
  readonly rows: readonly ParetoRow[];
  readonly label: string;
  readonly words: { readonly qty: string; readonly upTo: string };
  readonly number: (value: number) => string;
  readonly percent: (value: number) => string;
  readonly onPick: (id: string) => void;
}): ReactElement {
  const option: EChartsCoreOption = {
    ...base,
    tooltip: {
      ...TOOLTIP,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: LINE } },
    },
    xAxis: names(rows),
    yAxis: [
      pieces(number),
      {
        type: 'value',
        min: 0,
        max: 1,
        splitLine: { show: false },
        axisLabel: { ...FONT, formatter: percent },
      },
    ],
    series: [
      {
        type: 'bar',
        name: words.qty,
        barMaxWidth: 56,
        data: rows.map(({ qty, first }) => ({
          value: qty,
          itemStyle: {
            color: first ? FIRST : REST,
            borderRadius: [4, 4, 0, 0],
          },
        })),
        tooltip: {
          valueFormatter: (value: unknown) =>
            typeof value === 'number' ? number(value) : '',
        },
      },
      {
        type: 'line',
        name: words.upTo,
        yAxisIndex: 1,
        data: rows.map(({ upTo }) => upTo),
        symbolSize: 7,
        lineStyle: { color: LINE_COLOR, width: 2 },
        itemStyle: { color: LINE_COLOR },
        tooltip: {
          valueFormatter: (value: unknown) =>
            typeof value === 'number' ? percent(value) : '',
        },
      },
    ],
  };
  return (
    <Chart
      option={option}
      label={label}
      className='h-64 w-full'
      onPick={(index) => onPick(rows[index].id)}
    />
  );
}

export function DefectMonthsChart({
  months,
  label,
  word,
  number,
  onPick,
}: {
  readonly months: readonly Tally[];
  readonly label: string;
  readonly word: string;
  readonly number: (value: number) => string;
  readonly onPick: (month: string) => void;
}): ReactElement {
  const option: EChartsCoreOption = {
    ...base,
    tooltip: {
      ...TOOLTIP,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: LINE } },
      valueFormatter: (value: unknown) =>
        typeof value === 'number' ? number(value) : '',
    },
    xAxis: names(months),
    yAxis: pieces(number),
    series: [
      {
        type: 'bar',
        name: word,
        barMaxWidth: 36,
        itemStyle: { color: MONTHS, borderRadius: [4, 4, 0, 0] },
        data: months.map(({ qty }) => qty),
      },
    ],
  };
  return (
    <Chart
      option={option}
      label={label}
      className='h-64 w-full'
      onPick={(index) => onPick(months[index].id)}
    />
  );
}
