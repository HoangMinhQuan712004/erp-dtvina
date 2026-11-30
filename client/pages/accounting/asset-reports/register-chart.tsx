import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

const HEIGHT = 220;
const TOP = 12;
const BOTTOM = 34;
const LEFT = 56;
const SLOT = 52;

/** A "nice" top for the axis: 1, 2, 2.5, 5 or 10 times a power of ten above the tallest bar. */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const unit = value / power;
  const step = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return step * power;
}

/** `2025-03` as `03/2025`. */
const monthText = (month: string): string => {
  const [year, number] = month.split('-');
  return `${number}/${year}`;
};

/**
 * The stacked bar of ERPNext's Fixed Asset Register (`prepare_chart_data`): for each month of the period, the asset value and the
 * depreciated amount of the cards bought or made available in it, one above the other. Drawn in SVG from the chart tokens, so it follows
 * the theme; the bars carry their figures as titles and the whole chart a summary for readers that do not see it. A report of many months
 * scrolls sideways inside its own box.
 */
export function RegisterChart({
  labels,
  assetValue,
  depreciatedAmount,
}: {
  readonly labels: readonly string[];
  readonly assetValue: readonly number[];
  readonly depreciatedAmount: readonly number[];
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
  if (!labels.length) return null;
  const stacks = labels.map((_, index) => ({
    value: Math.max(0, assetValue[index] ?? 0),
    spent: Math.max(0, depreciatedAmount[index] ?? 0),
  }));
  const top = niceMax(Math.max(...stacks.map((stack) => stack.value + stack.spent)));
  const width = LEFT + labels.length * SLOT + 8;
  const plot = HEIGHT - TOP - BOTTOM;
  const y = (value: number): number => TOP + plot - (value / top) * plot;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((share) => share * top);
  // Labels thin out when the months are many, so none overlaps the next.
  const every = labels.length > 18 ? 3 : labels.length > 9 ? 2 : 1;
  return (
    <figure data-slot='asset-register-chart' className='m-0 grid min-w-0 gap-2 rounded-lg border p-3'>
      <figcaption className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm'>
        <span className='font-medium'>{t('assetReports.register.chart.title')}</span>
        <span className='flex items-center gap-4 text-muted-foreground'>
          <span className='flex items-center gap-1.5'>
            <span aria-hidden className='size-2.5 rounded-sm' style={{ background: 'var(--chart-1)' }} />
            {t('assetReports.register.chart.value')}
          </span>
          <span className='flex items-center gap-1.5'>
            <span aria-hidden className='size-2.5 rounded-sm' style={{ background: 'var(--chart-3)' }} />
            {t('assetReports.register.chart.depreciated')}
          </span>
        </span>
      </figcaption>
      <div className='overflow-x-auto'>
        <svg
          role='img'
          aria-label={t('assetReports.register.chart.summary', { count: labels.length })}
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className='block min-w-full text-muted-foreground'
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={LEFT} x2={width - 4} y1={y(tick)} y2={y(tick)} stroke='var(--border)' strokeWidth={1} />
              <text x={LEFT - 6} y={y(tick) + 4} textAnchor='end' fontSize={11} fill='currentColor'>
                {compact.format(tick)}
              </text>
            </g>
          ))}
          {stacks.map((stack, index) => {
            const x = LEFT + index * SLOT + 8;
            const label = monthText(labels[index] ?? '');
            return (
              <g key={labels[index]}>
                <rect x={x} y={y(stack.value)} width={32} height={TOP + plot - y(stack.value)} fill='var(--chart-1)'>
                  <title>{`${label} ${t('assetReports.register.chart.value')}: ${full.format(stack.value)}`}</title>
                </rect>
                <rect
                  x={x}
                  y={y(stack.value + stack.spent)}
                  width={32}
                  height={y(stack.value) - y(stack.value + stack.spent)}
                  rx={2}
                  fill='var(--chart-3)'
                >
                  <title>{`${label} ${t('assetReports.register.chart.depreciated')}: ${full.format(stack.spent)}`}</title>
                </rect>
                {index % every === 0 ? (
                  <text x={x + 16} y={HEIGHT - 12} textAnchor='middle' fontSize={11} fill='currentColor'>
                    {label}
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
