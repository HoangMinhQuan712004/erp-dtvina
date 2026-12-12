import { useTranslation } from '@nocobase/i18n/client';
import { memo, useMemo, type ReactElement } from 'react';
import { cn } from 'cn';

import type {
  SystemEpisode,
  SystemPoint,
  SystemRange,
} from '#hooks/use-system-status';

import {
  CHART_W,
  PAD,
  dotPath,
  linePaths,
  scaleOf,
  xOf,
  type ChartSpan,
} from './geometry.js';
import { axisTicks, type RowSpec } from './rows.js';

const DAY = 24 * 3_600_000;
/** Room kept at the right edge of the drawing so the newest dot or column lies whole inside it. */
const EDGE = 16;

interface ChartProps {
  readonly row: RowSpec;
  readonly points: readonly SystemPoint[];
  readonly stepMs: number;
  readonly span: ChartSpan;
  readonly range: SystemRange;
  /** Stretches the application could not be opened: a pale red band down every row. */
  readonly outages: readonly SystemEpisode[];
  readonly height: number;
  /** Nothing is read for this row (not connected): a dotted line says so. */
  readonly empty?: boolean;
  readonly label: string;
  readonly className?: string;
}

/**
 * One row of the chart (docs/design/tinh-trang-2.md, mục 2): cells for "app mở được", a line for a level, red columns
 * for faults and one column a night for backups. Every colour is a token. Memoised: moving the pointer across the frame
 * must not draw nine charts again.
 */
function RowChartView({
  row,
  points,
  stepMs,
  span,
  range,
  outages,
  height,
  empty,
  label,
  className,
}: ChartProps): ReactElement {
  const ticks = useMemo(
    () => axisTicks(range, span.from, span.to),
    [range, span.from, span.to],
  );
  const scale = useMemo(() => scaleOf(row, points), [row, points]);
  const paths = useMemo(
    () =>
      row.kind === 'line'
        ? linePaths(points, stepMs, span, scale, height)
        : undefined,
    [row.kind, points, stepMs, span, scale, height],
  );
  // Points closer together than a dot is wide would draw a smear: then only the newest one is drawn, as a dot.
  const tight =
    points.length > 1 &&
    xOf(points[points.length - 1][0], span) - xOf(points[0][0], span) < 30;
  const barY = (value: number): number =>
    ((height - 2 * PAD) * Math.min(value, scale.max)) / scale.max;
  return (
    <svg
      role='img'
      aria-label={label}
      viewBox={`0 0 ${CHART_W} ${height}`}
      preserveAspectRatio='none'
      className={cn('block w-full', className)}
      style={{ height }}
    >
      {ticks.map((tick) => (
        <line
          key={tick.at}
          x1={xOf(tick.at, span)}
          x2={xOf(tick.at, span)}
          y1={0}
          y2={height}
          className='stroke-border'
          vectorEffect='non-scaling-stroke'
        />
      ))}
      {outages.map((outage) => (
        <rect
          key={outage.from}
          x={xOf(Math.max(outage.from, span.from), span)}
          width={Math.max(
            xOf(Math.min(outage.to, span.to), span) -
              xOf(Math.max(outage.from, span.from), span),
            3,
          )}
          y={0}
          height={height}
          className='fill-tone-rose opacity-20'
        />
      ))}
      {empty ? (
        <line
          x1={0}
          x2={CHART_W}
          y1={height / 2}
          y2={height / 2}
          strokeDasharray='2 5'
          className='stroke-muted-foreground opacity-50'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {!empty && row.kind === 'strip'
        ? points.map(([at, value]) => (
            <rect
              key={at}
              x={xOf(at, span)}
              width={Math.max(
                (stepMs / (span.to - span.from)) * CHART_W - 1,
                1,
              )}
              y={height / 2 - 11}
              height={22}
              rx={1}
              className={
                value >= 1
                  ? 'fill-tone-green'
                  : value > 0
                    ? 'fill-tone-amber'
                    : 'fill-tone-rose'
              }
            />
          ))
        : null}
      {!empty && row.kind === 'line' && paths ? (
        <>
          {row.threshold !== undefined ? (
            <line
              x1={0}
              x2={CHART_W}
              y1={
                height -
                PAD -
                ((height - 2 * PAD) * (row.threshold - scale.min)) /
                  (scale.max - scale.min || 1)
              }
              y2={
                height -
                PAD -
                ((height - 2 * PAD) * (row.threshold - scale.min)) /
                  (scale.max - scale.min || 1)
              }
              strokeDasharray='4 3'
              className='stroke-tone-amber'
              vectorEffect='non-scaling-stroke'
            />
          ) : null}
          {!tight ? (
            <path d={paths.area} className='fill-chart-1 opacity-10' />
          ) : null}
          {/* A zero-length stroke with round caps is a dot the stretched drawing cannot flatten into an oval. */}
          {(points.length <= 3 && !tight ? points : points.slice(-1)).map(
            ([at, value]) => (
              <path
                key={at}
                d={dotPath(at, value, stepMs, span, scale, height)}
                fill='none'
                strokeWidth={7}
                strokeLinecap='round'
                className='stroke-chart-1'
                vectorEffect='non-scaling-stroke'
              />
            ),
          )}
          {!tight ? (
            <path
              d={paths.line}
              fill='none'
              strokeWidth={1.6}
              strokeLinejoin='round'
              className='stroke-chart-1'
              vectorEffect='non-scaling-stroke'
            />
          ) : null}
        </>
      ) : null}
      {!empty && row.kind === 'bars'
        ? points.map(([at, value]) =>
            value > 0 ? (
              <rect
                key={at}
                x={Math.min(
                  xOf(at, span),
                  CHART_W -
                    EDGE -
                    Math.max(
                      (stepMs / (span.to - span.from)) * CHART_W - 1.5,
                      3,
                    ),
                )}
                width={Math.max(
                  (stepMs / (span.to - span.from)) * CHART_W - 1.5,
                  3,
                )}
                y={height - PAD - barY(value)}
                height={barY(value)}
                rx={1}
                className='fill-tone-rose'
              />
            ) : null,
          )
        : null}
      {!empty && row.kind === 'nightly'
        ? points.map(([at, value]) => {
            const width = Math.max(
              (DAY / (span.to - span.from)) * CHART_W * 0.5,
              6,
            );
            const failed = value < 0;
            const h = failed ? 8 : Math.max(barY(value), 4);
            return (
              <rect
                key={at}
                x={Math.min(xOf(at, span) - width / 2, CHART_W - EDGE - width)}
                width={width}
                y={height - PAD - h}
                height={h}
                rx={2}
                className={failed ? 'fill-tone-rose' : 'fill-chart-1'}
              />
            );
          })
        : null}
    </svg>
  );
}

export const RowChart = memo(RowChartView);

/** The time axis above the nine rows: a label at each tick, on a phone only the first and the last day. */
export function TimeAxis({
  range,
  span,
  format,
}: {
  readonly range: SystemRange;
  readonly span: ChartSpan;
  readonly format: (at: number, kind: 'hour' | 'day') => string;
}): ReactElement {
  const { t } = useTranslation();
  const ticks = useMemo(
    () => axisTicks(range, span.from, span.to),
    [range, span.from, span.to],
  );
  return (
    <div
      className='relative h-6 w-full overflow-hidden text-xs text-muted-foreground'
      aria-label={t('systemStatus.range.label')}
    >
      {ticks.map((tick) => (
        <span
          key={`line-${tick.at}`}
          aria-hidden
          className='absolute inset-y-0 w-px bg-border'
          style={{
            left: `${((tick.at - span.from) / (span.to - span.from)) * 100}%`,
          }}
        />
      ))}
      {ticks.map((tick, index) => (
        <span
          key={tick.at}
          // On a phone only the first and the last day are named: the others would run into each other.
          className={cn(
            'absolute top-1 pl-1 whitespace-nowrap',
            index > 0 && index < ticks.length - 1 && 'max-sm:hidden',
            // The last day sits at the right edge: its name is written to the left of its line.
            index === ticks.length - 1 && 'max-sm:-translate-x-full',
          )}
          style={{
            left: `${((tick.at - span.from) / (span.to - span.from)) * 100}%`,
          }}
        >
          {format(tick.at, tick.kind)}
        </span>
      ))}
    </div>
  );
}
