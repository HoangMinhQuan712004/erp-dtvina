import {
  BackendJobExecutor,
  jobQueueName,
  type JobsImplementation,
} from '@nocobase/jobs';

import {
  resolveRedisJobsConfig,
  type ResolvedRedisJobsConfig,
} from '../config/index.js';
import { announceQueue, recordScheduleRun } from './directory.js';
import {
  defaultRedisJobFactories,
  RedisJobBackend,
  type RedisJobBackendFactories,
} from './job/backend.js';
import {
  createRedisScheduleExecutor,
  defaultRedisScheduleFactories,
  type RedisScheduleBackendFactories,
} from './schedule/backend.js';

export interface RedisJobsImplementationOptions {
  /** Replaces the BullMQ objects of ordinary tasks; tests use it to tune worker timing. */
  readonly jobFactories?: RedisJobBackendFactories;
  readonly scheduleFactories?: RedisScheduleBackendFactories;
}

/**
 * The `redis` implementation registered with `@nocobase/jobs`. `resolve` is pure; the factories create executors
 * without opening anything: each executor's `setup()` opens its queue and worker, and its `shutdown()` closes them.
 */
export function createRedisJobsImplementation(
  options: RedisJobsImplementationOptions = {},
): JobsImplementation<ResolvedRedisJobsConfig> {
  const jobFactories: RedisJobBackendFactories = {
    opened: (config, queue) =>
      announceQueue(config, 'jobs', jobQueueName(config), queue),
    ...defaultRedisJobFactories,
    ...options.jobFactories,
  };
  const scheduleFactories: RedisScheduleBackendFactories = {
    opened: (config, queue) =>
      announceQueue(config, 'schedule', config.scope, queue),
    settled: (config, queue, record) =>
      recordScheduleRun(config, queue, record),
    ...defaultRedisScheduleFactories,
    ...options.scheduleFactories,
  };
  return {
    resolve: resolveRedisJobsConfig,
    createJobExecutor: (config, { logger }) =>
      new BackendJobExecutor(
        new RedisJobBackend(config, logger, jobFactories),
        logger,
      ),
    createScheduleExecutor: (config, { logger }) =>
      createRedisScheduleExecutor(config, { logger }, scheduleFactories),
  };
}
