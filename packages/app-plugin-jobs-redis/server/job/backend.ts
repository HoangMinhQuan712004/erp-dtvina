/**
 * The ordinary-task backend on BullMQ.
 *
 * Derived from the open-source `@nocobase/jobs` before the Redis backends were extracted:
 * nocobase/nocobase commit a0b45681ee^ (2026-10-29), `packages/libs/jobs/src/job/redis/backend.ts`.
 * Changes: contracts come from the installed `@nocobase/jobs` public exports; the configuration type is this
 * plugin's; worker timing and a process-identifying worker name are configurable; the opened queue is announced to
 * the inspector directory.
 */
import { randomUUID } from 'node:crypto';

import {
  Queue,
  UnrecoverableError,
  WaitingError,
  Worker,
  type Job,
  type JobsOptions,
} from 'bullmq';
import {
  jobQueueName,
  JobHandlerNotRegisteredError,
  JobInterruptedError,
  type JobBackend,
  type JobReceipt,
  type JobRunner,
  type JobSubmission,
  type JobsLogger,
} from '@nocobase/jobs';

import type {
  JobsRetentionPolicy,
  ResolvedRedisJobsConfig,
} from '../../config/index.js';
import { countDone } from '../directory.js';
import { currentJobRequester } from './requester.js';
import { workerName } from '../worker-name.js';

/** Immutable submission metadata stored by BullMQ, not execution-local state. */
export interface RedisJobData {
  readonly jobName: string;
  readonly payload: unknown;
  readonly enqueuedAt: number;
  /** The id of the person whose request queued the job (`setJobRequester`); absent for work nobody asked for. */
  readonly requestedBy?: string;
}

/** The public Queue surface this backend owns; narrow enough for typed doubles. */
export interface RedisJobQueue {
  add(
    name: string,
    data: RedisJobData,
    options: JobsOptions,
  ): Promise<{ readonly id?: string }>;
  waitUntilReady(): Promise<unknown>;
  close(): Promise<void>;
  on(event: 'error', listener: (error: Error) => void): void;
}

/** Every method belongs to BullMQ's public Worker API. */
export interface RedisJobWorker {
  waitUntilReady(): Promise<unknown>;
  cancelAllJobs(reason?: string): void;
  close(): Promise<void>;
  on(event: 'error', listener: (error: Error) => void): void;
}

export type RedisProcessingJob = Pick<
  Job<RedisJobData, void, string>,
  | 'id'
  | 'data'
  | 'processedOn'
  | 'attemptsStarted'
  | 'moveToWait'
  | 'updateProgress'
>;

export type JobProcessor = (
  job: RedisProcessingJob,
  token: string | undefined,
  signal: AbortSignal | undefined,
) => Promise<void>;

export interface RedisJobBackendFactories {
  readonly queue: (config: ResolvedRedisJobsConfig) => RedisJobQueue;
  readonly worker: (
    config: ResolvedRedisJobsConfig,
    processor: JobProcessor,
  ) => RedisJobWorker;
  /** Called once the queue is ready; the default records it for the inspector. Failures are logged only. */
  readonly opened?: (
    config: ResolvedRedisJobsConfig,
    queue: RedisJobQueue,
  ) => Promise<void>;
}

/** BullMQ's own retention option for a configured policy. */
export function retentionOptions(
  policy: JobsRetentionPolicy,
): JobsOptions['removeOnComplete'] {
  if (typeof policy !== 'object') return policy;
  if (policy.count !== undefined) {
    return {
      count: policy.count,
      ...(policy.age !== undefined ? { age: policy.age } : {}),
    };
  }
  if (policy.age !== undefined) return { age: policy.age };
  // An object with neither bound retains all finished jobs.
  return false;
}

/** The BullMQ worker options a configuration selects. */
export function workerOptions(config: ResolvedRedisJobsConfig): {
  readonly connection: Record<string, unknown>;
  readonly prefix: string;
  readonly concurrency: number;
  readonly name: string;
  readonly lockDuration?: number;
  readonly stalledInterval?: number;
  readonly maxStalledCount?: number;
} {
  return {
    connection: { ...config.connection },
    prefix: config.namespace,
    concurrency: config.concurrency,
    name: workerName(),
    ...config.worker,
  };
}

export const defaultRedisJobFactories: RedisJobBackendFactories = {
  queue: (config) =>
    new Queue<RedisJobData, void, string>(jobQueueName(config), {
      connection: { ...config.connection },
      prefix: config.namespace,
    }),
  worker: (config, processor) =>
    new Worker<RedisJobData, void, string>(
      jobQueueName(config),
      processor,
      workerOptions(config),
    ),
};

/**
 * Uses only public BullMQ APIs. Graceful interruption returns unfinished work to waiting without spending a failure
 * attempt; abrupt loss is recovered by BullMQ's lock expiry and stalled detection. Neither path rewrites payloads.
 */
export class RedisJobBackend implements JobBackend {
  private queue: RedisJobQueue | undefined;
  private worker: RedisJobWorker | undefined;
  private runner: JobRunner | undefined;
  private stopping: AbortController = new AbortController();
  private closePromise: Promise<void> | undefined;

  public constructor(
    private readonly config: ResolvedRedisJobsConfig,
    private readonly logger: JobsLogger | undefined,
    private readonly factories: RedisJobBackendFactories = defaultRedisJobFactories,
  ) {}

  public async open(): Promise<void> {
    this.stopping = new AbortController();
    this.closePromise = undefined;
    const queue = this.factories.queue(this.config);
    this.queue = queue;
    queue.on('error', (error) => this.report(error, 'queue'));
    // Keep partial resources reachable so the executor owns failure cleanup.
    await queue.waitUntilReady();
    await this.factories
      .opened?.(this.config, queue)
      .catch((error: unknown) => {
        this.logger?.warn(
          { error, scope: this.config.scope },
          'Could not record the job queue for the inspector',
        );
      });
  }

  public async enqueue(submission: JobSubmission): Promise<JobReceipt> {
    const queue = this.queue;
    if (!queue) throw new Error('The job queue is not open.');
    const jobId = randomUUID();
    const enqueuedAt = Date.now();
    const requestedBy = currentJobRequester();
    await queue.add(
      submission.jobName,
      {
        jobName: submission.jobName,
        payload: submission.payload,
        enqueuedAt,
        ...(requestedBy ? { requestedBy } : {}),
      },
      {
        jobId,
        attempts: this.config.attempts,
        removeOnComplete: retentionOptions(this.config.removeOnComplete),
        removeOnFail: retentionOptions(this.config.removeOnFail),
      },
    );
    return {
      jobId,
      jobName: submission.jobName,
      enqueuedAt: new Date(enqueuedAt),
    };
  }

  public async consume(runner: JobRunner): Promise<void> {
    if (!this.queue) throw new Error('The job queue is not open.');
    this.runner = runner;
    // BullMQ supplies its cancellation signal only to three-argument processors.
    const processor: JobProcessor = (job, token, signal) =>
      this.process(
        job,
        token,
        signal
          ? AbortSignal.any([signal, this.stopping.signal])
          : this.stopping.signal,
      );
    const worker = this.factories.worker(this.config, processor);
    this.worker = worker;
    worker.on('error', (error) => this.report(error, 'worker'));
    await worker.waitUntilReady();
  }

  public close(): Promise<void> {
    this.closePromise ??= this.closeResources();
    return this.closePromise;
  }

  private async closeResources(): Promise<void> {
    const worker = this.worker;
    const queue = this.queue;
    this.worker = undefined;
    this.queue = undefined;
    const errors: unknown[] = [];
    // A processor can start after BullMQ takes cancelAllJobs' active snapshot.
    this.stopping.abort();
    if (worker) {
      try {
        worker.cancelAllJobs('The job executor is shutting down.');
      } catch (error) {
        errors.push(error);
      }
      try {
        // Graceful close waits for processors and their state transitions.
        await worker.close();
      } catch (error) {
        errors.push(error);
      }
    }
    this.runner = undefined;
    try {
      await queue?.close();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1)
      throw new AggregateError(
        errors,
        'Failed to close the Redis job backend.',
      );
  }

  private async process(
    job: RedisProcessingJob,
    token: string | undefined,
    signal: AbortSignal,
  ): Promise<void> {
    if (this.stopping.signal.aborted) {
      // Do not start user work after shutdown, even if BullMQ just acquired it.
      if (!token) throw new JobInterruptedError();
      await job.moveToWait(token);
      throw new WaitingError();
    }
    const runner = this.runner;
    if (!runner) throw new Error('The job executor is not consuming.');
    if (!job.id) throw new Error('The queued job has no identifier.');
    try {
      await runner.run({
        jobId: job.id,
        jobName: job.data.jobName,
        payload: job.data.payload,
        enqueuedAt: new Date(job.data.enqueuedAt),
        runAt: new Date(job.processedOn ?? Date.now()),
        attempt: job.attemptsStarted,
        signal,
        // Stored on the BullMQ job, where other processes can read it.
        reportProgress: (progress) => job.updateProgress(progress),
      });
      await countDone(this.config, this.queue);
    } catch (error) {
      if (error instanceof JobHandlerNotRegisteredError) {
        throw new UnrecoverableError(error.message);
      }
      if (error instanceof JobInterruptedError && signal.aborted) {
        // Never transition without the current processor's ownership token.
        if (!token) throw error;
        await job.moveToWait(token);
        // The public sentinel tells BullMQ not to acknowledge or fail this job.
        throw new WaitingError();
      }
      throw error;
    }
  }

  private report(error: Error, resource: 'queue' | 'worker'): void {
    this.logger?.error(
      { error, scope: this.config.scope, key: this.config.key },
      `The job ${resource} reported an error`,
    );
  }
}
