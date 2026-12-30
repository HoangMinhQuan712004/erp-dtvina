/** The two drawings of the page. Loaded apart from it: this file is the only one that brings echarts in. */
import { BarChart, PieChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { init, use as register, type EChartsCoreOption } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useRef, type ReactElement } from 'react';

import { GROUP_COLORS, PROFIT_COLOR, SALES_COLOR } from './colors.js';
import type { Month, Named } from './model.js';

register([
  BarChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  SVGRenderer,
]);

const INK = '#1d1d1f';
const SOFT = '#6e6e73';
const LINE = '#f0f0f3';
/**
 * Named, not `inherit`: echarts measures a word with a canvas, which knows no `inherit` and measures another, narrower font, so
 * the figures of the axis and the last word of the legend were cut.
 */
const FONT = {
  fontFamily:
    "-apple-system, BlinkMacSystemFont, 'Inter Variable', 'Segoe UI', sans-serif",
  fontSize: 12,
  color: SOFT,
};
const TOOLTIP = {
  backgroundColor: '#ffffff',
  borderColor: 'rgba(0,0,0,0.08)',
  borderRadius: 10,
  textStyle: { ...FONT, color: INK },
  confine: true,
};

function Chart({
  option,
  label,
  className,
  onPick,
}: {
  readonly option: EChartsCoreOption;
  readonly label: string;
  readonly className: string;
  readonly onPick: (index: number) => void;
}): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof init> | undefined>(undefined);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);
  useEffect(() => {
    if (!box.current) return;
    const made = init(box.current, undefined, { renderer: 'svg' });
    chart.current = made;
    made.on('click', ({ dataIndex }) => pick.current(dataIndex));
    const watch = new ResizeObserver(() => made.resize());
    watch.observe(box.current);
    return () => {
      watch.disconnect();
      made.dispose();
      chart.current = undefined;
    };
  }, []);
  useEffect(() => {
    chart.current?.setOption(option, true);
  }, [option]);
  return <div ref={box} role='img' aria-label={label} className={className} />;
}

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
