/**
 * What `GET /api/scheduler/schedules` answers for one task (the plugin's `SchedulerSchedule`), only the fields read here.
 * The contract tests pin them (tests/client/technical-contracts.test.ts, tests/server/technical-contracts.test.ts).
 */
export type RunStatus =
  | 'pending'
  | 'running'
  | 'waiting'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled'
  | 'timed_out'
  | 'triggered';

export interface Schedule {
  readonly id: string;
  readonly key: string;
  readonly title: string;
  readonly description?: string;
  readonly cron: string;
  readonly timezone: string;
  readonly enabled: boolean;
  readonly targetType: string;
  readonly lifecycleState: 'active' | 'inactive';
  readonly runCount: number;
  readonly completedCount: number;
  readonly nextRunAt?: string;
  readonly lastRunAt?: string;
  readonly lastRun?: {
    readonly status: RunStatus;
    readonly reason?: string;
    readonly finishedAt?: string;
  };
  readonly scheduleStatus: 'active' | 'paused';
  readonly targetState: 'ready' | 'disabled' | 'missing' | 'invalid';
}

export interface ScheduleDetail extends Schedule {
  readonly upcomingRuns: readonly string[];
}

export interface ScheduleList {
  readonly data: readonly Schedule[];
  readonly meta: {
    readonly total: number;
    readonly jobs?: {
      readonly configuration?: string;
      readonly adapter?: string;
      readonly multiInstance?: boolean;
      readonly concurrency?: number;
      readonly attempts?: number;
      readonly namespace?: string;
      readonly connection?: string;
      readonly removedFromCode?: readonly string[];
    };
  };
}

export interface Occurrence {
  readonly id: string;
  readonly scheduleId: string;
  readonly status: RunStatus;
  readonly reason?: string;
  readonly executionCount: number;
  readonly startedAt: string;
  readonly scheduledAt?: string;
  readonly finishedAt?: string;
  readonly resultSummary?: Readonly<Record<string, unknown>>;
}

export interface OccurrenceList {
  readonly data: readonly Occurrence[];
  readonly meta: { readonly nextPageToken?: string };
}

export const SCHEDULES_PATH = '/scheduler/schedules';
export const OCCURRENCES_PATH = '/scheduler/occurrences';

export type RunTone = 'success' | 'danger' | 'info' | 'neutral';

export function runTone(status: RunStatus): RunTone {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
    case 'timed_out':
      return 'danger';
    case 'running':
    case 'pending':
    case 'waiting':
    case 'triggered':
      return 'info';
    default:
      return 'neutral';
  }
}

/** A key of the translations: `technical.schedules.names.<slug>` for a task's name, by its definition key. */
export function slug(key: string): string {
  return key.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export type Rhythm =
  | { readonly kind: 'minutes'; readonly every: number }
  | { readonly kind: 'hourly'; readonly minute: number }
  | { readonly kind: 'daily'; readonly time: string }
  | { readonly kind: 'weekly'; readonly day: number; readonly time: string }
  | { readonly kind: 'monthly'; readonly day: number; readonly time: string }
  | { readonly kind: 'cron' };

/**
 * A cron rule in a person's words. A fixed time of day is shown in the viewer's own time zone (read off the next run,
 * which the server gives as an instant), so "03:00 UTC" never sits beside "10:00" in one row.
 */
export function rhythmOf(
  cron: string,
  nextRunAt: string | undefined,
  hourClock: (iso: string) => string,
): Rhythm {
  const f = cron.trim().split(/\s+/);
  if (f.length !== 5) return { kind: 'cron' };
  const [m, h, dom, mon, dow] = f as [string, string, string, string, string];
  const num = (v: string) => /^\d+$/.test(v);
  if (mon !== '*') return { kind: 'cron' };
  const every = /^\*\/(\d+)$/.exec(m);
  if (h === '*' && dom === '*' && dow === '*') {
    if (m === '*') return { kind: 'minutes', every: 1 };
    if (every) return { kind: 'minutes', every: Number(every[1]) };
    if (num(m)) return { kind: 'hourly', minute: Number(m) };
  }
  if (num(m) && num(h) && nextRunAt) {
    const time = hourClock(nextRunAt);
    if (dom === '*' && dow === '*') return { kind: 'daily', time };
    if (dom === '*' && num(dow))
      return { kind: 'weekly', day: Number(dow) % 7, time };
    if (num(dom) && dow === '*')
      return { kind: 'monthly', day: Number(dom), time };
  }
  return { kind: 'cron' };
}

export type ScheduleProblem = 'failed' | 'paused' | 'removed' | 'target';

export interface ScheduleFinding {
  readonly problem: ScheduleProblem;
  readonly schedule?: Schedule;
  readonly key?: string;
}

export const isPaused = (s: Schedule): boolean =>
  !s.enabled || s.scheduleStatus === 'paused';

/** What needs a look, worst first. */
export function scheduleFindings(
  list: ScheduleList,
): readonly ScheduleFinding[] {
  const found: ScheduleFinding[] = [];
  for (const schedule of list.data) {
    if (schedule.lifecycleState !== 'active') continue;
    if (
      schedule.lastRun?.status === 'failed' ||
      schedule.lastRun?.status === 'timed_out'
    )
      found.push({ problem: 'failed', schedule });
  }
  for (const schedule of list.data) {
    if (schedule.lifecycleState === 'active' && isPaused(schedule))
      found.push({ problem: 'paused', schedule });
    else if (
      schedule.lifecycleState === 'active' &&
      (schedule.targetState === 'missing' || schedule.targetState === 'invalid')
    )
      found.push({ problem: 'target', schedule });
  }
  for (const key of list.meta.jobs?.removedFromCode ?? [])
    found.push({ problem: 'removed', key });
  return found;
}
