// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * The Nhật ký tab and the Trạng thái tab's server side (docs/design/luong-duyet-dag.md, 5.10; .agents/rules/approval.md,
 * "Nhật ký và Trạng thái"): `GET /process/types/:type/log` (three sources by one cursor), the changes of a version, the
 * immutable version read, and the parameters' save with a key and a 409 that carries the version in force. The fake
 * type A declares a parameter (`overrunB`, percent), which no real type does yet (Đ4-2): it is the declared parameter
 * these tests save.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const key = () => `${Date.now()}.${randomUUID()}`;
const send = (body: unknown, method = 'POST', withKey = true) => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    ...(withKey ? { 'Idempotency-Key': key() } : {}),
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';

interface Reply {
  status: number;
  headers: Headers;
  body: {
    data?: any;
    meta?: { nextCursor: string | null };
    error?: { reason: string; metadata?: Record<string, any> };
  };
}
async function api(
  session: Session,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  withKey = true,
): Promise<Reply> {
  const response = await session.fetch(
    path,
    method === 'GET' ? undefined : send(body, method, withKey),
  );
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : {},
  };
}

interface World {
  admin: Session;
  /** Process settings: read only. */
  reader: Session;
  stranger: Session;
  readerId: string;
}
let built: Promise<World> | undefined;
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
): Promise<World> {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'logreader',
      grants: [
        {
          resource: { type: 'settings', id: 'process' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    const make = async (name: string) => {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      const id = ((await response.json()) as { data: { id: string } }).data.id;
      return { id, username };
    };
    const reader = await make('logreader');
    await authz.permissionSets.assign({
      permissionSet: 'logreader',
      subject: { type: 'user', id: reader.id },
    });
    const stranger = await make('logstranger');
    return {
      admin,
      reader: await signIn(testApp, {
        username: reader.username,
        password: PASSWORD,
      }),
      stranger: await signIn(testApp, {
        username: stranger.username,
        password: PASSWORD,
      }),
      readerId: reader.id,
    };
  })();
  return built;
}

type Node = Record<string, unknown>;
const stepNode = (
  id: string,
  next: string,
  who: string,
  extra: Node = {},
): Node => ({
  id,
  kind: 'step',
  next,
  title: `Bước ${id}`,
  who: [{ kind: 'user', userIds: [who] }],
  ...extra,
});
const graphOf = (first: string, ...nodes: Node[]) => ({
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: first },
    ...nodes,
    { id: 'end', kind: 'end' },
  ],
});

async function saveFlow(admin: Session, definition: unknown): Promise<number> {
  const now = await api(admin, '/approvals/types/A/flow');
  const reply = await api(
    admin,
    '/approvals/types/A/flow',
    { definition, expectedVersion: now.body.data.version },
    'PUT',
  );
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
  return reply.body.data.version;
}

async function lines(session: Session, query = ''): Promise<Reply> {
  return api(session, `/process/types/A/log${query ? `?${query}` : ''}`);
}

test('the log: login and the read grant, a wrong filter, a wrong cursor, an unknown type', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, reader, stranger } = await world(app, testApp, database);
  expect((await testApp.request('/process/types/A/log')).status).toBe(401);
  expect((await lines(stranger)).status).toBe(403);
  expect((await lines(reader)).status).toBe(200);
  expect((await lines(admin, 'kinds=flow,nonsense')).status).toBe(400);
  expect((await lines(admin, 'kinds=')).status).toBe(400);
  expect((await lines(admin, 'limit=0')).status).toBe(400);
  const bad = await lines(admin, 'cursor=not-a-cursor');
  expect(bad.status).toBe(400);
  expect(bad.body.error?.reason).toBe('INVALID_CURSOR');
  expect((await api(admin, '/process/types/Nope/log')).status).toBe(404);
  // The versions and the changes follow the same login and grant.
  expect(
    (await testApp.request('/approvals/types/A/flowVersions/1/changes')).status,
  ).toBe(401);
  expect(
    (await api(stranger, '/approvals/types/A/flowVersions/1/changes')).status,
  ).toBe(403);
});

test('the log merges versions, Cần duyệt and parameters, and one cursor pages across the three at the same instant', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, reader } = await world(app, testApp, database);
  // Two versions of the flow, Cần duyệt off then on, two saves of the parameters.
  const v1 = await saveFlow(admin, graphOf('a', stepNode('a', 'end', 'u-a')));
  const v2 = await saveFlow(
    admin,
    graphOf(
      'a',
      stepNode('a', 'b', 'u-a'),
      stepNode('b', 'end', 'u-b', { returnTo: 'previous' }),
    ),
  );
  expect(v2).toBe(v1 + 1);
  for (const active of [false, true]) {
    const now = await api(admin, '/approvals/types/A/flow');
    const set = await api(
      admin,
      '/approvals/types/A/flow',
      { active, expectedVersion: now.body.data.version },
      'PUT',
    );
    expect(set.status).toBe(200);
  }
  for (const value of [5, 10]) {
    const now = await api(admin, '/process/types/A');
    const saved = await api(
      admin,
      '/process/types/A/parameters',
      {
        values: { overrunB: value },
        expectedVersion: now.body.data.parameterVersion?.version ?? 0,
      },
      'PUT',
    );
    expect({ status: saved.status, error: saved.body.error }).toMatchObject({
      status: 200,
    });
  }

  const all = await lines(admin, 'limit=100');
  expect(all.status).toBe(200);
  const kinds = new Set(
    all.body.data.map((line: { kind: string }) => line.kind),
  );
  expect([...kinds].sort()).toEqual([
    'flowActive',
    'flowVersion',
    'parameters',
  ]);
  // Newest first.
  const times = all.body.data.map((line: { at: string }) => line.at);
  expect([...times].sort().reverse()).toEqual(times);

  const second = all.body.data.find(
    (line: { kind: string; version: number }) =>
      line.kind === 'flowVersion' && line.version === v2,
  );
  expect(second).toMatchObject({
    schema: 2,
    current: true,
    steps: 2,
    more: 0,
    changes: [
      expect.objectContaining({
        op: 'add',
        what: 'step',
        node: 'b',
        title: 'Bước b',
        after: 'Bước a',
      }),
    ],
  });
  const me = second.actor.id as string;
  expect(me).toEqual(expect.any(String));
  expect(
    all.body.data.find(
      (line: { kind: string; version: number }) =>
        line.kind === 'flowVersion' && line.version === v1,
    ),
  ).toMatchObject({ current: false, first: true, changes: [] });
  const active = all.body.data.filter(
    (line: { kind: string }) => line.kind === 'flowActive',
  );
  expect(active.map((line: { active: boolean }) => line.active)).toEqual([
    true,
    false,
  ]);
  expect(active[0].eventId).toEqual(expect.any(String));
  const parameters = all.body.data.filter(
    (line: { kind: string }) => line.kind === 'parameters',
  );
  expect(
    parameters.map((line: { parameters: unknown }) => line.parameters),
  ).toEqual([
    [{ name: 'overrunB', from: 5, to: 10 }],
    [{ name: 'overrunB', from: 0, to: 5 }],
  ]);
  expect(parameters[0].eventId).toEqual(expect.any(String));

  // The same instant on every source: the cursor decides by the id alone and no line is lost or doubled.
  const at = new Date('2026-12-01T10:00:00.000Z');
  await connection.query
    .updateTable('approvalFlowVersions')
    .set({ savedAt: at })
    .where('version', '>=', 1)
    .execute();
  await connection.query
    .updateTable('processParameterVersions')
    .set({ savedAt: at })
    .where('type', '=', 'A')
    .execute();
  await connection.query
    .updateTable('auditEvents')
    .set({ occurredAt: at })
    .where('objectType', 'in', ['approval.flow', 'process.parameters'])
    .execute();
  const whole = await lines(admin, 'limit=100');
  const ids = whole.body.data.map((line: { id: string }) => line.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(6);
  for (const size of [1, 2, 3]) {
    const seen: string[] = [];
    let cursor = '';
    for (let guard = 0; guard < 40; guard += 1) {
      const page = await lines(
        admin,
        `limit=${size}${cursor ? `&cursor=${cursor}` : ''}`,
      );
      expect(page.status).toBe(200);
      seen.push(...page.body.data.map((line: { id: string }) => line.id));
      if (!page.body.meta?.nextCursor) break;
      cursor = page.body.meta.nextCursor;
    }
    expect(seen).toEqual(ids);
  }

  // Filters: the kinds, the person, the time.
  const onlyParameters = await lines(admin, 'kinds=parameters');
  expect(
    onlyParameters.body.data.map((line: { kind: string }) => line.kind),
  ).toEqual(['parameters', 'parameters']);
  expect(
    (await lines(admin, `kinds=flow&actorId=${me}`)).body.data.length,
  ).toBe(2);
  expect((await lines(admin, 'actorId=nobody')).body.data).toEqual([]);
  expect(
    (await lines(admin, 'from=2026-12-02T00:00:00.000Z')).body.data,
  ).toEqual([]);
  expect((await lines(admin, 'to=2026-11-30T00:00:00.000Z')).body.data).toEqual(
    [],
  );
  // A reader with the read grant sees the same lines; the lines name only this type.
  expect(
    (await lines(reader, 'limit=100')).body.data.map(
      (line: { id: string }) => line.id,
    ),
  ).toEqual(ids);
});

test('the changes of a version, and a version read twice is immutable', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, reader } = await world(app, testApp, database);
  const flow = await api(admin, '/approvals/types/A/flow');
  const version = flow.body.data.version as number;
  const flowId = flow.body.data.flowId as string;
  const changes = await api(
    admin,
    `/approvals/types/A/flowVersions/${version}/changes`,
  );
  expect(changes.status).toBe(200);
  expect(changes.body.data).toMatchObject({
    version,
    against: version - 1,
    comparable: true,
  });
  const first = await api(
    admin,
    `/approvals/types/A/flowVersions/${version}/changes?against=${version - 1}`,
  );
  expect(first.body.data.changes).toEqual(changes.body.data.changes);
  expect(
    (await api(reader, `/approvals/types/A/flowVersions/${version}/changes`))
      .status,
  ).toBe(200);
  expect(
    (await api(admin, '/approvals/types/A/flowVersions/999/changes')).status,
  ).toBe(404);
  expect(
    (await api(admin, '/approvals/types/A/flowVersions/0/changes')).status,
  ).toBe(400);

  const read = await api(
    admin,
    `/approvals/flows/${flowId}/versions/${version - 1}`,
  );
  expect(read.status).toBe(200);
  expect(read.headers.get('cache-control')).toBe(
    'private, max-age=31536000, immutable',
  );
  expect(read.body.data).toMatchObject({
    version: version - 1,
    savedByName: expect.any(String),
    usedFrom: expect.any(String),
    usedTo: expect.any(String),
  });
  const latest = await api(
    admin,
    `/approvals/flows/${flowId}/versions/${version}`,
  );
  expect(latest.body.data.usedTo).toBeNull();
  expect(new Date(read.body.data.usedTo).getTime()).toBeGreaterThanOrEqual(
    new Date(read.body.data.usedFrom).getTime(),
  );
});

test('the process of a type has no figure of documents, binds each parameter and lists the follow-up steps as a list', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const detail = await api(admin, '/process/types/A');
  expect(detail.status).toBe(200);
  expect(detail.body.data.stats).toBeUndefined();
  expect(detail.body.data.statusCounts).toBeUndefined();
  expect(detail.body.data.parameters).toEqual([
    expect.objectContaining({ name: 'overrunB', binding: { state: 'active' } }),
  ]);
  for (const item of detail.body.data.followUps)
    expect(item).toMatchObject({
      on: expect.any(Array),
      retry: { attempts: expect.any(Number) },
    });
});

test('saving parameters needs a key, answers a retry again, and a stale save carries the version in force', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, reader } = await world(app, testApp, database);
  const now = await api(admin, '/process/types/A');
  const expectedVersion = now.body.data.parameterVersion?.version ?? 0;
  const body = { values: { overrunB: 7 }, expectedVersion };
  // No key: refused before anything is written.
  const unkeyed = await api(
    admin,
    '/process/types/A/parameters',
    body,
    'PUT',
    false,
  );
  expect(unkeyed.status).toBe(400);
  expect(unkeyed.body.error?.reason).toBe('OPERATION_KEY_REQUIRED');
  // The reader may not save at all.
  expect(
    (await api(reader, '/process/types/A/parameters', body, 'PUT')).status,
  ).toBe(403);

  const sameKey = key();
  const options = {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': sameKey,
    },
    body: JSON.stringify(body),
  };
  const first = await admin.fetch('/process/types/A/parameters', options);
  expect(first.status).toBe(200);
  const firstBody = (await first.json()) as { data: { version: number } };
  const again = await admin.fetch('/process/types/A/parameters', options);
  expect(again.status).toBe(200);
  expect(again.headers.get('idempotency-replayed')).toBe('true');
  expect(
    ((await again.json()) as { data: { version: number } }).data.version,
  ).toBe(firstBody.data.version);

  // Another key, the old version: 409 with what is in force.
  const stale = await api(
    admin,
    '/process/types/A/parameters',
    { values: { overrunB: 8 }, expectedVersion },
    'PUT',
  );
  expect(stale.status).toBe(409);
  expect(stale.body.error?.reason).toBe('CONFLICT');
  expect(stale.body.error?.metadata).toMatchObject({
    version: firstBody.data.version,
    savedByName: expect.any(String),
    savedAt: expect.any(String),
    values: { overrunB: 7 },
  });
});
