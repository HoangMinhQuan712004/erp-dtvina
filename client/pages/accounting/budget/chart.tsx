import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import type { Amounts } from './use-variance.js';

const HEIGHT = 220;
const TOP = 12;
const BOTTOM = 34;
const LEFT = 56;
const SLOT = 52;

/** A "nice" top for the axis: 1, 2, 2.5, 5 or 10 times a power of ten above the largest bar. */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const unit = value / power;
  const step = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return step * power;
}

/**
 * The chart of the report (`chart` of the answer: the sum of every row for each period, over all pages): a pair of bars, budget and
 * actual, for each period. Drawn in SVG from the chart tokens, so it follows the theme; the bars carry their figures as titles and the
 * whole chart a summary for readers that do not see it. A report of many periods scrolls sideways inside its own box.
 */
export function BudgetChart({
  periods,
  labels,
}: {
  readonly periods: readonly Amounts[];
  readonly labels: readonly string[];
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const compact = useMemo(
    () => new Intl.NumberFormat(i18n.language, { notation: 'compact', maximumFractionDigits: 1 }),
    [i18n.language],
  );
  const full = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }),
    [i18n.language],
  );
  if (!periods.length) return null;
  const top = niceMax(Math.max(...periods.flatMap((item) => [item.budget, item.actual, 0])));
  const width = LEFT + periods.length * SLOT + 8;
  const plot = HEIGHT - TOP - BOTTOM;
  const y = (value: number): number => TOP + plot - (Math.max(0, value) / top) * plot;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((share) => share * top);
  // Labels thin out when the periods are many, so none overlaps the next.
  const every = periods.length > 18 ? 3 : periods.length > 9 ? 2 : 1;
  return (
    <figure
      data-slot='budget-chart'
      className='m-0 grid min-w-0 gap-2 rounded-lg border p-3'
    >
      <figcaption className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm'>
        <span className='font-medium'>{t('accounting.budgetReport.chart.title')}</span>
        <span className='flex items-center gap-4 text-muted-foreground'>
          <span className='flex items-center gap-1.5'>
            <span aria-hidden className='size-2.5 rounded-sm' style={{ background: 'var(--chart-1)' }} />
            {t('accounting.budgetReport.chart.budget')}
          </span>
          <span className='flex items-center gap-1.5'>
            <span aria-hidden className='size-2.5 rounded-sm' style={{ background: 'var(--chart-3)' }} />
            {t('accounting.budgetReport.chart.actual')}
          </span>
        </span>
      </figcaption>
      <div className='overflow-x-auto'>
        <svg
          role='img'
          aria-label={t('accounting.budgetReport.chart.summary', { count: periods.length })}
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className='block min-w-full text-muted-foreground'
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={LEFT}
                x2={width - 4}
                y1={y(tick)}
                y2={y(tick)}
                stroke='var(--border)'
                strokeWidth={1}
              />
              <text
                x={LEFT - 6}
                y={y(tick) + 4}
                textAnchor='end'
                fontSize={11}
                fill='currentColor'
              >
                {compact.format(tick)}
              </text>
            </g>
          ))}
          {periods.map((item, index) => {
            const x = LEFT + index * SLOT;
            const bar = (value: number, offset: number, fill: string, name: string) => (
              <rect
                x={x + offset}
                y={y(value)}
                width={19}
                height={Math.max(0, TOP + plot - y(value))}
                rx={2}
                fill={fill}
              >
                <title>{`${labels[index] ?? ''} ${name}: ${full.format(value)}`}</title>
              </rect>
            );
            return (
              <g key={index}>
                {bar(item.budget, 6, 'var(--chart-1)', t('accounting.budgetReport.chart.budget'))}
                {bar(item.actual, 27, 'var(--chart-3)', t('accounting.budgetReport.chart.actual'))}
                {index % every === 0 ? (
                  <text
                    x={x + SLOT / 2}
                    y={HEIGHT - 12}
                    textAnchor='middle'
                    fontSize={11}
                    fill='currentColor'
                  >
                    {labels[index] ?? ''}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
