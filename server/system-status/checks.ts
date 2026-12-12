/**
 * The six checks of System settings › Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5): what makes each one good,
 * worth a look or broken. Pure: the facts are read elsewhere (`sources.ts`). A finding names a code and its numbers, never
 * a sentence, so the page and the notice say it in their own language; it never carries an error message, an address or a
 * bucket name.
 */

export const CHECK_KEYS = [
  'backup',
  'email',
  'jobs',
  'storage',
  'ai',
  'disk',
  // Bản 2 (docs/design/tinh-trang-2.md): the rows the chart added.
  'ram',
  'cpu',
  'database',
  'errors',
  'uptime',
] as const;
export type CheckKey = (typeof CHECK_KEYS)[number];

export const LEVELS = ['ok', 'warn', 'down'] as const;
export type Level = (typeof LEVELS)[number];

export interface Finding {
  readonly level: Level;
  readonly code: string;
  /** Numbers and ISO times the sentence is made of. */
  readonly params?: Readonly<Record<string, string | number>>;
}

const HOUR_MS = 60 * 60_000;
export const BACKUP_MAX_AGE_MS = 36 * HOUR_MS;
export const EMAIL_WINDOW_MS = 24 * HOUR_MS;
/** "Every message failed" needs at least this many, so one bad address is not an outage. */
export const EMAIL_ALL_FAILED_MIN = 3;
export const JOB_FAILURE_WINDOW_MS = 24 * HOUR_MS;
export const RUNNER_SILENCE_MS = 10 * 60_000;
export const DISK_WARN_PERCENT = 15;
export const DISK_DOWN_PERCENT = 5;

export interface BackupRun {
  readonly finishedAt: Date;
  readonly ok: boolean;
  readonly sizeBytes: number | null;
  readonly offsite: boolean;
}

export function backupFinding(run: BackupRun | undefined, now: Date): Finding {
  if (!run) return { level: 'warn', code: 'untracked' };
  const at = run.finishedAt.toISOString();
  if (!run.ok) return { level: 'down', code: 'failed', params: { at } };
  if (now.getTime() - run.finishedAt.getTime() > BACKUP_MAX_AGE_MS)
    return { level: 'down', code: 'stale', params: { at } };
  if (!run.offsite) return { level: 'warn', code: 'noOffsite', params: { at } };
  return { level: 'ok', code: 'ok', params: { at } };
}

export interface EmailFacts {
  readonly configured: boolean;
  /** Messages of the last 24 hours the mail service accepted, and those that failed for good. */
  readonly sent: number;
  readonly failed: number;
}

export function emailFinding(facts: EmailFacts): Finding {
  if (!facts.configured) return { level: 'warn', code: 'notConfigured' };
  const { sent, failed } = facts;
  if (sent === 0 && failed >= EMAIL_ALL_FAILED_MIN)
    return { level: 'down', code: 'allFailed', params: { count: failed } };
  if (failed > 0)
    return { level: 'warn', code: 'someFailed', params: { count: failed } };
  return { level: 'ok', code: 'ok' };
}

export type JobsFacts =
  /** The memory backend: the application runs its own jobs. */
  | { readonly mode: 'inProcess' }
  /** A Redis backend nobody can look into (the inspector is not registered). */
  | { readonly mode: 'unknown' }
  | { readonly mode: 'unreachable' }
  | {
      readonly mode: 'redis';
      /** A backend that has queues and nothing taking their jobs. */
      readonly idle: boolean;
      readonly processes: number;
      /** Jobs that failed in the last 24 hours. */
      readonly failed: number;
    };

export function jobsFinding(facts: JobsFacts): Finding {
  if (facts.mode === 'inProcess') return { level: 'ok', code: 'inProcess' };
  if (facts.mode === 'unknown') return { level: 'warn', code: 'checkFailed' };
  if (facts.mode === 'unreachable')
    return { level: 'down', code: 'unreachable' };
  if (facts.idle) return { level: 'down', code: 'noWorker' };
  if (facts.failed > 0)
    return { level: 'warn', code: 'failed', params: { count: facts.failed } };
  return { level: 'ok', code: 'ok' };
}

export function storageFinding(works: boolean): Finding {
  return works
    ? { level: 'ok', code: 'ok' }
    : { level: 'down', code: 'unreachable' };
}

export interface RunnerFacts {
  /** When each runner that is not revoked was last heard from; null for one that never connected. */
  readonly lastSeen: readonly (Date | null)[];
}

export function aiFinding(facts: RunnerFacts, now: Date): Finding {
  const seen = facts.lastSeen.filter((at): at is Date => at !== null);
  if (!seen.length) return { level: 'warn', code: 'none' };
  const connected = seen.filter(
    (at) => now.getTime() - at.getTime() <= RUNNER_SILENCE_MS,
  ).length;
  if (connected > 0)
    return { level: 'ok', code: 'ok', params: { count: connected } };
  const latest = new Date(Math.max(...seen.map((at) => at.getTime())));
  return {
    level: 'down',
    code: 'offline',
    params: { at: latest.toISOString() },
  };
}

export interface DiskFacts {
  readonly freeBytes: number;
  readonly totalBytes: number;
}

export function diskFinding({ freeBytes, totalBytes }: DiskFacts): Finding {
  if (!(totalBytes > 0)) return { level: 'warn', code: 'checkFailed' };
  const share = (freeBytes / totalBytes) * 100;
  const params = {
    // Rounded down, so "5%" is never shown for a disk that is already under 5%.
    percent: Math.floor(share),
    used: 100 - Math.floor(share),
    gigabytes: Math.round((freeBytes / 1024 ** 3) * 10) / 10,
  };
  if (share < DISK_DOWN_PERCENT) return { level: 'down', code: 'full', params };
  if (share <= DISK_WARN_PERCENT) return { level: 'warn', code: 'low', params };
  return { level: 'ok', code: 'ok', params };
}

// ---------------------------------------------------------------------------------------------------------------------
// Bản 2: the five rows the chart added (docs/design/tinh-trang-2.md, mục 2). The numbers come from `metrics.ts`, and how
// long a number stayed high from the rows of the five minute job (`samples.ts`).
// ---------------------------------------------------------------------------------------------------------------------

export const RAM_WARN_PERCENT = 85;
export const RAM_DOWN_PERCENT = 95;
/** RAM must stay above its limit this long, the processor for an hour: a spike is not a fault. */
export const RAM_WINDOW_MS = 15 * 60_000;
export const CPU_WARN_PERCENT = 80;
export const CPU_DOWN_PERCENT = 95;
export const CPU_WINDOW_MS = HOUR_MS;
/** Fewer readings than this say nothing yet about "for how long". */
export const MIN_READINGS = 3;
export const DB_CONNECTIONS_WARN_PERCENT = 80;
export const ERRORS_DOWN_COUNT = 10;
export const ERRORS_DOWN_WINDOW_MS = 10 * 60_000;
export const ERRORS_WINDOW_MS = 24 * HOUR_MS;
export const UPTIME_SLOW_MS = 2000;
export const UPTIME_SLOW_WINDOW_MS = 15 * 60_000;

const whole = (value: number): number => Math.round(value);

/** RAM in use now and in the readings of the last 15 minutes. */
export function ramFinding(
  percent: number,
  recent: readonly number[],
): Finding {
  const readings = [...recent, percent];
  const params = { percent: whole(percent) };
  if (readings.length >= MIN_READINGS) {
    if (readings.every((value) => value > RAM_DOWN_PERCENT))
      return { level: 'down', code: 'full', params };
    if (readings.every((value) => value > RAM_WARN_PERCENT))
      return { level: 'warn', code: 'high', params };
  }
  return { level: 'ok', code: 'ok', params };
}

/** The mean of the processor in use over the last hour, the reading of now included. */
export function cpuFinding(
  percent: number,
  recent: readonly number[],
): Finding {
  const readings = [...recent, percent];
  const mean = readings.reduce((sum, v) => sum + v, 0) / readings.length;
  const params = { percent: whole(percent), mean: whole(mean) };
  if (readings.length >= MIN_READINGS) {
    if (mean > CPU_DOWN_PERCENT) return { level: 'down', code: 'full', params };
    if (mean > CPU_WARN_PERCENT) return { level: 'warn', code: 'high', params };
  }
  return { level: 'ok', code: 'ok', params };
}

export interface DatabaseState {
  /** False when the database did not answer. */
  readonly reachable: boolean;
  readonly sizeMb?: number;
  readonly connectionsPercent?: number;
}

export function databaseFinding(state: DatabaseState): Finding {
  if (!state.reachable) return { level: 'down', code: 'unreachable' };
  const params = {
    megabytes: whole(state.sizeMb ?? 0),
    ...(state.connectionsPercent !== undefined
      ? { connections: whole(state.connectionsPercent) }
      : {}),
  };
  if (
    state.connectionsPercent !== undefined &&
    state.connectionsPercent > DB_CONNECTIONS_WARN_PERCENT
  )
    return { level: 'warn', code: 'busy', params };
  return { level: 'ok', code: 'ok', params };
}

export interface ErrorFacts {
  /** Requests answered with a 5xx code in the last 10 minutes and in the last 24 hours. */
  readonly recent: number;
  readonly day: number;
}

export function errorsFinding({ recent, day }: ErrorFacts): Finding {
  if (recent >= ERRORS_DOWN_COUNT)
    return { level: 'down', code: 'many', params: { count: recent } };
  if (day > 0) return { level: 'warn', code: 'some', params: { count: day } };
  return { level: 'ok', code: 'ok' };
}

export interface UptimeFacts {
  readonly configured: boolean;
  /** The latest reading of the application: undefined before the first one. */
  readonly up?: boolean;
  /** Answer times of the last 15 minutes, in milliseconds. */
  readonly recentMs: readonly number[];
}

/** Not connected is not a fault: it is "ok" with its own sentence, and the page shows it as "Chưa nối". */
export function uptimeFinding(facts: UptimeFacts): Finding {
  if (!facts.configured) return { level: 'ok', code: 'notConnected' };
  if (facts.up === undefined) return { level: 'warn', code: 'noData' };
  if (!facts.up) return { level: 'down', code: 'unreachable' };
  const ms = facts.recentMs.length
    ? facts.recentMs.reduce((sum, v) => sum + v, 0) / facts.recentMs.length
    : undefined;
  if (ms !== undefined && ms > UPTIME_SLOW_MS)
    return { level: 'warn', code: 'slow', params: { ms: whole(ms) } };
  return {
    level: 'ok',
    code: 'ok',
    ...(ms !== undefined ? { params: { ms: whole(ms) } } : {}),
  };
}

const RANK: Readonly<Record<Level, number>> = { ok: 0, warn: 1, down: 2 };

/** The worst level and how many checks are not good. */
export function summarize(findings: readonly { readonly level: Level }[]): {
  level: Level;
  problems: number;
} {
  let level: Level = 'ok';
  let problems = 0;
  for (const finding of findings) {
    if (finding.level !== 'ok') problems++;
    if (RANK[finding.level] > RANK[level]) level = finding.level;
  }
  return { level, problems };
}

/** Broken first, then worth a look, then good; the design's order within each. */
export function worstFirst<T extends { readonly level: Level }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => RANK[b.level] - RANK[a.level]);
}
