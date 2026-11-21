import { randomUUID } from 'node:crypto';
import {
  concurrencyServiceToken,
  type AppConcurrencyConfig,
} from '@nocobase/app-plugin-concurrency/server';
import { RedisConcurrencyInstance } from '@erp2/app-plugin-concurrency-redis/server';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

/**
 * Selects the registered `redis` concurrency adapter for a test application, on the development Redis unless
 * CONCURRENCY_REDIS_TEST_HOST / _PORT say otherwise. Each call gets a namespace of its own, so tests never meet each
 * other's (or a running application's) keys; held leases are deleted on release and shutdown.
 */
export const REDIS_HOST: string =
  process.env.CONCURRENCY_REDIS_TEST_HOST ?? '127.0.0.1';
export const REDIS_PORT: number = Number(
  process.env.CONCURRENCY_REDIS_TEST_PORT ?? 6379,
);

export function redisNamespace(): string {
  return `erp2-test-concurrency-redis:${randomUUID()}`;
}

export function redisConcurrency(
  namespace: string,
  port: number = REDIS_PORT,
): AppConcurrencyConfig {
  return {
    default: 'redis',
    backends: {
      memory: { adapter: 'mutex' },
      redis: {
        adapter: 'redis',
        namespace,
        ttl: 10000,
        connection: { host: REDIS_HOST, port },
      },
    },
  };
}

/** An instance outside the application, as another process would be: same server, same namespace. */
export async function outsider(
  namespace: string,
): Promise<RedisConcurrencyInstance> {
  const instance = new RedisConcurrencyInstance({
    key: 'outsider',
    adapter: 'redis',
    namespace,
    connection: { host: REDIS_HOST, port: REDIS_PORT },
  } as never);
  await instance.start();
  return instance;
}

/**
 * Proves the application's default manager really locks in Redis: while the application holds a name, an independent
 * Redis instance on the same namespace cannot take it, and can once it is released.
 */
export async function expectRedisBackedDefault(
  app: Application,
  namespace: string,
): Promise<void> {
  const manager = await app.container
    .resolve(concurrencyServiceToken)
    .getManager();
  const other = await outsider(namespace);
  try {
    const name = `probe:${randomUUID()}`;
    const lease = await (await manager.createLock(name)).lock();
    const peer = await other.manager.createLock(name);
    expect(await peer.tryLock()).toBeUndefined();
    await lease.release();
    const taken = await peer.tryLock(1000);
    expect(taken).toBeDefined();
    await taken!.release();
  } finally {
    await other.shutdown();
  }
}
