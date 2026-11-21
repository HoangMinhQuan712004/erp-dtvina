import path from 'node:path';

import type { StandaloneServer } from '@nocobase/app-server/node';
import { queueServiceToken } from '@nocobase/app-server/queue';
import { createTestAppConfig } from '@nocobase/app-testing/server';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { redisQueueIdentity } from '../../server/redis/identity.js';

import { createStandaloneServer } from '../fixtures/app/server/standalone.js';
import { waitFor } from '../helpers/queue-contract.js';
import { connection, removeTestKeys, testNamespace } from '../helpers/redis.js';

// Two applications started the way `pnpm start` starts them, with the plugin registered and `queue.default` pointing
// at a `redis` backend entry: a job one replica publishes runs once, on whichever replica takes it.
let config: Awaited<ReturnType<typeof createTestAppConfig>>;
const servers: StandaloneServer[] = [];
const namespace = testNamespace('apps');

async function replica(name: string): Promise<StandaloneServer> {
  const server = await createStandaloneServer({
    viteDevUrl: false,
    configPath: config.path,
    env: { APP_STORAGE_DIR: path.join(config.directory, name) },
  });
  servers.push(server);
  return server;
}

beforeAll(async () => {
  config = await createTestAppConfig({
    config: {
      queue: {
        default: 'redis',
        backends: {
          redis: {
            adapter: 'redis',
            connection,
            namespace,
          },
        },
      },
    },
  });
  await replica('a');
  await replica('b');
}, 120_000);

afterAll(async () => {
  for (const server of servers.splice(0).reverse()) await server.close();
  await config?.dispose();
  await removeTestKeys(['app-jobs']);
}, 60_000);

it('runs each job published by one replica exactly once across both', async () => {
  const [a, b] = servers.map((server) =>
    server.application.container.resolve(queueServiceToken),
  );
  const runs: Array<[string, unknown]> = [];
  a.consumer('app-jobs').consume(async (_c, message) => {
    runs.push(['a', message]);
  });
  b.consumer('app-jobs').consume(async (_c, message) => {
    runs.push(['b', message]);
  });
  await a.producer('app-jobs').publishMany(
    Array.from({ length: 30 }, (_, index) => ({
      channel: 'x',
      message: index,
    })),
  );
  await waitFor(() => runs.length === 30, 10_000);
  expect(
    runs.map(([, message]) => message).sort((x, y) => Number(x) - Number(y)),
  ).toEqual(Array.from({ length: 30 }, (_, index) => index));
  expect(new Set(runs.map(([replica]) => replica)).size).toBe(2);
  // The jobs went through Redis, not the built-in memory backend.
  const client = new Redis({ ...connection });
  try {
    const { prefix, name } = redisQueueIdentity(namespace, 'app-jobs');
    expect(await client.exists(`${prefix}:${name}:meta`)).toBe(1);
  } finally {
    client.disconnect();
  }
});
