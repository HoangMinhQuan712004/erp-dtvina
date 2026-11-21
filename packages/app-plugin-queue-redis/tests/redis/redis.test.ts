// The first five cases are ported from the open-source NocoBase suite removed in nocobase/nocobase commit
// 5ce4a7c307 (packages/libs/queue/tests/integration/redis.test.ts at 5ce4a7c307^), adapted to the `backends`
// configuration and to registerImplementation(); the case for registerBackend() is gone with that API.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createQueueService, type QueueService } from '@nocobase/queue';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, afterEach, expect, it } from 'vitest';

import { RedisQueueImplementation } from '../../server/index.js';
import { redisQueueIdentity } from '../../server/redis/identity.js';
import {
  deferred,
  silentLogger,
  sleep,
  waitFor,
} from '../helpers/queue-contract.js';
import {
  connection,
  disposableContainer,
  redisService,
  removeTestKeys,
  restartContainer,
  testNamespace,
} from '../helpers/redis.js';

const QUEUES = [
  'email',
  'shared',
  'foreign',
  'limited',
  'global-limit',
  'dedupe',
  'delayed',
  'cancel-remote',
  'crash',
  'restart',
  'unreachable',
];
const services: QueueService[] = [];
const children: ChildProcess[] = [];
const client = new Redis({ ...connection, lazyConnect: false });

afterEach(async () => {
  for (const child of children.splice(0)) child.kill('SIGKILL');
  await Promise.allSettled(services.splice(0).map((s) => s.shutdown()));
});
afterAll(async () => {
  await removeTestKeys(QUEUES);
  client.disconnect();
});

function service(
  namespace: string,
  options: Parameters<typeof redisService>[1] = {},
): QueueService {
  const created = redisService(namespace, options);
  services.push(created);
  return created;
}

it('keeps every key of a queue under its hash-tagged prefix and stores an envelope', async () => {
  const namespace = testNamespace();
  const queue = service(namespace);
  await queue.setup();
  const { jobId } = await queue
    .producer('email')
    .publish('send', { version: 2, payload: 'user data' });
  const identity = redisQueueIdentity(namespace, 'email');
  expect(identity.name).toBe('q-ZW1haWw');
  expect(identity.prefix).toMatch(/^nbq:\{[0-9a-f]{64}\}$/u);
  const keys = await client.keys(`${identity.prefix}:*`);
  expect(keys).toContain(`${identity.prefix}:q-ZW1haWw:wait`);
  const raw = new Queue(identity.name, { connection, prefix: identity.prefix });
  try {
    const job = await raw.getJob(jobId);
    expect(job?.name).toBe('send');
    expect(job?.data).toEqual({
      version: 1,
      payload: JSON.stringify({ version: 2, payload: 'user data' }),
    });
  } finally {
    await raw.close();
  }
});

it('lets two application instances compete for one queue, running each job once', async () => {
  const namespace = testNamespace();
  const seen: Array<[string, unknown]> = [];
  const instances = [service(namespace), service(namespace)];
  instances.forEach((instance, index) => {
    instance.consumer('shared').consume(async (_c, message) => {
      seen.push([`instance-${index}`, message]);
      await sleep(20);
    });
  });
  await Promise.all(instances.map((instance) => instance.setup()));
  await instances[0].producer('shared').publishMany(
    Array.from({ length: 20 }, (_, index) => ({
      channel: 'x',
      message: index,
    })),
  );
  await waitFor(() => seen.length === 20);
  await sleep(300);
  expect(
    seen.map(([, message]) => message).sort((a, b) => Number(a) - Number(b)),
  ).toEqual(Array.from({ length: 20 }, (_, index) => index));
  expect(new Set(seen.map(([instance]) => instance)).size).toBe(2);
});

it('fails jobs without a version 1 envelope instead of retrying them', async () => {
  const namespace = testNamespace();
  const queue = service(namespace);
  const calls: unknown[] = [];
  queue.consumer('foreign').consume(async (_c, message) => {
    calls.push(message);
  });
  await queue.setup();
  const identity = redisQueueIdentity(namespace, 'foreign');
  const raw = new Queue(identity.name, { connection, prefix: identity.prefix });
  try {
    const job = await raw.add('x', { raw: true }, { attempts: 3 });
    const started = Date.now();
    while ((await job.getState()) !== 'failed') {
      if (Date.now() - started > 5000) throw new Error('The job did not fail.');
      await sleep(20);
    }
    await sleep(200);
    expect(calls).toEqual([]);
    expect((await raw.getJob(job.id ?? ''))?.attemptsMade).toBe(1);
  } finally {
    await raw.close();
  }
});

it('writes an explicit rate limit to the backend when the queue opens, and removes it with null', async () => {
  const namespace = testNamespace();
  const queue = service(namespace, { rateLimit: { max: 7, duration: 1000 } });
  queue.producer('limited');
  await queue.setup();
  const identity = redisQueueIdentity(namespace, 'limited');
  const meta = await client.hgetall(`${identity.prefix}:${identity.name}:meta`);
  expect(meta).toMatchObject({ max: '7', duration: '1000' });
  await queue.manager('limited').configure({ rateLimit: null });
  const cleared = await client.hgetall(
    `${identity.prefix}:${identity.name}:meta`,
  );
  expect(cleared.max).toBeUndefined();
});

it('fails setup instead of falling back to memory when Redis is unreachable', async () => {
  const queue = createQueueService(
    {
      default: 'main',
      backends: {
        main: {
          adapter: 'redis',
          connection: { host: '127.0.0.1', port: 1 },
          setupTimeoutMs: 300,
        } as never,
      },
    },
    {
      appName: 'redis-test',
      storagePath: '/nonexistent',
      logger: silentLogger,
    },
  );
  queue.registerImplementation('redis', new RedisQueueImplementation());
  services.push(queue);
  queue.producer('unreachable');
  await expect(queue.setup()).rejects.toThrow(
    /did not initialize within 300 ms/u,
  );
  await expect(
    queue.producer('unreachable').publish('x', {}),
  ).rejects.toThrow();
});

it('applies one rate limit across every instance of a queue', async () => {
  const namespace = testNamespace();
  const starts: Array<[number, number]> = [];
  const instances = [service(namespace), service(namespace)];
  instances.forEach((instance, index) =>
    instance.consumer('global-limit').consume(async () => {
      starts.push([index, Date.now()]);
    }),
  );
  await Promise.all(instances.map((instance) => instance.setup()));
  await instances[0]
    .manager('global-limit')
    .configure({ concurrency: 4, rateLimit: { max: 1, duration: 400 } });
  await instances[1].manager('global-limit').configure({ concurrency: 4 });
  await instances[0].producer('global-limit').publishMany(
    Array.from({ length: 4 }, (_, index) => ({
      channel: 'x',
      message: index,
    })),
  );
  await waitFor(() => starts.length === 4, 10_000);
  const times = starts.map(([, at]) => at).sort((a, b) => a - b);
  for (let index = 1; index < times.length; index += 1)
    expect(times[index] - times[index - 1]).toBeGreaterThanOrEqual(300);
});

it('deduplicates by job ID across instances publishing at the same time', async () => {
  const namespace = testNamespace();
  const runs: unknown[] = [];
  const instances = [service(namespace), service(namespace)];
  instances[1].consumer('dedupe').consume(async (_c, message) => {
    runs.push(message);
  });
  await Promise.all(instances.map((instance) => instance.setup()));
  const options = { jobIdProducer: () => 'invoice-42' };
  const receipts = await Promise.all(
    instances.map((instance, index) =>
      instance.producer('dedupe').publish('x', { from: index }, options),
    ),
  );
  expect(receipts).toEqual([{ jobId: 'invoice-42' }, { jobId: 'invoice-42' }]);
  await waitFor(() => runs.length === 1);
  await sleep(300);
  expect(runs).toHaveLength(1);
  // While the finished job is kept in the history, its ID still adds nothing.
  await instances[0].producer('dedupe').publish('x', { again: true }, options);
  await sleep(300);
  expect(runs).toHaveLength(1);
});

it('holds a delayed job published on one instance until its time on another, by priority before that', async () => {
  const namespace = testNamespace();
  const [producer, consumer] = [service(namespace), service(namespace)];
  const received: Array<[unknown, number]> = [];
  await Promise.all([producer.setup(), consumer.setup()]);
  const sent = Date.now();
  await producer.producer('delayed').publish('x', 'late', { delay: 600 });
  await producer.producer('delayed').publish('x', 'low', { priority: 5 });
  await producer.producer('delayed').publish('x', 'high', { priority: 1 });
  // The handler arrives after all three are stored, so the order is the backend's, not the publish race's.
  consumer.consumer('delayed').consume(async (_c, message) => {
    received.push([message, Date.now()]);
  });
  await waitFor(() => received.length === 3);
  expect(received.map(([message]) => message)).toEqual(['high', 'low', 'late']);
  expect(received[2][1] - sent).toBeGreaterThanOrEqual(550);
});

it('cancels a running job only on the instance that runs it', async () => {
  const namespace = testNamespace();
  const [idle, worker] = [service(namespace), service(namespace)];
  const started = deferred();
  let runs = 0;
  let aborted: unknown;
  worker.consumer('cancel-remote').consume(async (_c, _m, signal) => {
    runs += 1;
    started.resolve();
    await new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => {
        aborted = signal.reason;
        resolve();
      }),
    );
  });
  await Promise.all([idle.setup(), worker.setup()]);
  const { jobId } = await idle
    .producer('cancel-remote')
    .publish('x', {}, { attempts: 3 });
  await started.promise;
  expect(idle.manager('cancel-remote').cancelJob(jobId)).toBe(false);
  expect(worker.manager('cancel-remote').cancelJob(jobId, 'stop')).toBe(true);
  await waitFor(() => aborted !== undefined);
  const identity = redisQueueIdentity(namespace, 'cancel-remote');
  const raw = new Queue(identity.name, { connection, prefix: identity.prefix });
  try {
    await waitFor(() => runs === 1);
    let state = '';
    for (let i = 0; i < 100 && state !== 'failed'; i += 1) {
      state = (await (await raw.getJob(jobId))?.getState()) ?? '';
      await sleep(20);
    }
    expect(state).toBe('failed');
    await sleep(300);
    expect(runs).toBe(1);
  } finally {
    await raw.close();
  }
});

it('recovers a job from an instance that crashed while running it', async () => {
  const namespace = testNamespace();
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      path.join(import.meta.dirname, '../fixtures/crash-worker.ts'),
      namespace,
      connection.host,
      String(connection.port),
    ],
    {
      cwd: path.resolve(import.meta.dirname, '../..'),
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  children.push(child);
  let output = '';
  child.stdout!.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  await waitFor(() => output.includes('ready'), 30_000);
  const survivor = service(namespace);
  await survivor.setup();
  await survivor.producer('crash').publish('x', { order: 7 });
  await waitFor(() => output.includes('started {"order":7}'), 10_000);
  // No shutdown, no lock release: the process is gone as if the machine lost power.
  child.kill('SIGKILL');
  const received: unknown[] = [];
  survivor.consumer('crash').consume(async (_c, message) => {
    received.push(message);
  });
  // BullMQ's lock (30 s) expires; the stalled check (every 30 s) first marks the job, then moves it back to
  // waiting, so recovery takes between 30 and about 90 seconds after the crash.
  const crashed = Date.now();
  await waitFor(() => received.length === 1, 150_000);
  expect(received).toEqual([{ order: 7 }]);
  process.stdout.write(
    `crash recovery took ${Math.round((Date.now() - crashed) / 1000)} s\n`,
  );
}, 200_000);

it.runIf(disposableContainer)(
  'keeps waiting and delayed jobs across a Redis restart and resumes consuming',
  async () => {
    const namespace = testNamespace();
    const producer = service(namespace);
    await producer.setup();
    await producer.producer('restart').publish('x', 'waiting');
    await producer.producer('restart').publish('x', 'delayed', { delay: 2000 });
    restartContainer();
    const consumer = service(namespace);
    const received: unknown[] = [];
    consumer.consumer('restart').consume(async (_c, message) => {
      received.push(message);
    });
    await consumer.setup();
    await waitFor(() => received.length === 2, 20_000);
    expect(received).toEqual(['waiting', 'delayed']);
    // The producer that lived through the restart publishes again once reconnected.
    let published = false;
    for (let attempt = 0; attempt < 50 && !published; attempt += 1) {
      published = await producer
        .producer('restart')
        .publish('x', 'after')
        .then(
          () => true,
          () => false,
        );
      if (!published) await sleep(200);
    }
    expect(published).toBe(true);
    await waitFor(() => received.length === 3, 10_000);
    expect(received[2]).toBe('after');
  },
  60_000,
);

it('treats the same job ID in two namespaces as two jobs', async () => {
  // Namespaces are separate physical queues, as sites are in Frappe's site-prefixed job IDs.
  const [first, second] = [testNamespace(), testNamespace()];
  const runs: string[] = [];
  const a = service(first);
  const b = service(second);
  a.consumer('dedupe').consume(async () => {
    runs.push('a');
  });
  b.consumer('dedupe').consume(async () => {
    runs.push('b');
  });
  await Promise.all([a.setup(), b.setup()]);
  const id = `shared-${randomUUID()}`;
  await a.producer('dedupe').publish('x', {}, { jobIdProducer: () => id });
  await b.producer('dedupe').publish('x', {}, { jobIdProducer: () => id });
  await waitFor(() => runs.length === 2);
  expect(runs.sort()).toEqual(['a', 'b']);
});
