import {
  Cpu,
  Database,
  DatabaseBackup,
  FolderOpen,
  HardDrive,
  ListChecks,
  Mail,
  MemoryStick,
  ServerCrash,
  Sparkles,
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
  | 'disk'
  | 'ram'
  | 'cpu'
  | 'database'
  | 'errors'
  | 'jobs'
  | 'backup'
  | 'email'
  | 'storage'
  | 'ai';
export type GroupKey = 'server' | 'app';
/** `strip` rows (storage, the assistant) have only the hourly strip: pass or not, no number to draw. */
export type RowKind = 'line' | 'bars' | 'nightly' | 'strip';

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
      {
        key: 'storage',
        icon: FolderOpen,
        tone: 'amber',
        check: 'storage',
        series: 'storageOk',
        kind: 'strip',
      },
      {
        key: 'ai',
        icon: Sparkles,
        tone: 'violet',
        check: 'ai',
        series: 'aiOk',
        kind: 'strip',
      },
    ],
  },
];

export const ROWS: readonly RowSpec[] = GROUPS.flatMap((group) => group.rows);

export type Unit = 'percent' | 'size' | 'errors' | 'jobs' | 'mails';

/** A number and what it counts, formatted by `formatReading`. */
export interface Reading {
  readonly unit: Unit;
  readonly value: number;
}
/** What a point of a row says: a number, or one of the states of the strip and the nights. */
export type PointReading =
  | { readonly kind: 'number'; readonly reading: Reading }
  | { readonly kind: 'failedNight' };

const UNIT_OF: Readonly<Record<RowKey, Unit>> = {
  disk: 'percent',
  ram: 'percent',
  cpu: 'percent',
  database: 'size',
  errors: 'errors',
  jobs: 'jobs',
  backup: 'size',
  email: 'mails',
  storage: 'mails',
  ai: 'mails',
};

/** The order of the rows of the page when none is broken (a broken one goes first): the problems of the app, then the machine. */
export const PAGE_ORDER: readonly RowKey[] = [
  'errors',
  'backup',
  'ai',
  'disk',
  'ram',
  'cpu',
  'database',
  'jobs',
  'email',
  'storage',
];

const total = (points: readonly SystemPoint[]): number =>
  points.reduce((sum, [, value]) => sum + value, 0);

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
): { main: Reading } | undefined {
  const unit = UNIT_OF[row.key];
  if (row.kind === 'strip') return undefined;
  const points = data?.series[row.series] ?? [];
  const param = (name: string): number | undefined => {
    const value = check?.params?.[name];
    return typeof value === 'number' ? value : undefined;
  };
  switch (row.key) {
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
      // The number of the failing routes listed behind the row; the samples only draw the chart.
      return {
        main: {
          unit,
          value: check ? (param('day') ?? 0) : total(points),
        },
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
  if (row.key === 'backup' && value < 0) return { kind: 'failedNight' };
  return { kind: 'number', reading: { unit, value } };
}

/** The shortest stretch the axis shows, so a little data is never drawn as a dot at the edge of an empty frame. */
const MIN_SPAN = 3 * 3_600_000;

/**
 * The first and last moments the axis shows. A range longer than the numbers taken so far begins at the first number
 * (not at days nobody measured), but never shows less than {@link MIN_SPAN} (three hours).
 */
export function spanOf(
  data: Pick<SystemSeries, 'from' | 'to' | 'firstAt'> | undefined,
  range: SystemRange,
  now = Date.now(),
): { from: number; to: number } {
  if (data) {
    const to = Date.parse(data.to);
    const from = Date.parse(data.from);
    const first = data.firstAt ? Date.parse(data.firstAt) : Number.NaN;
    return {
      from: Number.isFinite(first)
        ? Math.max(from, Math.min(first, to - MIN_SPAN))
        : from,
      to,
    };
  }
  const days = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 }[range];
  return { from: now - days * 86_400_000, to: now };
}

/**
 * The smallest range that holds every number taken so far: 24 hours on a new installation, then 7, 30 and 90 days.
 * What the page shows until the viewer chooses a range of their own.
 */
export function rangeCovering(
  firstAt: string | null | undefined,
  now = Date.now(),
): SystemRange {
  const first = firstAt ? Date.parse(firstAt) : Number.NaN;
  if (!Number.isFinite(first)) return '24h';
  const age = now - first;
  if (age <= 86_400_000) return '24h';
  if (age <= 7 * 86_400_000) return '7d';
  if (age <= 30 * 86_400_000) return '30d';
  return '90d';
}

export interface Tick {
  readonly at: number;
  /** Day ticks show the date, hour ticks the time. */
  readonly kind: 'hour' | 'day';
}

/**
 * Where the vertical lines and the labels of the time axis fall, by how much time the axis holds: local hours up to a
 * day and a half, local midnights above.
 */
export function axisTicks(from: number, to: number): Tick[] {
  const ticks: Tick[] = [];
  const span = to - from;
  if (span <= 36 * 3_600_000) {
    const every = span <= 4 * 3_600_000 ? 1 : span <= 12 * 3_600_000 ? 2 : 4;
    const first = new Date(from);
    first.setMinutes(0, 0, 0);
    first.setHours(Math.ceil((first.getHours() + 1) / every) * every);
    for (let at = first.getTime(); at < to;) {
      ticks.push({ at, kind: 'hour' });
      const next = new Date(at);
      next.setHours(next.getHours() + every);
      at = next.getTime();
    }
    return ticks;
  }
  const days = span / 86_400_000;
  const every = days <= 10 ? 1 : days <= 40 ? 5 : 15;
  const day = new Date(from);
  day.setHours(24, 0, 0, 0);
  for (let index = 0; day.getTime() < to; index++) {
    // A label closer than 4% to the right edge would be cut off by it.
    if (index % every === 0 && (to - day.getTime()) / span > 0.04)
      ticks.push({ at: day.getTime(), kind: 'day' });
    day.setDate(day.getDate() + 1);
  }
  return ticks;
}

export const levelOfCheck = (check: SystemCheck | undefined): SystemLevel =>
  check?.level ?? 'ok';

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
