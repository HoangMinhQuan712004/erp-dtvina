import { randomUUID } from 'node:crypto';

import { Redis } from 'ioredis';
import {
  createJobExecutorService,
  type JobsAdapterConfig,
  type ManagedJobExecutorService,
} from '@nocobase/jobs';
import { vi } from 'vitest';

import { createRedisJobsImplementation } from '../../server/implementation.js';

/**
 * The development Redis (`erp2-redis`); every test uses its own namespace and removes only that namespace's keys.
 * `JOBS_REDIS_URL` (`redis://:password@host:port/db`, or `rediss://` for TLS with a private CA in
 * `NODE_EXTRA_CA_CERTS`) points the tests at another server: the backend configuration then receives the URL itself,
 * and plain BullMQ and ioredis clients receive it split into options.
 */
const url = process.env.JOBS_REDIS_URL || undefined;
function split(value: string): {
  host: string;
  port: number;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
} {
  const parsed = new URL(value);
  const db = parsed.pathname.replace(/^\//u, '');
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    ...(parsed.password
      ? { password: decodeURIComponent(parsed.password) }
      : {}),
    ...(db ? { db: Number(db) } : {}),
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}
export const connection: ReturnType<typeof split> = url
  ? split(url)
  : {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? 6379),
    };
/** What a backend configuration receives: the URL when one is set, so the plugin's own URL handling is exercised. */
export const backendConnection: Readonly<Record<string, unknown>> = url
  ? { url }
  : connection;

/** A namespace no other test, application or session uses. */
export function newNamespace(label: string): string {
  return `erp2-jobs-redis-test-${label}-${randomUUID()}`;
}

/** Deletes the keys under the given namespaces, and nothing else. Never FLUSHALL / FLUSHDB. */
export async function removeNamespaces(
  namespaces: Iterable<string>,
): Promise<void> {
  const list = [...namespaces];
  if (list.length === 0) return;
  const client = new Redis({ ...connection, lazyConnect: true });
  try {
    await client.connect();
    for (const namespace of list) {
      if (!namespace.startsWith('erp2-jobs-redis-test-'))
        throw new Error(
          `Refusing to delete keys outside the test prefix: ${namespace}`,
        );
      let cursor = '0';
      do {
        const [next, keys] = await client.scan(
          cursor,
          'MATCH',
          `${namespace}:*`,
          'COUNT',
          500,
        );
        cursor = next;
        if (keys.length > 0) await client.unlink(...keys);
      } while (cursor !== '0');
    }
  } finally {
    client.disconnect();
  }
}

/** Counts the keys left under a namespace. */
export async function countKeys(namespace: string): Promise<number> {
  const client = new Redis({ ...connection, lazyConnect: true });
  try {
    await client.connect();
    let cursor = '0';
    let count = 0;
    do {
      const [next, keys] = await client.scan(
        cursor,
        'MATCH',
        `${namespace}:*`,
        'COUNT',
        500,
      );
      cursor = next;
      count += keys.length;
    } while (cursor !== '0');
    return count;
  } finally {
    client.disconnect();
  }
}

/**
 * One application instance's jobs service on Redis: its own service, and so its own queue and worker connections,
 * with the redis implementation registered the way the plugin's provider does.
 */
export function redisService(
  namespace: string,
  overrides: Partial<JobsAdapterConfig> = {},
  services?: ManagedJobExecutorService[],
): ManagedJobExecutorService {
  const backend = {
    adapter: 'redis',
    connection: backendConnection,
    namespace,
    ...overrides,
  };
  const service = createJobExecutorService(
    { default: 'redis', backends: { redis: backend, secondary: backend } },
    { appName: 'erp2-jobs-redis-test', storagePath: '/nonexistent' },
  );
  service.registerImplementation('redis', createRedisJobsImplementation());
  services?.push(service);
  return service;
}

export const until = (
  assertion: () => void | Promise<void>,
  timeout = 10_000,
): Promise<void> => vi.waitFor(assertion, { timeout, interval: 50 });
