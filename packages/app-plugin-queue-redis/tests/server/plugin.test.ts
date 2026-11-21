import { queueServiceToken } from '@nocobase/app-server/queue';
import { createQueueService, type QueueConfig } from '@nocobase/queue';
import { ServiceContainer } from '@nocobase/service-provider';
import { describe, expect, it } from 'vitest';

import {
  redisQueuePasswordEnvironment,
  validateAppRedisQueueConfig,
} from '../../config/index.js';
import plugin, {
  QueueRedisProvider,
  RedisQueueImplementation,
} from '../../server/index.js';
import { silentLogger } from '../helpers/queue-contract.js';

function application(config: QueueConfig) {
  const container = new ServiceContainer();
  const queue = createQueueService(config, {
    appName: 'test',
    storagePath: '/nonexistent',
    logger: silentLogger,
  });
  container.instance(queueServiceToken, queue);
  return { container, queue };
}

describe('@erp2/app-plugin-queue-redis', () => {
  it('declares a Server plugin with only its provider', () => {
    expect(plugin).toMatchObject({
      packageName: '@erp2/app-plugin-queue-redis',
      serviceProviders: [QueueRedisProvider],
    });
  });

  it('registers the redis implementation with the host queue service, once', () => {
    const { container, queue } = application({});
    new QueueRedisProvider({ container }).register();
    expect(() =>
      queue.registerImplementation('redis', new RedisQueueImplementation()),
    ).toThrow(/already registered/);
  });

  it('refuses to load without the host queue service', () => {
    expect(() =>
      new QueueRedisProvider({ container: new ServiceContainer() }).register(),
    ).toThrow(/QueueServiceProvider/);
  });

  it('rejects invalid Redis options of every declared backend at setup, without connecting', async () => {
    const { container, queue } = application({
      default: 'memory',
      backends: {
        memory: { adapter: 'inMemory', persistence: { path: '/nonexistent' } },
        unused: {
          adapter: 'redis',
          connection: { host: 'redis', port: 'six', password: 42 },
        } as never,
      },
    });
    new QueueRedisProvider({ container }).register();
    let message = '';
    await queue.setup().catch((error: Error) => {
      message = error.message;
    });
    expect(message).toContain('connection.port');
    expect(message).toContain('connection.password');
    expect(message).not.toContain('42');
    await queue.shutdown();
  });

  it('accepts only BullMQ’s own Redis backend as queueBackend', () => {
    const implementation = new RedisQueueImplementation();
    const base = {
      key: 'redis',
      adapter: 'redis',
      connection: { host: '127.0.0.1', port: 6379 },
    } as never as Parameters<RedisQueueImplementation['validateConfig']>[0];
    expect(() =>
      implementation.validateConfig({ ...base, queueBackend: 'redis' }),
    ).not.toThrow();
    expect(() =>
      implementation.validateConfig({ ...base, queueBackend: 'postgres' }),
    ).toThrow(/queueBackend/);
    expect(() =>
      implementation.validateConfig({ ...base, connection: undefined }),
    ).toThrow(/connection is required/);
  });
});

describe('queue Redis configuration', () => {
  it('reports problems of every redis entry with section-relative paths', () => {
    const issues: string[] = [];
    validateAppRedisQueueConfig(
      {
        default: 'redis',
        backends: {
          redis: {
            adapter: 'redis',
            connection: { host: 'h', path: '/tmp/s', keyPrefix: 'x' },
          } as never,
          memory: { adapter: 'inMemory' },
        },
      },
      {
        error: (path) => issues.push(path),
        warning: () => undefined,
        isUserProvided: () => true,
      },
    );
    expect(issues).toEqual([
      'backends.redis.connection.keyPrefix',
      'backends.redis.connection.path',
    ]);
  });

  it('maps a password variable to one backend entry', () => {
    expect(redisQueuePasswordEnvironment('shared')).toEqual({
      QUEUE_REDIS_PASSWORD: expect.objectContaining({
        path: 'backends.shared.connection.password',
        secret: true,
      }),
    });
  });
});
