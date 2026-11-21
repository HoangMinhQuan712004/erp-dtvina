import { afterEach, expect, it, vi } from 'vitest';

import {
  startRealtimeInstance,
  type RealtimeInstance,
} from '../helpers/instance.js';
import {
  events,
  redisTarget,
  socket,
  testNamespace,
} from '../helpers/redis.js';

const instances: RealtimeInstance[] = [];
afterEach(async () => {
  await Promise.all(instances.splice(0).map((instance) => instance.close()));
});

async function instance(namespace: string): Promise<RealtimeInstance> {
  const started = await startRealtimeInstance({
    namespace,
    broker: { adapter: 'redis', connection: redisTarget },
  });
  instances.push(started);
  return started;
}

it('delivers a publish on one application to a subscriber connected to another with the same namespace', async () => {
  const namespace = testNamespace('apps');
  const [a, b] = [await instance(namespace), await instance(namespace)];
  const topicA = a.realtime.defineTopic<{ id: string }, 'public'>(
    'orders:changed',
    { audience: 'public', authenticated: true },
  );
  b.realtime.defineTopic('orders:changed', {
    audience: 'public',
    authenticated: true,
  });
  const onB = socket();
  await b.realtime.subscribe(
    b.realtime.connect(onB, { principal: { userId: 'u1' } }),
    'orders:changed',
  );
  // Nobody is subscribed on A; it must publish anyway.
  expect(a.realtime.subscriptionCount('orders:changed')).toBe(0);
  const receipt = await topicA.publish({ id: 'order-1' });
  expect(receipt.topic).toBe('orders:changed');
  await vi.waitFor(() =>
    expect(events(onB)).toEqual([
      { topic: 'orders:changed', payload: { id: 'order-1' } },
    ]),
  );
});

it('keeps applications with different namespaces apart on the same Redis', async () => {
  const namespace = testNamespace('isolation');
  const a = await instance(namespace);
  const other = await instance(`${namespace}-tenant-b`);
  const topic = a.realtime.defineTopic('inbox:changed', { audience: 'public' });
  other.realtime.defineTopic('inbox:changed', { audience: 'public' });
  const sameApp = socket();
  const otherApp = socket();
  await a.realtime.subscribe(a.realtime.connect(sameApp), topic.name);
  await other.realtime.subscribe(other.realtime.connect(otherApp), topic.name);
  await topic.publish({ n: 1 });
  await vi.waitFor(() => expect(events(sameApp)).toHaveLength(1));
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(events(otherApp)).toEqual([]);
});

it('still authorizes every delivery on the receiving application', async () => {
  const namespace = testNamespace('authz');
  const [a, b] = [await instance(namespace), await instance(namespace)];
  // The receiving application owns the policy; the publisher's copy is never consulted for B's sockets.
  const readable = new Map<string, Set<string>>([
    ['alice', new Set(['doc-1'])],
    ['bob', new Set<string>()],
  ]);
  const options = {
    audience: 'public' as const,
    authenticated: true,
    authorize: ({
      principal,
      params,
    }: {
      principal?: { userId: string };
      params: { docId: string };
    }) => !!principal && !!readable.get(principal.userId)?.has(params.docId),
  };
  const docsA = a.realtime.defineTopicFamily<{ docId: string }, { v: number }>(
    'docs:{docId}',
    options,
  );
  b.realtime.defineTopicFamily<{ docId: string }, { v: number }>(
    'docs:{docId}',
    options,
  );
  const inboxA = a.realtime.defineTopic<{ n: number }, 'user'>('inbox:mine', {
    audience: 'user',
  });
  b.realtime.defineTopic('inbox:mine', { audience: 'user' });

  const alice = socket();
  const bob = socket();
  const anonymous = socket();
  const aliceConnection = b.realtime.connect(alice, {
    principal: { userId: 'alice', sessionId: 's-alice' },
  });
  const bobConnection = b.realtime.connect(bob, {
    principal: { userId: 'bob', sessionId: 's-bob' },
  });
  const anonymousConnection = b.realtime.connect(anonymous);
  await b.realtime.subscribe(aliceConnection, 'docs:doc-1');
  await expect(
    b.realtime.subscribe(bobConnection, 'docs:doc-1'),
  ).rejects.toThrow();
  await expect(
    b.realtime.subscribe(anonymousConnection, 'docs:doc-1'),
  ).rejects.toThrow();
  await expect(
    b.realtime.subscribe(anonymousConnection, 'inbox:mine'),
  ).rejects.toThrow();
  await b.realtime.subscribe(aliceConnection, 'inbox:mine');
  await b.realtime.subscribe(bobConnection, 'inbox:mine');

  await docsA.publish({ docId: 'doc-1' }, { v: 1 });
  await inboxA.publishFor('alice', { n: 1 });
  await vi.waitFor(() =>
    expect(events(alice)).toEqual([
      { topic: 'docs:doc-1', payload: { v: 1 } },
      { topic: 'inbox:mine', payload: { n: 1 } },
    ]),
  );

  // Revoked after subscribing: the next delivery is checked again and refused.
  readable.get('alice')!.delete('doc-1');
  await docsA.publish({ docId: 'doc-1' }, { v: 2 });
  await inboxA.publishFor('bob', { n: 2 });
  await vi.waitFor(() =>
    expect(events(bob)).toEqual([{ topic: 'inbox:mine', payload: { n: 2 } }]),
  );
  await b.realtime.flush();
  expect(events(alice)).toHaveLength(2);
  expect(b.realtime.subscriptionCount('docs:doc-1')).toBe(0);
  expect(events(anonymous)).toEqual([]);

  // Signing a session out on A closes its socket on B, and only that one.
  await a.realtime.disconnectSession('s-alice');
  await vi.waitFor(() => expect(alice.close).toHaveBeenCalledOnce());
  expect(bob.close).not.toHaveBeenCalled();
});
