/**
 * What `/api/backgroundJobs` answers (the route in server/routes/background-jobs.ts, views from
 * `@erp2/app-plugin-jobs-redis`), and the figures the page derives from it. Kept free of React so the tests read it
 * directly.
 */

export interface JobsBackend {
  readonly name: string;
  readonly isDefault: boolean;
  readonly namespace: string;
  /** `host:port/db`, never credentials. */
  readonly target: string;
  readonly concurrency: number;
  readonly attempts: number;
}

export interface JobsOverview {
  /** `jobs.default`; null when unset, which is the built-in memory backend. */
  readonly defaultName: string | null;
  readonly defaultAdapter: string;
  /** Whether the Redis jobs plugin's inspector is registered. */
  readonly inspectable: boolean;
  readonly backends: readonly JobsBackend[];
}

export interface QueueCounts {
  readonly waiting: number;
  readonly active: number;
  readonly delayed: number;
  readonly prioritized: number;
  readonly failed: number;
  readonly completed: number;
}

export interface JobsWorker {
  /** `hostname:pid` of the process the worker runs in. */
  readonly process: string;
  readonly address: string;
  readonly ageSeconds: number;
  readonly idleSeconds: number;
}

export interface JobsSchedule {
  readonly jobName: string;
  readonly cron?: string;
  /** Milliseconds between firings. */
  readonly every?: number;
  readonly tz?: string;
  readonly limit?: number;
  readonly iterationCount?: number;
  readonly nextRunAt?: string;
  readonly lastRun?: {
    readonly jobId: string;
    readonly outcome: 'completed' | 'failed';
    readonly scheduledAt: string;
    readonly finishedAt: string;
    readonly error?: string;
  };
}

export interface JobsQueue {
  readonly name: string;
  readonly kind: 'jobs' | 'schedule';
  readonly scope: string;
  readonly openedAt: string;
  readonly counts: QueueCounts;
  readonly workers: readonly JobsWorker[];
  readonly schedules?: readonly JobsSchedule[];
}

export interface JobsBackendStatus extends JobsBackend {
  readonly queues: readonly JobsQueue[];
}

export interface FailedJob {
  readonly id: string;
  readonly jobName: string;
  readonly failedReason: string;
  readonly stack: readonly string[];
  readonly attemptsMade: number;
  readonly enqueuedAt: string;
  readonly processedAt?: string;
  readonly finishedAt?: string;
}

export const OVERVIEW_PATH = 'backgroundJobs';
export const backendPath = (name: string): string =>
  `backgroundJobs/backends/${encodeURIComponent(name)}`;
export const failedPath = (name: string): string =>
  `${backendPath(name)}/failedJobs`;
export const retryPath = (name: string, jobId: string): string =>
  `${failedPath(name)}/${encodeURIComponent(jobId)}/retry`;

/** The settings item of the page (server/providers/background-jobs.ts). */
export const JOBS_SETTINGS = { type: 'settings', id: 'jobs.backend' } as const;

/** How often the page reads the backend again while it is visible, as ERPNext's RQ Job list does (15 s). */
export const REFRESH_MS = 15_000;

/** The backend the page shows: the one in the URL, else the default, else the first. */
export function pickBackend(
  overview: JobsOverview,
  requested: string | null,
): JobsBackend | undefined {
  return (
    overview.backends.find((backend) => backend.name === requested) ??
    overview.backends.find((backend) => backend.isDefault) ??
    overview.backends[0]
  );
}

export interface JobsTotals {
  /** Waiting and prioritized: ready for a worker now. */
  readonly waiting: number;
  readonly delayed: number;
  readonly active: number;
  readonly failed: number;
  readonly failedQueues: number;
  readonly workers: number;
  readonly processes: number;
}

export function totalsOf(queues: readonly JobsQueue[]): JobsTotals {
  let waiting = 0;
  let delayed = 0;
  let active = 0;
  let failed = 0;
  let failedQueues = 0;
  let workers = 0;
  for (const queue of queues) {
    waiting += queue.counts.waiting + queue.counts.prioritized;
    delayed += queue.counts.delayed;
    active += queue.counts.active;
    failed += queue.counts.failed;
    if (queue.counts.failed > 0) failedQueues += 1;
    workers += queue.workers.length;
  }
  return {
    waiting,
    delayed,
    active,
    failed,
    failedQueues,
    workers,
    processes: processesOf(queues).length,
  };
}

export interface JobsProcess {
  readonly process: string;
  /** The scopes of the queues it takes jobs from, in queue order. */
  readonly scopes: readonly string[];
  /** The longest connection among its workers. */
  readonly ageSeconds: number;
  /** The least idle of its workers. */
  readonly idleSeconds: number;
}

/**
 * The worker connections grouped by process (`hostname:pid`), as ERPNext's RQ Worker list shows one row per worker
 * process: BullMQ opens one connection per queue, so a process with ten executors has ten connections.
 */
export function processesOf(queues: readonly JobsQueue[]): JobsProcess[] {
  const byProcess = new Map<
    string,
    { scopes: string[]; ageSeconds: number; idleSeconds: number }
  >();
  for (const queue of queues)
    for (const worker of queue.workers) {
      const found = byProcess.get(worker.process);
      if (!found) {
        byProcess.set(worker.process, {
          scopes: [queue.scope],
          ageSeconds: worker.ageSeconds,
          idleSeconds: worker.idleSeconds,
        });
        continue;
      }
      if (!found.scopes.includes(queue.scope)) found.scopes.push(queue.scope);
      found.ageSeconds = Math.max(found.ageSeconds, worker.ageSeconds);
      found.idleSeconds = Math.min(found.idleSeconds, worker.idleSeconds);
    }
  return [...byProcess]
    .map(([process, value]) => ({ process, ...value }))
    .sort((a, b) => a.process.localeCompare(b.process));
}

export interface ScheduleRow extends JobsSchedule {
  /** `scope jobName`, unique on one backend. */
  readonly id: string;
  readonly scope: string;
}

export function schedulesOf(queues: readonly JobsQueue[]): ScheduleRow[] {
  return queues.flatMap((queue) =>
    (queue.schedules ?? []).map((schedule) => ({
      ...schedule,
      id: `${queue.scope} ${schedule.jobName}`,
      scope: queue.scope,
    })),
  );
}

const UNITS = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
] as const;

/**
 * A length of time in the largest whole unit, in the viewer's language: "15 minutes", "1 giờ". Seconds round down;
 * under a second reads as 0 seconds.
 */
export function durationText(seconds: number, locale: string): string {
  const whole = Math.max(0, Math.floor(seconds));
  const [unit, size] = UNITS.find(([, each]) => whole >= each) ?? UNITS[3];
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    unitDisplay: 'long',
  }).format(Math.floor(whole / size));
}

/** The first line of an error, which is what a table cell has room for. */
export function firstLine(text: string | undefined): string {
  return (text ?? '').split('\n', 1)[0].trim();
}

/** The reason a failed API call carries, such as `JOB_NOT_FAILED`. */
export function reasonOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const reason: unknown = Reflect.get(error, 'reason');
  return typeof reason === 'string' ? reason : undefined;
}

export function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const status: unknown = Reflect.get(error, 'status');
  return typeof status === 'number' ? status : undefined;
}
