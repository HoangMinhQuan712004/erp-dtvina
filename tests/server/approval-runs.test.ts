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
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * Lượt chạy of every type (`GET /process/runs`, `/process/runs/counts`, `/process/runs/:id`), the Kẹt rule
 * (docs/design/luong-duyet-dag.md 6.6) and "Thay hẳn một người" (`POST /approvals/admin/replaceApprover`, 8): who may
 * call them, a parallel run with two waiting steps, the two ways a run is stuck, and what a replacement changes.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';
interface Reply {
  status: number;
  body: {
    data?: unknown;
    error?: {
      reason: string;
      metadata?: Record<string, unknown>;
      fieldViolations?: { field: string }[];
    };
  };
}
async function api(
  session: Session,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<Reply> {
  const response = await session.fetch(
    path,
    method === 'GET' ? undefined : send(body, method),
  );
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as Reply['body'],
  };
}

const PEOPLE = ['maker', 'p1', 'p2', 'p3', 'p4', 'p5'] as const;
type Person = (typeof PEOPLE)[number];
interface World {
  admin: Session;
  as: Record<Person, Session>;
  ids: Record<Person, string>;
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
    const ids = {} as Record<Person, string>;
    const usernames = {} as Record<Person, string>;
    for (const name of PEOPLE) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name: `Người ${name}`,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      usernames[name] = username;
    }
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'maker',
      grants: [
        {
          resource: { type: 'composite', id: 'doc.A' },
          actions: [
            ['view', 'erp.personal'],
            ['create', null],
            ['update', 'erp.personal'],
            ['submit', 'erp.personal'],
            ['cancel', 'erp.personal'],
            ['group.N1.edit', 'erp.all'],
          ].map(([action, scope]) => ({
            action,
            policy: {
              type: 'composite',
              scopes: scope ? { records: scope } : {},
            },
          })),
        },
      ] as never,
    });
    for (const name of PEOPLE)
      await authz.permissionSets.assign({
        permissionSet: 'maker',
        subject: { type: 'user', id: ids[name] },
      });
    const as = {} as Record<Person, Session>;
    for (const name of PEOPLE)
      as[name] = await signIn(testApp, {
        username: usernames[name],
        password: PASSWORD,
      });
    return { admin, as, ids };
  })();
  return built;
}

// ---------------------------------------------------------------------------------------------------------------------
// Diagrams
// ---------------------------------------------------------------------------------------------------------------------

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

/** Saves the diagram as the flow of A, on top of whatever version is there. */
async function save(admin: Session, definition: unknown): Promise<number> {
  const now = await api(admin, '/approvals/types/A/flow');
  expect(now.status).toBe(200);
  const reply = await api(
    admin,
    '/approvals/types/A/flow',
    {
      definition,
      expectedVersion: (now.body.data as { version: number }).version,
    },
    'PUT',
  );
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
  return (reply.body.data as { version: number }).version;
}

async function submitted(
  session: Session,
  tag: string,
  values: Record<string, unknown> = {},
): Promise<string> {
  const made = await api(session, '/documents/A/records', {
    values: { title: tag, ...values },
  });
  expect(made.status).toBe(201);
  const id = (made.body.data as { id: string }).id;
  const reply = await api(
    session,
    `/documents/A/records/${id}/transitions/submit`,
    {},
  );
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
  return id;
}
interface InboxItem {
  taskId: string;
  recordId: string;
}
async function pending(session: Session, recordId: string) {
  const reply = await api(session, '/approvals/tasks?view=pending&limit=100');
  expect(reply.status).toBe(200);
  return (reply.body.data as { items: InboxItem[] }).items.filter(
    (item) => item.recordId === recordId,
  );
}
async function taskOf(session: Session, recordId: string): Promise<string> {
  const items = await pending(session, recordId);
  expect(items).toHaveLength(1);
  return items[0]!.taskId;
}
const act = (
  session: Session,
  taskId: string,
  action: string,
  body: Record<string, unknown> = {},
) => api(session, `/approvals/tasks/${taskId}/${action}`, body);
async function approves(session: Session, recordId: string): Promise<void> {
  const reply = await act(session, await taskOf(session, recordId), 'approve');
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
}
async function statusOf(
  connection: DatabaseConnection,
  id: string,
): Promise<string> {
  const row = await connection.query
    .selectFrom('testDocA')
    .select(['status'])
    .where('id', '=', id)
    .executeTakeFirst<{ status: string }>();
  return String(row?.status);
}

// ---------------------------------------------------------------------------------------------------------------------
// Lượt chạy
// ---------------------------------------------------------------------------------------------------------------------

interface RunRow {
  id: string;
  type: string;
  recordId: string;
  status: string;
  active: { index: number; title: string; people: { id: string }[] }[];
  stuck: { code: string; level: number } | null;
}
async function runOf(
  session: Session,
  recordId: string,
  view = 'all',
): Promise<RunRow | undefined> {
  const reply = await api(
    session,
    `/process/runs?view=${view}&type=A&limit=100`,
  );
  expect(reply.status).toBe(200);
  return (reply.body.data as { items: RunRow[] }).items.find(
    (row) => row.recordId === recordId,
  );
}

/** Trưởng phòng (p1), then Song song: Kế toán trưởng (p2) beside Giám đốc tài chính (p3), then the end. */
const parallelDiagram = (ids: Record<Person, string>) =>
  graphOf(
    's0',
    stepNode('s0', 'p', ids.p1),
    {
      id: 'p',
      kind: 'parallel',
      join: 'pj',
      whenAllEmpty: 'error',
      branches: [
        { key: 'a', active: true, next: 'sa' },
        { key: 'b', active: true, next: 'sb' },
      ],
    },
    stepNode('sa', 'pj', ids.p2),
    stepNode('sb', 'pj', ids.p3),
    { id: 'pj', kind: 'join', of: 'p', next: 'end' },
  );

test('the runs of every type: signed in, signed out and without the right to read the process', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  await save(w.admin, graphOf('s1', stepNode('s1', 'end', w.ids.p1)));
  const id = await submitted(w.as.maker, 'runs-access');
  const row = await runOf(w.admin, id, 'waiting');
  expect(row).toMatchObject({ type: 'A', status: 'running', stuck: null });
  const paths = [
    '/process/runs',
    '/process/runs/counts',
    `/process/runs/${row!.id}`,
  ];
  for (const path of paths) {
    // Signed out: the session is missing.
    expect((await testApp.request(path)).status).toBe(401);
    // Signed in but without the right: refused.
    expect((await api(w.as.p1, path)).status).toBe(403);
    expect((await api(w.admin, path)).status).toBe(200);
  }
  const missing = await api(w.admin, `/process/runs/${randomUUID()}`);
  expect(missing.status).toBe(404);
  expect(missing.body.error?.reason).toBe('RUN_NOT_FOUND');
  // A filter the route does not know is refused, never ignored.
  expect((await api(w.admin, '/process/runs?view=bogus')).status).toBe(400);
});

test('a run beside a parallel fork shows exactly two waiting steps, in the list, the counts and the run', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  await save(w.admin, parallelDiagram(w.ids));
  const id = await submitted(w.as.maker, 'runs-parallel');
  await approves(w.as.p1, id);
  const row = await runOf(w.admin, id, 'waiting');
  expect(row!.active).toHaveLength(2);
  expect(row!.active.map((step) => step.title).sort()).toEqual([
    'Bước sa',
    'Bước sb',
  ]);
  expect(
    row!.active.flatMap((step) => step.people.map((p) => p.id)).sort(),
  ).toEqual([w.ids.p2, w.ids.p3].sort());
  const detail = await api(w.admin, `/process/runs/${row!.id}`);
  const levels = (
    detail.body.data as { levels: { node: string; status: string }[] }
  ).levels;
  expect(levels.filter((level) => level.status === 'active')).toHaveLength(2);
  const counts = await api(w.admin, '/process/runs/counts');
  expect(
    (counts.body.data as { waiting: number }).waiting,
  ).toBeGreaterThanOrEqual(1);
});

test('stuck, case 1: a step is overdue and does nothing when overdue', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const connection = database.connection();
  await save(
    w.admin,
    graphOf(
      's1',
      stepNode('s1', 'end', w.ids.p1, {
        dueAfterHours: 1,
        remindAfterHours: null,
        onOverdue: 'none',
      }),
    ),
  );
  const id = await submitted(w.as.maker, 'runs-overdue');
  expect(await runOf(w.admin, id, 'stuck')).toBeUndefined();
  // What the sweep leaves behind when the step has no action for it: the deadline is past and the task is marked handled.
  await connection.query
    .updateTable('approvalTasks')
    .set({
      dueAt: new Date(Date.now() - 3_600_000),
      overdueHandledAt: new Date(),
    })
    .where('recordId', '=', id)
    .where('status', '=', 'pending')
    .execute();
  const row = await runOf(w.admin, id, 'stuck');
  expect(row?.stuck).toMatchObject({ code: 'overdue', level: 0 });
  const counts = await api(w.admin, '/process/runs/counts');
  expect((counts.body.data as { stuck: number }).stuck).toBeGreaterThanOrEqual(
    1,
  );
  // Not stuck, so not in the waiting list's stuck badge but still waiting.
  expect(await runOf(w.admin, id, 'waiting')).toMatchObject({
    status: 'running',
  });
});

test('stuck, case 2: everyone who could take the step has a locked account', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const connection = database.connection();
  await save(w.admin, graphOf('s1', stepNode('s1', 'end', w.ids.p5)));
  const id = await submitted(w.as.maker, 'runs-locked');
  expect(await runOf(w.admin, id, 'stuck')).toBeUndefined();
  await connection.query
    .updateTable('user')
    .set({ disabledAt: new Date() })
    .where('id', '=', w.ids.p5)
    .execute();
  const row = await runOf(w.admin, id, 'stuck');
  expect(row?.stuck).toMatchObject({ code: 'locked', level: 0 });
  const detail = await api(w.admin, `/process/runs/${row!.id}`);
  expect(detail.body.data).toMatchObject({
    run: { stuck: { code: 'locked' } },
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Thay hẳn một người
// ---------------------------------------------------------------------------------------------------------------------

test('replace one person: the flows, the waiting tasks and the trail', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const connection = database.connection();
  await save(w.admin, graphOf('s1', stepNode('s1', 'end', w.ids.p4)));
  const before = await api(w.admin, '/approvals/types/A/flow');
  const version = (before.body.data as { version: number }).version;
  const id = await submitted(w.as.maker, 'replace-me');
  expect(await pending(w.as.p4, id)).toHaveLength(1);

  const body = { fromUserId: w.ids.p4, toUserId: w.ids.p2, moveOpen: true };
  // The preview and the change both need the rights on flows and on delegations.
  const previewPath = `/approvals/admin/replaceApprover/preview?fromUserId=${w.ids.p4}`;
  expect((await testApp.request(previewPath)).status).toBe(401);
  expect((await api(w.as.p1, previewPath)).status).toBe(403);
  expect(
    (await api(w.as.p1, '/approvals/admin/replaceApprover', body)).status,
  ).toBe(403);
  const preview = await api(w.admin, previewPath);
  expect(preview.status).toBe(200);
  expect(preview.body.data).toMatchObject({
    steps: [expect.objectContaining({ type: 'A' })],
    tasks: 1,
  });

  // Two different people, and the new one must be active.
  const same = await api(w.admin, '/approvals/admin/replaceApprover', {
    ...body,
    toUserId: w.ids.p4,
  });
  expect(same.status).toBe(400);

  const done = await api(w.admin, '/approvals/admin/replaceApprover', body);
  expect({ status: done.status, error: done.body.error }).toMatchObject({
    status: 200,
  });
  expect(done.body.data).toMatchObject({ steps: 1, moved: 1 });
  // The saved flow is a new version that names the new person.
  const after = await api(w.admin, '/approvals/types/A/flow');
  expect((after.body.data as { version: number }).version).toBe(version + 1);
  expect(
    JSON.stringify((after.body.data as { graph: unknown }).graph),
  ).toContain(w.ids.p2);
  expect(
    JSON.stringify((after.body.data as { graph: unknown }).graph),
  ).not.toContain(w.ids.p4);
  // The waiting task moved to the new person and left the old one.
  expect(await pending(w.as.p4, id)).toHaveLength(0);
  expect(await pending(w.as.p2, id)).toHaveLength(1);
  // The trail: one row on the flow and one on the document.
  const flowRows = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('action', '=', 'approval.flowUpdate')
    .execute<{ action: string }>();
  expect(flowRows.length).toBeGreaterThanOrEqual(1);
  const moved = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('objectId', '=', id)
    .where('action', '=', 'approval.transfer')
    .execute<{ action: string }>();
  expect(moved).toHaveLength(1);
  // The person who stays can finish the document.
  await approves(w.as.p2, id);
  expect(await statusOf(connection, id)).toBe('approved');
});

// These two come last: once the organisation has an active unit, anybody outside every unit counts as out of it.
test('stuck, case 2b: everyone who could take the step is out of every unit', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  await save(w.admin, graphOf('s1', stepNode('s1', 'end', w.ids.p3)));
  const id = await submitted(w.as.maker, 'runs-no-unit');
  // The organisation has no active unit yet: nobody is judged by it.
  expect(await runOf(w.admin, id, 'stuck')).toBeUndefined();
  const unit = await w.admin.fetch(
    '/org/units',
    send({ id: 'runs-unit', title: 'Đơn vị thử' }),
  );
  expect(unit.status).toBe(201);
  const row = await runOf(w.admin, id, 'stuck');
  expect(row?.stuck).toMatchObject({ code: 'noUnit', level: 0 });
  const detail = await api(w.admin, `/process/runs/${row!.id}`);
  expect(detail.body.data).toMatchObject({
    run: { stuck: { code: 'noUnit' } },
  });
  // The person takes a seat in the unit: the run is no longer stuck.
  const seat = await w.admin.fetch(
    '/org/units/runs-unit/members',
    send({ userIds: [w.ids.p3] }),
  );
  expect(seat.status).toBe(200);
  expect(await runOf(w.admin, id, 'stuck')).toBeUndefined();
});

test('replace one person: the preview lists who approves the same types, most tasks first', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  await save(w.admin, graphOf('s1', stepNode('s1', 'end', w.ids.p1)));
  await submitted(w.as.maker, 'peers-1');
  await submitted(w.as.maker, 'peers-2');
  await save(w.admin, graphOf('s1', stepNode('s1', 'end', w.ids.p2)));
  await submitted(w.as.maker, 'peers-3');
  const reply = await api(
    w.admin,
    `/approvals/admin/replaceApprover/preview?fromUserId=${w.ids.p2}`,
  );
  expect(reply.status).toBe(200);
  const peers = (reply.body.data as { peers: { id: string; name: string }[] })
    .peers;
  // p1 holds waiting approvals of the type; the person being replaced is never listed, and every peer has a name.
  expect(peers).toContainEqual({ id: w.ids.p1, name: 'Người p1' });
  expect(peers.every((peer) => peer.name)).toBe(true);
  expect(peers.map((peer) => peer.id)).not.toContain(w.ids.p2);
});
