import type { Level } from './checks.js';

/**
 * The numbers behind the chart of Tình trạng hệ thống (docs/design/tinh-trang-2.md, mục 2 và 3). Pure: the five minute
 * job writes them (`samples.ts`), the series route reads them. Every row of the page has one or two series.
 */

export const SLOT_MS = 5 * 60_000;
export const HOUR_MS = 60 * 60_000;
export const DAY_MS = 24 * HOUR_MS;
/** Five minute rows are kept this long, then merged into one per hour. */
export const RAW_KEEP_MS = 7 * DAY_MS;
export const RETAIN_MS = 90 * DAY_MS;
/** A row of the chart shows at most this many points, whatever the range. */
export const MAX_POINTS = 200;

/** How the numbers of one slot or hour are merged into one: the mean of a level, the total of a count. */
export type Merge = 'mean' | 'sum' | 'keep';

export const SERIES = {
  /** Share of the disk in use, in percent. */
  disk: 'mean',
  ram: 'mean',
  cpu: 'mean',
  /** Size of the database, in megabytes. */
  dbSize: 'mean',
  /** Connections in use as a share of the most allowed, in percent. */
  dbConnections: 'mean',
  /** Requests answered with a 5xx code in the slot. */
  errors: 'sum',
  jobsFailed: 'sum',
  emailFailed: 'sum',
  /** 1 while the storage probe of the slot passed, 0 when it failed; the mean of an hour is the share of passes. */
  storageOk: 'mean',
  /** 1 while at least one AI runner was heard from in the last ten minutes, else 0. */
  aiOk: 'mean',
  /** One row per night: its size in megabytes, or -1 for a run that failed. Never merged. */
  backup: 'keep',
} as const satisfies Record<string, Merge>;
export type SeriesKey = keyof typeof SERIES;
export const SERIES_KEYS = Object.keys(SERIES) as SeriesKey[];

export const RANGES = {
  '24h': { ms: DAY_MS, stepMs: 10 * 60_000 },
  '7d': { ms: 7 * DAY_MS, stepMs: HOUR_MS },
  '30d': { ms: 30 * DAY_MS, stepMs: 4 * HOUR_MS },
  '90d': { ms: 90 * DAY_MS, stepMs: 12 * HOUR_MS },
} as const;
export type RangeKey = keyof typeof RANGES;
export const RANGE_KEYS = Object.keys(RANGES) as RangeKey[];

export interface SampleRow {
  readonly series: string;
  readonly at: number;
  readonly value: number;
}

/** A point of a chart: the start of its stretch of time and the merged number. */
export type Point = readonly [at: number, value: number];

export function merge(kind: Merge, values: readonly number[]): number {
  if (kind === 'sum') return values.reduce((sum, value) => sum + value, 0);
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * The rows of one series, merged into stretches of `stepMs` (each at most {@link MAX_POINTS} for the ranges above). A
 * stretch without a row has no point, so a gap in the data stays a gap. `keep` series pass through as they are.
 */
export function bucketize(
  series: SeriesKey,
  rows: readonly SampleRow[],
  stepMs: number,
): Point[] {
  const kind: Merge = SERIES[series];
  const sorted = rows
    .filter((row) => row.series === series)
    .sort((a, b) => a.at - b.at);
  if (kind === 'keep') return sorted.map((row) => [row.at, row.value]);
  const buckets = new Map<number, number[]>();
  for (const row of sorted) {
    // A row stands for the stretch that ended at its moment: the slot of 5 minutes, or the hour a merged row covers.
    const start = Math.floor((row.at - 1) / stepMs) * stepMs;
    const list = buckets.get(start);
    if (list) list.push(row.value);
    else buckets.set(start, [row.value]);
  }
  return [...buckets].map(([start, values]) => [
    start,
    round(merge(kind, values)),
  ]);
}

/**
 * One row of the page and what makes a number of it worth a look or broken. Used for the stretches the detail panel lists
 * and for nothing else: the level of the row now is decided by `checks.ts`, which looks at how long a number stayed high.
 */
export function pointLevel(series: SeriesKey, value: number): Level {
  switch (series) {
    case 'disk':
      return value > 95 ? 'down' : value > 85 ? 'warn' : 'ok';
    case 'ram':
      return value > 95 ? 'down' : value > 85 ? 'warn' : 'ok';
    case 'cpu':
      return value > 95 ? 'down' : value > 80 ? 'warn' : 'ok';
    case 'dbConnections':
      return value > 80 ? 'warn' : 'ok';
    case 'errors':
      return value >= 10 ? 'down' : value > 0 ? 'warn' : 'ok';
    case 'jobsFailed':
    case 'emailFailed':
      return value > 0 ? 'warn' : 'ok';
    case 'backup':
      return value < 0 ? 'down' : 'ok';
    case 'storageOk':
      return value >= 0.999 ? 'ok' : value >= 0.5 ? 'warn' : 'down';
    case 'aiOk':
      return value >= 0.999 ? 'ok' : 'warn';
    default:
      return 'ok';
  }
}

export interface Episode {
  readonly from: number;
  readonly to: number;
  readonly level: Level;
}

const RANK: Readonly<Record<Level, number>> = { ok: 0, warn: 1, down: 2 };

/** The stretches in a row of points that were not good, each with its worst level; `stepMs` is the length of a point. */
export function episodesOf(
  series: SeriesKey,
  points: readonly Point[],
  stepMs: number,
): Episode[] {
  const episodes: Episode[] = [];
  let open: { from: number; to: number; level: Level } | undefined;
  for (const [at, value] of points) {
    const level = pointLevel(series, value);
    if (level === 'ok') {
      if (open) episodes.push(open);
      open = undefined;
      continue;
    }
    if (open && at - open.to <= stepMs) {
      open = {
        from: open.from,
        to: at + stepMs,
        level: RANK[level] > RANK[open.level] ? level : open.level,
      };
    } else {
      if (open) episodes.push(open);
      open = { from: at, to: at + stepMs, level };
    }
  }
  if (open) episodes.push(open);
  return episodes;
}

/** The start of the five minute slot that holds `at`. */
export const slotOf = (at: number): number =>
  Math.floor(at / SLOT_MS) * SLOT_MS;
