// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseManager } from '@nocobase/db';

import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { todoServiceToken } from '../../server/todo/service.js';
import { FAKE_TYPES, registerFakeTypes } from './documents-fixture.js';

/**
 * Assign To (docs/design/assign-to.md; frappe/desk/form/assign_to.py) on the fake type A: the assignment and its refusals, the share a
 * person gets through `viewerUsers`, the notices, closing and removing, the person's own list and what deleting a record does.
 */
vi.setConfig({ testTimeout: 300_000 });

const settle = (app: Application) =>
  app.container.resolve(noticeOutboxToken).idle();

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const headers = (key: string | null = `${Date.now()}.${randomUUID()}`) => ({
  'content-type': 'application/json',
  origin: 'http://localhost',
  ...(key ? { 'Idempotency-Key': key } : {}),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';

interface Reply<T = unknown> {
  status: number;
  headers: Headers;
  body: { data?: T; error?: { reason: string } };
}
async function api<T = Record<string, unknown>>(
  session: Session,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  key?: string | null,
): Promise<Reply<T>> {
  const response = await session.fetch(
    path,
    method === 'GET'
      ? undefined
      : {
          method,
          headers: headers(key),
          body: body === undefined ? undefined : JSON.stringify(body),
        },
  );
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: (text ? JSON.parse(text) : {}) as Reply<T>['body'],
  };
}

const NAMES = ['lan', 'hung', 'binh', 'mai'] as const;
type Name = (typeof NAMES)[number];
interface World {
  as: Record<Name, Session>;
  ids: Record<Name, string>;
}
let built: Promise<World> | undefined;

/** Lan writes and views A; Hùng views every A; Bình and Mai have no role. */
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
): Promise<World> {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const ids = {} as Record<Name, string>;
    const usernames = {} as Record<Name, string>;
    for (const name of NAMES) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch('/users', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          name: `Người ${name}`,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      });
      expect(response.status).toBe(201);
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      usernames[name] = username;
    }
    const authz = app.container.resolve(authorizationToken);
    const grant = (actions: Record<string, string | null>) => ({
      resource: { type: 'composite', id: 'doc.A' },
      actions: Object.entries(actions).map(([action, scope]) => ({
        action,
        policy: { type: 'composite', scopes: scope ? { records: scope } : {} },
      })),
    });
    await authz.permissionSets.create({
      key: 'writer',
      grants: [
        grant({
          view: 'erp.personal',
          create: null,
          update: 'erp.personal',
          delete: 'erp.personal',
        }),
      ] as never,
    });
    await authz.permissionSets.create({
      key: 'reader',
      grants: [grant({ view: 'erp.all' })] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: 'writer',
      subject: { type: 'user', id: ids.lan },
    });
    await authz.permissionSets.assign({
      permissionSet: 'reader',
      subject: { type: 'user', id: ids.hung },
    });
    const as = {} as Record<Name, Session>;
    for (const name of NAMES)
      as[name] = await signIn(testApp, {
        username: usernames[name],
        password: PASSWORD,
      });
    return { as, ids };
  })();
  return built;
}

async function newA(lan: Session, title: string): Promise<string> {
  const reply = await api<{ id: string }>(lan, '/documents/A/records', {
    values: { title },
    sources: [],
  });
  expect(reply.status).toBe(201);
  return reply.body.data!.id;
}

interface Todo {
  id: string;
  assignee: { id: string; name: string };
  description: string;
  priority: string;
  dueDate: string | null;
  mine: boolean;
}
interface Assigned {
  assignments: Todo[];
  alreadyAssigned: { id: string; name: string }[];
}

test('every route needs a session and the record: 404 outside the view scope', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const a = await newA(w.as.lan, 'Giao việc 1');
  const base = `/documents/A/records/${a}`;
  for (const path of [`${base}/assignments`, `${base}/assignOptions`, '/todos'])
    expect((await testApp.request(path)).status).toBe(401);
  expect(
    (
      await testApp.request(`${base}/assignments`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ assignTo: [w.ids.hung] }),
      })
    ).status,
  ).toBe(401);
  // Bình has no role on A: every route answers as if it did not exist.
  expect((await api(w.as.binh, `${base}/assignments`)).status).toBe(404);
  expect(
    (await api(w.as.binh, `${base}/assignments`, { assignTo: [w.ids.mai] }))
      .status,
  ).toBe(404);
  expect((await api(w.as.binh, `${base}/assignOptions`)).status).toBe(404);
  // A key is required.
  const missing = await api(
    w.as.lan,
    `${base}/assignments`,
    { assignTo: [w.ids.hung] },
    'POST',
    null,
  );
  expect(missing.status).toBe(400);
  expect(missing.body.error?.reason).toBe('OPERATION_KEY_REQUIRED');
});

test('assigning: the note, the date and the priority default as in Frappe; a person is shared the record; the bundle lists them', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    const a = await newA(w.as.lan, 'Giao việc 2');
    const base = `/documents/A/records/${a}`;
    // Bình cannot open A yet.
    expect((await api(w.as.binh, `${base}/page`)).status).toBe(404);
    const made = await api<Assigned>(w.as.lan, `${base}/assignments`, {
      assignTo: [w.ids.binh],
    });
    expect(made.status).toBe(201);
    const [todo] = made.body.data!.assignments;
    expect(made.body.data!.assignments).toHaveLength(1);
    expect(todo).toMatchObject({
      assignee: { id: w.ids.binh },
      priority: 'medium',
      mine: false,
    });
    // `assign_to._add`: an empty note becomes "Assignment for <type> <name>"; the date is today.
    expect(todo!.description).toMatch(/^Assignment for A /u);
    expect(todo!.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    // The share: Bình opens the record now, and sees himself in the bundle with his own button.
    const page = await api<{ assignments: Todo[] }>(w.as.binh, `${base}/page`);
    expect(page.status).toBe(200);
    expect(page.body.data!.assignments).toMatchObject([
      { assignee: { id: w.ids.binh }, mine: true },
    ]);
    // He is told, with no note text of the record's.
    await settle(app);
    const notice = sent.mock.calls.find(
      ([input]) => input.idempotencyKey === `todo:${todo!.id}:assigned`,
    );
    expect(notice).toBeDefined();
    expect(notice![0].messages).toMatchObject({
      inbox: {
        to: w.ids.binh,
        target: { type: 'route', path: `/records/A/${a}` },
      },
    });
    // The same person again is not added twice: "Already in the following Users ToDo list".
    const again = await api<Assigned>(w.as.lan, `${base}/assignments`, {
      assignTo: [w.ids.binh, w.ids.mai],
      description: 'Kiểm tra giúp',
      date: '2030-01-02',
      priority: 'high',
    });
    expect(again.status).toBe(201);
    expect(again.body.data!.alreadyAssigned.map((p) => p.id)).toEqual([
      w.ids.binh,
    ]);
    expect(again.body.data!.assignments).toHaveLength(2);
    const mai = again.body.data!.assignments.find(
      (item) => item.assignee.id === w.ids.mai,
    )!;
    expect(mai).toMatchObject({
      description: 'Kiểm tra giúp',
      dueDate: '2030-01-02',
      priority: 'high',
    });
    // A person who is not an enabled user is refused.
    const ghost = await api(w.as.lan, `${base}/assignments`, {
      assignTo: [randomUUID()],
    });
    expect(ghost.status).toBe(400);
    expect(ghost.body.error?.reason).toBe('ASSIGNEE_NOT_FOUND');
  } finally {
    sent.mockRestore();
  }
});

test('self assignment tells nobody; a retried key answers the first call and tells once', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    const a = await newA(w.as.lan, 'Giao việc 3');
    const base = `/documents/A/records/${a}`;
    const own = await api<Assigned>(w.as.lan, `${base}/assignments`, {
      assignTo: [w.ids.lan],
    });
    expect(own.status).toBe(201);
    await settle(app);
    expect(
      sent.mock.calls.filter(([input]) =>
        input.idempotencyKey.startsWith(
          `todo:${own.body.data!.assignments[0]!.id}`,
        ),
      ),
    ).toEqual([]);

    const key = `${Date.now()}.${randomUUID()}`;
    const first = await api<Assigned>(
      w.as.lan,
      `${base}/assignments`,
      { assignTo: [w.ids.hung] },
      'POST',
      key,
    );
    const second = await api<Assigned>(
      w.as.lan,
      `${base}/assignments`,
      { assignTo: [w.ids.hung] },
      'POST',
      key,
    );
    expect(second.headers.get('Idempotency-Replayed')).toBe('true');
    expect(second.body.data!.assignments).toHaveLength(2);
    const hungs = second.body.data!.assignments.filter(
      (item) => item.assignee.id === w.ids.hung,
    );
    expect(hungs).toHaveLength(1);
    await settle(app);
    const tellings = sent.mock.calls.filter(
      ([input]) => input.idempotencyKey === `todo:${hungs[0]!.id}:assigned`,
    );
    expect(tellings).toHaveLength(1);
    // Another request under the same key is a conflict.
    const clash = await api(
      w.as.lan,
      `${base}/assignments`,
      { assignTo: [w.ids.mai] },
      'POST',
      key,
    );
    expect(clash.status).toBe(409);
    expect(first.status).toBe(201);
  } finally {
    sent.mockRestore();
  }
});

test('only the assignee completes a ToDo; removing cancels it; each tells the assignee; the share ends with the ToDo', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    const a = await newA(w.as.lan, 'Giao việc 4');
    const base = `/documents/A/records/${a}`;
    const made = await api<Assigned>(w.as.lan, `${base}/assignments`, {
      assignTo: [w.ids.binh, w.ids.mai],
    });
    const byUser = (list: Todo[], id: string) =>
      list.find((item) => item.assignee.id === id)!;
    // `assign_to.close`: Lan may not complete Bình's ToDo.
    const refused = await api(
      w.as.lan,
      `${base}/assignments/${w.ids.binh}/close`,
      {},
    );
    expect(refused.status).toBe(403);
    expect(refused.body.error?.reason).toBe('ONLY_ASSIGNEE_CLOSES');
    // Bình completes his own.
    const closed = await api<Todo[]>(
      w.as.binh,
      `${base}/assignments/${w.ids.binh}/close`,
      {},
    );
    expect(closed.status).toBe(200);
    expect(closed.body.data!.map((item) => item.assignee.id)).toEqual([
      w.ids.mai,
    ]);
    // He no longer holds a ToDo here, so the share is gone: 404 for him again.
    expect((await api(w.as.binh, `${base}/page`)).status).toBe(404);
    // Lan removes Mai's.
    const removed = await api<Todo[]>(
      w.as.lan,
      `${base}/assignments/${w.ids.mai}`,
      undefined,
      'DELETE',
    );
    expect(removed.status).toBe(200);
    expect(removed.body.data).toEqual([]);
    await settle(app);
    const keys = sent.mock.calls.map(([input]) => input.idempotencyKey);
    // `notify_assignment` CLOSE goes to the assignee when someone else gave it.
    const binh = byUser(made.body.data!.assignments, w.ids.binh);
    const mai = byUser(made.body.data!.assignments, w.ids.mai);
    expect(keys).toContain(`todo:${binh.id}:removed`);
    expect(keys).toContain(`todo:${mai.id}:removed`);
    // The two statuses are in the person's own list.
    const mine = await api<{ items: { id: string; status: string }[] }>(
      w.as.mai,
      '/todos?status=cancelled',
    );
    expect(mine.body.data!.items.map((item) => item.id)).toContain(mai.id);
    const open = await api<{ items: { id: string }[] }>(
      w.as.mai,
      '/todos?status=open',
    );
    expect(open.body.data!.items.map((item) => item.id)).not.toContain(mai.id);
    // Nothing open for a person: removing again changes nothing and fails nothing.
    expect(
      (
        await api(
          w.as.lan,
          `${base}/assignments/${w.ids.mai}`,
          undefined,
          'DELETE',
        )
      ).status,
    ).toBe(200);
  } finally {
    sent.mockRestore();
  }
});

test('a person sees the ToDo they hold or gave, and nobody else’s; the list pages', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const ids: string[] = [];
  for (let n = 0; n < 3; n += 1) {
    const a = await newA(w.as.lan, `Danh sách ${n}`);
    const made = await api<Assigned>(
      w.as.lan,
      `/documents/A/records/${a}/assignments`,
      { assignTo: [w.ids.mai], description: `Việc ${n}` },
    );
    ids.push(made.body.data!.assignments[0]!.id);
  }
  type Item = {
    id: string;
    mine: boolean;
    record: { type: string; number: string | null; titleKey: string };
  };
  const first = await api<{ items: Item[]; nextCursor: string | null }>(
    w.as.mai,
    '/todos?limit=2&status=open',
  );
  expect(first.status).toBe(200);
  expect(first.body.data!.items).toHaveLength(2);
  expect(first.body.data!.nextCursor).not.toBeNull();
  const second = await api<{ items: Item[]; nextCursor: string | null }>(
    w.as.mai,
    `/todos?limit=2&status=open&cursor=${encodeURIComponent(first.body.data!.nextCursor!)}`,
  );
  const seen = [...first.body.data!.items, ...second.body.data!.items].map(
    (item) => item.id,
  );
  for (const id of ids) expect(seen).toContain(id);
  // Mai could not open A before, but the assignment shares it with her, so the row carries the record's number.
  expect(first.body.data!.items[0]).toMatchObject({
    mine: true,
    record: { type: 'A' },
  });
  expect(first.body.data!.items[0]!.record.number).toEqual(expect.any(String));
  const gave = await api<{ items: Item[] }>(w.as.lan, '/todos?limit=100');
  expect(gave.body.data!.items.map((item) => item.id)).toEqual(
    expect.arrayContaining(ids),
  );
  expect(
    gave.body
      .data!.items.filter((item) => ids.includes(item.id))
      .every((item) => item.mine === false),
  ).toBe(true);
  // Bình neither holds nor gave any of them.
  const none = await api<{ items: Item[] }>(w.as.binh, '/todos?limit=100');
  expect(none.body.data!.items.filter((item) => ids.includes(item.id))).toEqual(
    [],
  );
  expect((await api(w.as.mai, '/todos?cursor=not-a-cursor')).status).toBe(400);
});

test('deleting a record deletes its ToDo; the application assigns without a form', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const a = await newA(w.as.lan, 'Giao việc 5');
  const todos = app.container.resolve(todoServiceToken);
  // `assign_to.add` called from code (auto repeat): no view check for the assigner, the assignee is shared the record.
  const made = await todos.assignInternal({
    type: 'A',
    recordId: a,
    assignTo: [w.ids.binh],
    description: 'Từ lặp tự động',
    assignedBy: w.ids.lan,
  });
  expect(made.assignments).toHaveLength(1);
  expect((await api(w.as.binh, `/documents/A/records/${a}/page`)).status).toBe(
    200,
  );
  const again = await todos.assignInternal({
    type: 'A',
    recordId: a,
    assignTo: [w.ids.binh],
    assignedBy: w.ids.lan,
  });
  expect(again.assignments).toEqual([]);
  expect(again.alreadyAssigned).toHaveLength(1);
  const gone = await api(
    w.as.lan,
    `/documents/A/records/${a}`,
    undefined,
    'DELETE',
  );
  expect(gone.status).toBe(204);
  const left = await database
    .connection()
    .query.selectFrom('todos')
    .select(['id'])
    .where('referenceName', '=', a)
    .execute();
  expect(left).toEqual([]);
});

test('the fake types are declared (the suite builds on them)', () => {
  expect(FAKE_TYPES.map((type) => type.key)).toContain('A');
});
