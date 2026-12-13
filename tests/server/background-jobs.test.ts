// @vitest-environment node
// Staged for tests/server/background-jobs.test.ts; imports are written for that location.
import { randomUUID } from 'node:crypto';

import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import {
  apiDocsToken,
  findApiDocumentSchemaProblems,
  findUndeclaredApiRoutes,
} from '@nocobase/app-server/router';
import { createAppTest } from '@nocobase/app-testing/server';
import { Job, jobQueueName } from '@nocobase/jobs';
import { afterAll, expect, vi } from 'vitest';

import {
  connection,
  newNamespace,
  removeNamespaces,
} from '../../packages/app-plugin-jobs-redis/tests/helpers/redis.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { requestTelemetryStore } from '../../server/telemetry/request-store.js';

/**
 * System settings › Việc nền (docs/design/redis-plugins.md): `/api/backgroundJobs` on a real Redis, with its own
 * namespace whose keys alone are deleted afterwards.
 */
vi.setConfig({ testTimeout: 120_000 });

const namespace = newNamespace('routes');
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    jobs: {
      default: 'redis',
      backends: { redis: { adapter: 'redis', connection, namespace } },
    },
  },
});
afterAll(async () => {
  await removeNamespaces([namespace]);
});

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const until = (assertion: () => Promise<void> | void) =>
  vi.waitFor(assertion, { timeout: 30_000, interval: 250 });

const SCOPE = 'erp2.background-jobs-test';
const QUEUE = jobQueueName({ scope: SCOPE });
const PATHS = [
  ['GET', '/backgroundJobs'],
  ['GET', '/backgroundJobs/backends/redis'],
  [
    'GET',
    `/backgroundJobs/backends/redis/failedJobs?queue=${encodeURIComponent(QUEUE)}`,
  ],
  ['POST', '/backgroundJobs/backends/redis/failedJobs/1/retry'],
  ['POST', '/backgroundJobs/backends/redis/failedJobs/1/discard'],
] as const;

test('401 without a session, 403 without the settings item, read without retry, then retry is audited', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `jobs${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    send({
      name: 'Jobs',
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

  for (const [method, path] of PATHS) {
    const init = method === 'GET' ? {} : send({ queue: QUEUE });
    expect({
      path,
      status: (await testApp.request(path, init)).status,
    }).toEqual({ path, status: 401 });
    expect({ path, status: (await member.fetch(path, init)).status }).toEqual({
      path,
      status: 403,
    });
  }

  // One job that fails once, then succeeds when retried.
  let failing = true;
  class Flaky extends Job<{ label: string }> {
    static readonly jobName: string = 'flaky';
    async execute(): Promise<void> {
      if (failing) throw new Error('planned failure');
    }
  }
  const executor = app.container
    .resolve(jobExecutorServiceToken)
    .getJobExecutor(SCOPE);
  // A job that always fails, to be skipped for good ("Bỏ qua").
  class Broken extends Job<{ label: string }> {
    static readonly jobName: string = 'broken';
    async execute(): Promise<void> {
      throw new Error('always fails');
    }
  }
  executor.registerJob(Flaky);
  executor.registerJob(Broken);
  await executor.setup();
  const { jobId } = await executor.addJob(new Flaky({ label: 'x' }));

  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'jobsReader',
    grants: [
      {
        resource: { type: 'settings', id: 'jobs.backend' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'jobsReader',
    subject: { type: 'user', id: userId },
  });

  const overview = await member.fetch('/backgroundJobs');
  expect(overview.status).toBe(200);
  const overviewText = await overview.text();
  expect(JSON.parse(overviewText)).toMatchObject({
    data: {
      defaultName: 'redis',
      defaultAdapter: 'redis',
      inspectable: true,
      backends: [{ name: 'redis', namespace }],
    },
  });
  expect(overviewText).not.toContain('password');

  await until(async () => {
    const page = (await (await member.fetch(PATHS[2][1])).json()) as {
      data: { id: string; failedReason: string }[];
      meta: { total: number };
    };
    expect(page.meta.total).toBe(1);
    expect(page.data[0]).toMatchObject({
      id: jobId,
      failedReason: 'planned failure',
    });
    expect(page.data[0]).not.toHaveProperty('payload');
  });
  const status = (await (
    await member.fetch('/backgroundJobs/backends/redis')
  ).json()) as {
    data: {
      queues: { name: string; counts: { failed: number } }[];
      doneByHour: { at: number; count: number }[];
    };
  };
  // The hourly counter of finished jobs: 24 hours, oldest first, the current hour last, whole numbers.
  expect(status.data.doneByHour).toHaveLength(24);
  const hours = status.data.doneByHour.map((hour) => hour.at);
  expect(hours).toEqual([...hours].sort((a, b) => a - b));
  expect(hours[23]! - hours[22]!).toBe(3_600_000);
  expect(
    status.data.doneByHour.every((hour) => Number.isInteger(hour.count)),
  ).toBe(true);
  expect(
    status.data.queues.find((queue) => queue.name === QUEUE)?.counts.failed,
  ).toBe(1);

  const retryPath = `/backgroundJobs/backends/redis/failedJobs/${jobId}/retry`;
  expect((await member.fetch(retryPath, send({ queue: QUEUE }))).status).toBe(
    403,
  );
  failing = false;
  expect((await admin.fetch(retryPath, send({ queue: QUEUE }))).status).toBe(
    204,
  );
  await until(async () => {
    const page = (await (await admin.fetch(PATHS[2][1])).json()) as {
      meta: { total: number };
    };
    expect(page.meta.total).toBe(0);
  });
  // No longer failed: a state that forbids the retry.
  const again = await admin.fetch(retryPath, send({ queue: QUEUE }));
  expect(again.status).toBe(400);
  expect(await again.json()).toMatchObject({
    error: { reason: 'JOB_NOT_FAILED' },
  });
  expect((await admin.fetch('/backgroundJobs/backends/nope')).status).toBe(404);
  expect(
    (
      await admin.fetch(
        '/backgroundJobs/backends/redis/failedJobs?queue=jobs%2Funknown',
      )
    ).status,
  ).toBe(404);

  // "Bỏ qua": the failed job is removed for good. 401 and 403 are in PATHS above; here 403 for a reader, 204, 400 after.
  const broken = (await executor.addJob(new Broken({ label: 'y' }))).jobId;
  await until(async () => {
    const page = (await (await admin.fetch(PATHS[2][1])).json()) as {
      data: { id: string }[];
    };
    expect(page.data.map((job) => job.id)).toContain(broken);
  });
  const discardPath = `/backgroundJobs/backends/redis/failedJobs/${broken}/discard`;
  expect((await member.fetch(discardPath, send({ queue: QUEUE }))).status).toBe(
    403,
  );
  expect((await admin.fetch(discardPath, send({ queue: QUEUE }))).status).toBe(
    204,
  );
  const page = (await (await admin.fetch(PATHS[2][1])).json()) as {
    meta: { total: number };
  };
  expect(page.meta.total).toBe(0);
  const gone = await admin.fetch(discardPath, send({ queue: QUEUE }));
  // Removed for good: there is no such job any more.
  expect(gone.status).toBe(404);
  const discarded = await admin.fetch('/audit/events?actions=jobs.discard');
  expect(await discarded.text()).toContain(broken);

  // Who asked: a job queued while a request of that person runs carries the person; one queued outside a request carries nobody.
  const asked = (
    await requestTelemetryStore.run({ caller: () => ({ userId }) }, () =>
      executor.addJob(new Broken({ label: 'asked' })),
    )
  ).jobId;
  const unasked = (await executor.addJob(new Broken({ label: 'unasked' })))
    .jobId;
  await until(async () => {
    const page = (await (await admin.fetch(PATHS[2][1])).json()) as {
      data: {
        id: string;
        requestedBy?: string;
        requestedByName: string | null;
      }[];
    };
    const byId = new Map(page.data.map((job) => [job.id, job]));
    expect(byId.get(asked)).toMatchObject({
      requestedBy: userId,
      requestedByName: 'Jobs',
    });
    expect(byId.get(unasked)).toMatchObject({ requestedByName: null });
    expect(byId.get(unasked)).not.toHaveProperty('requestedBy');
  });

  const audit = await admin.fetch('/audit/events?actions=jobs.retry');
  expect(audit.status).toBe(200);
  const auditText = await audit.text();
  expect(auditText).toContain(jobId);
  // The trail names the queue by its scope, not by the encoded BullMQ queue name.
  expect(auditText).toContain(`"objectLabel":"${SCOPE}"`);
});

test('declares its routes in the API document', async ({ testApp }) => {
  expect(findUndeclaredApiRoutes(testApp.application)).toEqual([]);
  const document = await testApp.application.container
    .resolve(apiDocsToken)
    .getDocument();
  expect(findApiDocumentSchemaProblems(document)).toEqual([]);
  expect(
    document.paths?.[
      '/api/backgroundJobs/backends/{backend}/failedJobs/{jobId}/retry'
    ]?.post?.operationId,
  ).toBe('backgroundJobsRetryFailedJob');
});
