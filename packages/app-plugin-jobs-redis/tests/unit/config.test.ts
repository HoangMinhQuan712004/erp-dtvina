import {
  createJobExecutorService,
  JobsBackendNotRegisteredError,
} from '@nocobase/jobs';
import { describe, expect, it } from 'vitest';

import {
  resolveRedisJobsConfig,
  type ResolvedRedisJobsConfig,
} from '../../config/index.js';
import { createRedisJobsImplementation } from '../../server/implementation.js';

const base = {
  key: 'redis',
  builtIn: false,
  adapter: 'redis',
  scope: 'erp2.test',
  namespace: 'erp2',
  concurrency: 2,
  attempts: 3,
} as const;

describe('redis jobs configuration', () => {
  it('keeps the common fields and applies the retention defaults', () => {
    const resolved = resolveRedisJobsConfig(
      { adapter: 'redis', connection: { host: 'redis.internal', port: 6380 } },
      base,
    );
    expect(resolved).toEqual({
      ...base,
      adapter: 'redis',
      connection: { host: 'redis.internal', port: 6380 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { age: 604_800 },
      worker: {},
    } satisfies ResolvedRedisJobsConfig);
  });

  it('splits a redis URL into connection options and lets explicit options win', () => {
    const resolved = resolveRedisJobsConfig(
      {
        adapter: 'redis',
        connection: {
          url: 'rediss://app:s%40cret@cache.example:6390/4',
          db: 2,
        },
      },
      base,
    );
    expect(resolved.connection).toEqual({
      host: 'cache.example',
      port: 6390,
      username: 'app',
      password: 's@cret',
      db: 2,
      tls: {},
    });
  });

  it('accepts worker timing and explicit retention', () => {
    const resolved = resolveRedisJobsConfig(
      {
        adapter: 'redis',
        connection: {},
        removeOnComplete: true,
        removeOnFail: { count: 50, age: 60 },
        worker: {
          lockDuration: 5000,
          stalledInterval: 5000,
          maxStalledCount: 0,
        },
      },
      base,
    );
    expect(resolved).toMatchObject({
      removeOnComplete: true,
      removeOnFail: { count: 50, age: 60 },
      worker: { lockDuration: 5000, stalledInterval: 5000, maxStalledCount: 0 },
    });
  });

  it.each([
    [{ adapter: 'redis' }, /needs a redis connection/u],
    [{ adapter: 'redis', connection: { url: 'http://x' } }, /redis:\/\//u],
    [{ adapter: 'redis', connection: {}, removeOnFail: -1 }, /non-negative/u],
    [
      { adapter: 'redis', connection: {}, removeOnFail: { keep: 1 } },
      /count and age/u,
    ],
    [
      { adapter: 'redis', connection: {}, worker: { lockDuration: 0 } },
      /at least 1/u,
    ],
    [
      { adapter: 'redis', connection: {}, worker: { timeout: 10 } },
      /accepts only/u,
    ],
    [
      { adapter: 'redis', connection: {}, retention: 1 },
      /unknown redis option/u,
    ],
  ])('rejects %j', (config, message) => {
    expect(() => resolveRedisJobsConfig(config, base)).toThrow(message);
  });

  it('never opens a connection when an executor is created, and needs the registration to select redis', async () => {
    const config = {
      default: 'redis',
      backends: {
        redis: {
          adapter: 'redis',
          // Nothing listens here: creating executors must not connect.
          connection: { host: '127.0.0.1', port: 1 },
        },
      },
    };
    const unregistered = createJobExecutorService(config, {
      appName: 'erp2-test',
      storagePath: '/nonexistent',
    });
    expect(() => unregistered.getJobExecutor('erp2.test')).toThrow(
      JobsBackendNotRegisteredError,
    );
    const service = createJobExecutorService(config, {
      appName: 'erp2-test',
      storagePath: '/nonexistent',
    });
    service.registerImplementation('redis', createRedisJobsImplementation());
    expect(service.getJobExecutor('erp2.test')).toBeDefined();
    expect(service.getScheduleExecutor('erp2.test')).toBeDefined();
    await service.shutdown();
    await unregistered.shutdown();
  });
});
