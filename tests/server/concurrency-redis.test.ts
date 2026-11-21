import { describe, expect } from 'vitest';
import { createAppTest, createTestApp } from '@nocobase/app-testing/server';
import { concurrencyServiceToken } from '@nocobase/app-plugin-concurrency/server';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  expectRedisBackedDefault,
  redisConcurrency,
  redisNamespace,
} from '../fixtures/concurrency-redis/redis.js';

/**
 * The real application with concurrency selected on Redis (@erp2/app-plugin-concurrency-redis registered in
 * server/plugins.ts). It needs a reachable Redis, so it runs only with CONCURRENCY_REDIS_TEST=1 (host and port from
 * CONCURRENCY_REDIS_TEST_HOST / _PORT, default 127.0.0.1:6379); without it every case is reported as skipped.
 */
const enabled = process.env.CONCURRENCY_REDIS_TEST === '1';
const namespace = redisNamespace();
const base = {
  createServer: createStandaloneServer,
  connections: ['main'],
};
const appConfig = (concurrency = redisConcurrency(namespace)) => ({
  app: { publicOrigin: 'http://localhost' },
  auth: { secret: 'test-auth-secret-at-least-32-characters' },
  concurrency,
});
const test = createAppTest({ ...base, config: appConfig() });

describe.skipIf(!enabled)(
  'concurrency on Redis in the real application',
  () => {
    test('the default manager of the real application locks in Redis', async ({
      app,
    }) => {
      expect(app.config.get('concurrency.default')).toBe('redis');
      await expectRedisBackedDefault(app, namespace);
    });

    test('two application instances on one Redis exclude each other, and shutdown hands the lock over', async ({
      app,
    }) => {
      const second = await createTestApp({ ...base, config: appConfig() });
      let closed = false;
      try {
        const managers = await Promise.all(
          [app, second.application].map((application) =>
            application.container.resolve(concurrencyServiceToken).getManager(),
          ),
        );
        let inside = 0;
        let overlaps = 0;
        let runs = 0;
        await Promise.all(
          managers.flatMap((manager) =>
            Array.from({ length: 4 }, async () => {
              const executor = await manager.createSynchronous('app:shared');
              for (let round = 0; round < 5; round += 1)
                await executor.run(async () => {
                  inside += 1;
                  if (inside !== 1) overlaps += 1;
                  await new Promise((resolve) => setTimeout(resolve, 2));
                  runs += 1;
                  inside -= 1;
                });
            }),
          ),
        );
        expect(overlaps).toBe(0);
        expect(runs).toBe(40);

        const [first, other] = managers;
        const held = await (await other!.createLock('app:handover')).lock();
        const waiting = (await first!.createLock('app:handover')).lock();
        await second.close();
        closed = true;
        // The second application's shutdown deleted its key, so the first one's waiter gets the lock at once.
        await (await waiting).release();
        await held.release();
      } finally {
        if (!closed) await second.close();
      }
    });

    test('a selected Redis that cannot be reached stops the application from starting', async () => {
      await expect(
        createTestApp({
          ...base,
          config: appConfig(redisConcurrency(redisNamespace(), 1)),
        }),
      ).rejects.toThrow();
    });
  },
);
