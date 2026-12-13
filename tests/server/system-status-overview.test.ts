// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';

import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  apiDocsToken,
  findApiDocumentSchemaProblems,
  findUndeclaredApiRoutes,
} from '@nocobase/app-server/router';
import { createAppTest } from '@nocobase/app-testing/server';
import { Hono } from 'hono';
import { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  errorCounterToken,
  MemoryErrorCounter,
  RedisErrorCounter,
  serverErrorCountMiddleware,
} from '../../server/system-status/error-counter.js';
import { pointLevel } from '../../server/system-status/series.js';

const redisUp = await new Promise<boolean>((resolve) => {
  const socket = createConnection({ host: '127.0.0.1', port: 6479 });
  socket.once('connect', () => {
    socket.destroy();
    resolve(true);
  });
  socket.once('error', () => resolve(false));
});

const NOW = Date.UTC(2026, 11, 12, 8, 30, 0);

describe('failures by route', () => {
  it('counts per route and keeps the last sample, in memory', async () => {
    const counter = new MemoryErrorCounter();
    const detail = { method: 'GET', route: '/api/reports/:id', status: 500 };
    counter.hit(NOW, { ...detail, message: 'first' });
    counter.hit(NOW + 1000, { ...detail, message: 'second' });
    counter.hit(NOW + 2000, { ...detail, route: '/api/other', status: 503 });
    const routes = await counter.routes(NOW - 3_600_000, NOW + 3_600_000);
    expect(routes.map((r) => [r.route, r.count])).toEqual([
      ['/api/reports/:id', 2],
      ['/api/other', 1],
    ]);
    expect(routes[0]).toMatchObject({ sample: 'second', lastAt: NOW + 1000 });
    // Outside the asked stretch there is nothing.
    expect(
      await counter.routes(NOW + 10 * 3_600_000, NOW + 11 * 3_600_000),
    ).toEqual([]);
  });

  it('cuts a long sample', async () => {
    const counter = new MemoryErrorCounter();
    counter.hit(NOW, {
      method: 'GET',
      route: '/x',
      status: 500,
      message: 'x'.repeat(500),
    });
    const [route] = await counter.routes(NOW - 1000, NOW + 1000);
    expect(route!.sample!.length).toBeLessThanOrEqual(160);
  });

  it('the middleware names the route pattern, not the path with its id', async () => {
    const counter = new MemoryErrorCounter();
    const app = {
      container: {
        has: (token: unknown) => token === errorCounterToken,
        resolve: () => counter,
      },
    };
    const router = new Hono();
    serverErrorCountMiddleware.register(router as never, app as never);
    router.get('/api/things/:id', () => {
      throw new Error('boom');
    });
    await router.request('/api/things/42');
    await router.request('/api/things/43');
    const routes = await counter.routes(
      Date.now() - 60_000,
      Date.now() + 60_000,
    );
    expect(routes).toHaveLength(1);
    expect(routes[0]).toMatchObject({
      method: 'GET',
      route: '/api/things/:id',
      count: 2,
      sample: 'boom',
    });
  });

  it('a failing Redis loses the detail and never throws', () => {
    const broken = new RedisErrorCounter(
      {
        multi: () => {
          throw new Error('down');
        },
      } as never,
      'ns',
      vi.fn(),
    );
    expect(() =>
      broken.hit(NOW, { method: 'GET', route: '/x', status: 500 }),
    ).not.toThrow();
  });

  it.skipIf(!redisUp)(
    'two connections to a real Redis share one list of routes, and it expires',
    async () => {
      const prefix = `erp2-test-${randomUUID()}:system-status:errors`;
      const open = () =>
        new Redis({ host: '127.0.0.1', port: 6479, maxRetriesPerRequest: 1 });
      const [one, two] = [open(), open()];
      const a = new RedisErrorCounter(one, prefix);
      const b = new RedisErrorCounter(two, prefix);
      const detail = { method: 'POST', route: '/api/a', status: 500 };
      try {
        a.hit(NOW, { ...detail, message: 'from a' });
        b.hit(NOW + 500, { ...detail, message: 'from b' });
        b.hit(NOW + 900, { ...detail, route: '/api/b' });
        await vi.waitFor(async () => {
          const routes = await a.routes(NOW - 1000, NOW + 60_000);
          expect(routes.map((r) => [r.route, r.count])).toEqual([
            ['/api/a', 2],
            ['/api/b', 1],
          ]);
        });
        const [first] = await b.routes(NOW - 1000, NOW + 60_000);
        expect(first).toMatchObject({ sample: 'from b', lastAt: NOW + 500 });
        const keys = await one.keys(`${prefix}:routes:*`);
        for (const key of keys) {
          const ttl = await one.ttl(key);
          expect(ttl).toBeGreaterThan(0);
          expect(ttl).toBeLessThanOrEqual(25 * 3600);
        }
      } finally {
        const keys = await one.keys(`${prefix}:*`);
        if (keys.length) await one.del(...keys);
        await a.close();
        await b.close();
      }
    },
  );
});

describe('the strips of storage and the assistant', () => {
  it('an hour is good only when every probe passed', () => {
    expect(pointLevel('storageOk', 1)).toBe('ok');
    expect(pointLevel('storageOk', 0.8)).toBe('warn');
    expect(pointLevel('storageOk', 0)).toBe('down');
    expect(pointLevel('aiOk', 1)).toBe('ok');
    expect(pointLevel('aiOk', 0)).toBe('warn');
  });
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

test('overview and errors: 401 without a session, 403 without the jobs permission, 200 with it', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `ovw${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    send({
      name: 'Overview',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  expect(created.status).toBe(201);
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  const member = await signIn(testApp, {
    username,
    password: 'Member-test-123!',
  });
  for (const path of ['/systemStatus/overview', '/systemStatus/errors']) {
    expect((await testApp.request(path)).status).toBe(401);
    expect((await member.fetch(path)).status).toBe(403);
  }
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'overviewReader',
    grants: [
      {
        resource: { type: 'settings', id: 'jobs.backend' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'overviewReader',
    subject: { type: 'user', id: userId },
  });
  const overview = await member.fetch('/systemStatus/overview');
  expect(overview.status).toBe(200);
  const { data } = (await overview.json()) as {
    data: {
      alerts: { recipients: { name: string }[]; afterRuns: number };
      server: { uptimeSeconds: number; checkEveryMinutes: number };
    };
  };
  expect(data.alerts.afterRuns).toBe(2);
  expect(data.alerts.recipients.length).toBeGreaterThan(0);
  expect(data.server.checkEveryMinutes).toBe(10);

  const counter = app.container.resolve(errorCounterToken);
  counter.hit(Date.now(), { method: 'GET', route: '/api/probe', status: 500 });
  const errors = await member.fetch('/systemStatus/errors');
  expect(errors.status).toBe(200);
  const list = ((await errors.json()) as { data: { route: string }[] }).data;
  expect(list.map((r) => r.route)).toContain('/api/probe');

  expect(findUndeclaredApiRoutes(testApp.application)).toEqual([]);
  const document = await app.container.resolve(apiDocsToken).getDocument();
  expect(findApiDocumentSchemaProblems(document)).toEqual([]);
});
