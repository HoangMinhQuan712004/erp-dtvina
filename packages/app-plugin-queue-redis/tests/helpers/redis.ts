import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import {
  createQueueService,
  type QueueConfigEntry,
  type QueueService,
} from '@nocobase/queue';
import { Redis } from 'ioredis';

import { RedisQueueImplementation } from '../../server/index.js';
import { redisQueueIdentity } from '../../server/redis/identity.js';
import { silentLogger } from './queue-contract.js';

/**
 * The Redis the integration project runs against; `scripts/test-redis.mjs` supplies it. A server with `requirepass`
 * takes its password from `QUEUE_REDIS_PASSWORD`, the variable the application maps; `REDIS_TEST_TLS=1` connects over
 * TLS (a private CA goes in `NODE_EXTRA_CA_CERTS`).
 */
export const connection: {
  readonly host: string;
  readonly port: number;
  readonly password?: string;
  readonly tls?: Record<string, never>;
} = {
  host: process.env.REDIS_TEST_HOST ?? '127.0.0.1',
  port: Number(process.env.REDIS_TEST_PORT),
  ...(process.env.QUEUE_REDIS_PASSWORD
    ? { password: process.env.QUEUE_REDIS_PASSWORD }
    : {}),
  ...(process.env.REDIS_TEST_TLS === '1' ? { tls: {} } : {}),
};

/** Set only for a disposable server: cases that restart Redis run only then. */
export const disposableContainer: string | undefined =
  process.env.REDIS_TEST_CONTAINER || undefined;

const created = new Set<string>();

/** A namespace of this test run; its queues' keys are removed by `removeTestKeys()`. */
export function testNamespace(label = 'queue'): string {
  const namespace = `erp2-test-queue-${label}-${randomUUID()}`;
  created.add(namespace);
  return namespace;
}

export function trackNamespace(namespace: string): string {
  created.add(namespace);
  return namespace;
}

export function redisEntry(
  namespace: string,
  options: Partial<QueueConfigEntry> = {},
): QueueConfigEntry {
  return {
    adapter: 'redis',
    connection,
    namespace: trackNamespace(namespace),
    ...options,
  } as QueueConfigEntry;
}

/** One application's queue service on Redis, with this plugin's implementation registered as the provider does. */
export function redisService(
  namespace: string,
  options: Partial<QueueConfigEntry> = {},
): QueueService {
  const service = createQueueService(
    { default: 'main', backends: { main: redisEntry(namespace, options) } },
    {
      appName: 'redis-test',
      storagePath: '/nonexistent',
      logger: silentLogger,
    },
  );
  service.registerImplementation('redis', new RedisQueueImplementation());
  return service;
}

/**
 * Deletes the keys of every queue name given under every namespace this run created, and nothing else: physical
 * queue keys carry a hash of namespace and queue, so they are computed rather than matched by pattern.
 */
export async function removeTestKeys(queues: readonly string[]): Promise<void> {
  const client = new Redis({ ...connection, lazyConnect: false });
  try {
    for (const namespace of created)
      for (const queue of queues) {
        const { prefix } = redisQueueIdentity(namespace, queue);
        let cursor = '0';
        do {
          const [next, keys] = await client.scan(
            cursor,
            'MATCH',
            `${prefix}:*`,
            'COUNT',
            500,
          );
          cursor = next;
          if (keys.length) await client.del(...keys);
        } while (cursor !== '0');
      }
    created.clear();
  } finally {
    client.disconnect();
  }
}

export function restartContainer(): void {
  if (!disposableContainer) throw new Error('No disposable Redis container.');
  // A graceful stop lets Redis finish its append-only file, as a planned restart would.
  execFileSync('docker', ['restart', '-t', '10', disposableContainer], {
    stdio: 'ignore',
  });
}
