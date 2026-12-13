import type { UsagePoint } from '@nocobase/app-plugin-agents/shared/reports';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import {
  chartValue,
  costOf,
  dayText,
  fullDayText,
  niceTicks,
  stackDay,
  tickDigits,
  tokenText,
  type ChartMetric,
  type StackKeys,
} from './model.js';

/** Every calendar day from `from` to `to` (inclusive, "2026-12-12"), so the axis shows the whole range asked for. */
function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const end = new Date(`${to}T00:00:00`);
  for (
    const at = new Date(`${from}T00:00:00`);
    at <= end && out.length < 400;
    at.setDate(at.getDate() + 1)
  ) {
    const pad = (value: number) => String(value).padStart(2, '0');
    out.push(
      `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
    );
  }
  return out;
}

/** The fill of each stacked slot: the first two groups, then everything else (chart tokens, never a colour code). */
const SLOT_FILL = ['fill-chart-1', 'fill-chart-2', 'fill-chart-3'] as const;

/** The widest a bar gets. A one-day range is one slot as wide as the chart; its bar must not follow it. */
const BAR_MAX = 28;

/**
 * One narrow bar per day of the whole range (docs/design/vong-2-in-an-ai.md, "Mức sử dụng"): days with no data are
 * still on the axis with a short stub, bars have a fixed upper width, the tip follows the bar under the pointer and a
 * tap shows it on a phone. The SVG is drawn at the width of its box so its text keeps one size from 390 to 1536.
 */
export function DayChart({
  points,
  range,
  metric,
  locale,
  stack,
}: {
  readonly points: readonly UsagePoint[];
  readonly range: { readonly from: string; readonly to: string };
  readonly metric: ChartMetric;
  readonly locale: string;
  /** Splits each bar by group (the agents), in the chart's first colours; the last slot is "other". */
  readonly stack?: StackKeys;
}): ReactElement {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const node = boxRef.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(260, Math.round(entry.contentRect.width)));
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const days = daysBetween(range.from, range.to);
  const byDay = new Map(points.map((point) => [point.day, point]));
  const values = days.map((day) => {
    const point = byDay.get(day);
    return point ? chartValue(point, metric) : 0;
  });
  const max = Math.max(0, ...values);
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] ?? 1;
  const digits = tickDigits(ticks);
  const unit = costOf(
    points.find((point) => costOf(point.cost))?.cost,
  )?.currency;
  const label = (value: number) =>
    metric === 'tokens'
      ? tokenText(value, locale)
      : new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: unit ?? 'USD',
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(value);

  const W = width;
  const H = 208;
  const left = metric === 'tokens' ? 60 : 76;
  const bottom = 26;
  const innerW = W - left - 8;
  const innerH = H - bottom - 10;
  const slot = innerW / days.length;
  const barW = Math.min(BAR_MAX, Math.max(3, slot * 0.62));
  // A label every `every` days, never closer than 56px, always on the first day.
  const every = Math.max(1, Math.ceil(56 / slot));
  const centre = (index: number) => left + index * slot + slot / 2;
  /** The pieces of one day's bar, bottom to top; one piece in the chart's first colour when nothing is split. */
  const segments = (index: number) => {
    const total = values[index] ?? 0;
    const full = Math.max(3, (total / top) * innerH);
    const point = byDay.get(days[index] ?? '');
    const split =
      stack && point?.series
        ? stackDay(point, stack, metric)
        : { parts: [], other: total };
    const slots = [
      ...(stack?.named.map((_, at) => split.parts[at] ?? 0) ?? []),
      split.other,
    ];
    const sum = slots.reduce((a, b) => a + b, 0) || 1;
    let y = 10 + innerH;
    const out: { slot: number; y: number; height: number; last: boolean }[] =
      [];
    slots.forEach((part, slot) => {
      if (part <= 0) return;
      const height = (part / sum) * full;
      y -= height;
      out.push({
        slot: !stack ? 0 : slot === slots.length - 1 ? 2 : slot,
        y,
        height,
        last: false,
      });
    });
    if (out.length > 0) out[out.length - 1].last = true;
    return out;
  };
  const tipLeft =
    hover === null ? 0 : Math.min(Math.max(centre(hover), 70), W - 70);

  return (
    <div
      ref={boxRef}
      className='relative'
      role='img'
      aria-label={t('aiDesk.usage.chartLabel')}
      data-testid='ai-usage-days'
      data-days={days.length}
    >
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className='block'>
        {ticks.map((tick) => {
          const y = 10 + innerH - (tick / top) * innerH;
          return (
            <g key={tick}>
              <line
                x1={left}
                x2={W - 8}
                y1={y}
                y2={y}
                className='stroke-border'
                strokeDasharray={tick === 0 ? undefined : '3 4'}
              />
              <text
                x={left - 8}
                y={y + 4}
                textAnchor='end'
                className='fill-muted-foreground text-[11px]'
              >
                {max === 0 && tick > 0 ? '' : label(tick)}
              </text>
            </g>
          );
        })}
        {days.map((day, index) => {
          const value = values[index] ?? 0;
          const height = value > 0 ? Math.max(3, (value / top) * innerH) : 2;
          const active = hover === index;
          return (
            <g
              key={day}
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover(null)}
              onClick={() => setHover(active ? null : index)}
              data-day={day}
            >
              <rect
                x={left + index * slot}
                y={10}
                width={slot}
                height={innerH}
                fill='transparent'
              />
              {value <= 0 ? (
                <rect
                  x={centre(index) - barW / 2}
                  y={10 + innerH - height}
                  width={barW}
                  height={height}
                  rx={Math.min(3, barW / 2)}
                  className='fill-muted'
                />
              ) : (
                segments(index).map((part) => (
                  <rect
                    key={part.slot}
                    x={centre(index) - barW / 2}
                    y={part.y}
                    width={barW}
                    height={part.height}
                    rx={part.last ? Math.min(3, barW / 2) : 0}
                    className={cn(
                      SLOT_FILL[part.slot],
                      !active && 'opacity-80',
                    )}
                  />
                ))
              )}
              {(index % every === 0 && days.length - 1 - index >= every) ||
              index === days.length - 1 ? (
                <text
                  x={centre(index)}
                  y={H - 8}
                  textAnchor={
                    index === 0
                      ? 'start'
                      : index === days.length - 1
                        ? 'end'
                        : 'middle'
                  }
                  className='fill-muted-foreground text-[11px]'
                  dx={
                    index === 0
                      ? -barW / 2
                      : index === days.length - 1
                        ? barW / 2
                        : 0
                  }
                >
                  {dayText(day)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      {hover !== null && days[hover] ? (
        <div
          className='pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border bg-popover px-2.5 py-1 text-sm whitespace-nowrap shadow-sm'
          style={{ left: tipLeft }}
        >
          <span className='text-muted-foreground'>
            {fullDayText(days[hover])}
          </span>{' '}
          <span className='font-semibold'>{label(values[hover] ?? 0)}</span>
        </div>
      ) : null}
    </div>
  );
}
