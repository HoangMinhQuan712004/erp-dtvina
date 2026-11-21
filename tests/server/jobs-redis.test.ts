// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { jobsRedisInspectorToken } from '@erp2/app-plugin-jobs-redis/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { jobQueueName } from '@nocobase/jobs';
import { afterAll, expect, vi } from 'vitest';

import {
  connection,
  newNamespace,
  removeNamespaces,
} from '../../packages/app-plugin-jobs-redis/tests/helpers/redis.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The application's own background work on `jobs.default: redis` (docs/design/redis-plugins.md): the real app boots
 * with `@erp2/app-plugin-jobs-redis` registered in server/plugins.ts and every consumer unchanged. Needs the
 * development Redis (`erp2-redis`, REDIS_HOST/REDIS_PORT); the namespace is this file's own and only its keys are
 * deleted afterwards.
 */
vi.setConfig({ testTimeout: 120_000 });

const namespace = newNamespace('app');
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
    jobs: {
      default: 'redis',
      backends: { redis: { adapter: 'redis', connection, namespace } },
    },
  },
});

afterAll(async () => {
  await removeNamespaces([namespace]);
});

const until = (assertion: () => Promise<void> | void, timeout = 60_000) =>
  vi.waitFor(assertion, { timeout, interval: 250 });

test('the approval, assignment and audit sweeps fire on Redis', async ({
  app,
}) => {
  const inspector = app.container.resolve(jobsRedisInspectorToken);
  expect(inspector.listBackends()).toMatchObject({
    selected: true,
    backends: [{ name: 'redis', namespace }],
  });
  // An interval rule fires once when it is first written, so a fresh namespace sees one tick of each sweep.
  await until(async () => {
    const status = await inspector.getBackend('redis');
    for (const scope of [
      'erp2.approval',
      'erp2.assignment',
      'erp2.audit-outbox',
    ]) {
      const queue = status.queues.find((each) => each.name === scope);
      expect({ scope, kind: queue?.kind }).toEqual({ scope, kind: 'schedule' });
      expect({ scope, workers: (queue?.workers.length ?? 0) > 0 }).toEqual({
        scope,
        workers: true,
      });
      expect({ scope, schedules: (queue?.schedules?.length ?? 0) > 0 }).toEqual(
        { scope, schedules: true },
      );
      for (const schedule of queue?.schedules ?? [])
        expect({
          scope,
          jobName: schedule.jobName,
          outcome: schedule.lastRun?.outcome,
        }).toEqual({
          scope,
          jobName: schedule.jobName,
          outcome: 'completed',
        });
    }
  });
});

test('an Excel export runs as a Redis task and its file downloads', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const started = await admin.fetch('/audit/events/export', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({ columns: [{ field: 'action', title: 'Action' }] }),
  });
  expect(started.status).toBe(202);
  const id = ((await started.json()) as { data: { id: string } }).data.id;
  await until(async () => {
    const task = (await (await admin.fetch(`/excel/tasks/${id}`)).json()) as {
      data: { status: string };
    };
    expect(task.data.status).toBe('completed');
  });
  expect((await admin.fetch(`/excel/tasks/${id}/file`)).status).toBe(200);
  const status = await app.container
    .resolve(jobsRedisInspectorToken)
    .getBackend('redis');
  const excel = status.queues.find(
    (each) => each.name === jobQueueName({ scope: 'erp2.excel' }),
  );
  expect(excel).toMatchObject({ kind: 'jobs', scope: 'erp2.excel' });
  expect(excel!.counts.completed).toBeGreaterThanOrEqual(1);
  expect(excel!.counts.failed).toBe(0);
});

test('an Inbox notification is delivered through the notification plugin on Redis', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `jobsredis${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch('/users', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      name: 'Redis',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  });
  expect(created.status).toBe(201);
  const user = ((await created.json()) as { data: { id: string } }).data;
  const notifications = app.container.resolve(notificationServiceToken);
  const idempotencyKey = `jobs-redis-test:${randomUUID()}`;
  await notifications.send({
    idempotencyKey,
    messages: {
      inbox: {
        to: String(user.id),
        title: 'Redis jobs check',
        body: 'Delivered on Redis.',
      },
    },
  });
  await until(async () => {
    const snapshot = await notifications.getByIdempotencyKey(idempotencyKey);
    expect(snapshot?.deliveries.map((delivery) => delivery.status)).toEqual([
      'accepted',
    ]);
  });
  const status = await app.container
    .resolve(jobsRedisInspectorToken)
    .getBackend('redis');
  const queue = status.queues.find(
    (each) =>
      each.name ===
      jobQueueName({ scope: '@nocobase/app-plugin-notification' }),
  );
  expect(queue?.counts.completed).toBeGreaterThanOrEqual(1);
});
