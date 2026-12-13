import { Job, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { JobsConfig, JobsLogger } from '@nocobase/jobs';

import {
  describeRedisTarget,
  REDIS_JOBS_ADAPTER,
  resolveRedisJobsConfig,
  type ResolvedRedisJobsConfig,
} from '../config/index.js';
import {
  doneKey,
  doneQueueKey,
  hourOf,
  readDirectory,
  readLastRuns,
  readRunHistory,
  type DirectoryClient,
  type QueueKind,
} from './directory.js';
import { nextOf } from './schedule/backend.js';

/** A `jobs.backends` entry on the redis adapter, as an administrator sees it. Never carries credentials. */
export interface RedisBackendView {
  readonly name: string;
  readonly isDefault: boolean;
  readonly namespace: string;
  /** `host:port/db`. */
  readonly target: string;
  readonly concurrency: number;
  readonly attempts: number;
}

export interface QueueCounts {
  readonly waiting: number;
  readonly active: number;
  readonly delayed: number;
  readonly prioritized: number;
  readonly failed: number;
  readonly completed: number;
}

/** One worker connection of a queue (BullMQ names it after the process: `host:pid`). */
export interface WorkerView {
  readonly process: string;
  readonly address: string;
  /** Seconds since the connection opened. */
  readonly ageSeconds: number;
  /** Seconds since its last command. */
  readonly idleSeconds: number;
}

export interface ScheduleView {
  readonly jobName: string;
  readonly cron?: string;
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
  /** The last 14 firings, newest first (absent from an older server). */
  readonly history?: readonly {
    readonly outcome: 'completed' | 'failed';
    readonly scheduledAt: string;
    readonly finishedAt: string;
  }[];
}

export interface QueueView {
  readonly name: string;
  readonly kind: QueueKind;
  readonly scope: string;
  readonly openedAt: string;
  readonly counts: QueueCounts;
  readonly workers: readonly WorkerView[];
  /** Present for schedule queues. */
  readonly schedules?: readonly ScheduleView[];
  /** When the oldest waiting job was queued; absent when nothing waits. */
  readonly oldestWaitingAt?: string;
}

/** Jobs and schedule firings that finished in one hour, summed over every process and queue of the backend. */
export interface DoneHour {
  /** Start of the hour, ms since the epoch. */
  readonly at: number;
  readonly count: number;
}

export interface BackendStatus extends RedisBackendView {
  readonly queues: readonly QueueView[];
  /** The last 24 hours, oldest first, the current hour last. */
  readonly doneByHour: readonly DoneHour[];
  /** Jobs finished in the last 24 hours by queue name; a queue with none is absent. */
  readonly doneByQueue: Readonly<Record<string, number>>;
}

export const DONE_HOURS = 24;

/** A failed task or firing. The payload is left out: it may hold data an administrator should not read here. */
export interface FailedJobView {
  readonly id: string;
  readonly jobName: string;
  readonly failedReason: string;
  /** The first lines of the last stack trace. */
  readonly stack: readonly string[];
  readonly attemptsMade: number;
  readonly enqueuedAt: string;
  readonly processedAt?: string;
  readonly finishedAt?: string;
  /** The id of the person whose request queued the job; absent for work nobody asked for and for jobs queued before this was kept. */
  readonly requestedBy?: string;
}

export interface FailedJobPage {
  readonly items: readonly FailedJobView[];
  readonly total: number;
}

export type InspectorErrorReason =
  | 'backend-not-found'
  | 'queue-not-found'
  | 'job-not-found'
  | 'job-not-failed'
  | 'redis-unavailable';

export class JobsRedisInspectorError extends Error {
  public constructor(
    public readonly reason: InspectorErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'JobsRedisInspectorError';
  }
}

/**
 * Reads the state of the Redis jobs backends for administration, modelled on Frappe's RQ Job, RQ Worker and Scheduled
 * Job Type views. It opens its own connection per backend, lazily, and never writes except `retryFailedJob`.
 */
export interface JobsRedisInspector {
  /** The redis backends the `jobs` section declares; `selected` says whether `jobs.default` names one. */
  listBackends(): {
    readonly selected: boolean;
    readonly backends: readonly RedisBackendView[];
  };
  getBackend(name: string): Promise<BackendStatus>;
  listFailedJobs(
    name: string,
    queueName: string,
    page: { readonly offset: number; readonly limit: number },
  ): Promise<FailedJobPage>;
  /** Moves a failed job back to waiting (BullMQ `Job#retry('failed')`). */
  retryFailedJob(name: string, queueName: string, jobId: string): Promise<void>;
  /** Removes a failed job for good ("Bỏ qua"); it never runs again. */
  discardFailedJob(
    name: string,
    queueName: string,
    jobId: string,
  ): Promise<void>;
  close(): Promise<void>;
}

export interface JobsRedisInspectorOptions {
  /** Read on every call, so a configuration reload shows up. */
  readonly config: () => JobsConfig | undefined;
  readonly appName: string;
  readonly logger?: JobsLogger;
}

const STACK_LINES = 8;
const EMPTY_COUNTS: QueueCounts = {
  waiting: 0,
  active: 0,
  delayed: 0,
  prioritized: 0,
  failed: 0,
  completed: 0,
};

interface Connection {
  readonly identity: string;
  readonly client: Redis;
  readonly queues: Map<string, Queue>;
}

/** The time the oldest waiting job of a queue was queued, read only when something waits (one job, not the list). */
async function oldestWaiting(
  queue: Queue,
  waiting: number,
): Promise<{ oldestWaitingAt?: string }> {
  if (!waiting) return {};
  try {
    const [oldest] = await queue.getJobs(['waiting'], 0, 0, true);
    return oldest?.timestamp
      ? { oldestWaitingAt: new Date(oldest.timestamp).toISOString() }
      : {};
  } catch {
    return {};
  }
}

export function createJobsRedisInspector(
  options: JobsRedisInspectorOptions,
): JobsRedisInspector {
  const connections = new Map<string, Connection>();
  let closed = false;

  function resolveAll(): {
    selected: boolean;
    entries: { view: RedisBackendView; config: ResolvedRedisJobsConfig }[];
  } {
    const jobs = options.config();
    const entries: {
      view: RedisBackendView;
      config: ResolvedRedisJobsConfig;
    }[] = [];
    for (const [name, raw] of Object.entries(jobs?.backends ?? {})) {
      if (raw.adapter !== REDIS_JOBS_ADAPTER) continue;
      const config = resolveRedisJobsConfig(raw, {
        key: name,
        builtIn: false,
        adapter: REDIS_JOBS_ADAPTER,
        scope: '',
        namespace: raw.namespace ?? options.appName,
        concurrency: raw.concurrency ?? 1,
        attempts: raw.attempts ?? 1,
      });
      entries.push({
        config,
        view: {
          name,
          isDefault: jobs?.default === name,
          namespace: config.namespace,
          target: describeRedisTarget(config.connection),
          concurrency: config.concurrency,
          attempts: config.attempts,
        },
      });
    }
    const selected = entries.some((entry) => entry.view.isDefault);
    return { selected, entries };
  }

  function find(name: string): {
    view: RedisBackendView;
    config: ResolvedRedisJobsConfig;
  } {
    const entry = resolveAll().entries.find((each) => each.view.name === name);
    if (!entry)
      throw new JobsRedisInspectorError(
        'backend-not-found',
        `No redis jobs backend is named "${name}".`,
      );
    return entry;
  }

  function connectionOf(config: ResolvedRedisJobsConfig): Connection {
    if (closed) throw new Error('The jobs inspector has been closed.');
    // The configuration may change between calls; a changed connection gets a new client.
    const identity = JSON.stringify([config.connection, config.namespace]);
    const existing = connections.get(config.key);
    if (existing?.identity === identity) return existing;
    if (existing) void release(existing);
    const client = new Redis({
      ...config.connection,
      lazyConnect: true,
      connectTimeout: 5_000,
      maxRetriesPerRequest: 1,
      connectionName: `${config.namespace}:erp2 jobs-redis:inspector`,
    });
    client.on('error', (error: Error) => {
      options.logger?.warn(
        { error, key: config.key },
        'The jobs inspector connection reported an error',
      );
    });
    const connection: Connection = { identity, client, queues: new Map() };
    connections.set(config.key, connection);
    return connection;
  }

  function queueOf(
    connection: Connection,
    config: ResolvedRedisJobsConfig,
    name: string,
  ): Queue {
    let queue = connection.queues.get(name);
    if (!queue) {
      // A shared connection: the Queue neither opens nor closes its own.
      queue = new Queue(name, {
        connection: connection.client,
        prefix: config.namespace,
      });
      queue.on('error', () => undefined);
      connection.queues.set(name, queue);
    }
    return queue;
  }

  async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof JobsRedisInspectorError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof Error && error.name === 'MaxRetriesPerRequestError')
        throw new JobsRedisInspectorError(
          'redis-unavailable',
          'Redis cannot be reached.',
        );
      if (
        /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|Connection is closed|connect/iu.test(
          message,
        )
      )
        throw new JobsRedisInspectorError(
          'redis-unavailable',
          'Redis cannot be reached.',
        );
      throw error;
    }
  }

  async function knownQueue(
    connection: Connection,
    config: ResolvedRedisJobsConfig,
    queueName: string,
  ): Promise<Queue> {
    const directory = await readDirectory(connection.client, config.namespace);
    if (!directory.has(queueName))
      throw new JobsRedisInspectorError(
        'queue-not-found',
        `The backend has no queue named "${queueName}".`,
      );
    return queueOf(connection, config, queueName);
  }

  async function release(connection: Connection): Promise<void> {
    await Promise.allSettled(
      [...connection.queues.values()].map((queue) => queue.close()),
    );
    connection.client.disconnect();
  }

  return {
    listBackends() {
      const { selected, entries } = resolveAll();
      return { selected, backends: entries.map((entry) => entry.view) };
    },

    getBackend(name) {
      return guarded(async () => {
        const { view, config } = find(name);
        const connection = connectionOf(config);
        const directory = await readDirectory(
          connection.client,
          config.namespace,
        );
        const queues: QueueView[] = [];
        for (const [queueName, entry] of [...directory].sort(([a], [b]) =>
          a.localeCompare(b),
        )) {
          const queue = queueOf(connection, config, queueName);
          const [counts, workers, schedules] = await Promise.all([
            queue.getJobCounts(
              'waiting',
              'active',
              'delayed',
              'prioritized',
              'failed',
              'completed',
            ),
            queue.getWorkers(),
            entry.kind === 'schedule'
              ? schedulesOf(
                  queue,
                  connection.client,
                  config.namespace,
                  entry.scope,
                )
              : Promise.resolve(undefined),
          ]);
          queues.push({
            name: queueName,
            kind: entry.kind,
            scope: entry.scope,
            openedAt: new Date(entry.openedAt).toISOString(),
            counts: { ...EMPTY_COUNTS, ...counts },
            workers: workers.map(workerOf),
            ...(schedules ? { schedules } : {}),
            ...(await oldestWaiting(queue, counts.waiting)),
          });
        }
        const now = hourOf(Date.now());
        const starts = Array.from(
          { length: DONE_HOURS },
          (_, i) => now - (DONE_HOURS - 1 - i) * 3_600_000,
        );
        const raw = await connection.client.mget(
          ...starts.map((at) => doneKey(config.namespace, at)),
        );
        const doneByHour = starts.map((at, i) => ({
          at,
          count: Number(raw[i] ?? 0) || 0,
        }));
        const perHour = await Promise.all(
          starts.map((at) =>
            connection.client.hgetall(doneQueueKey(config.namespace, at)),
          ),
        );
        const doneByQueue: Record<string, number> = {};
        for (const hash of perHour)
          for (const [queueName, count] of Object.entries(hash))
            doneByQueue[queueName] =
              (doneByQueue[queueName] ?? 0) + (Number(count) || 0);
        return { ...view, queues, doneByHour, doneByQueue };
      });
    },

    listFailedJobs(name, queueName, page) {
      return guarded(async () => {
        const { config } = find(name);
        const connection = connectionOf(config);
        const queue = await knownQueue(connection, config, queueName);
        const [jobs, total] = await Promise.all([
          queue.getFailed(page.offset, page.offset + page.limit - 1),
          queue.getFailedCount(),
        ]);
        return {
          total,
          items: jobs
            .filter((job): job is NonNullable<typeof job> => Boolean(job))
            .map((job) => ({
              id: String(job.id),
              jobName: jobNameOf(job.name, job.data),
              failedReason: job.failedReason ?? '',
              stack: (job.stacktrace?.at(-1) ?? '')
                .split('\n')
                .slice(0, STACK_LINES),
              attemptsMade: job.attemptsMade,
              enqueuedAt: new Date(job.timestamp).toISOString(),
              ...(requestedByOf(job.data)
                ? { requestedBy: requestedByOf(job.data) }
                : {}),
              ...(job.processedOn
                ? { processedAt: new Date(job.processedOn).toISOString() }
                : {}),
              ...(job.finishedOn
                ? { finishedAt: new Date(job.finishedOn).toISOString() }
                : {}),
            })),
        };
      });
    },

    retryFailedJob(name, queueName, jobId) {
      return guarded(async () => {
        const { config } = find(name);
        const connection = connectionOf(config);
        const queue = await knownQueue(connection, config, queueName);
        const job = await Job.fromId(queue, jobId);
        if (!job)
          throw new JobsRedisInspectorError(
            'job-not-found',
            `No job "${jobId}" is in this queue.`,
          );
        if ((await job.getState()) !== 'failed')
          throw new JobsRedisInspectorError(
            'job-not-failed',
            `Job "${jobId}" has not failed.`,
          );
        await job.retry('failed');
      });
    },

    discardFailedJob(name, queueName, jobId) {
      return guarded(async () => {
        const { config } = find(name);
        const connection = connectionOf(config);
        const queue = await knownQueue(connection, config, queueName);
        const job = await Job.fromId(queue, jobId);
        if (!job)
          throw new JobsRedisInspectorError(
            'job-not-found',
            `No job "${jobId}" is in this queue.`,
          );
        if ((await job.getState()) !== 'failed')
          throw new JobsRedisInspectorError(
            'job-not-failed',
            `Job "${jobId}" has not failed.`,
          );
        await job.remove();
      });
    },

    async close() {
      closed = true;
      const all = [...connections.values()];
      connections.clear();
      await Promise.allSettled(all.map(release));
    },
  };
}

/** Ordinary tasks store their handler name in `data.jobName`; BullMQ's own name is the same. */
function requestedByOf(data: unknown): string | undefined {
  return data &&
    typeof data === 'object' &&
    'requestedBy' in data &&
    typeof data.requestedBy === 'string'
    ? data.requestedBy
    : undefined;
}

function jobNameOf(name: string, data: unknown): string {
  if (
    data &&
    typeof data === 'object' &&
    'jobName' in data &&
    typeof data.jobName === 'string'
  )
    return data.jobName;
  return name;
}

function workerOf(client: Record<string, string>): WorkerView {
  const raw = client.rawname ?? '';
  const marker = raw.indexOf(':w:');
  return {
    process: marker >= 0 ? raw.slice(marker + 3) : '',
    address: client.addr ?? '',
    ageSeconds: Number(client.age ?? 0),
    idleSeconds: Number(client.idle ?? 0),
  };
}

async function schedulesOf(
  queue: Queue,
  client: Redis,
  namespace: string,
  scope: string,
): Promise<ScheduleView[]> {
  const [schedulers, lastRuns] = await Promise.all([
    queue.getJobSchedulers(0, -1, true),
    readLastRuns(client as unknown as DirectoryClient, namespace, scope),
  ]);
  const histories = await Promise.all(
    schedulers.map((scheduler) =>
      readRunHistory(
        client as unknown as DirectoryClient,
        namespace,
        scope,
        scheduler.key,
      ),
    ),
  );
  return schedulers.map((scheduler, index) => {
    const last = lastRuns.get(scheduler.key);
    const history = histories[index] ?? [];
    const next = nextOf(scheduler).nextRunAt;
    return {
      jobName: scheduler.key,
      ...(scheduler.pattern !== undefined && scheduler.pattern !== null
        ? { cron: scheduler.pattern }
        : {}),
      ...(scheduler.every !== undefined && scheduler.every !== null
        ? { every: Number(scheduler.every) }
        : {}),
      ...(scheduler.tz ? { tz: scheduler.tz } : {}),
      ...(scheduler.limit !== undefined ? { limit: scheduler.limit } : {}),
      ...(scheduler.iterationCount !== undefined
        ? { iterationCount: scheduler.iterationCount }
        : {}),
      ...(next ? { nextRunAt: next.toISOString() } : {}),
      ...(history.length
        ? {
            history: history.map((run) => ({
              outcome: run.outcome,
              scheduledAt: new Date(run.scheduledAt).toISOString(),
              finishedAt: new Date(run.finishedAt).toISOString(),
            })),
          }
        : {}),
      ...(last
        ? {
            lastRun: {
              jobId: last.jobId,
              outcome: last.outcome,
              scheduledAt: new Date(last.scheduledAt).toISOString(),
              finishedAt: new Date(last.finishedAt).toISOString(),
              ...(last.error !== undefined ? { error: last.error } : {}),
            },
          }
        : {}),
    };
  });
}
