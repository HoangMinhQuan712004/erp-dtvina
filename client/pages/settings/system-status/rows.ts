import {
  Cpu,
  Database,
  DatabaseBackup,
  Globe,
  HardDrive,
  ListChecks,
  Mail,
  MemoryStick,
  ServerCrash,
  type LucideIcon,
} from 'lucide-react';

import type { Tone } from '#components/tone';
import type {
  SystemCheck,
  SystemCheckKey,
  SystemEpisode,
  SystemLevel,
  SystemPoint,
  SystemRange,
  SystemSeries,
  SystemSeriesKey,
} from '#hooks/use-system-status';

/**
 * The nine rows of the chart (docs/design/tinh-trang-2.md, mục 2), in their three groups. What each row draws, which
 * series feeds it and the line its threshold sits on; the sentence and the number are made in `summaryOf` and
 * `readingAt`, so the page, the hover and the drawer say the same thing.
 */

export type RowKey =
  | 'uptime'
  | 'disk'
  | 'ram'
  | 'cpu'
  | 'database'
  | 'errors'
  | 'jobs'
  | 'backup'
  | 'email';
export type GroupKey = 'outside' | 'server' | 'app';
export type RowKind = 'strip' | 'line' | 'bars' | 'nightly';

export interface RowSpec {
  readonly key: RowKey;
  readonly icon: LucideIcon;
  /** The tinted tile of the row: one hue per row so the nine are told apart at a glance. */
  readonly tone: Tone;
  readonly check: SystemCheckKey;
  readonly series: SystemSeriesKey;
  readonly kind: RowKind;
  /** A line over a fixed 0 to 100 scale (a share), not scaled to its own highest number. */
  readonly percent?: boolean;
  /** The dashed line: where "Cần xem" starts. */
  readonly threshold?: number;
}

export interface GroupSpec {
  readonly key: GroupKey;
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly rows: readonly RowSpec[];
}

export const GROUPS: readonly GroupSpec[] = [
  {
    key: 'outside',
    icon: Globe,
    tone: 'cyan',
    rows: [
      {
        key: 'uptime',
        icon: Globe,
        tone: 'cyan',
        check: 'uptime',
        series: 'uptime',
        kind: 'strip',
      },
    ],
  },
  {
    key: 'server',
    icon: HardDrive,
    tone: 'blue',
    rows: [
      {
        key: 'disk',
        icon: HardDrive,
        tone: 'blue',
        check: 'disk',
        series: 'disk',
        kind: 'line',
        percent: true,
        threshold: 85,
      },
      {
        key: 'ram',
        icon: MemoryStick,
        tone: 'violet',
        check: 'ram',
        series: 'ram',
        kind: 'line',
        percent: true,
        threshold: 85,
      },
      {
        key: 'cpu',
        icon: Cpu,
        tone: 'magenta',
        check: 'cpu',
        series: 'cpu',
        kind: 'line',
        percent: true,
        threshold: 80,
      },
      {
        key: 'database',
        icon: Database,
        tone: 'teal',
        check: 'database',
        series: 'dbSize',
        kind: 'line',
      },
    ],
  },
  {
    key: 'app',
    icon: ListChecks,
    tone: 'violet',
    rows: [
      {
        key: 'errors',
        icon: ServerCrash,
        tone: 'orange',
        check: 'errors',
        series: 'errors',
        kind: 'bars',
      },
      {
        key: 'jobs',
        icon: ListChecks,
        tone: 'lime',
        check: 'jobs',
        series: 'jobsFailed',
        kind: 'bars',
      },
      {
        key: 'backup',
        icon: DatabaseBackup,
        tone: 'cyan',
        check: 'backup',
        series: 'backup',
        kind: 'nightly',
      },
      {
        key: 'email',
        icon: Mail,
        tone: 'blue',
        check: 'email',
        series: 'emailFailed',
        kind: 'bars',
      },
    ],
  },
];

export const ROWS: readonly RowSpec[] = GROUPS.flatMap((group) => group.rows);

export type Unit =
  'percent' | 'size' | 'milliseconds' | 'errors' | 'jobs' | 'mails';

/** A number and what it counts, formatted by `formatReading`. */
export interface Reading {
  readonly unit: Unit;
  readonly value: number;
}
/** What a point of a row says: a number, or one of the states of the strip and the nights. */
export type PointReading =
  | { readonly kind: 'number'; readonly reading: Reading }
  | { readonly kind: 'state'; readonly state: 'up' | 'partial' | 'down' }
  | { readonly kind: 'failedNight' };

const UNIT_OF: Readonly<Record<RowKey, Unit>> = {
  uptime: 'percent',
  disk: 'percent',
  ram: 'percent',
  cpu: 'percent',
  database: 'size',
  errors: 'errors',
  jobs: 'jobs',
  backup: 'size',
  email: 'mails',
};

const total = (points: readonly SystemPoint[]): number =>
  points.reduce((sum, [, value]) => sum + value, 0);
const mean = (points: readonly SystemPoint[]): number | undefined =>
  points.length ? total(points) / points.length : undefined;

/** The point whose stretch holds `at`: the nearest one when the stretches are apart. */
export function pointAt(
  points: readonly SystemPoint[],
  stepMs: number,
  at: number,
): SystemPoint | undefined {
  let best: SystemPoint | undefined;
  let distance = Infinity;
  for (const point of points) {
    const inside = at >= point[0] && at < point[0] + stepMs;
    if (inside) return point;
    const d = Math.min(
      Math.abs(at - point[0]),
      Math.abs(at - (point[0] + stepMs)),
    );
    if (d < distance) {
      distance = d;
      best = point;
    }
  }
  // Farther than one stretch from every point is a gap in the data.
  return distance < stepMs ? best : undefined;
}

/** What the number at the left of a row says: now for a level, the total of the range for a count. */
export function summaryOf(
  row: RowSpec,
  check: SystemCheck | undefined,
  data: SystemSeries | undefined,
): { main: Reading; sub?: Reading } | undefined {
  const unit = UNIT_OF[row.key];
  const points = data?.series[row.series] ?? [];
  const param = (name: string): number | undefined => {
    const value = check?.params?.[name];
    return typeof value === 'number' ? value : undefined;
  };
  switch (row.key) {
    case 'uptime': {
      if (check?.code === 'notConnected') return undefined;
      const share = mean(points);
      if (share === undefined) return undefined;
      const ms = mean(data?.series.uptimeMs ?? []);
      return {
        main: { unit, value: Math.round(share * 10000) / 100 },
        ...(ms !== undefined
          ? { sub: { unit: 'milliseconds' as const, value: Math.round(ms) } }
          : {}),
      };
    }
    case 'disk': {
      const value = param('used') ?? points.at(-1)?.[1];
      return value === undefined ? undefined : { main: { unit, value } };
    }
    case 'ram':
    case 'cpu': {
      const value = param('percent') ?? points.at(-1)?.[1];
      return value === undefined ? undefined : { main: { unit, value } };
    }
    case 'database': {
      const value = param('megabytes') ?? points.at(-1)?.[1];
      return value === undefined ? undefined : { main: { unit, value } };
    }
    case 'backup': {
      const last = points.at(-1)?.[1];
      return last === undefined || last < 0
        ? undefined
        : { main: { unit, value: last } };
    }
    case 'errors': {
      if (!data) return undefined;
      // The sentence above counts the live counter; the samples lag by up to one slot. The row never says less than it.
      return {
        main: { unit, value: Math.max(total(points), param('count') ?? 0) },
      };
    }
    default:
      return data ? { main: { unit, value: total(points) } } : undefined;
  }
}

/** The reading of one point, for the hover. */
export function readingAt(row: RowSpec, point: SystemPoint): PointReading {
  const value = point[1];
  const unit = UNIT_OF[row.key];
  if (row.key === 'uptime')
    return {
      kind: 'state',
      state: value >= 1 ? 'up' : value > 0 ? 'partial' : 'down',
    };
  if (row.key === 'backup' && value < 0) return { kind: 'failedNight' };
  return { kind: 'number', reading: { unit, value } };
}

/** The first and last moments of a range, in epoch milliseconds. */
export function spanOf(
  data: Pick<SystemSeries, 'from' | 'to'> | undefined,
  range: SystemRange,
  now = Date.now(),
): { from: number; to: number } {
  if (data) return { from: Date.parse(data.from), to: Date.parse(data.to) };
  const days = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 }[range];
  return { from: now - days * 86_400_000, to: now };
}

export interface Tick {
  readonly at: number;
  /** Day ticks show the date, hour ticks the time. */
  readonly kind: 'hour' | 'day';
}

/** Where the vertical lines and the labels of the time axis fall: local hours for a day, local midnights above. */
export function axisTicks(
  range: SystemRange,
  from: number,
  to: number,
): Tick[] {
  const ticks: Tick[] = [];
  if (range === '24h') {
    const first = new Date(from);
    first.setMinutes(0, 0, 0);
    first.setHours(Math.ceil((first.getHours() + 1) / 4) * 4);
    for (let at = first.getTime(); at < to;) {
      ticks.push({ at, kind: 'hour' });
      const next = new Date(at);
      next.setHours(next.getHours() + 4);
      at = next.getTime();
    }
    return ticks;
  }
  const every = { '7d': 1, '30d': 5, '90d': 15 }[range];
  const day = new Date(from);
  day.setHours(24, 0, 0, 0);
  for (let index = 0; day.getTime() < to; index++) {
    // A label closer than 4% to the right edge would be cut off by it.
    if (index % every === 0 && (to - day.getTime()) / (to - from) > 0.04)
      ticks.push({ at: day.getTime(), kind: 'day' });
    day.setDate(day.getDate() + 1);
  }
  return ticks;
}

export const levelOfCheck = (check: SystemCheck | undefined): SystemLevel =>
  check?.level ?? 'ok';

/** "Chưa nối": the one finding that is good and still says there is nothing to see. */
export const isUnconnected = (check: SystemCheck | undefined): boolean =>
  check?.key === 'uptime' && check.code === 'notConnected';

export function episodesFor(
  row: RowSpec,
  data: SystemSeries | undefined,
): readonly SystemEpisode[] {
  return data?.episodes[row.series] ?? [];
}

/**
 * A line row ends on the number the head of the row shows: the reading now is the last point, so one or two samples
 * still make a visible line or dot and the chart never disagrees with the number beside it.
 */
export function withCurrent(
  row: RowSpec,
  points: readonly SystemPoint[],
  current: number | undefined,
  stepMs: number,
  to: number,
): readonly SystemPoint[] {
  if (row.kind !== 'line' || current === undefined || !Number.isFinite(to))
    return points;
  const at = Math.floor((to - 1) / stepMs) * stepMs;
  const last = points.at(-1);
  if (last && last[0] >= at)
    return [...points.slice(0, -1), [last[0], current]];
  return [...points, [at, current]];
}

/**
 * When the numbers began, if they do not yet cover the whole range shown (the first sample came after its start, one
 * point's length being allowed): for the note "Đang thu số liệu từ …". The same at every range. Otherwise undefined.
 */
export function collectingSince(
  data: SystemSeries | undefined,
): number | undefined {
  if (!data) return undefined;
  const from = Date.parse(data.from);
  const first = data.firstAt ? Date.parse(data.firstAt) : Date.parse(data.to);
  return first > from + data.stepMs ? first : undefined;
}
