// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { processEngineToken } from '../../server/process/engine.js';
import { processDesignServiceToken } from '../../server/approval/design.js';
import {
  FAKE_TYPES,
  followUpProbe,
  registerFakeTypes,
  setStatus,
} from './documents-fixture.js';

/**
 * The document process (process.md; build-plan.md, phase 8, "Tình huống") on the fake types: A is done by Bs, which
 * take the qty of A's lines (5% past it when A's parameter allows), and B is done by a C. B's follow-up action runs on
 * Đã duyệt through the jobs service, with a probe that fails on demand.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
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
const typeA = FAKE_TYPES.find((type) => type.key === 'A')!;

interface Reply {
  status: number;
  body: {
    data?: Record<string, unknown> & { id?: string };
    error?: { reason: string; fieldViolations?: { field: string }[] };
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

interface World {
  admin: Session;
  /** View and create on A and B, nothing else: creates Bs at the same time as the admin. */
  clerk: Session;
  /** View on A only. */
  viewer: Session;
  /** Process settings: read. */
  reader: Session;
  /** No grant at all. */
  stranger: Session;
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
    const grant = (type: string, actions: string[]) => ({
      resource: { type: 'composite', id: `doc.${type}` },
      actions: actions.map((action) => ({
        action,
        policy: {
          type: 'composite',
          scopes: action === 'create' ? {} : { records: 'erp.all' },
        },
      })),
    });
    const sets: Record<string, unknown[]> = {
      clerk: [grant('A', ['view']), grant('B', ['view', 'create'])],
      viewer: [grant('A', ['view'])],
      reader: [
        {
          resource: { type: 'settings', id: 'process' },
          actions: [{ action: 'read' }],
        },
      ],
    };
    for (const [key, grants] of Object.entries(sets))
      await authz.permissionSets.create({ key, grants: grants as never });
    const sessions: Record<string, Session> = {};
    for (const name of ['clerk', 'viewer', 'reader', 'stranger']) {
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
      if (name in sets)
        await authz.permissionSets.assign({
          permissionSet: name,
          subject: { type: 'user', id },
        });
      sessions[name] = await signIn(testApp, { username, password: PASSWORD });
    }
    return {
      admin,
      clerk: sessions.clerk!,
      viewer: sessions.viewer!,
      reader: sessions.reader!,
      stranger: sessions.stranger!,
    };
  })();
  return built;
}

async function created(reply: Reply): Promise<string> {
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 201,
  });
  return reply.body.data!.id!;
}

/** A with one line of `qty`, approved through Gửi duyệt (no flow: approved at once). */
async function approvedA(admin: Session, qty = 100): Promise<string> {
  const id = await created(
    await api(admin, '/documents/A/records', {
      values: { title: `A ${qty}` },
      lines: { items: [{ values: { product: 'P1', qty } }] },
    }),
  );
  expect(await step(admin, 'A', id, 'submit')).toMatchObject({
    status: 200,
    body: { data: { status: 'approved' } },
  });
  return id;
}

async function lineOf(admin: Session, a: string): Promise<string> {
  const read = await api(admin, `/documents/A/records/${a}`);
  return String(
    (read.body.data!.lines as Record<string, { id: string }[]>).items[0]!.id,
  );
}

/** A B taking `qty` from A's line; without `qty`, the default lines. */
function createB(
  session: Session,
  a: string,
  line?: string,
  qty?: number,
): Promise<Reply> {
  return api(session, '/documents/B/records', {
    values: {},
    sources: [{ type: 'A', id: a }],
    ...(line && qty !== undefined
      ? {
          lines: {
            items: [
              {
                values: { product: 'P1', qty },
                source: { type: 'A', id: a, lineId: line },
              },
            ],
          },
        }
      : {}),
  });
}

function step(
  session: Session,
  type: string,
  id: string,
  transition: string,
  input: Record<string, unknown> = {},
): Promise<Reply> {
  return api(
    session,
    `/documents/${type}/records/${id}/transitions/${transition}`,
    input,
  );
}

async function statusOf(
  connection: DatabaseConnection,
  collection: string,
  id: string,
): Promise<{ status: string; progress: number | null }> {
  const row = await connection.query
    .selectFrom(collection)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  const progress = collection === 'testDocA' ? row?.progressB : row?.progressC;
  return {
    status: String(row?.status),
    progress:
      progress === null || progress === undefined ? null : Number(progress),
  };
}

async function eventually<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs = 15_000,
): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > until) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const auditRows = (
  connection: DatabaseConnection,
  objectType: string,
  objectId: string,
) =>
  connection.query
    .selectFrom('auditEvents')
    .select(['action', 'actorType', 'actorId', 'changes', 'reason'])
    .where('objectType', '=', objectType)
    .where('objectId', '=', objectId)
    .orderBy('occurredAt')
    .orderBy('id')
    .execute<{
      action: string;
      actorType: string;
      actorId: string | null;
      changes: unknown;
      reason: string | null;
    }>();
const json = (value: unknown): Record<string, unknown> =>
  (typeof value === 'string' ? JSON.parse(value) : value) as Record<
    string,
    unknown
  >;

test('the state and action table of process.md, cell by cell', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  type State =
    | 'draft'
    | 'review'
    | 'returned'
    | 'approved'
    | 'active'
    | 'paused'
    | 'completed'
    | 'closed'
    | 'cancelled';
  /** An A in `state`; from Đang thực hiện on, with a B below it (a draft, or approved for Hoàn tất). */
  const inState = async (state: State): Promise<string> => {
    if (['draft', 'review', 'returned', 'cancelled'].includes(state)) {
      const id = await created(
        await api(admin, '/documents/A/records', {
          values: { title: state },
          lines: { items: [{ values: { product: 'P1', qty: 10 } }] },
        }),
      );
      if (state === 'cancelled') {
        // Frappe refuses docstatus 0 to 2: a draft is deleted, so it is approved before it is cancelled.
        expect((await step(admin, 'A', id, 'submit')).status).toBe(200);
        expect(
          (await step(admin, 'A', id, 'cancel', { reason: 'r' })).status,
        ).toBe(200);
      }
      // Đang duyệt and Bị trả lại belong to the approval flows of phase 9.
      else if (state !== 'draft') await setStatus(connection, typeA, id, state);
      return id;
    }
    const id = await approvedA(admin, 10);
    if (state === 'approved') return id;
    const b = await created(await createB(admin, id));
    expect((await statusOf(connection, 'testDocA', id)).status).toBe('active');
    if (state === 'paused')
      expect((await step(admin, 'A', id, 'pause')).status).toBe(200);
    if (state === 'completed')
      expect((await step(admin, 'B', b, 'submit')).status).toBe(200);
    if (state === 'closed')
      expect(
        (await step(admin, 'A', id, 'close', { reason: 'đủ rồi' })).status,
      ).toBe(200);
    expect((await statusOf(connection, 'testDocA', id)).status).toBe(state);
    return id;
  };
  const actions = {
    delete: (id: string) =>
      api(admin, `/documents/A/records/${id}`, undefined, 'DELETE'),
    cancel: (id: string) => step(admin, 'A', id, 'cancel', { reason: 'r' }),
    close: (id: string) => step(admin, 'A', id, 'close', { reason: 'r' }),
    update: (id: string) =>
      api(
        admin,
        `/documents/A/records/${id}`,
        { values: { note: 'n' } },
        'PATCH',
      ),
    createFrom: (id: string) => createB(admin, id),
  };
  // process.md, "Huỷ, Đóng, Xoá" and "Phần thực hiện": true where the action is allowed.
  const table: Record<State, Record<keyof typeof actions, boolean>> = {
    draft: {
      delete: true,
      cancel: false,
      close: false,
      update: true,
      createFrom: false,
    },
    review: {
      delete: false,
      cancel: true,
      close: false,
      update: false,
      createFrom: false,
    },
    returned: {
      delete: true,
      cancel: true,
      close: false,
      update: true,
      createFrom: false,
    },
    approved: {
      delete: false,
      cancel: true,
      close: false,
      update: false,
      createFrom: true,
    },
    active: {
      delete: false,
      cancel: false,
      close: true,
      update: false,
      createFrom: true,
    },
    paused: {
      delete: false,
      cancel: false,
      close: true,
      update: false,
      createFrom: false,
    },
    completed: {
      delete: false,
      cancel: false,
      close: false,
      update: false,
      createFrom: false,
    },
    closed: {
      delete: false,
      cancel: false,
      close: false,
      update: false,
      createFrom: false,
    },
    cancelled: {
      // A cancelled document can be deleted, as in ERPNext (dce55444, 2026-12-05); the table kept the older rule.
      delete: true,
      cancel: false,
      close: false,
      update: false,
      createFrom: false,
    },
  };
  const found: Record<string, Record<string, boolean>> = {};
  for (const [state, row] of Object.entries(table) as [
    State,
    Record<string, boolean>,
  ][]) {
    found[state] = {};
    for (const action of Object.keys(row) as (keyof typeof actions)[]) {
      const id = await inState(state);
      const reply = await actions[action](id);
      expect(reply.status, `${state} ${action}`).toBeLessThan(500);
      found[state][action] = reply.status < 300;
    }
  }
  expect(found).toEqual(table);
  // Huỷ while Tạm dừng is allowed once nothing effective is below it.
  const paused = await inState('paused');
  const below = (await connection.query
    .selectFrom('docLinks')
    .select(['targetKey'])
    .where('sourceKey', '=', `A:${paused}`)
    .where('sourceLineId', 'is', null)
    .executeTakeFirst<{ targetKey: string }>())!.targetKey.slice(2);
  expect(
    (await api(admin, `/documents/B/records/${below}`, undefined, 'DELETE'))
      .status,
  ).toBe(204);
  expect((await statusOf(connection, 'testDocA', paused)).status).toBe(
    'paused',
  );
  expect(
    (await step(admin, 'A', paused, 'cancel', { reason: 'r' })).status,
  ).toBe(200);
  // An effective document below gives the reason, and Đóng without one says to cancel instead.
  const active = await inState('active');
  expect(
    (await step(admin, 'A', active, 'cancel', { reason: 'r' })).body.error
      ?.reason,
  ).toBe('HAS_EFFECTIVE_DESCENDANTS');
  const approved = await inState('approved');
  expect(
    (await step(admin, 'A', approved, 'close', { reason: 'r' })).body.error
      ?.reason,
  ).toBe('INVALID_STEP');
  // The system's steps are nobody's to fire.
  expect((await step(admin, 'A', approved, 'start')).body.error?.reason).toBe(
    'INVALID_STEP',
  );
  expect((await step(admin, 'A', approved, 'nope')).status).toBe(404);
  // 45 cells, each on a document of its own: about a minute on PostgreSQL.
}, 180_000);

test('A 100 with a B of 60 in draft: the next B defaults to 40, and a B past what remains is refused', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp, database);
  const a = await approvedA(admin, 100);
  const line = await lineOf(admin, a);
  await created(await createB(admin, a, line, 60));
  const draft = await api(admin, '/documents/B/draft', {
    sources: [{ type: 'A', id: a }],
  });
  expect(draft.status).toBe(200);
  const data = draft.body.data as {
    values: Record<string, unknown>;
    lines: { items: { values: { qty: number; product: string } }[] };
    room: { remaining: number; allocated: number; limit: number }[];
  };
  // The header copies A's title; the line what remains of A's line, the 60 of the draft included.
  expect(data.values.title).toBe('A 100');
  expect(data.lines.items.map((item) => item.values)).toEqual([
    { product: 'P1', qty: 40 },
  ]);
  expect(data.room[0]).toMatchObject({
    allocated: 60,
    remaining: 40,
    limit: 40,
  });
  // Created without lines, B2 takes those 40.
  const b2 = await createB(admin, a);
  await created(b2);
  expect(
    (b2.body.data!.lines as { items: { qty: number }[] }).items.map(
      (item) => item.qty,
    ),
  ).toEqual([40]);
  // Nothing remains: a B of 1 is refused, naming the line.
  const over = await createB(admin, a, line, 1);
  expect(over.status).toBe(400);
  expect(over.body.error?.reason).toBe('QUANTITY_EXCEEDED');
  expect(over.body.error?.fieldViolations?.[0]?.field).toBe(
    'lines.items.0.qty',
  );
});

test('two people creating a B of 60 from A 100 at the same time: one is refused', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, clerk } = await world(app, testApp, database);
  const a = await approvedA(admin, 100);
  const line = await lineOf(admin, a);
  const replies = await Promise.all([
    createB(admin, a, line, 60),
    createB(clerk, a, line, 60),
  ]);
  expect(replies.map((reply) => reply.status).sort()).toEqual([201, 400]);
  expect(
    replies.find((reply) => reply.status === 400)!.body.error?.reason,
  ).toBe('QUANTITY_EXCEEDED');
  const links = await connection.query
    .selectFrom('docLinks')
    .select(['quantity'])
    .where('sourceKey', '=', `A:${a}`)
    .where('sourceLineId', '=', line)
    .execute<{ quantity: unknown }>();
  expect(links.map((row) => Number(row.quantity))).toEqual([60]);
});

test('a 5% overrun when the parameter allows it, and a parameter change leaves the rules of older documents alone', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const before = await approvedA(admin, 100);
  const current = await api(admin, '/process/types/A');
  const expectedVersion = Number(
    (current.body.data!.parameterVersion as { version: number } | null)
      ?.version ?? 0,
  );
  const saved = await api(
    admin,
    '/process/types/A/parameters',
    { values: { overrunB: 5 }, expectedVersion },
    'PUT',
  );
  expect(saved.status).toBe(200);
  // A save over a version that moved on is refused.
  expect(
    (
      await api(
        admin,
        '/process/types/A/parameters',
        { values: { overrunB: 6 }, expectedVersion },
        'PUT',
      )
    ).status,
  ).toBe(409);
  // Out of bounds is refused with the parameter named.
  expect(
    (
      await api(
        admin,
        '/process/types/A/parameters',
        { values: { overrunB: 101 }, expectedVersion: expectedVersion + 1 },
        'PUT',
      )
    ).body.error?.reason,
  ).toBe('INVALID_VALUE');
  const after = await approvedA(admin, 100);
  // The new A took the new version; the older one keeps none (the declared default, 0%).
  const rows = await connection.query
    .selectFrom('testDocA')
    .select(['id', 'paramVersionId'])
    .where('id', 'in', [before, after])
    .execute<{ id: string; paramVersionId: string | null }>();
  const byId = new Map(rows.map((row) => [row.id, row.paramVersionId]));
  expect(byId.get(after)).toBe(saved.body.data!.id);
  expect(byId.get(before)).not.toBe(saved.body.data!.id);
  const afterLine = await lineOf(admin, after);
  expect((await createB(admin, after, afterLine, 106)).body.error?.reason).toBe(
    'QUANTITY_EXCEEDED',
  );
  await created(await createB(admin, after, afterLine, 105));
  const beforeLine = await lineOf(admin, before);
  expect(
    (await createB(admin, before, beforeLine, 101)).body.error?.reason,
  ).toBe('QUANTITY_EXCEEDED');
  await created(await createB(admin, before, beforeLine, 100));
  // The page of a document shows the parameters of its own version.
  const view = await api(admin, `/documents/A/records/${after}/process`);
  expect(view.body.data!.parameters).toMatchObject({ values: { overrunB: 5 } });
  // The audit row lists the change, old → new.
  const audit = await auditRows(connection, 'process.parameters', 'A');
  const update = audit.find(
    (row) => row.action === 'process.parametersUpdate',
  )!;
  expect(json(update.changes).fields).toMatchObject({
    overrunB: { from: 0, to: 5 },
  });
});

test('the first B starts A, cancelling every B returns it to Đã duyệt, and the system is named with the cause', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const a = await approvedA(admin, 100);
  const line = await lineOf(admin, a);
  // Even a draft B starts A (process.md: "kể cả bản nháp").
  const b1 = await created(await createB(admin, a, line, 30));
  expect(await statusOf(connection, 'testDocA', a)).toEqual({
    status: 'active',
    progress: 0,
  });
  const b2 = await created(await createB(admin, a, line, 20));
  // A draft cannot be cancelled (Frappe, document.py:1809): b1 is approved first, then cancelled.
  expect(
    (await step(admin, 'B', b1, 'cancel', { reason: 'nhầm' })).status,
  ).toBe(400);
  expect((await step(admin, 'B', b1, 'submit')).status).toBe(200);
  expect(
    (await step(admin, 'B', b1, 'cancel', { reason: 'nhầm' })).status,
  ).toBe(200);
  expect((await statusOf(connection, 'testDocA', a)).status).toBe('active');
  // Deleting the last draft takes it back to Đã duyệt as well.
  expect(
    (await api(admin, `/documents/B/records/${b2}`, undefined, 'DELETE'))
      .status,
  ).toBe(204);
  expect((await statusOf(connection, 'testDocA', a)).status).toBe('approved');
  const audit = await auditRows(connection, 'A', a);
  const steps = audit
    .filter((row) => row.action === 'record.transition')
    .map((row) => ({
      actorType: row.actorType,
      transition: (json(row.changes).details as { transition: string })
        .transition,
      cause: (json(row.changes).details as { cause?: { id: string } }).cause
        ?.id,
    }));
  expect(steps).toEqual([
    { actorType: 'user', transition: 'submit', cause: undefined },
    { actorType: 'system', transition: 'start', cause: b1 },
    { actorType: 'system', transition: 'revert', cause: b2 },
  ]);
  // B's cancel is a record.cancel row with its reason.
  const cancel = (await auditRows(connection, 'B', b1)).find(
    (row) => row.action === 'record.cancel',
  )!;
  expect(cancel).toMatchObject({ actorType: 'user', reason: 'nhầm' });
  expect(json(cancel.changes).fields).toEqual({
    status: { from: 'approved', to: 'cancelled' },
  });
});

test('A completes when its Bs count for all of it, and cancelling one B takes it back to Đang thực hiện', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const a = await approvedA(admin, 100);
  const line = await lineOf(admin, a);
  const b1 = await created(await createB(admin, a, line, 60));
  const b2 = await created(await createB(admin, a, line, 40));
  // Drafts do not count toward progress.
  expect(await statusOf(connection, 'testDocA', a)).toEqual({
    status: 'active',
    progress: 0,
  });
  expect((await step(admin, 'B', b1, 'submit')).status).toBe(200);
  expect(await statusOf(connection, 'testDocA', a)).toEqual({
    status: 'active',
    progress: 60,
  });
  expect((await step(admin, 'B', b2, 'submit')).status).toBe(200);
  expect(await statusOf(connection, 'testDocA', a)).toEqual({
    status: 'completed',
    progress: 100,
  });
  // The list filters and sorts on the stored progress.
  const listed = await api(
    admin,
    `/documents/A/records?filter=${encodeURIComponent(
      JSON.stringify([{ field: 'progressB', op: 'gte', value: 100 }]),
    )}&sort=-progressB`,
  );
  expect(listed.status).toBe(200);
  expect(
    (listed.body.data!.items as { id: string }[]).map((item) => item.id),
  ).toContain(a);
  expect((await step(admin, 'B', b2, 'cancel', { reason: 'trả' })).status).toBe(
    200,
  );
  expect(await statusOf(connection, 'testDocA', a)).toEqual({
    status: 'active',
    progress: 60,
  });
  // The process of A, as its page reads it.
  const view = await api(admin, `/documents/A/records/${a}/process`);
  expect(view.body.data).toMatchObject({
    status: 'active',
    lifecycle: 'doc.A.v1',
    progress: [{ key: 'b', type: 'B', percent: 60 }],
  });
  const names = (
    view.body.data!.transitions as { name: string; allowed: boolean }[]
  ).map((item) => `${item.name}:${item.allowed}`);
  expect(names).toEqual(expect.arrayContaining(['pause:true', 'close:true']));
  expect(names).not.toContain('cancel:true');
});

test('an A with nothing to measure is done by its first counted B, as a part by count is (process.md, Hoàn tất)', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  // No line at all, and a line of quantity 0: neither has anything to measure.
  for (const lines of [[], [{ values: { product: 'P1', qty: 0 } }]]) {
    const a = await created(
      await api(admin, '/documents/A/records', {
        values: { title: 'A không đo được' },
        lines: { items: lines },
      }),
    );
    expect((await step(admin, 'A', a, 'submit')).status).toBe(200);
    const b = await created(await createB(admin, a));
    // A draft B starts A but does not count yet.
    expect(await statusOf(connection, 'testDocA', a)).toEqual({
      status: 'active',
      progress: 0,
    });
    expect((await step(admin, 'B', b, 'submit')).status).toBe(200);
    expect(await statusOf(connection, 'testDocA', a)).toEqual({
      status: 'completed',
      progress: 100,
    });
    // Cancelling the only B takes A back, step by step, to Đã duyệt.
    expect(
      (await step(admin, 'B', b, 'cancel', { reason: 'trả' })).status,
    ).toBe(200);
    expect(await statusOf(connection, 'testDocA', a)).toEqual({
      status: 'approved',
      progress: 0,
    });
  }
});

test('Tạm dừng blocks new Bs, and Tiếp tục returns to the step that fits what is below', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const a = await approvedA(admin, 100);
  const line = await lineOf(admin, a);
  const b1 = await created(await createB(admin, a, line, 30));
  expect((await step(admin, 'B', b1, 'submit')).status).toBe(200);
  expect(
    (await step(admin, 'A', a, 'pause', { reason: 'chờ hàng' })).status,
  ).toBe(200);
  expect((await createB(admin, a, line, 10)).body.error?.reason).toBe(
    'SOURCE_NOT_READY',
  );
  // Cancelling a B while paused keeps Tạm dừng.
  expect((await step(admin, 'B', b1, 'cancel', { reason: 'r' })).status).toBe(
    200,
  );
  expect((await statusOf(connection, 'testDocA', a)).status).toBe('paused');
  // Nothing effective below: Tiếp tục ends at Đã duyệt.
  expect(await step(admin, 'A', a, 'resume')).toMatchObject({
    status: 200,
    body: { data: { status: 'approved' } },
  });
  // With an effective B below: back to Đang thực hiện.
  await created(await createB(admin, a, line, 10));
  expect((await step(admin, 'A', a, 'pause')).status).toBe(200);
  expect(await step(admin, 'A', a, 'resume')).toMatchObject({
    status: 200,
    body: { data: { status: 'active' } },
  });
  // A stale page is refused.
  const version = Number(
    (await api(admin, `/documents/A/records/${a}/process`)).body.data!.version,
  );
  expect(
    (await step(admin, 'A', a, 'pause', { expectVersion: version - 1 })).status,
  ).toBe(409);
  expect(
    (await step(admin, 'A', a, 'pause', { expectVersion: version })).status,
  ).toBe(200);
});

test('a follow-up action that fails 3 times shows in the run history, and running it again succeeds', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, reader } = await world(app, testApp, database);
  const a = await approvedA(admin, 10);
  const b = await created(await createB(admin, a));
  followUpProbe.reset(3);
  expect((await step(admin, 'B', b, 'submit')).status).toBe(200);
  const runOf = () =>
    connection.query
      .selectFrom('lifecycleEffectRuns')
      .select(['id', 'status', 'attempts', 'effect'])
      .where('lifecycle', '=', 'doc.B.v1')
      .where('recordId', '=', b)
      .executeTakeFirst<{
        id: string;
        status: string;
        attempts: number;
        effect: string;
      }>();
  const failed = await eventually(runOf, (run) => run?.status === 'failed');
  expect(failed).toMatchObject({
    status: 'failed',
    attempts: 3,
    effect: 'doc.B.notify',
  });
  // The transition stays: B is approved, and A counts it.
  expect((await statusOf(connection, 'testDocB', b)).status).toBe('approved');
  const history = await api(admin, '/process/types/B/runs?failed=true');
  expect(history.status).toBe(200);
  const items = history.body.data!.items as {
    id: string;
    failedFollowUps: number;
  }[];
  expect(items.find((item) => item.id === b)).toMatchObject({
    failedFollowUps: 1,
  });
  // Chạy lại needs the parameters action.
  expect(
    (await api(reader, `/process/effectRuns/${failed!.id}/retry`, {})).status,
  ).toBe(403);
  const retried = await api(
    admin,
    `/process/effectRuns/${failed!.id}/retry`,
    {},
  );
  expect(retried.status).toBe(200);
  const done = await eventually(runOf, (run) => run?.status === 'succeeded');
  expect(done?.status).toBe('succeeded');
  const calls = followUpProbe.calls.filter((call) => call.id === b);
  expect(calls.map((call) => call.attempt)).toEqual([1, 2, 3, 4]);
  expect(new Set(calls.map((call) => call.key)).size).toBe(1);
  // Running a run that did not fail is refused.
  expect(
    (await api(admin, `/process/effectRuns/${failed!.id}/retry`, {})).body.error
      ?.reason,
  ).toBe('RUN_NOT_FAILED');
  // A run that does not exist is a 404.
  const missing = await api(
    admin,
    '/process/effectRuns/999999999999/retry',
    {},
  );
  expect(missing.status).toBe(404);
  expect(missing.body.error?.reason).toBe('RUN_NOT_FOUND');
  const audit = await auditRows(connection, 'B', b);
  expect(audit.map((row) => row.action)).toContain('process.runRetry');
  followUpProbe.reset();
});

test('duplicating a cancelled A gives a new number in Nháp, and a duplicated B has no source', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const a = await created(
    await api(admin, '/documents/A/records', {
      values: { title: 'A gốc', amount: 5 },
      lines: { items: [{ values: { product: 'P9', qty: 7 } }] },
    }),
  );
  expect((await step(admin, 'A', a, 'submit')).status).toBe(200);
  expect((await step(admin, 'A', a, 'cancel', { reason: 'r' })).status).toBe(
    200,
  );
  const copy = await api(admin, `/documents/A/records/${a}/duplicate`, {});
  const copyId = await created(copy);
  const original = await api(admin, `/documents/A/records/${a}`);
  expect(copy.body.data).toMatchObject({ status: 'draft', title: 'A gốc' });
  expect(copy.body.data!.number).not.toBe(original.body.data!.number);
  const read = await api(admin, `/documents/A/records/${copyId}`);
  expect(
    (
      read.body.data!.lines as { items: { product: string; qty: number }[] }
    ).items.map((item) => ({ product: item.product, qty: item.qty })),
  ).toEqual([{ product: 'P9', qty: 7 }]);
  // A B created from an A, cancelled, duplicated: no link to the A.
  const source = await approvedA(admin, 10);
  const b = await created(await createB(admin, source));
  expect((await step(admin, 'B', b, 'submit')).status).toBe(200);
  expect((await step(admin, 'B', b, 'cancel', { reason: 'r' })).status).toBe(
    200,
  );
  const bCopy = await created(
    await api(admin, `/documents/B/records/${b}/duplicate`, {}),
  );
  const links = await connection.query
    .selectFrom('docLinks')
    .select(['sourceKey'])
    .where('targetKey', '=', `B:${bCopy}`)
    .execute();
  expect(links).toEqual([]);
  const audit = await auditRows(connection, 'B', bCopy);
  expect(json(audit[0]!.changes).details).toMatchObject({ duplicateOf: b });
});

test('the process routes need a session, the process settings and the document', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, viewer, reader, stranger } = await world(
    app,
    testApp,
    database,
  );
  const a = await approvedA(admin, 10);
  for (const path of [
    '/process/types',
    '/process/types/A',
    '/process/types/A/runs',
  ])
    expect((await testApp.request(path)).status).toBe(401);
  expect(
    (
      await testApp.request(`/documents/A/records/${a}/transitions/pause`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
        },
        body: '{}',
      })
    ).status,
  ).toBe(401);
  expect((await api(stranger, '/process/types')).status).toBe(403);
  const listed = await api(reader, '/process/types');
  expect(listed.status).toBe(200);
  // Counted in two grouped queries over all types: a type with no flow and no run in approval answers 0 and 0.
  const typeA = (
    listed.body.data as unknown as {
      type: string;
      flowCount: number;
      waitingCount: number;
    }[]
  ).find((item) => item.type === 'A');
  expect(typeA).toMatchObject({ flowCount: 0, waitingCount: 0 });
  const detail = await api(reader, '/process/types/A');
  expect(detail.status).toBe(200);
  expect(detail.body.data).toMatchObject({
    type: 'A',
    processVersion: 1,
    parts: [{ key: 'b', type: 'B', overrun: 'overrunB' }],
    approval: { submitLabel: 'confirm', flows: [] },
  });
  expect((detail.body.data!.diagram as { mermaid: string }).mermaid).toContain(
    'active',
  );
  // The diagram offers the parameter editor where a parameter governs: a part's overrun on the execution step.
  expect(
    (
      detail.body.data!.diagram as {
        description: { parameterConfiguration?: unknown };
      }
    ).description.parameterConfiguration,
  ).toMatchObject({
    groups: [
      {
        key: 'process',
        fields: {
          overrunB: { type: 'number', bindings: [{ state: 'active' }] },
        },
      },
    ],
  });
  expect(
    (
      await api(
        reader,
        '/process/types/A/parameters',
        { values: { overrunB: 1 }, expectedVersion: 0 },
        'PUT',
      )
    ).status,
  ).toBe(403);
  // The run history lists only what the caller may view: nothing of A for a reader without a role on A, and all of it
  // for the administrator.
  const theirs = await api(reader, '/process/types/A/runs');
  expect(theirs.status).toBe(200);
  expect(theirs.body.data!.items).toEqual([]);
  const all = await api(admin, '/process/types/A/runs?status=approved');
  expect(
    (all.body.data!.items as { id: string }[]).map((item) => item.id),
  ).toContain(a);
  // One run reads with who took each step, by name.
  const run = await api(admin, `/process/types/A/runs/${a}`);
  expect(run.status).toBe(200);
  const actors = run.body.data!.actors as Record<string, string>;
  const history = run.body.data!.history as { actorId: string }[];
  expect(history.length).toBeGreaterThan(0);
  expect(Object.keys(actors)).toContain(history[0]!.actorId);
  // A step needs its action: view alone is 403, nothing at all is 404.
  expect((await step(viewer, 'A', a, 'pause')).status).toBe(403);
  expect((await step(stranger, 'A', a, 'pause')).status).toBe(404);
  expect(
    (await api(stranger, `/documents/A/records/${a}/process`)).status,
  ).toBe(404);
  const view = await api(viewer, `/documents/A/records/${a}/process`);
  expect(view.status).toBe(200);
  // The viewer sees why the buttons are off: the roles do not give the action.
  expect(
    (
      view.body.data!.transitions as { name: string; permitted: boolean }[]
    ).every((item) => !item.permitted),
  ).toBe(true);
});

test('the approval seam: with a flow, Gửi duyệt goes to Đang duyệt and the approver’s decision approves', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, viewer } = await world(app, testApp, database);
  // The real gate (server/approval): one level, approved by the holders of the role "viewer". Turned off at the end, so
  // the other tests of this file submit to the default flow, which has no level and approves at once.
  const approval = app.container.resolve(approvalServiceToken);
  // Who saves the flow only goes to the audit trail here.
  const adminId = 'seam-admin';
  const flowId = await approval.createFlow(adminId, {
    type: 'A',
    title: 'seam',
    definition: {
      levels: [
        {
          title: 'L1',
          groups: [{ sources: [{ kind: 'role', role: 'viewer' }] }],
        },
      ],
    },
  });
  try {
    const a = await created(
      await api(admin, '/documents/A/records', { values: { title: 'gate' } }),
    );
    expect(await step(admin, 'A', a, 'submit')).toMatchObject({
      body: { data: { status: 'review' } },
    });
    expect((await step(admin, 'A', a, 'approve')).body.error?.reason).toBe(
      'INVALID_STEP',
    );
    // Rút lại is a person's, with the submit action, while nobody decided.
    expect(await step(admin, 'A', a, 'withdraw')).toMatchObject({
      body: { data: { status: 'draft' } },
    });
    expect((await step(admin, 'A', a, 'submit')).status).toBe(200);
    const tasks = await api(viewer, '/approvals/tasks');
    const task = (
      tasks.body.data as unknown as {
        items: { taskId: string; recordId: string }[];
      }
    ).items.find((item) => item.recordId === a)!;
    expect(
      (await api(viewer, `/approvals/tasks/${task.taskId}/approve`, {})).status,
    ).toBe(200);
    expect((await statusOf(connection, 'testDocA', a)).status).toBe('approved');
    const registry = await connection.query
      .selectFrom('docRegistry')
      .select(['status'])
      .where('key', '=', `A:${a}`)
      .executeTakeFirst<{ status: string }>();
    expect(registry?.status).toBe('approved');
  } finally {
    const flow = await approval.getFlow(flowId);
    await approval.updateFlow(adminId, flowId, {
      active: false,
      expectedVersion: flow.version,
    });
  }
});

test('settling a document costs the same number of queries for 1 and for 20 documents below it', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin } = await world(app, testApp, database);
  const engine = app.container.resolve(processEngineToken);
  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  const settle = engine.settle.bind(engine);
  let depth = 0;
  let count = 0;
  const listener = () => {
    if (depth > 0) count += 1;
  };
  engine.settle = async (tx, keys, cause) => {
    depth += 1;
    try {
      return await settle(tx, keys, cause);
    } finally {
      depth -= 1;
    }
  };
  knex.on('query', listener);
  try {
    const measure = async (below: number) => {
      const a = await approvedA(admin, 1000);
      const line = await lineOf(admin, a);
      for (let index = 0; index < below; index += 1)
        await created(await createB(admin, a, line, 1));
      const counts: number[] = [];
      for (let run = 0; run < 3; run += 1) {
        count = 0;
        await created(await createB(admin, a, line, 1));
        counts.push(count);
      }
      return Math.min(...counts);
    };
    const one = await measure(1);
    const twenty = await measure(20);
    expect(twenty).toBe(one);
    // A lock, one aggregate for every part, the sources and their tracked lines.
    expect(one).toBeLessThanOrEqual(4);
  } finally {
    knex.off('query', listener);
    engine.settle = settle;
  }
});

test('every registered type has its lifecycle, and B builds on A with lines', async ({
  app,
  testApp,
  database,
}) => {
  await world(app, testApp, database);
  const engine = app.container.resolve(processEngineToken);
  const names = engine.runtime.names();
  for (const type of app.container.resolve(documentRegistryToken).list())
    if (type.kind === 'document') expect(names).toContain(`doc.${type.key}.v1`);
  // Types without an execution part end at Đã duyệt: no Tạm dừng.
  const states = engine.runtime
    .describe('doc.D.v1')
    .states.map((state) => state.name);
  expect(states).not.toContain('paused');
});

test('the overview reads: sample documents, who approves today for a sample, the 30-day figures and the delegation preview', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, viewer, reader, stranger } = await world(
    app,
    testApp,
    database,
  );
  const adminId = admin.user.id;
  const approverId = viewer.user.id;
  const tag = `RES${randomUUID().slice(0, 6)}`;
  const created = await api(admin, '/documents/A/records', {
    values: { title: tag },
    lines: { items: [{ values: { product: 'P1', qty: 5 } }] },
  });
  expect(created.status).toBe(201);
  const id = created.body.data!.id!;
  const flowReply = await api(admin, '/approvals/flows', {
    type: 'A',
    title: tag,
    definition: {
      conditions: [{ field: 'title', op: 'eq', value: tag }],
      levels: [
        {
          title: 'Bước một',
          groups: [{ sources: [{ kind: 'user', userIds: [approverId] }] }],
        },
      ],
    },
  });
  expect(flowReply.status).toBe(200);
  const anonymous = (path: string, body: unknown) =>
    testApp.request(path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
      },
      body: JSON.stringify(body),
    });

  // Sample documents: no session 401, no process grant 403, a reader may ask.
  expect(
    (await testApp.request('/process/types/A/sampleDocuments')).status,
  ).toBe(401);
  expect((await api(stranger, '/process/types/A/sampleDocuments')).status).toBe(
    403,
  );
  const samples = await api(admin, '/process/types/A/sampleDocuments');
  expect(samples.status).toBe(200);
  expect(
    (samples.body.data as unknown as { id: string }[]).map((item) => item.id),
  ).toContain(id);
  expect((await api(reader, '/process/types/A/sampleDocuments')).status).toBe(
    200,
  );

  // Who approves today: the flow whose condition the sample meets, approvers by name.
  const resolvePath = '/process/types/A/resolve';
  expect((await anonymous(resolvePath, { documentId: id })).status).toBe(401);
  expect((await api(stranger, resolvePath, { documentId: id })).status).toBe(
    403,
  );
  // A reader with no view of A does not learn that the document exists.
  expect((await api(reader, resolvePath, { documentId: id })).status).toBe(404);
  const resolved = await api(admin, resolvePath, { documentId: id });
  expect(resolved.status).toBe(200);
  expect(resolved.body.data).toMatchObject({
    flow: { title: tag },
    sample: { id },
    levels: [
      {
        index: 0,
        title: 'Bước một',
        status: 'waiting',
        groups: [{ members: [{ id: approverId }] }],
      },
    ],
  });
  // A draft definition replaces the saved levels without saving anything.
  const draft = await api(admin, resolvePath, {
    documentId: id,
    definition: {
      levels: [
        {
          title: 'Chưa lưu',
          groups: [{ sources: [{ kind: 'user', userIds: [approverId] }] }],
        },
      ],
    },
  });
  expect({ s: draft.status, e: draft.body.error }).toMatchObject({ s: 200 });
  expect(draft.body.data).toMatchObject({ levels: [{ title: 'Chưa lưu' }] });
  expect(
    (
      await api(admin, resolvePath, {
        documentId: id,
        definition: { levels: 5 },
      })
    ).status,
  ).toBe(400);
  expect((await api(admin, resolvePath, { documentId: 'nope' })).status).toBe(
    404,
  );
  // No document at all: the typed values stand for it, and the submitter is who was chosen.
  const typed = await api(admin, resolvePath, {
    values: { title: tag },
    submitterId: admin.user.id,
  });
  expect(typed.status).toBe(200);
  expect(typed.body.data).toMatchObject({
    flow: { title: tag },
    sample: null,
    levels: [{ groups: [{ members: [{ id: approverId }] }] }],
  });
  // Values that miss the flow's condition take another flow (the default: no levels here).
  const other = await api(admin, resolvePath, {
    values: { title: 'something else' },
  });
  expect(other.body.data).toMatchObject({
    flow: { title: expect.not.stringMatching(tag) },
  });
  // Values override the document's own, so a sample document can be tried with another amount.
  const override = await api(admin, resolvePath, {
    documentId: id,
    values: { title: 'something else' },
  });
  expect(override.body.data).toMatchObject({
    flow: { title: expect.not.stringMatching(tag) },
  });
  // Neither a document nor values is refused; so is a draft that is not a flow.
  expect((await api(admin, resolvePath, {})).status).toBe(400);
  // A reader may try values (it names no document), a stranger may not, nobody without a session.
  expect(
    (await api(reader, resolvePath, { values: { title: tag } })).status,
  ).toBe(200);
  expect(
    (await api(stranger, resolvePath, { values: { title: tag } })).status,
  ).toBe(403);
  expect(
    (await anonymous(resolvePath, { values: { title: tag } })).status,
  ).toBe(401);

  // The 30-day figures and the counts of the run history.
  const detail = await api(admin, '/process/types/A');
  expect(detail.body.data).toMatchObject({
    stats: {
      waitingCount: expect.any(Number),
      approvedCount30d: expect.any(Number),
    },
    statusCounts: expect.anything(),
  });
  const runs = await api(admin, '/process/types/A/runs');
  expect(runs.body.data).toMatchObject({
    counts: { waiting: expect.any(Number), failed: expect.any(Number) },
  });

  // Delegation preview: writes nothing; the same person is refused; no `delegations` is 403.
  const preview = '/approvals/admin/delegations/preview';
  const body = {
    fromUserId: adminId,
    toUserId: reader.user.id,
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    endsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
  };
  const before = await api(admin, '/approvals/admin/delegations');
  const shown = await api(admin, preview, body);
  expect(shown.status).toBe(200);
  expect(shown.body.data).toMatchObject({
    overlap: false,
    moving: { total: expect.any(Number) },
  });
  expect((await api(admin, '/approvals/admin/delegations')).body.data).toEqual(
    before.body.data,
  );
  expect(
    (await api(admin, preview, { ...body, toUserId: adminId })).status,
  ).toBe(400);
  expect((await api(reader, preview, body)).status).toBe(403);
  expect((await anonymous(preview, body)).status).toBe(401);
});

test('the flow design reads: value counts, step stats, impact of a draft, role and template suggestions', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, viewer, reader, stranger } = await world(
    app,
    testApp,
    database,
  );
  const tag = `DSN${randomUUID().slice(0, 6)}`;
  for (const amount of [10, 20, 30, 400]) {
    const made = await api(admin, '/documents/A/records', {
      values: { title: tag, amount },
      lines: { items: [{ values: { product: 'P1', qty: 1 } }] },
    });
    expect(made.status).toBe(201);
  }
  const anonymous = (path: string, body?: unknown) =>
    testApp.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  // The figures of one field: a number as cells, a text as values; an unknown field is refused.
  const counts = '/process/types/A/valueCounts';
  expect((await anonymous(`${counts}?field=amount`)).status).toBe(401);
  expect((await api(stranger, `${counts}?field=amount`)).status).toBe(403);
  const numeric = await api(admin, `${counts}?field=amount`);
  expect(numeric.status).toBe(200);
  expect(numeric.body.data).toMatchObject({
    field: 'amount',
    kind: 'decimal',
    buckets: expect.any(Array),
  });
  // Other tests of the file leave documents too: the spread covers at least the four made here.
  expect(numeric.body.data!.min as number).toBeLessThanOrEqual(10);
  expect(numeric.body.data!.max as number).toBeGreaterThanOrEqual(400);
  expect(
    (numeric.body.data!.buckets as { count: number }[]).reduce(
      (sum, cell) => sum + cell.count,
      0,
    ),
  ).toBeGreaterThanOrEqual(4);
  const texts = await api(reader, `${counts}?field=title`);
  expect(texts.status).toBe(200);
  expect(texts.body.data).toMatchObject({
    values: expect.arrayContaining([{ value: tag, count: 4 }]),
  });
  expect((await api(admin, `${counts}?field=nope`)).status).toBe(400);
  expect(
    (await api(admin, '/process/types/Z/valueCounts?field=a')).status,
  ).toBe(404);

  // Step figures: readable by whoever reads the process.
  const stats = '/process/types/A/stepStats';
  expect((await anonymous(stats)).status).toBe(401);
  expect((await api(stranger, stats)).status).toBe(403);
  expect((await api(reader, stats)).status).toBe(200);
  expect((await api(admin, stats)).body.data).toMatchObject({
    windowDays: 30,
    steps: expect.any(Array),
    people: expect.any(Array),
  });

  // The impact of a draft: lanes counted, nothing saved; it needs the right to edit flows.
  const impact = '/process/types/A/impact';
  const draft = {
    flows: [
      {
        key: 'big',
        isDefault: false,
        title: 'Lớn',
        definition: {
          conditions: [{ field: 'amount', op: 'gte', value: 100 }],
          levels: [
            {
              title: 'Bước một',
              groups: [
                { sources: [{ kind: 'user', userIds: [viewer.user.id] }] },
              ],
            },
          ],
        },
      },
      {
        key: 'rest',
        isDefault: true,
        definition: { conditions: [], levels: [] },
      },
    ],
  };
  expect((await anonymous(impact, draft)).status).toBe(401);
  expect((await api(stranger, impact, draft)).status).toBe(403);
  expect((await api(reader, impact, draft)).status).toBe(403);
  const shown = await api(admin, impact, draft);
  expect(shown.status).toBe(200);
  const lanes = shown.body.data!.lanes as { key: string; count: number }[];
  expect(
    lanes.find((lane) => lane.key === 'big')!.count,
  ).toBeGreaterThanOrEqual(1);
  expect(lanes.reduce((sum, lane) => sum + lane.count, 0)).toBe(
    shown.body.data!.sampled,
  );
  // With a saved flow, the change against it is counted: a new step on every document of the big lane.
  const saved = await api(admin, '/approvals/flows', {
    type: 'A',
    title: `base ${tag}`,
    definition: {
      conditions: [{ field: 'title', op: 'eq', value: tag }],
      levels: [],
    },
  });
  expect(saved.status).toBe(200);
  const changed = await api(admin, impact, draft);
  expect(changed.body.data).toMatchObject({
    hasCurrent: true,
    changes: {
      stepsAdded: expect.any(Number),
      affected: expect.any(Number),
    },
    examples: expect.any(Array),
  });
  expect(
    (changed.body.data!.changes as { stepsAdded: number }).stepsAdded,
  ).toBeGreaterThanOrEqual(1);
  expect(
    (
      await api(admin, impact, {
        flows: [{ key: 'x', isDefault: true, definition: { levels: 5 } }],
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await api(admin, impact, {
        flows: [
          {
            key: 'x',
            isDefault: false,
            definition: {
              conditions: [{ field: 'nope', op: 'eq', value: 1 }],
              levels: [],
            },
          },
        ],
      })
    ).status,
  ).toBe(400);

  // Roles that follow a role, and the templates: a reader may ask; no session and no grant are refused.
  const roles = '/process/roleSuggestions?type=A&after=accountant';
  expect((await anonymous(roles)).status).toBe(401);
  expect((await api(stranger, roles)).status).toBe(403);
  const hinted = await api(reader, roles);
  expect(hinted.status).toBe(200);
  expect(hinted.body.data).toMatchObject({
    after: 'accountant',
    roles: expect.any(Array),
  });
  const suggest = '/process/suggestions?type=A';
  expect((await anonymous(suggest)).status).toBe(401);
  expect((await api(stranger, suggest)).status).toBe(403);
  const templates = await api(reader, suggest);
  expect(templates.status).toBe(200);
  const list = templates.body.data!.templates as {
    kind: string;
    flows: { definition: { levels: unknown[] } }[];
  }[];
  expect(list.at(-1)).toMatchObject({ kind: 'head' });
  expect(list.at(-1)!.flows[0]!.definition.levels).toHaveLength(1);
  expect((await api(reader, '/process/suggestions?type=Z')).status).toBe(404);
});

test('drafting from words and resolving a draft: refusals, a model answer built and checked, resolve over the draft lanes', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, reader, stranger } = await world(app, testApp, database);
  const roles = [{ key: 'boss', title: 'Boss' }];
  const body = { text: 'above 100 the boss approves', roles };
  const anonymous = await testApp.request('/process/types/A/draft', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
    },
    body: JSON.stringify(body),
  });
  expect(anonymous.status).toBe(401);
  expect((await api(stranger, '/process/types/A/draft', body)).status).toBe(
    403,
  );
  // Reading the process is not enough: a draft names flows, so it needs the right to edit them.
  expect((await api(reader, '/process/types/A/draft', body)).status).toBe(403);
  // The test application has no chat model: the answer is a refusal in the standard body, never a 500.
  const refused = await api(admin, '/process/types/A/draft', body);
  expect([412, 400, 503]).toContain(refused.status);
  expect(refused.status).not.toBe(500);
  expect(
    (await api(admin, '/process/types/A/draft', { text: 'x', roles })).status,
  ).toBe(400);

  // The model's answer, built and checked as any draft: the lane order, the default last, the role named.
  const design = app.container.resolve(processDesignServiceToken);
  const answered = await design.draftFromWords(
    'A',
    'above 100 the boss approves',
    roles,
    () =>
      Promise.resolve({
        lanes: [
          {
            isDefault: true,
            conditions: [],
            steps: [{ role: null, headLevel: 1 }],
          },
          {
            isDefault: false,
            conditions: [{ field: 'amount', op: 'gte', value: '100' }],
            steps: [
              { role: 'boss', headLevel: null },
              { role: 'nobody', headLevel: null },
            ],
          },
        ],
      }),
  );
  expect(answered.map((lane) => lane.isDefault)).toEqual([false, true]);
  expect(answered[0]!.definition.conditions).toEqual([
    { field: 'amount', op: 'gte', value: 100 },
  ]);
  // A role nobody listed is dropped; the one listed stays.
  expect(answered[0]!.definition.levels).toHaveLength(1);
  expect(
    answered[1]!.definition.levels[0]!.groups[0]!.sources[0],
  ).toMatchObject({ kind: 'head', level: 1 });
  // A field the type lacks is refused, not passed on.
  await expect(
    design.draftFromWords('A', 'x y z', roles, () =>
      Promise.resolve({
        lanes: [
          {
            isDefault: false,
            conditions: [{ field: 'nope', op: 'eq', value: '1' }],
            steps: [{ role: 'boss', headLevel: null }],
          },
        ],
      }),
    ),
  ).rejects.toMatchObject({ reason: 'FLOW_INVALID' });

  // "Ai duyệt" over the draft lanes: a document of 500 takes the lane from 100 up.
  const lanes = [
    {
      key: 'big',
      isDefault: false,
      title: 'Big',
      definition: {
        conditions: [{ field: 'amount', op: 'gte', value: 100 }],
        levels: [
          {
            title: 'Boss',
            groups: [{ sources: [{ kind: 'role', role: 'boss' }] }],
          },
        ],
      },
    },
    {
      key: 'rest',
      isDefault: true,
      title: 'Rest',
      definition: { conditions: [], levels: [] },
    },
  ];
  const resolved = await api(admin, '/process/types/A/resolve', {
    values: { amount: 500 },
    flows: lanes,
  });
  expect(resolved.status).toBe(200);
  expect(resolved.body.data).toMatchObject({ flow: { key: 'big' } });
  const small = await api(admin, '/process/types/A/resolve', {
    values: { amount: 5 },
    flows: lanes,
  });
  expect(small.body.data).toMatchObject({ flow: { key: 'rest' } });
});
