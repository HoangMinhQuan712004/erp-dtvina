import { useTranslation } from '@nocobase/i18n/client';
import { memo, useMemo, type ReactElement } from 'react';
import { cn } from 'cn';

import type { SystemPoint } from '#hooks/use-system-status';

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
/** The widest a column of a count may be, in drawing units (1000 across): about 14 pixels at the width of the page. */
const MAX_BAR = 12;

interface ChartProps {
  readonly row: RowSpec;
  readonly points: readonly SystemPoint[];
  readonly stepMs: number;
  readonly span: ChartSpan;
  readonly height: number;
  readonly label: string;
  readonly className?: string;
}

/**
 * One row of the chart (docs/design/tinh-trang-2.md, mục 2): a line for a level, red columns
 * for faults and one column a night for backups. Every colour is a token. Memoised: moving the pointer across the frame
 * must not draw nine charts again.
 */
function RowChartView({
  row,
  points,
  stepMs,
  span,
  height,
  label,
  className,
}: ChartProps): ReactElement {
  const ticks = useMemo(
    () => axisTicks(span.from, span.to),
    [span.from, span.to],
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
      {row.kind === 'line' && paths ? (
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
      {row.kind === 'bars'
        ? points.map(([at, value]) => {
            if (value <= 0) return null;
            // A column is never wider than a narrow bar: a long stretch is one thin column in it, not a block.
            const slot = Math.max(
              (stepMs / (span.to - span.from)) * CHART_W - 1.5,
              3,
            );
            const width = Math.min(slot, MAX_BAR);
            return (
              <rect
                key={at}
                x={Math.min(
                  xOf(at, span) + (slot - width) / 2,
                  CHART_W - EDGE - width,
                )}
                width={width}
                y={height - PAD - barY(value)}
                height={barY(value)}
                rx={1}
                className='fill-tone-rose'
              />
            );
          })
        : null}
      {row.kind === 'nightly'
        ? points.map(([at, value]) => {
            const width = Math.min(
              Math.max((DAY / (span.to - span.from)) * CHART_W * 0.5, 6),
              2 * MAX_BAR,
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
  span,
  format,
}: {
  readonly span: ChartSpan;
  readonly format: (at: number, kind: 'hour' | 'day') => string;
}): ReactElement {
  const { t } = useTranslation();
  const ticks = useMemo(
    () => axisTicks(span.from, span.to),
    [span.from, span.to],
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
            // A name closer to the right edge than its own width would be cut off: left out from the tablet up.
            (tick.at - span.from) / (span.to - span.from) > 0.93 && 'sm:hidden',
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
