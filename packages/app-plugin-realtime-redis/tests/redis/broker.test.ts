// The first three cases are ported from the open-source NocoBase suite removed in nocobase/nocobase commit
// f28f1e85f8 (packages/libs/realtime/tests/redis.test.ts at f28f1e85f8^). Changes: they target this package's broker,
// kill only the broker's own named connections instead of every Pub/Sub client of the server, and pause Redis only
// on a disposable server.
import {
  createRealtimeService,
  type RealtimeBroker,
  type RealtimeService,
} from '@nocobase/realtime/server';
import type { Redis } from 'ioredis';
import { afterEach, expect, it, vi } from 'vitest';

import {
  createRedisRealtimeBroker,
  redisRealtimeChannel,
} from '../../broker/index.js';
import {
  admin,
  disposableContainer,
  events,
  killNamedClients,
  redisTarget,
  socket,
  startContainer,
  stopContainer,
  testNamespace,
} from '../helpers/redis.js';

const services: RealtimeService[] = [];
const clients: Redis[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.close()));
  for (const client of clients.splice(0)) client.disconnect();
});

function setup(
  namespace: string,
  options: { connectionName?: string; commandTimeout?: number } = {},
): { service: RealtimeService; broker: RealtimeBroker; errors: unknown[] } {
  const errors: unknown[] = [];
  const broker = createRedisRealtimeBroker({
    namespace,
    connection: {
      ...redisTarget,
      connectionName: options.connectionName,
      commandTimeout: options.commandTimeout,
    },
    maxReconnectDelayMs: 200,
    onError: (error) => errors.push(error),
  });
  const service = createRealtimeService({ namespace, broker });
  services.push(service);
  return { service, broker, errors };
}
function adminClient(): Redis {
  const client = admin();
  clients.push(client);
  return client;
}

it('fans out across services, isolates namespaces, deduplicates and revokes remote sessions', async () => {
  const namespace = testNamespace('fanout');
  const first = setup(namespace);
  const second = setup(namespace);
  const isolated = setup(`${namespace}-other`);
  const publisher = first.service.defineTopic('test:distributed', {
    audience: 'user',
  });
  second.service.defineTopic('test:distributed', { audience: 'user' });
  isolated.service.defineTopic('test:distributed', { audience: 'user' });
  const remote = socket();
  const other = socket();
  await second.service.subscribe(
    second.service.connect(remote, {
      principal: { userId: 'owner', sessionId: 'session' },
    }),
    publisher.name,
  );
  await isolated.service.subscribe(
    isolated.service.connect(other, { principal: { userId: 'owner' } }),
    publisher.name,
  );
  expect(first.service.subscriptionCount(publisher.name)).toBe(0);
  await publisher.publishFor('owner', { changed: true });
  await vi.waitFor(() => expect(events(remote)).toHaveLength(1));
  expect(events(other)).toEqual([]);
  const event = {
    eventId: crypto.randomUUID(),
    origin: 'test',
    namespace,
    topic: publisher.name,
    userId: 'owner',
    payload: { changed: true },
    publishedAt: new Date().toISOString(),
  };
  await first.broker.publish(event);
  await first.broker.publish(event);
  await vi.waitFor(() =>
    expect(second.service.diagnostics().duplicates).toBe(1),
  );
  expect(events(remote)).toHaveLength(2);
  // The publishing process can lack a topic that another process uses.
  const unrelated = second.service.defineTopic('test:worker-only', {
    audience: 'public',
  });
  await unrelated.publish({ changed: true });
  await expect(first.service.disconnectSession('session')).resolves.toBe(0);
  await vi.waitFor(() => expect(remote.close).toHaveBeenCalledOnce());
  expect(other.close).not.toHaveBeenCalled();
  const another = socket();
  second.service.connect(another, {
    principal: { userId: 'owner', sessionId: 'different' },
  });
  await first.service.disconnectUser('owner');
  await vi.waitFor(() => expect(another.close).toHaveBeenCalledOnce());
  expect(other.close).not.toHaveBeenCalled();
});

it('requests a new snapshot after Redis resubscription while browser sockets stay open', async () => {
  const connectionName = `erp2-test-${crypto.randomUUID()}`;
  const { service } = setup(testNamespace('resubscribe'), { connectionName });
  const topic = service.defineTopic('test:recovery', { audience: 'public' });
  const ws = socket();
  await service.subscribe(service.connect(ws), topic.name);
  expect(await killNamedClients(adminClient(), connectionName)).toBe(2);
  await vi.waitFor(
    () => expect(ws.messages()).toContainEqual({ type: 'resync' }),
    { timeout: 5_000 },
  );
  expect(ws.close).not.toHaveBeenCalled();
  await vi.waitFor(() =>
    expect(service.diagnostics().brokerState).toBe('ready'),
  );
  await topic.publish({ afterRecovery: true });
  await vi.waitFor(() =>
    expect(events(ws)).toEqual([
      { topic: topic.name, payload: { afterRecovery: true } },
    ]),
  );
});

it.runIf(disposableContainer)(
  'rejects an ambiguous publish timeout without automatically sending the event again',
  async () => {
    const { service } = setup(testNamespace('ambiguous'), {
      commandTimeout: 50,
    });
    const topic = service.defineTopic('test:ambiguous', { audience: 'public' });
    const ws = socket();
    await service.subscribe(service.connect(ws), topic.name);
    await adminClient().client('PAUSE', 300, 'ALL');
    await expect(topic.publish({ changed: true })).rejects.toThrow(/timed out/);
    // Redis can process the original publication after the caller times out.
    await vi.waitFor(() => expect(events(ws)).toHaveLength(1), {
      timeout: 3_000,
    });
    expect(service.diagnostics()).toMatchObject({
      publishFailures: 1,
      published: 0,
      received: 1,
    });
  },
);

it.runIf(disposableContainer)(
  'survives a Redis restart: publishes fail while it is down, then both replicas recover and resync',
  async () => {
    const namespace = testNamespace('restart');
    const first = setup(namespace);
    const second = setup(namespace);
    const publisher = first.service.defineTopic('test:restart', {
      audience: 'public',
    });
    second.service.defineTopic('test:restart', { audience: 'public' });
    const local = socket();
    const remote = socket();
    await first.service.subscribe(first.service.connect(local), publisher.name);
    await second.service.subscribe(
      second.service.connect(remote),
      publisher.name,
    );
    await publisher.publish({ phase: 'before' });
    await vi.waitFor(() => expect(events(remote)).toHaveLength(1));

    stopContainer();
    await vi.waitFor(() =>
      expect(first.service.diagnostics().brokerState).toBe('recovering'),
    );
    // Offline queues are off: nothing is held back to be sent later as a surprise.
    await expect(publisher.publish({ phase: 'down' })).rejects.toThrow(
      /not ready/,
    );
    expect(first.errors.length).toBeGreaterThan(0);
    // One report per outage, however many reconnect attempts fail.
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(first.errors.length).toBeLessThanOrEqual(2);

    startContainer();
    for (const ws of [local, remote])
      await vi.waitFor(
        () => expect(ws.messages()).toContainEqual({ type: 'resync' }),
        { timeout: 15_000 },
      );
    expect(local.close).not.toHaveBeenCalled();
    expect(remote.close).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(first.service.diagnostics().brokerState).toBe('ready');
      expect(second.service.diagnostics().brokerState).toBe('ready');
    });
    await publisher.publish({ phase: 'after' });
    await vi.waitFor(() =>
      expect(events(remote).map(({ payload }) => payload)).toEqual([
        { phase: 'before' },
        { phase: 'after' },
      ]),
    );
  },
  60_000,
);

it('fails setup instead of falling back to memory when Redis is unreachable', async () => {
  const errors: unknown[] = [];
  const broker = createRedisRealtimeBroker({
    namespace: testNamespace('unreachable'),
    connection: { host: '127.0.0.1', port: 1 },
    setupTimeoutMs: 300,
    onError: (error) => errors.push(error),
  });
  const service = createRealtimeService({
    namespace: 'unreachable',
    broker,
  });
  services.push(service);
  await expect(service.setup()).rejects.toThrow(/setup timed out/);
  expect(service.diagnostics().brokerState).toBe('connecting');
  expect(errors).toHaveLength(1);
  expect(String(errors[0])).not.toMatch(/password/i);
});

it('drops malformed and foreign envelopes on the channel and keeps delivering', async () => {
  const namespace = testNamespace('malformed');
  const { service, errors } = setup(namespace);
  const topic = service.defineTopic('test:malformed', { audience: 'public' });
  const ws = socket();
  await service.subscribe(service.connect(ws), topic.name);
  const client = adminClient();
  const channel = redisRealtimeChannel(namespace);
  await client.publish(channel, 'not json');
  await client.publish(channel, JSON.stringify({ type: 'event', event: {} }));
  await client.publish(
    channel,
    JSON.stringify({
      type: 'event',
      event: {
        eventId: 'x',
        origin: 'intruder',
        namespace: `${namespace}-other`,
        topic: topic.name,
        payload: {},
        publishedAt: new Date().toISOString(),
      },
    }),
  );
  await topic.publish({ ok: true });
  await vi.waitFor(() =>
    expect(events(ws)).toEqual([{ topic: topic.name, payload: { ok: true } }]),
  );
  // Only the unparsable text is an error; a well-formed foreign envelope is ignored silently.
  expect(errors).toHaveLength(1);
});
