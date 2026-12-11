import { useListData } from './use-list-data.js';

/** What `GET /api/systemStatus` answers (server/routes/system-status.ts). */
export type SystemLevel = 'ok' | 'warn' | 'down';
export type SystemCheckKey =
  'backup' | 'email' | 'jobs' | 'storage' | 'ai' | 'disk';

export interface SystemCheck {
  readonly key: SystemCheckKey;
  readonly level: SystemLevel;
  readonly code: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export interface SystemStatus {
  readonly level: SystemLevel;
  readonly problems: number;
  readonly checkedAt: string;
  readonly checks: readonly SystemCheck[];
}

export const SYSTEM_STATUS_PATH = '/systemStatus';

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
