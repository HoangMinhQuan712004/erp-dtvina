import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';

import type { StatementChart as ChartData } from './model.js';

const HEIGHT = 240;
const TOP = 14;
const BOTTOM = 40;
/** Room under the plot for labels that are tilted (the longest ones are cut at `TILT_CHARS`). */
const BOTTOM_TILTED = 90;
const TILT_CHARS = 18;
/** What a character of the 11px axis labels takes, with a little to spare. */
const CHAR = 6.2;
const LEFT = 64;
const BAR = 18;
const GAP = 14;
const TICKS = 4;

/** A step of 1, 2, 2.5, 5 or 10 times a power of ten that is at least `raw`. */
function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const step =
    unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return step * power;
}

/** The axis that holds every value with the nought on it: its lowest and highest tick and the step between them. */
function axisOf(values: readonly number[]): {
  low: number;
  high: number;
  step: number;
} {
  const most = Math.max(0, ...values);
  const least = Math.min(0, ...values);
  if (most === 0 && least === 0) return { low: 0, high: 1, step: 0.25 };
  const step = niceStep((most - least) / TICKS);
  return {
    low: Math.floor(least / step) * step,
    high: Math.ceil(most / step) * step,
    step,
  };
}

/**
 * The chart under the figures of the Balance Sheet, the Profit and Loss and the Cash Flow, as ERPNext's `get_chart_data` returns it:
 * one series for each total (Assets, Liabilities, Equity; Income, Expense, Net Profit/Loss; the cash of each section), one point for
 * each period column. A report that is not accumulated is bars, an accumulated one is lines (`balance_sheet.py:273`,
 * `profit_and_loss_statement.py:189`); the cash flow is always bars. Drawn in SVG from the chart tokens so it follows the theme; a
 * report of many columns scrolls sideways inside its own box.
 */
export function StatementChart({
  chart: given,
  type,
  names,
  skipEmpty = false,
}: {
  readonly chart: ChartData;
  readonly type: 'bar' | 'line';
  /** The words the series are shown under, in the order of `chart.datasets`. */
  readonly names: readonly string[];
  /** A grouped statement: a value of the dimension with nothing in any series is left out of the chart (the table keeps it). */
  readonly skipEmpty?: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const compact = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }),
    [i18n.language],
  );
  const full = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }),
    [i18n.language],
  );
  // The chart fills its box when its columns are few, and scrolls sideways when they are many.
  const boxRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const node = boxRef.current;
    if (!node) return;
    const measure = () => setRoom(node.clientWidth);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(node);
    return () => watcher.disconnect();
  }, []);
  const present = given.datasets
    .map((dataset, index) => ({
      ...dataset,
      name: names[index] ?? dataset.name,
      index,
    }))
    .filter((dataset) => dataset.values.some((value) => value !== null));
  // A grouped statement lists every record of the dimension as ERPNext does, most of them with no line: such a column says nothing and
  // only pushes the others out of the box (390px showed an empty plot), so the chart leaves it out while the table keeps it. A time
  // axis is never thinned, and a chart of nothing but zeros stays whole.
  const used = given.labels
    .map((_, at) => at)
    .filter(
      (at) => !skipEmpty || present.some((dataset) => dataset.values[at]),
    );
  const keep = used.length ? used : given.labels.map((_, at) => at);
  const chart: ChartData = {
    ...given,
    labels: keep.map((at) => given.labels[at]),
    datasets: given.datasets,
  };
  const series = present.map((dataset) => ({
    ...dataset,
    values: keep.map((at) => dataset.values[at] ?? null),
  }));
  if (!chart.labels.length || !series.length) return null;
  const all = series.flatMap((dataset) =>
    dataset.values.map((value) => value ?? 0),
  );
  const axis = axisOf(all);
  // A phone's box is narrow: thinner bars keep more columns in view before the box scrolls.
  const bar = room > 0 && room < 520 ? 12 : BAR;
  const least =
    type === 'bar' ? Math.max(56, series.length * bar + GAP * 2) : 80;
  const slot = Math.max(
    least,
    Math.min(160, (room - LEFT - 8) / chart.labels.length),
  );
  const width = LEFT + chart.labels.length * slot + 8;
  // A label that is wider than its slot would run into the next one (a cost centre's name before the period, "<value> - <period>" of a
  // grouped statement). Then every label is tilted and cut with its whole text in a tooltip, and none is skipped, so an axis of many
  // values stays readable at 390 as at 1440.
  const widest = Math.max(...chart.labels.map((label) => label.length));
  const tilted = widest * CHAR > slot * 0.9;
  const height = tilted ? HEIGHT + (BOTTOM_TILTED - BOTTOM) : HEIGHT;
  const plot = height - TOP - (tilted ? BOTTOM_TILTED : BOTTOM);
  const y = (value: number): number =>
    TOP + plot - ((value - axis.low) / (axis.high - axis.low)) * plot;
  const ticks: number[] = [];
  for (
    let tick = axis.low;
    tick <= axis.high + axis.step / 2;
    tick += axis.step
  )
    ticks.push(tick);
  const colour = (index: number): string => `var(--chart-${(index % 5) + 1})`;
  const every = tilted
    ? 1
    : chart.labels.length > 18
      ? 3
      : chart.labels.length > 9
        ? 2
        : 1;
  return (
    <figure
      data-slot='statement-chart'
      data-chart-type={type}
      className='m-0 grid min-w-0 gap-2 rounded-lg border p-3'
    >
      <figcaption className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground'>
        {series.map((dataset) => (
          <span key={dataset.index} className='flex items-center gap-1.5'>
            <span
              aria-hidden
              className='size-2.5 rounded-sm'
              style={{ background: colour(dataset.index) }}
            />
            {dataset.name}
          </span>
        ))}
      </figcaption>
      <div ref={boxRef} className='overflow-x-auto'>
        <svg
          role='img'
          aria-label={t('addE2.chart.summary', {
            count: chart.labels.length,
            series: series.map((item) => item.name).join(', '),
          })}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className='block min-w-full text-muted-foreground'
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={LEFT}
                x2={width - 4}
                y1={y(tick)}
                y2={y(tick)}
                stroke={tick === 0 ? 'currentColor' : 'var(--border)'}
                strokeOpacity={tick === 0 ? 0.5 : 1}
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
          {type === 'bar'
            ? chart.labels.map((label, at) => {
                const left =
                  LEFT + at * slot + (slot - series.length * bar) / 2;
                return (
                  <g key={`${label}:${at}`}>
                    {series.map((dataset, position) => {
                      const value = dataset.values[at];
                      if (value === null || value === undefined) return null;
                      const top = y(Math.max(value, 0));
                      const bottom = y(Math.min(value, 0));
                      return (
                        <rect
                          key={dataset.index}
                          x={left + position * bar}
                          y={top}
                          width={bar - 2}
                          height={Math.max(bottom - top, 1)}
                          rx={2}
                          fill={colour(dataset.index)}
                        >
                          <title>{`${label} ${dataset.name}: ${full.format(value)}`}</title>
                        </rect>
                      );
                    })}
                  </g>
                );
              })
            : series.map((dataset) => (
                <g key={dataset.index}>
                  <polyline
                    fill='none'
                    stroke={colour(dataset.index)}
                    strokeWidth={2}
                    points={dataset.values
                      .map((value, at) =>
                        value === null
                          ? null
                          : `${LEFT + at * slot + slot / 2},${y(value)}`,
                      )
                      .filter(Boolean)
                      .join(' ')}
                  />
                  {dataset.values.map((value, at) =>
                    value === null ? null : (
                      <circle
                        key={at}
                        cx={LEFT + at * slot + slot / 2}
                        cy={y(value)}
                        r={3.5}
                        fill={colour(dataset.index)}
                      >
                        <title>{`${chart.labels[at]} ${dataset.name}: ${full.format(value)}`}</title>
                      </circle>
                    ),
                  )}
                </g>
              ))}
          {chart.labels.map((label, at) =>
            at % every === 0 ? (
              <text
                key={`${label}:${at}`}
                x={LEFT + at * slot + slot / 2}
                y={height - (tilted ? BOTTOM_TILTED - 14 : 16)}
                textAnchor={tilted ? 'end' : 'middle'}
                transform={
                  tilted
                    ? `rotate(-40 ${LEFT + at * slot + slot / 2} ${height - (BOTTOM_TILTED - 14)})`
                    : undefined
                }
                fontSize={11}
                fill='currentColor'
              >
                {tilted && label.length > TILT_CHARS ? (
                  <>
                    <title>{label}</title>
                    {`${label.slice(0, TILT_CHARS - 1)}…`}
                  </>
                ) : (
                  label
                )}
              </text>
            ) : null,
          )}
        </svg>
      </div>
    </figure>
  );
}
