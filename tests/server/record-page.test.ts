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
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { auditServiceToken } from '../../server/audit/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  FAKE_TYPES,
  registerFakeTypes,
  setAutomatic,
  setStatus,
} from './documents-fixture.js';

/**
 * The record page's server side (build-plan.md, phase 11; record-page.md) on the fake types A, B and catalog X: the
 * one-call bundle with a chain neighbour the caller may not open, comments with paging, deletion and mentions, and
 * the activity with a hidden information group.
 */
// Sessions and the chain are built by the first test that runs; slow on a loaded machine.
vi.setConfig({ testTimeout: 300_000 });

/** Notices leave through the outbox in a job after the commit (perf-background.md, B1): wait until it is empty. */
const settle = (app: Application) =>
  app.container.resolve(noticeOutboxToken).idle();

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    // Mention notices go to the Inbox; push and email are not configured here.
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const headers = (key: string | null = `${Date.now()}.${randomUUID()}`) => ({
  'content-type': 'application/json',
  origin: 'http://localhost',
  ...(key ? { 'Idempotency-Key': key } : {}),
});
const send = (body: unknown, method = 'POST', key?: string | null) => ({
  method,
  headers: headers(key),
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';
const typeA = FAKE_TYPES[0]!;

interface Reply<T = unknown> {
  status: number;
  headers: Headers;
  body: {
    data?: T;
    error?: { reason: string; fieldViolations?: { field: string }[] };
  };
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
    method === 'GET' ? undefined : send(body, method, key),
  );
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: (text ? JSON.parse(text) : {}) as Reply<T>['body'],
  };
}

const NAMES = ['lan', 'khoa', 'hung', 'mai', 'binh', 'tam'] as const;
type Name = (typeof NAMES)[number];
interface World {
  admin: Session;
  as: Record<Name, Session>;
  ids: Record<Name, string>;
}
let built: Promise<World> | undefined;
/** Records the tests build on each other. */
const docs: Record<string, string> = {};

/**
 * Lan and Khoa write A, B and X; Hùng views every A but not its group N1, and no B; Mai views every A with N1; Tâm
 * views every B and no A; Bình has no role at all.
 */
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
    const grant = (type: string, actions: Record<string, string | null>) => ({
      resource: { type: 'composite', id: `doc.${type}` },
      actions: Object.entries(actions).map(([action, scope]) => ({
        action,
        policy: { type: 'composite', scopes: scope ? { records: scope } : {} },
      })),
    });
    const personal = 'erp.personal';
    const all = 'erp.all';
    const sets: Record<string, unknown[]> = {
      writer: [
        grant('A', {
          view: personal,
          create: null,
          update: personal,
          delete: personal,
          submit: personal,
          cancel: personal,
          duplicate: personal,
          changeOwner: personal,
          'group.N1.edit': all,
        }),
        grant('B', { view: personal, create: null, update: personal }),
        grant('X', { view: all, create: null, update: all }),
      ],
      reader: [grant('A', { view: all })],
      groupReader: [grant('A', { view: all, 'group.N1.view': all })],
      bReader: [grant('B', { view: all })],
    };
    for (const [key, grants] of Object.entries(sets))
      await authz.permissionSets.create({ key, grants: grants as never });
    const assign = (set: string, user: string) =>
      authz.permissionSets.assign({
        permissionSet: set,
        subject: { type: 'user', id: user },
      });
    await assign('writer', ids.lan);
    await assign('writer', ids.khoa);
    await assign('reader', ids.hung);
    await assign('groupReader', ids.mai);
    await assign('bReader', ids.tam);
    const as = {} as Record<Name, Session>;
    for (const name of NAMES)
      as[name] = await signIn(testApp, {
        username: usernames[name],
        password: PASSWORD,
      });
    return { admin, as, ids };
  })();
  return built;
}

async function create(
  session: Session,
  type: string,
  values: Record<string, unknown>,
  sources: { type: string; id: string }[] = [],
): Promise<string> {
  const reply = await api<{ id: string }>(
    session,
    `/documents/${type}/records`,
    {
      values,
      sources,
    },
  );
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 201,
  });
  return reply.body.data!.id;
}

/** A, made by Lan, with B-1 made from it by Khoa once A is approved. */
async function chain(
  world: World,
  connection: DatabaseConnection,
): Promise<void> {
  if (docs.a) return;
  const { as, ids } = world;
  const a = await create(as.lan, 'A', { title: 'Trang A', amount: 100 });
  // A field change of group N1 while A is a draft: the activity masks it for Hùng.
  const edit = await api(
    as.lan,
    `/documents/A/records/${a}`,
    { values: { amount: 200 } },
    'PATCH',
  );
  expect(edit.status).toBe(200);
  docs.draftPage = JSON.stringify(
    (
      await api<Record<string, unknown>>(
        as.lan,
        `/documents/A/records/${a}/page`,
      )
    ).body.data,
  );
  await setStatus(connection, typeA, a, 'approved');
  // Khoa is given the work "create B from A", which lets him view its source (phase 10 stands in).
  await setAutomatic(connection, typeA, a, { viewerUsers: [ids.khoa] });
  const b = await create(as.khoa, 'B', { title: 'B một' }, [
    { type: 'A', id: a },
  ]);
  await setAutomatic(connection, typeA, a, { viewerUsers: [] });
  Object.assign(docs, { a, b });
}

interface Bundle {
  record: Record<string, unknown>;
  type: Record<string, unknown>;
  permissions: Record<string, boolean>;
  process: Record<string, unknown> | null;
  related: {
    ancestors: Record<string, unknown>[];
    descendants: Record<string, unknown>[];
    truncated: boolean;
    pending: Record<string, unknown>[];
  };
  approval: { taskId: string | null; hasRuns: boolean };
  commentCount: number;
}

test('routes need a session, and the record’s view scope: 404 outside it', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  const base = `/documents/A/records/${docs.a}`;
  for (const path of [`${base}/page`, `${base}/comments`, `${base}/activity`])
    expect((await testApp.request(path)).status).toBe(401);
  expect(
    (
      await testApp.request(`${base}/comments`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ body: 'x' }),
      })
    ).status,
  ).toBe(401);
  expect(
    (await testApp.request(`${base}/comments/x`, { method: 'DELETE' })).status,
  ).toBe(401);
  // Bình has no role on A: every route answers as if the record did not exist.
  for (const path of [`${base}/page`, `${base}/comments`, `${base}/activity`])
    expect((await api(w.as.binh, path)).status).toBe(404);
  expect(
    (await api(w.as.binh, `${base}/comments`, { body: 'xin chào' })).status,
  ).toBe(404);
  expect(
    (await api(w.as.binh, `${base}/comments/x`, undefined, 'DELETE')).status,
  ).toBe(404);
  // A record that does not exist, and a type that does not exist.
  expect(
    (await api(w.as.lan, `/documents/A/records/${randomUUID()}/page`)).status,
  ).toBe(404);
  expect(
    (await api(w.as.lan, `/documents/Nope/records/${docs.a}/page`)).status,
  ).toBe(404);
  // The refusal of a record that exists is in the audit trail, as for reading it.
  const audit = app.container.resolve(auditServiceToken);
  const denied = await audit.list(
    { action: 'access.denied', objectType: 'A', objectId: docs.a, limit: 5 },
    () => true,
  );
  expect(
    denied.data.some(
      (row) => row.actorId === w.ids.binh && row.result === 'denied',
    ),
  ).toBe(true);
});

test('the page bundle: permissions by grant and status, a forbidden neighbour, the parts still to do', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  // While A was a draft, Lan could do everything her role gives, except cancel: Frappe refuses docstatus 0 to 2 (`document.py:1809`),
  // a draft is deleted; and there is nothing to amend before a cancel.
  const draft = JSON.parse(docs.draftPage!) as Bundle;
  expect(draft.permissions).toEqual({
    update: true,
    delete: true,
    duplicate: true,
    changeOwner: true,
    cancel: false,
    amend: false,
    comment: true,
    updateAfterApproval: false,
  });
  expect(draft.related).toMatchObject({
    ancestors: [],
    descendants: [],
    pending: [],
  });

  const lan = await api<Bundle>(
    w.as.lan,
    `/documents/A/records/${docs.a}/page`,
  );
  expect(lan.status).toBe(200);
  const page = lan.body.data!;
  expect(page.record).toMatchObject({ id: docs.a, title: 'Trang A' });
  expect(Number(page.record.amount)).toBe(200);
  expect(page.type).toEqual({
    key: 'A',
    kind: 'document',
    title: 'tests.docs.A',
    tone: expect.any(String),
    subsystem: 'test',
  });
  // Approved with B below: no longer editable, nor cancellable while B stands.
  expect(page.permissions).toEqual({
    update: false,
    delete: false,
    duplicate: true,
    changeOwner: true,
    cancel: false,
    amend: false,
    comment: true,
    updateAfterApproval: false,
  });
  // B below moved A on to in progress; the process is the one `GET …/process` reads.
  expect(page.process).toMatchObject({
    status: page.record.status,
    lifecycle: 'doc.A.v1',
  });
  expect(page.related.ancestors).toEqual([]);
  expect(page.related.descendants).toEqual([
    expect.objectContaining({
      type: 'B',
      typeTitle: 'tests.docs.B',
      tone: expect.any(String),
      depth: 1,
      id: docs.b,
      status: 'draft',
      forbidden: false,
    }),
  ]);
  // "Lập B": the part of A done by Bs, not finished.
  expect(page.related.pending).toEqual([
    expect.objectContaining({
      key: 'b',
      type: 'B',
      percent: expect.any(Number),
    }),
  ]);
  expect(page.approval).toEqual({ taskId: null, hasRuns: false });
  expect(page.commentCount).toBe(0);

  // Hùng views A but no B: B is there, without anything that identifies it.
  const hung = (
    await api<Bundle>(w.as.hung, `/documents/A/records/${docs.a}/page`)
  ).body.data!;
  expect(hung.related.descendants).toEqual([
    {
      type: 'B',
      typeTitle: 'tests.docs.B',
      tone: expect.any(String),
      depth: 1,
      id: null,
      number: null,
      status: null,
      date: null,
      amount: null,
      forbidden: true,
    },
  ]);
  expect(JSON.stringify(hung.related)).not.toContain(docs.b);
  expect(hung.permissions).toEqual({
    update: false,
    delete: false,
    duplicate: false,
    changeOwner: false,
    cancel: false,
    amend: false,
    comment: true,
    updateAfterApproval: false,
  });
  // Without N1, its fields are not on the record.
  expect(hung.record).not.toHaveProperty('amount');

  // Where the part's work stands (assignment.md, "Giao diện"): one item waiting in a queue to be dispatched, one given
  // to Khoa and past its deadline, and a finished one that is not shown. Rows written directly: phase 10's own flow
  // is tested in assignment.test.ts.
  const now = new Date();
  const item = (id: string, values: Record<string, unknown>) => ({
    id,
    stepId: 'A.b',
    stepVersionId: 'v1',
    sourceType: 'A',
    sourceId: docs.a,
    sourceNumber: null,
    targetType: 'B',
    lineIds: null,
    queueKind: 'dispatch',
    holderUnitId: null,
    assigneeId: null,
    unitPath: null,
    seq: 1,
    arrivedAt: now,
    createdAt: now,
    updatedAt: now,
    ...values,
  });
  const workIds = [randomUUID(), randomUUID(), randomUUID()];
  await connection.query
    .insertInto('workItems')
    .values([
      item(workIds[0]!, {
        status: 'assigned',
        assigneeId: w.ids.khoa,
        assignedAt: now,
        dueAt: new Date(now.getTime() - 3_600_000),
      }),
      item(workIds[1]!, { status: 'queued' }),
      item(workIds[2]!, { status: 'done', doneAt: now }),
    ])
    .execute();
  try {
    const working = (
      await api<Bundle>(w.as.lan, `/documents/A/records/${docs.a}/page`)
    ).body.data!;
    expect(working.related.pending).toEqual([
      expect.objectContaining({
        key: 'b',
        work: [
          {
            id: workIds[1],
            status: 'queued',
            queueKind: 'dispatch',
            unit: null,
            assignee: null,
            dueAt: null,
            overdue: false,
          },
          {
            id: workIds[0],
            status: 'assigned',
            queueKind: 'dispatch',
            unit: null,
            assignee: 'Người khoa',
            dueAt: expect.any(String),
            overdue: true,
          },
        ],
      }),
    ]);
  } finally {
    await connection.query
      .deleteFrom('workItems')
      .where('id', 'in', workIds)
      .execute();
  }

  // B's page names A above it.
  const b = (await api<Bundle>(w.as.lan, `/documents/B/records/${docs.b}/page`))
    .body.data!;
  expect(b.related.ancestors).toEqual([
    expect.objectContaining({
      type: 'A',
      id: docs.a,
      forbidden: false,
      depth: 1,
    }),
  ]);

  // A catalog record: no process, no chain, no approval.
  const x = await create(w.as.lan, 'X', { name: 'Khách một' });
  const catalog = (
    await api<Bundle>(w.as.lan, `/documents/X/records/${x}/page`)
  ).body.data!;
  expect(catalog).toMatchObject({
    type: { key: 'X', kind: 'catalog', tone: 'violet' },
    process: null,
    related: { ancestors: [], descendants: [], truncated: false, pending: [] },
    approval: { taskId: null, hasRuns: false },
    permissions: { update: true, delete: false, cancel: false, comment: true },
  });
});

test('the page costs the same number of queries with 1 and with 10 documents below', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  const a = await create(w.as.lan, 'A', { title: 'Đếm truy vấn' });
  await setStatus(connection, typeA, a, 'approved');
  await setAutomatic(connection, typeA, a, { viewerUsers: [w.ids.khoa] });
  await create(w.as.khoa, 'B', { title: 'B 0' }, [{ type: 'A', id: a }]);
  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  const measureOnce = async (session: Session) => {
    let count = 0;
    const listener = () => {
      count += 1;
    };
    knex.on('query', listener);
    const reply = await api<Bundle>(session, `/documents/A/records/${a}/page`);
    knex.off('query', listener);
    expect(reply.status).toBe(200);
    return { count, below: reply.body.data!.related.descendants.length };
  };
  // The fewest of three: a plugin cache expiring under a loaded machine adds queries to one run, not to all three.
  const measure = async (session: Session) => {
    const runs = [
      await measureOnce(session),
      await measureOnce(session),
      await measureOnce(session),
    ];
    return runs.reduce((best, run) => (run.count < best.count ? run : best));
  };
  await measure(w.as.lan);
  const one = await measure(w.as.lan);
  expect(one.below).toBe(1);
  for (let index = 1; index < 10; index += 1)
    await create(w.as.khoa, 'B', { title: `B ${index}` }, [
      { type: 'A', id: a },
    ]);
  const ten = await measure(w.as.lan);
  expect(ten).toEqual({ count: one.count, below: 10 });
  // Hùng sees the ten as forbidden at the same cost.
  await measure(w.as.hung);
  const forbidden = await measure(w.as.hung);
  expect(forbidden.below).toBe(10);
  expect(forbidden.count).toBeLessThanOrEqual(one.count);
});

test('comments: written by whoever may view, newest first by keyset, deleted by the author only', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  const path = `/documents/A/records/${docs.a}/comments`;
  // Input is checked: an empty comment, an unknown person.
  const empty = await api(w.as.lan, path, { body: '   ' });
  expect(empty.status).toBe(400);
  expect(empty.body.error?.fieldViolations?.[0]?.field).toBe('body');
  const unknown = await api(w.as.lan, path, {
    body: 'ai đây?',
    mentions: [randomUUID()],
  });
  expect(unknown.status).toBe(400);
  expect(unknown.body.error?.reason).toBe('MENTION_NOT_FOUND');
  expect((await api(w.as.lan, path, { body: 'x'.repeat(4001) })).status).toBe(
    400,
  );
  // A comment needs an operation key; the same key answers the first comment again.
  const keyless = await api(
    w.as.lan,
    path,
    { body: 'không khoá' },
    'POST',
    null,
  );
  expect(keyless.status).toBe(400);
  expect(keyless.body.error?.reason).toBe('OPERATION_KEY_REQUIRED');
  const key = `${Date.now()}.${randomUUID()}`;
  const first = await api<{ id: string }>(
    w.as.lan,
    path,
    { body: '  Bình luận một  ' },
    'POST',
    key,
  );
  expect(first.status).toBe(201);
  expect(first.body.data).toMatchObject({
    body: 'Bình luận một',
    author: { id: w.ids.lan, name: 'Người lan' },
    mentions: [],
    mine: true,
  });
  const again = await api<{ id: string }>(
    w.as.lan,
    path,
    { body: '  Bình luận một  ' },
    'POST',
    key,
  );
  expect(again.status).toBe(201);
  expect(again.headers.get('Idempotency-Replayed')).toBe('true');
  expect(again.body.data!.id).toBe(first.body.data!.id);
  // Hùng views A, so he may comment on it.
  const second = await api<{ id: string }>(w.as.hung, path, { body: 'Hai' });
  expect(second.status).toBe(201);
  const third = await api<{ id: string }>(w.as.lan, path, { body: 'Ba' });
  expect(third.status).toBe(201);

  type Page = {
    items: { id: string; body: string; mine: boolean }[];
    nextCursor: string | null;
  };
  const one = (await api<Page>(w.as.lan, `${path}?limit=2`)).body.data!;
  expect(one.items.map((item) => item.body)).toEqual(['Ba', 'Hai']);
  expect(one.items.map((item) => item.mine)).toEqual([true, false]);
  expect(one.nextCursor).toEqual(expect.any(String));
  const two = (
    await api<Page>(
      w.as.lan,
      `${path}?limit=2&cursor=${encodeURIComponent(one.nextCursor!)}`,
    )
  ).body.data!;
  expect(two.items.map((item) => item.body)).toEqual(['Bình luận một']);
  expect(two.nextCursor).toBeNull();
  expect((await api(w.as.lan, `${path}?cursor=nonsense`)).status).toBe(400);
  expect((await api(w.as.lan, `${path}?limit=51`)).status).toBe(400);

  // Only the author deletes, softly.
  const notMine = await api(
    w.as.hung,
    `${path}/${third.body.data!.id}`,
    undefined,
    'DELETE',
  );
  expect(notMine.status).toBe(403);
  expect(notMine.body.error?.reason).toBe('NOT_COMMENT_AUTHOR');
  expect(
    (await api(w.as.lan, `${path}/${third.body.data!.id}`, undefined, 'DELETE'))
      .status,
  ).toBe(204);
  expect(
    (await api(w.as.lan, `${path}/${third.body.data!.id}`, undefined, 'DELETE'))
      .status,
  ).toBe(404);
  const after = (await api<Page>(w.as.lan, path)).body.data!;
  expect(after.items.map((item) => item.body)).toEqual([
    'Hai',
    'Bình luận một',
  ]);
  const row = await connection.query
    .selectFrom('recordComments')
    .select(['deletedAt'])
    .where('id', '=', third.body.data!.id)
    .executeTakeFirst<{ deletedAt: unknown }>();
  expect(row?.deletedAt).not.toBeNull();
  expect(
    (await api<Bundle>(w.as.lan, `/documents/A/records/${docs.a}/page`)).body
      .data!.commentCount,
  ).toBe(2);
  // The audit rows name the comment, never its text.
  const audit = app.container.resolve(auditServiceToken);
  const rows = await audit.list(
    {
      objectType: 'A',
      objectId: docs.a,
      actions: ['record.comment', 'record.commentDelete'],
      limit: 10,
    },
    () => true,
  );
  expect(rows.data.map((item) => item.action).sort()).toEqual([
    'record.comment',
    'record.comment',
    'record.comment',
    'record.commentDelete',
  ]);
  expect(JSON.stringify(rows.data)).not.toContain('Bình luận một');
  expect(rows.data[0]!.changes?.details).toMatchObject({
    commentId: expect.any(String),
  });
});

test('the @ suggestions offer only people who may view this record, and say when some matches were left out', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  const path = (search: string) =>
    `/documents/A/records/${docs.a}/mentionOptions?search=${encodeURIComponent(search)}`;
  type Found = {
    people: { id: string; name: string }[];
    hiddenMatches: boolean;
  };
  // 401 without a session; 404 for someone who may not view the record.
  expect((await testApp.request(path('Người'))).status).toBe(401);
  expect((await api(w.as.binh, path('Người'))).status).toBe(404);
  // Lan (owner of A), Hùng and Mai view A; Bình (no role) and Tâm (B only) do not. Khoa is left out of the
  // assertions: other tests give him the work on A.
  const all = await api<Found>(w.as.lan, path('Người'));
  expect(all.status).toBe(200);
  const names = all.body.data!.people.map((person) => person.id);
  expect(names).toEqual(
    expect.arrayContaining([w.ids.lan, w.ids.hung, w.ids.mai]),
  );
  for (const hidden of [w.ids.binh, w.ids.tam])
    expect(names).not.toContain(hidden);
  expect(all.body.data!.hiddenMatches).toBe(true);
  // The one name searched is hidden: no people, and the flag still says so.
  const tam = await api<Found>(w.as.lan, path('Người tam'));
  expect(tam.body.data).toEqual({ people: [], hiddenMatches: true });
  // A name that is visible leaves nothing out.
  const mai = await api<Found>(w.as.lan, path('Người mai'));
  expect(mai.body.data).toEqual({
    people: [{ id: w.ids.mai, name: 'Người mai' }],
    hiddenMatches: false,
  });
  // A search longer than 100 characters is refused.
  const bad = await api(
    w.as.lan,
    `/documents/A/records/${docs.a}/mentionOptions?search=${'x'.repeat(101)}`,
  );
  expect(bad.status).toBe(400);
});

test('the @ suggestions still find people who may view when more than a batch of earlier matches may not', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  // 25 people with no role, whose names sort before everyone the world made.
  for (let index = 0; index < 25; index += 1) {
    const username = `zz${index}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const response = await w.admin.fetch(
      '/users',
      send({
        name: `Aaa Người ${String(index).padStart(2, '0')}`,
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(response.status).toBe(201);
  }
  const reply = await api<{
    people: { id: string; name: string }[];
    hiddenMatches: boolean;
  }>(
    w.as.lan,
    `/documents/A/records/${docs.a}/mentionOptions?search=${encodeURIComponent('Người')}`,
  );
  expect(reply.status).toBe(200);
  const ids = reply.body.data!.people.map((person) => person.id);
  expect(ids).toEqual(expect.arrayContaining([w.ids.lan, w.ids.mai]));
  expect(reply.body.data!.people.length).toBeLessThanOrEqual(8);
  expect(
    reply.body.data!.people.some((person) => person.name.startsWith('Aaa')),
  ).toBe(false);
  expect(reply.body.data!.hiddenMatches).toBe(true);
});

test('the new-owner picker offers people who would see the record, and naming anyone else as owner is refused', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  const options = `/documents/A/records/${docs.a}/ownerOptions`;
  expect((await testApp.request(`${options}?search=x`)).status).toBe(401);
  expect((await api(w.as.binh, `${options}?search=x`)).status).toBe(404);
  const found = await api<{ id: string; name: string }[]>(
    w.as.lan,
    `${options}?search=${encodeURIComponent('Người')}`,
  );
  expect(found.status).toBe(200);
  const ids = (found.body.data ?? []).map((person) => person.id);
  // Hùng and Mai hold a role that views A; Bình has no role, Tâm views only B.
  expect(ids).toEqual(expect.arrayContaining([w.ids.hung, w.ids.mai]));
  expect(ids).not.toContain(w.ids.binh);
  expect(ids).not.toContain(w.ids.tam);
  expect((found.body as { meta?: unknown }).meta).toEqual({
    hiddenMatches: true,
  });
  // Before anything is typed the current owner and the viewer lead the list, ahead of the directory's first names.
  const first = await api<{ id: string; name: string }[]>(w.as.hung, options);
  expect(first.status).toBe(200);
  expect(
    (first.body.data ?? []).slice(0, 2).map((person) => person.id),
  ).toEqual([w.ids.lan, w.ids.hung]);
  expect(new Set((first.body.data ?? []).map((person) => person.id)).size).toBe(
    (first.body.data ?? []).length,
  );
  expect((first.body.data ?? []).map((person) => person.id)).not.toContain(
    w.ids.binh,
  );
  // Straight to the route: refused the same way, and nothing changed.
  for (const hidden of [w.ids.binh, w.ids.tam]) {
    const refused = await api(
      w.as.lan,
      `/documents/A/records/${docs.a}/owner`,
      { ownerId: hidden },
      'PUT',
    );
    expect(refused.status).toBe(400);
    expect(refused.body.error?.reason).toBe('OWNER_CANNOT_VIEW');
  }
  const page = await api<{ record: { ownerId: string } }>(
    w.as.lan,
    `/documents/A/records/${docs.a}/page`,
  );
  expect(page.body.data!.record.ownerId).toBe(w.ids.lan);
});

test('a mention tells only the people named who may view the record, without the text', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const commentKey = `${Date.now()}.${randomUUID()}`;
  const mentioning = {
    body: 'Bí mật 123 456, @mai @binh xem giúp',
    mentions: [w.ids.mai, w.ids.binh, w.ids.lan],
  };
  try {
    const reply = await api<{
      id: string;
      mentions: { id: string; name: string }[];
    }>(
      w.as.lan,
      `/documents/A/records/${docs.a}/comments`,
      mentioning,
      'POST',
      commentKey,
    );
    expect(reply.status).toBe(201);
    const comment = reply.body.data!;
    expect(comment.mentions.map((person) => person.name).sort()).toEqual([
      'Người binh',
      'Người lan',
      'Người mai',
    ]);
    await settle(app);
    const keys = sent.mock.calls.map(([input]) => input.idempotencyKey);
    // Mai may view A; Bình may not; Lan wrote it.
    expect(keys).toContain(`comment:${comment.id}:mention:${w.ids.mai}`);
    expect(keys).not.toContain(`comment:${comment.id}:mention:${w.ids.binh}`);
    expect(keys).not.toContain(`comment:${comment.id}:mention:${w.ids.lan}`);
    const notice = sent.mock.calls.find(
      ([input]) =>
        input.idempotencyKey === `comment:${comment.id}:mention:${w.ids.mai}`,
    )![0];
    expect(notice.messages).toEqual({
      inbox: {
        to: w.ids.mai,
        title: expect.stringContaining('Người lan'),
        body: expect.stringContaining('Người lan'),
        target: {
          type: 'route',
          path: `/records/A/${docs.a}?comment=${comment.id}`,
        },
      },
    });
    expect(JSON.stringify(notice)).not.toContain('Bí mật');
    expect(JSON.stringify(notice)).not.toContain('123 456');
    // No denied row for Bình: the check was made about him, not by him.
    const audit = app.container.resolve(auditServiceToken);
    const denied = await audit.list(
      {
        action: 'access.denied',
        actorId: w.ids.lan,
        objectId: docs.a,
        limit: 5,
      },
      () => true,
    );
    expect(denied.data).toEqual([]);

    // The same click again: answered from its receipt, nobody judged and nobody told again.
    const canView = vi.spyOn(
      app.container.resolve(documentServiceToken),
      'canView',
    );
    const before = sent.mock.calls.length;
    try {
      const again = await api<{ id: string }>(
        w.as.lan,
        `/documents/A/records/${docs.a}/comments`,
        mentioning,
        'POST',
        commentKey,
      );
      expect(again.status).toBe(201);
      expect(again.body.data!.id).toBe(comment.id);
      await settle(app);
      expect(canView).not.toHaveBeenCalled();
      expect(sent.mock.calls.length).toBe(before);
    } finally {
      canView.mockRestore();
    }
  } finally {
    sent.mockRestore();
  }
  // The scenario is in the template directory, with a synthetic preview.
  const directory = await api(w.admin, '/notifications/kinds');
  expect(directory.status).toBe(200);
  expect(JSON.stringify(directory.body.data)).toContain(
    'erp2.recordComment.mention',
  );
});

test('activity: masked groups, the cause of an automatic step, and nothing about a document the viewer cannot open', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  // What the process engine writes when B moves A on (server/process/engine.ts): on A, caused by B, linking B.
  const audit = app.container.resolve(auditServiceToken);
  await audit.recordStandalone({
    category: 'data',
    action: 'record.transition',
    objectType: 'A',
    objectId: docs.a,
    objectLabel: 'A-AUTO',
    actor: { type: 'system' },
    changes: {
      fields: { status: { from: 'approved', to: 'active' } },
      details: {
        transition: 'start',
        cause: { type: 'B', id: docs.b, number: 'B-001' },
      },
    },
    links: [{ type: 'B', id: docs.b }],
  });
  type Item = {
    action: string;
    actor: { type: string; id: string | null; name: string | null };
    changes: {
      fields?: Record<string, unknown>;
      details?: Record<string, unknown>;
    } | null;
    cause?: Record<string, unknown>;
    object?: Record<string, unknown>;
  };
  type Page = { items: Item[]; nextCursor: string | null };
  const activity = (session: Session, type: string, id: string, query = '') =>
    api<Page>(session, `/documents/${type}/records/${id}/activity${query}`);

  const lan = (await activity(w.as.lan, 'A', docs.a!)).body.data!;
  const update = lan.items.find((item) => item.action === 'record.update')!;
  expect(update.actor).toEqual({
    type: 'user',
    id: w.ids.lan,
    name: 'Người lan',
  });
  expect(update.changes?.fields?.amount).toEqual({
    from: expect.anything(),
    to: expect.anything(),
  });
  const automatic = lan.items.find(
    (item) => item.action === 'record.transition',
  )!;
  expect(automatic).toMatchObject({
    actor: { type: 'system', id: null, name: null },
    changes: {
      fields: { status: { from: 'approved', to: 'active' } },
      details: { transition: 'start' },
    },
    cause: { type: 'B', id: docs.b, number: 'B-001', forbidden: false },
  });
  expect(automatic.changes?.details).not.toHaveProperty('cause');
  expect(automatic).not.toHaveProperty('object');
  expect(lan.items.some((item) => item.action === 'record.create')).toBe(true);

  // Hùng: N1 is hidden, and B, which he cannot open, keeps only its type.
  const hung = (await activity(w.as.hung, 'A', docs.a!)).body.data!;
  expect(
    hung.items.find((item) => item.action === 'record.update')!.changes?.fields
      ?.amount,
  ).toBe('hidden');
  expect(
    hung.items.find((item) => item.action === 'record.transition')!.cause,
  ).toEqual({ type: 'B', id: null, number: null, forbidden: true });
  expect(JSON.stringify(hung)).not.toContain('B-001');
  // Refusals stay on the audit page.
  expect(hung.items.some((item) => item.action === 'access.denied')).toBe(
    false,
  );

  // On B, the row about A it caused appears for Lan, who may open A, and not for Tâm, who may not.
  const onB = (await activity(w.as.lan, 'B', docs.b!)).body.data!;
  expect(
    onB.items.find((item) => item.action === 'record.transition')?.object,
  ).toEqual({ type: 'A', id: docs.a, number: 'A-AUTO', forbidden: false });
  const tam = (await activity(w.as.tam, 'B', docs.b!)).body.data!;
  // B was made from A: the source is named only by its type for Tâm, fully for Lan.
  expect(
    tam.items.find((item) => item.action === 'record.create')?.changes?.details
      ?.sources,
  ).toEqual([{ type: 'A', id: null, number: null, forbidden: true }]);
  expect(
    onB.items.find((item) => item.action === 'record.create')?.changes?.details
      ?.sources,
  ).toEqual([
    { type: 'A', id: docs.a, number: expect.any(String), forbidden: false },
  ]);
  expect(tam.items.some((item) => item.action === 'record.transition')).toBe(
    false,
  );
  expect(JSON.stringify(tam)).not.toContain(docs.a);

  // Paging by keyset.
  const first = (await activity(w.as.lan, 'A', docs.a!, '?limit=1')).body.data!;
  expect(first.items).toHaveLength(1);
  expect(first.nextCursor).toEqual(expect.any(String));
  const next = (
    await activity(
      w.as.lan,
      'A',
      docs.a!,
      `?limit=1&cursor=${encodeURIComponent(first.nextCursor!)}`,
    )
  ).body.data!;
  expect(next.items).toHaveLength(1);
  expect(next.items[0]).not.toEqual(first.items[0]);
  expect((await activity(w.as.lan, 'A', docs.a!, '?limit=51')).status).toBe(
    400,
  );
});

test('activity: the Nhật ký filters by kind, actor and time keep their cursor, and the actors list names only own rows', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  type Page = {
    items: {
      action: string;
      occurredAt: string;
      actor: { id: string | null };
    }[];
    nextCursor: string | null;
  };
  const activity = (session: Session, query: string) =>
    api<Page>(session, `/documents/A/records/${docs.a}/activity${query}`);
  const all = (await activity(w.as.lan, '?limit=50')).body.data!;
  expect(all.items.length).toBeGreaterThan(1);

  // The groups of the chips: her own edit, the status step, what was made from A; each counted.
  type Counted = Page & { counts: Record<string, number> };
  const counted = all as Counted;
  for (const kind of ['edit', 'document', 'status'] as const) {
    const page = (await activity(w.as.lan, `?limit=50&kind=${kind}`)).body
      .data as Counted;
    expect(page.items).toHaveLength(counted.counts[kind]!);
  }
  expect(counted.counts.all).toBe(all.items.length);
  expect(counted.counts.edit).toBeGreaterThan(0);
  expect((await activity(w.as.lan, '?kind=record')).status).toBe(400);

  // Actor: Lan's own rows only; the system's automatic steps are not hers.
  const mine = (await activity(w.as.lan, `?actorId=${w.ids.lan}`)).body.data!;
  expect(mine.items.length).toBeGreaterThan(0);
  expect(mine.items.every((item) => item.actor.id === w.ids.lan)).toBe(true);

  // Time: nothing after the newest row, everything from the oldest.
  const newest = all.items[0].occurredAt;
  const oldest = all.items[all.items.length - 1].occurredAt;
  const later = new Date(Date.parse(newest) + 60_000).toISOString();
  expect(
    (await activity(w.as.lan, `?from=${encodeURIComponent(later)}`)).body.data!
      .items,
  ).toHaveLength(0);
  expect(
    (
      await activity(
        w.as.lan,
        `?limit=50&from=${encodeURIComponent(oldest)}&to=${encodeURIComponent(later)}`,
      )
    ).body.data!.items,
  ).toHaveLength(all.items.length);
  expect((await activity(w.as.lan, '?from=yesterday')).status).toBe(400);

  // Paging under a filter: the cursor belongs to it.
  const first = (await activity(w.as.lan, `?actorId=${w.ids.lan}&limit=1`)).body.data!;
  expect(first.nextCursor).toEqual(expect.any(String));
  const cursor = encodeURIComponent(first.nextCursor!);
  const second = await activity(
    w.as.lan,
    `?actorId=${w.ids.lan}&limit=1&cursor=${cursor}`,
  );
  expect(second.status).toBe(200);
  expect(second.body.data!.items[0]).not.toEqual(first.items[0]);
  expect((await activity(w.as.lan, `?limit=1&cursor=${cursor}`)).status).toBe(
    400,
  );

  // Who changed A: Lan, by name; reading it needs the right to view A.
  const actors = await api<{ id: string; name: string | null }[]>(
    w.as.hung,
    `/documents/A/records/${docs.a}/activity/actors`,
  );
  expect(actors.status).toBe(200);
  expect(actors.body.data).toContainEqual({ id: w.ids.lan, name: 'Người lan' });
  expect(actors.body.data!.every((actor) => actor.id)).toBe(true);
  expect(
    (await api(w.as.tam, `/documents/A/records/${docs.a}/activity/actors`))
      .status,
  ).toBe(404);
  // On B, Khoa made it; the row about A that B caused is not read for its actor.
  const onB = await api<{ id: string }[]>(
    w.as.lan,
    `/documents/B/records/${docs.b}/activity/actors`,
  );
  expect(onB.body.data!.map((actor) => actor.id)).toEqual([w.ids.khoa]);
});

test('a document linked by a related hook (an invoice and its payments): 401 signed out, 404 without the record, listed, and not listed when the caller may not open it', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  await chain(w, connection);
  // A B that is not in A's chain, made by Khoa: it is linked to A only by the hook (as a payment is to its invoice).
  const linked = await create(w.as.khoa, 'B', { title: 'B nối bằng hook' });
  const remove = app.container
    .resolve(documentServiceToken)
    .useRelated('A', async (_connection, id) =>
      id === docs.a ? { descendants: [{ type: 'B', id: linked }] } : {},
    );
  try {
    const path = `/documents/A/records/${docs.a}/page`;
    const listed = (page: Bundle) =>
      page.related.descendants.find((row) => row.id === linked);
    // Signed out.
    expect((await testApp.request(path)).status).toBe(401);
    // No permission on the record: it does not exist for them.
    expect((await api(w.as.binh, path)).status).toBe(404);
    expect((await api(w.as.tam, path)).status).toBe(404);
    // May open A and the linked B (an administrator): listed and openable.
    const admin = (await api<Bundle>(w.admin, path)).body.data!;
    expect(listed(admin)).toMatchObject({ type: 'B', forbidden: false });
    // May open A but not Khoa's B (Hùng has no B role): not listed at all (the caller never learns of it).
    const hung = (await api<Bundle>(w.as.hung, path)).body.data!;
    expect(listed(hung)).toBeUndefined();
  } finally {
    remove();
  }
});
