import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import path from 'node:path';

import { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { StandaloneServer } from '@nocobase/app-server/node';
import { startNodeAppServer } from '@nocobase/app-server/node';
import { realtimeServiceToken } from '@nocobase/app-server/realtime';
import { createTestAppConfig } from '@nocobase/app-testing/server';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { createStandaloneServer } from '../fixtures/app/server/standalone.js';
import { redisTarget, testNamespace } from '../helpers/redis.js';

// Two applications started the way `pnpm start` starts them, on one database and one Redis, with real sign-in and
// the real WebSocket adapter: what a browser connected to replica B sees when replica A publishes.
interface Replica {
  readonly server: StandaloneServer;
  readonly http: Server;
  readonly wsUrl: string;
}
interface Client {
  readonly messages: Array<Record<string, unknown>>;
  readonly ws: WebSocket;
  request(message: Record<string, unknown>): Promise<Record<string, unknown>>;
  closed: Promise<{ code: number }>;
}

let config: Awaited<ReturnType<typeof createTestAppConfig>>;
const replicas: Replica[] = [];
const clients: Client[] = [];

async function replica(name: string): Promise<Replica> {
  const server = await createStandaloneServer({
    viteDevUrl: false,
    configPath: config.path,
    env: { APP_STORAGE_DIR: path.join(config.directory, name) },
  });
  let info: AddressInfo | undefined;
  const http = (await startNodeAppServer(server, {
    hostname: '127.0.0.1',
    port: 0,
    registerProcessSignals: false,
    onListen: (address) => {
      info = address;
    },
  })) as Server;
  const started = {
    server,
    http,
    wsUrl: `ws://127.0.0.1:${info!.port}${server.application.publicBasePath}/ws`,
  };
  replicas.push(started);
  return started;
}

async function connect(target: Replica, cookie?: string): Promise<Client> {
  // Node's WebSocket accepts request headers; a browser sends the cookie itself.
  const ws = new WebSocket(target.wsUrl, {
    headers: cookie ? { cookie } : {},
  } as unknown as string[]);
  const messages: Array<Record<string, unknown>> = [];
  const waiting = new Map<string, (message: Record<string, unknown>) => void>();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as Record<string, unknown>;
    messages.push(message);
    if (typeof message.id === 'string') waiting.get(message.id)?.(message);
  });
  const closed = new Promise<{ code: number }>((resolve) =>
    ws.addEventListener('close', (event) => resolve({ code: event.code })),
  );
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', () => reject(new Error('WebSocket failed.')));
  });
  let next = 0;
  const client: Client = {
    messages,
    ws,
    closed,
    request(message) {
      const id = `r${(next += 1)}`;
      return new Promise((resolve) => {
        waiting.set(id, resolve);
        ws.send(JSON.stringify({ ...message, id }));
      });
    },
  };
  clients.push(client);
  return client;
}

function eventsOf(client: Client): Array<{ topic: unknown; payload: unknown }> {
  return client.messages
    .filter((message) => message.type === 'event')
    .map(({ topic, payload }) => ({ topic, payload }));
}

async function until(check: () => void, timeout = 5_000): Promise<void> {
  const started = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - started > timeout) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
}

function signInTarget(target: Replica) {
  return {
    fetch: (request: Request) => target.server.fetch(request),
    publicBasePath: target.server.application.publicBasePath,
  };
}

/** Signs up on `home` and signs in on `on`: accounts are in the shared database, sessions in each process's cache. */
async function register(home: Replica, on: Replica, name: string) {
  const credentials = {
    email: `${name}@example.com`,
    password: 'realtime-redis-test-password',
  };
  const response = await home.server.fetch(
    new Request(
      `http://localhost${home.server.application.publicBasePath}/api/auth/sign-up/email`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
        },
        body: JSON.stringify({ ...credentials, name }),
      },
    ),
  );
  expect(response.status).toBe(200);
  return signIn(signInTarget(on), credentials);
}

beforeAll(async () => {
  config = await createTestAppConfig({
    config: {
      realtime: {
        namespace: testNamespace('websocket'),
        broker: { adapter: 'redis', connection: redisTarget },
      },
    },
  });
  await replica('a');
  await replica('b');
}, 120_000);

afterAll(async () => {
  for (const client of clients.splice(0)) client.ws.close();
  for (const { http, server } of replicas.splice(0).reverse()) {
    http.closeAllConnections();
    await new Promise((resolve) => http.close(resolve));
    await server.close();
  }
  await config?.dispose();
}, 60_000);

it('delivers events published on replica A to signed-in browsers on replica B, within their permissions', async () => {
  const [a, b] = replicas;
  const readers = new Map<string, Set<string>>();
  for (const { server } of [a, b]) {
    const realtime = server.application.container.resolve(realtimeServiceToken);
    realtime.defineTopic('test:inbox', { audience: 'user' });
    realtime.defineTopicFamily<{ docId: string }, { v: number }>(
      'test:docs:{docId}',
      {
        audience: 'public',
        authenticated: true,
        authorize: ({ principal, params }) =>
          !!principal && !!readers.get(params.docId)?.has(principal.userId),
      },
    );
  }
  const publisher =
    a.server.application.container.resolve(realtimeServiceToken);

  const alice = await register(a, b, 'alice');
  const bob = await register(a, b, 'bob');
  readers.set('doc-1', new Set([alice.user.id]));
  const aliceOnB = await connect(b, alice.cookie);
  const bobOnB = await connect(b, bob.cookie);
  const anonymousOnB = await connect(b);

  expect(
    await aliceOnB.request({ type: 'subscribe', topic: 'test:inbox' }),
  ).toMatchObject({ type: 'subscribed' });
  expect(
    await aliceOnB.request({ type: 'subscribe', topic: 'test:docs:doc-1' }),
  ).toMatchObject({ type: 'subscribed' });
  expect(
    await bobOnB.request({ type: 'subscribe', topic: 'test:inbox' }),
  ).toMatchObject({ type: 'subscribed' });
  expect(
    await bobOnB.request({ type: 'subscribe', topic: 'test:docs:doc-1' }),
  ).toMatchObject({ type: 'error' });
  expect(
    await anonymousOnB.request({ type: 'subscribe', topic: 'test:inbox' }),
  ).toMatchObject({ type: 'error' });

  await publisher.publish('test:inbox', { n: 1 }, { userId: alice.user.id });
  await publisher.publish('test:docs:doc-1', { v: 1 });
  await until(() =>
    expect(eventsOf(aliceOnB)).toEqual([
      { topic: 'test:inbox', payload: { n: 1 } },
      { topic: 'test:docs:doc-1', payload: { v: 1 } },
    ]),
  );
  await publisher.publish('test:inbox', { n: 2 }, { userId: bob.user.id });
  await until(() =>
    expect(eventsOf(bobOnB)).toEqual([
      { topic: 'test:inbox', payload: { n: 2 } },
    ]),
  );
  expect(eventsOf(aliceOnB)).toHaveLength(2);
  expect(eventsOf(anonymousOnB)).toEqual([]);

  // Revoking a user on A closes that user's socket on B.
  await publisher.disconnectUser(alice.user.id);
  await expect(aliceOnB.closed).resolves.toMatchObject({ code: 1001 });
  expect(bobOnB.ws.readyState).toBe(WebSocket.OPEN);
}, 60_000);
