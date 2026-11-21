/**
 * The recurring-schedule backend on BullMQ job schedulers.
 *
 * Derived from the open-source `@nocobase/jobs` before the Redis backends were extracted:
 * nocobase/nocobase commit a0b45681ee^ (2026-10-29), `packages/libs/jobs/src/schedule/redis/backend.ts` and
 * `packages/libs/jobs/src/schedule/redis/index.ts`. Changes: contracts come from the installed `@nocobase/jobs` public
 * exports; the configuration type is this plugin's; worker timing and name are configurable; the opened queue and the
 * outcome of each firing are recorded for the inspector (like Frappe's Scheduled Job Log, last run only).
 */
import {
  Queue,
  UnrecoverableError,
  Worker,
  type Job,
  type JobSchedulerJson,
  type RepeatOptions,
} from 'bullmq';
import {
  BackendScheduleExecutor,
  ScheduleHandlerNotRegisteredError,
  type JobScheduler,
  type JobsLogger,
  type ScheduleBackend,
  type ScheduleEvent,
  type ScheduleEventName,
  type ScheduleExecutionSettings,
  type ScheduleExecutor,
  type ScheduleRule,
  type ScheduleRuleWrite,
  type ScheduleRunner,
  type StoredScheduleRule,
} from '@nocobase/jobs';

import type { ResolvedRedisJobsConfig } from '../../config/index.js';
import { workerOptions } from '../job/backend.js';

/** The part of a BullMQ `Queue` this backend calls, all of it public API. */
export type ScheduleQueue = Pick<
  Queue,
  | 'upsertJobScheduler'
  | 'getJobScheduler'
  | 'getJobSchedulers'
  | 'getJobSchedulersCount'
  | 'removeJobScheduler'
  | 'waitUntilReady'
  | 'close'
  | 'on'
>;

/** The part of a BullMQ `Worker` this backend calls, all of it public API. */
export type ScheduleWorker = Pick<
  Worker,
  'waitUntilReady' | 'close' | 'cancelAllJobs' | 'on' | 'processJob'
>;

export type ScheduleProcessor = (
  job: Job,
  token: string | undefined,
  signal: AbortSignal | undefined,
) => Promise<void>;

/** What one firing ended with, as the inspector shows it. */
export interface ScheduleRunRecord {
  readonly jobName: string;
  readonly jobId: string;
  readonly outcome: 'completed' | 'failed';
  readonly scheduledAt: Date;
  readonly finishedAt: Date;
  /** The first line of the failure, at most 500 characters. */
  readonly error?: string;
}

/** Creates the BullMQ objects; tests replace them with doubles of the same public API. */
export interface RedisScheduleBackendFactories {
  readonly queue: (config: ResolvedRedisJobsConfig) => ScheduleQueue;
  readonly worker: (
    config: ResolvedRedisJobsConfig,
    processor: ScheduleProcessor,
  ) => ScheduleWorker;
  /** Called once the queue is ready; the default records it for the inspector. Failures are logged only. */
  readonly opened?: (
    config: ResolvedRedisJobsConfig,
    queue: ScheduleQueue,
  ) => Promise<void>;
  /** Called after BullMQ settled a firing this process ran. Failures are logged only. */
  readonly settled?: (
    config: ResolvedRedisJobsConfig,
    queue: ScheduleQueue,
    record: ScheduleRunRecord,
  ) => Promise<void>;
}

export const defaultRedisScheduleFactories: RedisScheduleBackendFactories = {
  queue: (config) =>
    new Queue(config.scope, {
      connection: { ...config.connection },
      prefix: config.namespace,
    }),
  worker: (config, processor) =>
    new Worker(config.scope, processor, workerOptions(config)),
};

/**
 * Carries a missing handler through BullMQ as an unrecoverable failure, so the firing fails once instead of being
 * retried.
 */
class HandlerNotRegisteredFailure extends UnrecoverableError {
  public constructor(
    public readonly original: ScheduleHandlerNotRegisteredError,
  ) {
    super(original.message);
  }
}

/**
 * Stores rules as BullMQ job schedulers — the scope is the queue name and the namespace its prefix — and runs them on a
 * BullMQ worker. Every rule operation goes through BullMQ's public API: no key layout, script or job id format is
 * relied on. Each firing is one BullMQ job, which exactly one worker claims, so several processes sharing a schedule
 * run each tick once.
 */
export class RedisScheduleBackend implements ScheduleBackend {
  public readonly settings: ScheduleExecutionSettings;
  private queue: ScheduleQueue | undefined;
  private worker: ScheduleWorker | undefined;
  private runner: ScheduleRunner | undefined;
  private events: Promise<void> = Promise.resolve();
  private readonly running = new Set<Promise<unknown>>();
  private closing = false;

  public constructor(
    private readonly config: ResolvedRedisJobsConfig,
    private readonly logger: JobsLogger | undefined,
    private readonly factories: RedisScheduleBackendFactories = defaultRedisScheduleFactories,
  ) {
    this.settings = Object.freeze({
      attempts: config.attempts,
      removeOnComplete: config.removeOnComplete,
      removeOnFail: config.removeOnFail,
    });
  }

  public async open(): Promise<void> {
    const queue = this.factories.queue(this.config);
    queue.on('error', (error: Error) => {
      this.logger?.error(
        { error, scope: this.config.scope },
        'The schedule queue reported an error',
      );
    });
    this.queue = queue;
    try {
      await queue.waitUntilReady();
    } catch (error) {
      this.queue = undefined;
      await queue.close().catch(() => undefined);
      throw error;
    }
    await this.factories
      .opened?.(this.config, queue)
      .catch((error: unknown) => {
        this.logger?.warn(
          { error, scope: this.config.scope },
          'Could not record the schedule queue for the inspector',
        );
      });
  }

  public async read(name: string): Promise<StoredScheduleRule | undefined> {
    const scheduler = await this.openQueue().getJobScheduler(name);
    if (!scheduler) return undefined;
    const opts = scheduler.template?.opts ?? {};
    return {
      options: ruleOf(scheduler),
      payload: scheduler.template?.data as unknown,
      settings: {
        attempts: opts.attempts,
        removeOnComplete: opts.removeOnComplete,
        removeOnFail: opts.removeOnFail,
      },
      ...nextOf(scheduler),
    };
  }

  public async write(rule: ScheduleRuleWrite): Promise<Date | undefined> {
    if (hasEnded(rule.options)) {
      // BullMQ refuses an end date in the past. Such a rule has nothing left to fire, so whatever the name held
      // before is removed instead.
      await this.openQueue().removeJobScheduler(rule.name);
      return undefined;
    }
    const job = await this.openQueue().upsertJobScheduler(
      rule.name,
      repeatOptionsOf(rule.options, rule.immediately),
      {
        name: rule.name,
        data: rule.payload,
        opts: { ...rule.settings },
      },
    );
    if (!job) return undefined;
    // The returned job's timestamp and delay come from two clock readings, so their sum can miss the planned time by
    // a millisecond; the scheduler's own `next` is the planned time itself.
    const scheduler = await this.openQueue().getJobScheduler(rule.name);
    const next = scheduler ? nextOf(scheduler).nextRunAt : undefined;
    return next ?? plannedAt(job);
  }

  public remove(name: string): Promise<boolean> {
    return this.openQueue().removeJobScheduler(name);
  }

  public count(): Promise<number> {
    return this.openQueue().getJobSchedulersCount();
  }

  public async list(start: number, end: number): Promise<JobScheduler[]> {
    const schedulers = await this.openQueue().getJobSchedulers(
      start,
      end,
      true,
    );
    return schedulers.map((scheduler) => ({
      jobName: scheduler.key,
      options: ruleOf(scheduler),
      payload: scheduler.template?.data as unknown,
      ...nextOf(scheduler),
    }));
  }

  public async consume(runner: ScheduleRunner): Promise<void> {
    this.closing = false;
    this.runner = runner;
    // BullMQ passes the abort signal only to a processor declaring three parameters.
    const processor: ScheduleProcessor = (job, _token, signal) =>
      this.process(job, signal ?? new AbortController().signal);
    const worker = this.factories.worker(this.config, processor);
    // Track the public worker operation, not just our processor: BullMQ saves terminal state and emits
    // completed/failed after the processor returns.
    const processJob = worker.processJob.bind(worker);
    worker.processJob = (...args) => {
      const execution = processJob(...args);
      this.running.add(execution);
      void execution.then(
        () => this.running.delete(execution),
        () => this.running.delete(execution),
      );
      return execution;
    };
    // Local worker events fire on the instance that ran the firing, once per attempt, which is what subscribers
    // count on. QueueEvents would broadcast every firing to every instance.
    worker.on('active', (job: Job) => this.report('ScheduleStart', job));
    worker.on('completed', (job: Job) => this.report('ScheduleEnd', job));
    worker.on('failed', (job: Job | undefined, error: Error) => {
      if (job) this.report('ScheduleError', job, error);
    });
    worker.on('error', (error: Error) => {
      this.logger?.error(
        { error, scope: this.config.scope },
        'The schedule worker reported an error',
      );
    });
    this.worker = worker;
    await worker.waitUntilReady();
  }

  public async close(): Promise<void> {
    const worker = this.worker;
    const queue = this.queue;
    this.worker = undefined;
    this.queue = undefined;
    this.closing = true;
    const errors: unknown[] = [];
    const executions = Promise.allSettled([...this.running]);
    try {
      if (worker) {
        worker.cancelAllJobs('The schedule executor is shutting down.');
        await worker.close();
      }
    } catch (error) {
      errors.push(error);
    }
    // A failed close must still wait for terminal persistence and local events.
    for (const result of await executions) {
      if (result.status === 'rejected') errors.push(result.reason);
    }
    this.runner = undefined;
    try {
      await this.events;
    } catch (error) {
      errors.push(error);
    }
    try {
      await queue?.close();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      throw new AggregateError(
        errors,
        'Redis schedule backend shutdown failed.',
      );
    }
  }

  private process(job: Job, signal: AbortSignal): Promise<void> {
    if (this.closing)
      return Promise.reject(
        new Error('The schedule executor is shutting down.'),
      );
    return this.runProcess(job, signal);
  }

  private async runProcess(job: Job, signal: AbortSignal): Promise<void> {
    const runner = this.runner;
    if (!runner) throw new Error('The schedule executor is not consuming.');
    try {
      await runner.run({
        jobId: String(job.id),
        jobName: job.name,
        scheduledAt: plannedAt(job),
        runAt: new Date(job.processedOn ?? Date.now()),
        ...(await this.nextRunAt(job)),
        signal,
      });
    } catch (error) {
      if (error instanceof ScheduleHandlerNotRegisteredError) {
        throw new HandlerNotRegisteredFailure(error);
      }
      throw error;
    }
  }

  /** Builds events one after another, so they reach subscribers in the order BullMQ emitted them. */
  private report(name: ScheduleEventName, job: Job, error?: Error): void {
    const runner = this.runner;
    const queue = this.queue;
    if (!runner) return;
    this.events = this.events.then(async () => {
      try {
        const event: ScheduleEvent = {
          name,
          jobId: String(job.id),
          jobName: job.name,
          scheduledAt: plannedAt(job),
          runAt: new Date(job.processedOn ?? Date.now()),
          ...(await this.nextRunAt(job)),
          ...(name === 'ScheduleError'
            ? failureOf(error, runner.hasHandler(job.name))
            : {}),
        };
        runner.emit(event);
      } catch (reportError) {
        this.logger?.error(
          { error: reportError, jobName: job.name, event: name },
          'Failed to report a schedule event',
        );
      }
      if (name !== 'ScheduleStart' && queue && this.factories.settled) {
        await this.factories
          .settled(this.config, queue, {
            jobName: job.name,
            jobId: String(job.id),
            outcome: name === 'ScheduleEnd' ? 'completed' : 'failed',
            scheduledAt: plannedAt(job),
            finishedAt: new Date(job.finishedOn ?? Date.now()),
            ...(name === 'ScheduleError' && error
              ? { error: firstLine(error.message) }
              : {}),
          })
          .catch((recordError: unknown) => {
            this.logger?.warn(
              { error: recordError, jobName: job.name },
              'Could not record the last run of a schedule',
            );
          });
      }
    });
  }

  /**
   * The firing after `job`. Once a scheduler has spent its `limit`, BullMQ keeps reporting the last planned time as
   * `next`; a `next` that is not after this firing is therefore no further firing at all.
   */
  private async nextRunAt(job: Job): Promise<{ nextRunAt?: Date }> {
    const queue = this.queue;
    if (!queue) return {};
    const scheduler = await queue.getJobScheduler(job.name);
    const next = scheduler ? nextOf(scheduler) : {};
    return next.nextRunAt && next.nextRunAt > plannedAt(job) ? next : {};
  }

  private openQueue(): ScheduleQueue {
    if (!this.queue) throw new Error('The schedule queue is not open.');
    return this.queue;
  }
}

export function createRedisScheduleExecutor(
  config: ResolvedRedisJobsConfig,
  dependencies: { readonly logger?: JobsLogger },
  factories: RedisScheduleBackendFactories = defaultRedisScheduleFactories,
): ScheduleExecutor {
  return new BackendScheduleExecutor(
    new RedisScheduleBackend(config, dependencies.logger, factories),
    dependencies.logger,
  );
}

function firstLine(message: string): string {
  const line = message.split('\n', 1)[0] ?? '';
  return line.length > 500 ? `${line.slice(0, 499)}…` : line;
}

/**
 * When a firing was planned. BullMQ stores the delay among the job's options and zeroes the job's own `delay` once
 * the job leaves the delayed set, so the option is read first.
 */
export function plannedAt(
  job: Pick<Job, 'timestamp' | 'opts' | 'delay'>,
): Date {
  return new Date(job.timestamp + (job.opts?.delay ?? job.delay ?? 0));
}

function hasEnded(rule: ScheduleRule): boolean {
  return rule.endDate !== undefined && rule.endDate.getTime() <= Date.now();
}

function failureOf(
  error: Error | undefined,
  handlerRegistered: boolean,
): Pick<ScheduleEvent, 'reason' | 'error'> {
  if (error instanceof HandlerNotRegisteredFailure) {
    return { reason: 'handler-not-registered', error: error.original };
  }
  return {
    reason: handlerRegistered ? 'execute-failed' : 'handler-not-registered',
    ...(error ? { error } : {}),
  };
}

function repeatOptionsOf(
  rule: ScheduleRule,
  immediately: boolean,
): Omit<RepeatOptions, 'key'> {
  return {
    ...(rule.cron !== undefined
      ? // An omitted time zone means UTC, not the host's local time.
        { pattern: rule.cron, tz: rule.tz ?? 'UTC' }
      : {}),
    ...(rule.every !== undefined ? { every: rule.every } : {}),
    ...(rule.cron === undefined && rule.tz !== undefined
      ? { tz: rule.tz }
      : {}),
    ...(rule.limit !== undefined ? { limit: rule.limit } : {}),
    ...(rule.startDate ? { startDate: rule.startDate } : {}),
    ...(rule.endDate ? { endDate: rule.endDate } : {}),
    ...(immediately ? { immediately: true } : {}),
  };
}

export function ruleOf(scheduler: JobSchedulerJson): ScheduleRule {
  return {
    ...(scheduler.pattern !== undefined ? { cron: scheduler.pattern } : {}),
    ...(scheduler.every !== undefined ? { every: scheduler.every } : {}),
    ...(scheduler.limit !== undefined ? { limit: scheduler.limit } : {}),
    ...(scheduler.tz !== undefined ? { tz: scheduler.tz } : {}),
    ...(scheduler.startDate !== undefined
      ? { startDate: new Date(scheduler.startDate) }
      : {}),
    ...(scheduler.endDate !== undefined
      ? { endDate: new Date(scheduler.endDate) }
      : {}),
  };
}

export function nextOf(scheduler: JobSchedulerJson): { nextRunAt?: Date } {
  return typeof scheduler.next === 'number' && Number.isFinite(scheduler.next)
    ? { nextRunAt: new Date(scheduler.next) }
    : {};
}
