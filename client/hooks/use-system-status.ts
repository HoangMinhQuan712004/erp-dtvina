import { useListData } from './use-list-data.js';

/** What `GET /api/systemStatus` answers (server/routes/system-status.ts). */
export type SystemLevel = 'ok' | 'warn' | 'down';
export type SystemCheckKey =
  | 'backup'
  | 'email'
  | 'jobs'
  | 'storage'
  | 'ai'
  | 'disk'
  | 'ram'
  | 'cpu'
  | 'database'
  | 'errors'
  | 'uptime';

export interface SystemCheck {
  readonly key: SystemCheckKey;
  readonly level: SystemLevel;
  readonly code: string;
  readonly params?: Readonly<Record<string, string | number>>;
  /** When it last changed to this level; only for a check that is not good. */
  readonly since?: string;
}

export interface SystemStatus {
  readonly level: SystemLevel;
  readonly problems: number;
  readonly checkedAt: string;
  readonly checks: readonly SystemCheck[];
}

export const SYSTEM_STATUS_PATH = '/systemStatus';
export const SYSTEM_SERIES_PATH = '/systemStatus/series';

export type SystemRange = '24h' | '7d' | '30d' | '90d';
export const SYSTEM_RANGES: readonly SystemRange[] = [
  '24h',
  '7d',
  '30d',
  '90d',
];
export type SystemSeriesKey =
  | 'uptime'
  | 'uptimeMs'
  | 'disk'
  | 'ram'
  | 'cpu'
  | 'dbSize'
  | 'dbConnections'
  | 'errors'
  | 'jobsFailed'
  | 'emailFailed'
  | 'backup';
/** `[start of the stretch in epoch milliseconds, number]`. */
export type SystemPoint = readonly [number, number];
export interface SystemEpisode {
  readonly from: number;
  readonly to: number;
  readonly level: SystemLevel;
}

/** What `GET /api/systemStatus/series` answers: every row of the chart over one range, at most 200 points each. */
export interface SystemSeries {
  readonly range: SystemRange;
  readonly from: string;
  readonly to: string;
  readonly stepMs: number;
  /** When the first number was taken; null before any. */
  readonly firstAt: string | null;
  readonly series: Readonly<Record<SystemSeriesKey, readonly SystemPoint[]>>;
  readonly episodes: Readonly<
    Record<SystemSeriesKey, readonly SystemEpisode[]>
  >;
}

/**
 * The worst level and how many things need a look, for a line elsewhere (the `/settings` page). Pass `enabled: false` for
 * a viewer who may not open Tình trạng hệ thống, so nothing is asked. Undefined until read, and when it cannot be read.
 */
export function useSystemStatusSummary(
  enabled = true,
): { readonly level: SystemLevel; readonly problems: number } | undefined {
  const { data } = useListData<{ data: SystemStatus }>(SYSTEM_STATUS_PATH, {
    active: enabled,
  });
  const status = enabled ? data?.data : undefined;
  return status
    ? { level: status.level, problems: status.problems }
    : undefined;
}
