import type { JobsSchedule } from '../background-jobs/model.js';
import {
  isPaused,
  slug,
  type RunStatus,
  type Schedule,
} from './schedules-model.js';

/** The scope the scheduler plugin's own tasks run under on the jobs backend; they are listed from the plugin, not twice. */
export const SCHEDULER_SCOPE = '@nocobase/app-plugin-scheduler';

export type TaskGroup =
  'accounting' | 'system' | 'approval' | 'assignment' | 'ai' | 'notice';

/** One square of the strip: a run that went well, failed, is still going, or was skipped. */
export type Square = 'ok' | 'failed' | 'running' | 'skipped';

export interface TaskRun {
  readonly square: Square;
  readonly at: string;
}

export interface TaskRow {
  /** `plugin:<id>` for a scheduler plugin task, `job:<scope> <name>` for a task on the jobs backend. */
  readonly id: string;
  readonly source: 'plugin' | 'jobs';
  /** The key of its translated name and consequence: `technical.schedules.v3.names.<nameKey>`. */
  readonly nameKey: string;
  readonly fallbackName: string;
  readonly group: TaskGroup;
  readonly cron?: string;
  /** Milliseconds between runs, for a task that has no cron rule. */
  readonly everyMs?: number;
  /** Newest first, at most 14. */
  readonly runs: readonly TaskRun[];
  readonly last?: {
    readonly failed: boolean;
    readonly at: string;
    readonly seconds?: number;
    readonly error?: string;
  };
  readonly nextRunAt?: string;
  readonly paused: boolean;
  /** Only the scheduler plugin's tasks can be switched off; a jobs-backend task always runs. */
  readonly canToggle: boolean;
  readonly schedule?: Schedule;
  readonly jobs?: JobsSchedule;
}

const GROUPS: readonly (readonly [RegExp, TaskGroup])[] = [
  [/accounting|bank-rules/, 'accounting'],
  [/approval|process/, 'approval'],
  [/assignment/, 'assignment'],
  [/notices/, 'notice'],
  [/app-plugin-agents/, 'ai'],
];

export function groupOf(scope: string): TaskGroup {
  return GROUPS.find(([pattern]) => pattern.test(scope))?.[1] ?? 'system';
}

const squareOf = (status: RunStatus): Square =>
  status === 'succeeded'
    ? 'ok'
    : status === 'failed' || status === 'timed_out'
      ? 'failed'
      : status === 'running' ||
          status === 'pending' ||
          status === 'waiting' ||
          status === 'triggered'
        ? 'running'
        : 'skipped';

export interface RecentRun {
  readonly status: string;
  readonly startedAt: string;
  readonly finishedAt: string | null;
}

const seconds = (from: string, to: string | null | undefined) => {
  if (!to) return undefined;
  const ms = new Date(to).getTime() - new Date(from).getTime();
  return ms >= 0 ? Math.round(ms / 1000) : undefined;
};

export function pluginRow(
  schedule: Schedule,
  recent: readonly RecentRun[],
): TaskRow {
  const lastRecent = recent[0];
  const failed =
    schedule.lastRun?.status === 'failed' ||
    schedule.lastRun?.status === 'timed_out';
  return {
    id: `plugin:${schedule.id}`,
    source: 'plugin',
    nameKey: slug(schedule.key),
    fallbackName: schedule.title,
    group: 'system',
    cron: schedule.cron,
    runs: recent.map((run) => ({
      square: squareOf(run.status as RunStatus),
      at: run.startedAt,
    })),
    ...(schedule.lastRun
      ? {
          last: {
            failed,
            at: schedule.lastRun.finishedAt ?? schedule.lastRunAt ?? '',
            ...(lastRecent
              ? {
                  seconds: seconds(lastRecent.startedAt, lastRecent.finishedAt),
                }
              : {}),
            ...(schedule.lastRun.reason
              ? { error: schedule.lastRun.reason }
              : {}),
          },
        }
      : {}),
    ...(schedule.nextRunAt ? { nextRunAt: schedule.nextRunAt } : {}),
    paused: isPaused(schedule),
    canToggle: schedule.lifecycleState === 'active',
    schedule,
  };
}

export function jobsRow(scope: string, schedule: JobsSchedule): TaskRow {
  const last = schedule.lastRun;
  return {
    id: `job:${scope} ${schedule.jobName}`,
    source: 'jobs',
    nameKey: slug(`${scope}_${schedule.jobName}`),
    fallbackName: schedule.jobName,
    group: groupOf(scope),
    ...(schedule.cron ? { cron: schedule.cron } : {}),
    ...(schedule.every ? { everyMs: schedule.every } : {}),
    // A schedule that ran before the 14 firings were kept shows its last run as the one square it has.
    runs: schedule.history?.length
      ? schedule.history.map((run) => ({
          square: run.outcome === 'completed' ? 'ok' : 'failed',
          at: run.finishedAt,
        }))
      : last
        ? [
            {
              square: last.outcome === 'completed' ? 'ok' : 'failed',
              at: last.finishedAt,
            },
          ]
        : [],
    ...(last
      ? {
          last: {
            failed: last.outcome === 'failed',
            at: last.finishedAt,
            seconds: seconds(last.scheduledAt, last.finishedAt),
            ...(last.error ? { error: last.error } : {}),
          },
        }
      : {}),
    ...(schedule.nextRunAt ? { nextRunAt: schedule.nextRunAt } : {}),
    paused: false,
    canToggle: false,
    jobs: schedule,
  };
}

/** Rows in the order of the table: tasks whose last run failed first, then paused ones, then the rest by group. */
export function sortRows(rows: readonly TaskRow[]): TaskRow[] {
  const rank = (row: TaskRow) => (row.last?.failed ? 0 : row.paused ? 1 : 2);
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

export function failedCount(run: readonly TaskRun[]): number {
  return run.filter((item) => item.square === 'failed').length;
}
