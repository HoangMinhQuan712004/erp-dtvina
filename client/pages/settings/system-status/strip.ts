import type {
  SystemLevel,
  SystemPoint,
  SystemSeriesKey,
} from '#hooks/use-system-status';

/**
 * The hourly strip of a row of Tình trạng hệ thống (bản phác v3): 24 cells, the last one the hour now, each the worst
 * of what the numbers of its hour say. An hour with no number is `none` (the application was not measuring yet).
 */

export const STRIP_HOURS = 24;
const HOUR = 3_600_000;

export type CellLevel = SystemLevel | 'none';

export interface Cell {
  readonly at: number;
  readonly level: CellLevel;
  /** The merged number of the hour, for the hover; absent for `none`. */
  readonly value?: number;
}

/** Whether the numbers of an hour are added (a count) or averaged (a level). */
const SUMMED: ReadonlySet<SystemSeriesKey> = new Set([
  'errors',
  'jobsFailed',
  'emailFailed',
]);

/** What an hour's number means for a row. Mirrors `pointLevel` of the server (`server/system-status/series.ts`). */
export function cellLevel(series: SystemSeriesKey, value: number): SystemLevel {
  switch (series) {
    case 'disk':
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
    case 'storageOk':
      return value >= 0.999 ? 'ok' : value >= 0.5 ? 'warn' : 'down';
    case 'aiOk':
      return value >= 0.999 ? 'ok' : 'warn';
    default:
      return 'ok';
  }
}

/** The 24 cells of `series` ending at the hour that holds `now`, from points of any step of at most an hour. */
export function hourCells(
  series: SystemSeriesKey,
  points: readonly SystemPoint[],
  now: number,
): Cell[] {
  const last = Math.floor(now / HOUR);
  const sums = new Map<number, { total: number; n: number }>();
  for (const [at, value] of points) {
    const hour = Math.floor(at / HOUR);
    const entry = sums.get(hour) ?? { total: 0, n: 0 };
    entry.total += value;
    entry.n += 1;
    sums.set(hour, entry);
  }
  return Array.from({ length: STRIP_HOURS }, (_, i) => {
    const hour = last - (STRIP_HOURS - 1 - i);
    const entry = sums.get(hour);
    const at = hour * HOUR;
    if (!entry) return { at, level: 'none' } satisfies Cell;
    const value = SUMMED.has(series) ? entry.total : entry.total / entry.n;
    return { at, level: cellLevel(series, value), value } satisfies Cell;
  });
}
