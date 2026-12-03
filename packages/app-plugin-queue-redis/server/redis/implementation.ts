import { createRedisBackend } from 'bullmq';
import type {
  QueueImplementation,
  QueueRuntime,
  QueueRuntimeContext,
  ResolvedQueueConfig,
} from '@nocobase/queue';

import {
  redisQueueEntryIssues,
  resolveRedisQueueConnection,
  type RedisQueueConnectionConfig,
} from '../../config/index.js';
import { RedisQueueRuntime } from './runtime.js';

/**
 * The BullMQ implementation behind every `adapter: redis` queue configuration. It runs on BullMQ's own Redis
 * backend; `validateConfig` checks connection options without connecting, `createRuntime` builds one lazily opened
 * runtime per logical queue, whose resources the queue service opens and closes.
 */
export class RedisQueueImplementation implements QueueImplementation {
  public validateConfig(config: ResolvedQueueConfig): void {
    const issues = redisQueueEntryIssues(config);
    if (issues.length)
      throw new TypeError(
        issues
          .map(
            ({ path, message }) =>
              `Queue configuration "${config.key}" ${path} ${message}`,
          )
          .join(' '),
      );
  }

  public createRuntime(context: QueueRuntimeContext): QueueRuntime {
    this.validateConfig(context.config);
    const { tls, ...rest } = resolveRedisQueueConnection(
      context.config,
    ) as RedisQueueConnectionConfig;
    return new RedisQueueRuntime(context, createRedisBackend, {
      ...rest,
      ...(tls === undefined || tls === false
        ? {}
        : { tls: tls === true ? {} : { ...tls } }),
    });
  }
}
