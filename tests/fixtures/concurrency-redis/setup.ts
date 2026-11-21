import { afterAll, vi } from 'vitest';

import {
  expectRedisBackedDefault,
  redisConcurrency,
  redisNamespace,
} from './redis.js';

/**
 * Reruns an existing application suite with concurrency on Redis, without editing it: every application the suite
 * starts through `@nocobase/app-testing/server` gets `concurrency.default: redis`, and is checked right after startup to
 * lock in Redis for real. See tests/fixtures/concurrency-redis/vitest.config.ts.
 */
const probed = { count: 0 };

vi.mock('@nocobase/app-testing/server', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@nocobase/app-testing/server')>();
  type Options = Parameters<typeof actual.createTestApp>[0];
  const inject = <T extends Options>(options: T): T => {
    const namespace = redisNamespace();
    const createServer: Options['createServer'] = async (serverOptions) => {
      const server = await options.createServer(serverOptions);
      await expectRedisBackedDefault(server.application, namespace);
      probed.count += 1;
      return server;
    };
    return {
      ...options,
      createServer,
      config: {
        ...options.config,
        concurrency: redisConcurrency(namespace),
      },
    };
  };
  return {
    ...actual,
    createTestApp: (options: Options) => actual.createTestApp(inject(options)),
    createAppTest: (options: Parameters<typeof actual.createAppTest>[0]) =>
      actual.createAppTest(inject(options)),
  };
});

afterAll(() => {
  // A suite that started an application must have started it on Redis.
  if (probed.count === 0)
    throw new Error('No test application was started with Redis concurrency.');
});
