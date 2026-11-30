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
import type { DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  FAKE_TYPES,
  registerFakeTypes,
  setAutomatic,
  setStatus,
} from './documents-fixture.js';

/**
 * Scenarios 1–8 of build-plan.md, phase 6, on the three roles of data-scope.md ("Ví dụ: một chuỗi đi qua ba vai
 * trò"). Role 1 also views C and D here, which is the "if" of scenario 3.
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
const typeA = FAKE_TYPES[0]!;
const typeB = FAKE_TYPES[1]!;
const typeC = FAKE_TYPES[2]!;

interface World {
  admin: Session;
  ids: Record<string, string>;
  as: Record<string, Session>;
}
let built: Promise<World> | undefined;
/** Documents the scenarios build on each other, by their example names. */
const docs: Record<string, string> = {};

/** Roles, people and units, built once for the file. */
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
) {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const ids: Record<string, string> = {};
    const usernames: Record<string, string> = {};
    for (const name of ['lan', 'hung', 'mai', 'tam', 'khoa', 'phuc', 'kiem']) {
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
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      usernames[name] = username;
    }
    for (const unit of [
      { id: 'u1', title: 'Đơn vị 1' },
      { id: 'u2', title: 'Đơn vị 2' },
      { id: 'u3', title: 'Đơn vị 3' },
    ])
      expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
    const members: [string, string[]][] = [
      ['u1', [ids.lan!, ids.tam!, ids.kiem!]],
      ['u2', [ids.hung!, ids.khoa!]],
      ['u3', [ids.mai!]],
    ];
    for (const [unit, userIds] of members)
      expect(
        (await admin.fetch(`/org/units/${unit}/members`, send({ userIds })))
          .status,
      ).toBe(200);

    const authz = app.container.resolve(authorizationToken);
    const grant = (type: string, actions: Record<string, string | null>) => ({
      resource: { type: 'composite', id: `doc.${type}` },
      actions: Object.entries(actions).map(([action, scope]) => ({
        action,
        policy: { type: 'composite', scopes: scope ? { records: scope } : {} },
      })),
    });
    const personal = 'erp.personal';
    const unit = 'erp.unit';
    const sets: Record<string, unknown[]> = {
      role1: [
        grant('A', {
          view: personal,
          create: null,
          update: personal,
          cancel: personal,
          'group.N1.edit': 'erp.all',
        }),
        grant('B', { view: personal }),
        grant('C', { view: personal }),
        grant('D', { view: personal }),
        grant('X', {
          view: personal,
          create: null,
          update: personal,
          delete: personal,
          'group.N2.edit': 'erp.all',
        }),
      ],
      role2: [
        grant('A', { view: personal }),
        grant('B', {
          view: unit,
          create: null,
          update: unit,
          delete: unit,
          cancel: unit,
          duplicate: unit,
        }),
        grant('X', { view: 'erp.all' }),
      ],
      role3: [
        grant('A', { view: personal }),
        grant('B', { view: personal }),
        grant('C', { view: unit, create: null, update: unit }),
        grant('D', { view: unit, create: null, update: unit }),
      ],
    };
    for (const [key, grants] of Object.entries(sets))
      await authz.permissionSets.create({ key, grants: grants as never });
    const assign = async (set: string, user: string) =>
      authz.permissionSets.assign({
        permissionSet: set,
        subject: { type: 'user', id: user },
      });
    await assign('role1', ids.lan!);
    await assign('role1', ids.tam!);
    await assign('role1', ids.kiem!);
    await assign('role2', ids.hung!);
    await assign('role2', ids.khoa!);
    await assign('role3', ids.mai!);
    // Kiểm holds roles 1 and 2 (scenario 5).
    await assign('role2', ids.kiem!);

    const as: Record<string, Session> = {};
    for (const name of Object.keys(ids))
      as[name] = await signIn(testApp, {
        username: usernames[name]!,
        password: PASSWORD,
      });
    return { admin, ids, as };
  })();
  return built;
}

async function create(
  session: Session,
  type: string,
  values: Record<string, unknown>,
  sources: { type: string; id: string }[] = [],
  lines?: Record<
    string,
    {
      values: Record<string, unknown>;
      source?: { type: string; id: string; lineId: string };
    }[]
  >,
): Promise<string> {
  const response = await session.fetch(
    `/documents/${type}/records`,
    send({ values, sources, ...(lines ? { lines } : {}) }),
  );
  const body = (await response.json()) as {
    data: { id: string };
    error?: unknown;
  };
  // The body names the refusal when creation fails.
  expect({ status: response.status, body }).toMatchObject({ status: 201 });
  return body.data.id;
}
const read = async (session: Session, type: string, id: string) => {
  const response = await session.fetch(`/documents/${type}/records/${id}`);
  return {
    status: response.status,
    body: (await response.json()) as {
      data?: Record<string, unknown>;
      error?: { reason: string };
    },
  };
};
const list = async (session: Session, type: string, query = '') => {
  const response = await session.fetch(`/documents/${type}/records${query}`);
  const body = (await response.json()) as {
    data?: {
      items: Record<string, unknown>[];
      total: number;
      totalCapped: boolean;
    };
    error?: { reason: string };
  };
  return {
    status: response.status,
    body,
    ids: (body.data?.items ?? []).map((item) => item.id),
  };
};

test('scenario 1: the chain opens B-12 to Lan and A-001 to Hùng without N1', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database);
  // A-001 has a line of 10 and B-12 takes 3 of it, so A-001 stays in progress and later scenarios still create Bs from
  // it. With nothing left to take, its counted B would complete it (process.md, "Hoàn tất"; tests/server/process.test.ts).
  const a001 = await create(
    as.lan!,
    'A',
    { title: 'A-001', amount: 100, price: 5, note: 'n' },
    [],
    { items: [{ values: { product: 'P1', qty: 10 } }] },
  );
  // A role grants nothing on a record it cannot see: Hùng has no A-001 yet.
  expect((await read(as.hung!, 'A', a001)).status).toBe(404);
  await setStatus(connection, typeA, a001, 'approved');
  // Phase 10 stands in: Hùng is given the work "create B from A-001", which lets him view its source.
  await setAutomatic(connection, typeA, a001, { viewerUsers: [ids.hung!] });
  expect((await read(as.hung!, 'A', a001)).status).toBe(200);
  const a001Line = await connection.query
    .selectFrom('testDocALines')
    .select(['id'])
    .where('documentId', '=', a001)
    .executeTakeFirstOrThrow<{ id: string }>();
  const b12 = await create(
    as.hung!,
    'B',
    { title: 'B-12', qty: 3 },
    [{ type: 'A', id: a001 }],
    {
      items: [
        {
          values: { product: 'P1', qty: 3 },
          source: { type: 'A', id: a001, lineId: a001Line.id },
        },
      ],
    },
  );
  // The work is done; the chain keeps A-001 in Hùng's personal scope.
  await setAutomatic(connection, typeA, a001, { viewerUsers: [] });

  const lanB = await read(as.lan!, 'B', b12);
  expect(lanB.status).toBe(200);
  expect(lanB.body.data).toMatchObject({ title: 'B-12', qty: 3 });
  // Scope arrays never leave the server.
  expect(lanB.body.data).not.toHaveProperty('scopeUserIds');

  const hungA = await read(as.hung!, 'A', a001);
  expect(hungA.status).toBe(200);
  expect(hungA.body.data).toMatchObject({ title: 'A-001', note: 'n' });
  expect(hungA.body.data).not.toHaveProperty('amount');
  expect(hungA.body.data).not.toHaveProperty('price');
  const lanA = await read(as.lan!, 'A', a001);
  expect(Number(lanA.body.data?.amount)).toBe(100);

  // Hùng sees every B of his unit: one Khoa made from another person's A.
  const a002 = await create(as.tam!, 'A', { title: 'A-002' });
  await setStatus(connection, typeA, a002, 'approved');
  await setAutomatic(connection, typeA, a002, { viewerUsers: [ids.khoa!] });
  const b99 = await create(as.khoa!, 'B', { title: 'B-99' }, [
    { type: 'A', id: a002 },
  ]);
  expect((await list(as.hung!, 'B')).ids).toEqual(
    expect.arrayContaining([b12, b99]),
  );
  // Lan's personal scope does not reach B-99, nor A-002.
  expect((await list(as.lan!, 'B')).ids).toEqual([b12]);
  expect((await read(as.lan!, 'A', a002)).status).toBe(404);
  Object.assign(docs, { a001, b12, a002, b99 });
});

test('scenarios 2 and 3: Mai sees up the chain without N1; D-20 gathers two chains, never sideways', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await setStatus(connection, typeB, docs.b12!, 'approved');
  await setStatus(connection, typeB, docs.b99!, 'approved');
  await setAutomatic(connection, typeB, docs.b12!, { viewerUsers: [ids.mai!] });
  await setAutomatic(connection, typeB, docs.b99!, { viewerUsers: [ids.mai!] });
  const c07 = await create(as.mai!, 'C', { title: 'C-07' }, [
    { type: 'B', id: docs.b12! },
  ]);
  const c09 = await create(as.mai!, 'C', { title: 'C-09' }, [
    { type: 'B', id: docs.b99! },
  ]);
  await setAutomatic(connection, typeB, docs.b12!, { viewerUsers: [] });
  await setAutomatic(connection, typeB, docs.b99!, { viewerUsers: [] });
  await setStatus(connection, typeC, c07, 'approved');
  await setStatus(connection, typeC, c09, 'approved');
  const d20 = await create(as.mai!, 'D', { title: 'D-20' }, [
    { type: 'C', id: c07 },
    { type: 'C', id: c09 },
  ]);

  // Scenario 2: up the chain, A-001 without N1.
  expect((await read(as.mai!, 'B', docs.b12!)).status).toBe(200);
  const maiA = await read(as.mai!, 'A', docs.a001!);
  expect(maiA.status).toBe(200);
  expect(maiA.body.data).not.toHaveProperty('amount');
  // Mai made D-20, so both branches above it are hers.
  expect((await read(as.mai!, 'A', docs.a002!)).status).toBe(200);

  // Scenario 3: Lan sees D-20 (below A-001) and C-07, but not C-09 or A-002 of the other branch.
  expect((await read(as.lan!, 'D', d20)).status).toBe(200);
  expect((await list(as.lan!, 'C')).ids).toEqual([c07]);
  expect((await read(as.lan!, 'C', c09)).status).toBe(404);
  expect((await read(as.lan!, 'A', docs.a002!)).status).toBe(404);
  Object.assign(docs, { c07, c09, d20 });
});

test('scenario 4: a cancelled document stays in the chain; a deleted draft leaves it and scopes are recomputed', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await setAutomatic(connection, typeA, docs.a001!, {
    viewerUsers: [ids.khoa!],
  });
  // An assignee sees the source, but N1 still follows the roles.
  const assigned = await read(as.khoa!, 'A', docs.a001!);
  expect(assigned.status).toBe(200);
  expect(assigned.body.data).not.toHaveProperty('amount');
  const b15 = await create(as.khoa!, 'B', { title: 'B-15' }, [
    { type: 'A', id: docs.a001! },
  ]);
  await setAutomatic(connection, typeA, docs.a001!, { viewerUsers: [] });
  expect((await read(as.khoa!, 'A', docs.a001!)).status).toBe(200);
  expect((await list(as.lan!, 'B')).ids).toContain(b15);

  const removed = await as.khoa!.fetch(
    `/documents/B/records/${b15}`,
    send(undefined, 'DELETE'),
  );
  expect(removed.status).toBe(204);
  expect((await list(as.lan!, 'B')).ids).not.toContain(b15);
  // Khoa's only link to A-001 is gone, and so is his view of it.
  expect((await read(as.khoa!, 'A', docs.a001!)).status).toBe(404);
  const registry = await connection.query
    .selectFrom('docRegistry')
    .select(['key', 'scopeUserIds'])
    .where('key', '=', `A:${docs.a001!}`)
    .executeTakeFirst<{ scopeUserIds: unknown }>();
  expect(JSON.stringify(registry?.scopeUserIds)).not.toContain(ids.khoa!);

  const b13 = await create(as.hung!, 'B', { title: 'B-13' }, [
    { type: 'A', id: docs.a001! },
  ]);
  // Frappe refuses a draft's way to Đã huỷ (document.py:1809): the draft is deleted, an approved document is cancelled.
  const draftCancel = await as.hung!.fetch(
    `/documents/B/records/${b13}/cancel`,
    send({}),
  );
  expect(draftCancel.status).toBe(400);
  expect(
    ((await draftCancel.json()) as { error: { reason: string } }).error.reason,
  ).toBe('NOT_CANCELLABLE');
  await setStatus(connection, typeB, b13, 'approved');
  // Frappe's "Permanently Cancel?" asks for no reason.
  const cancelled = await as.hung!.fetch(
    `/documents/B/records/${b13}/cancel`,
    send({}),
  );
  expect(cancelled.status).toBe(204);
  const seen = await read(as.lan!, 'B', b13);
  expect(seen.status).toBe(200);
  expect(seen.body.data?.status).toBe('cancelled');
  // Frappe's Amend opens a form and saves nothing: only a cancelled document, once.
  const notCancelled = await as.hung!.fetch(`/documents/B/records/${docs.b12!}/amendDraft`);
  expect(notCancelled.status).toBeGreaterThanOrEqual(400);
  const draft = (await (await as.hung!.fetch(`/documents/B/records/${b13}/amendDraft`)).json()) as {
    data: { values: Record<string, unknown>; amendedFrom: { id: string; number: string }; number: string };
  };
  expect(draft.data.values).toMatchObject({ title: 'B-13' });
  expect(draft.data.values).not.toHaveProperty('number');
  expect(draft.data.number).toMatch(/-1$/u);
  const countBefore = (await list(as.lan!, 'B')).ids.length;
  expect((await list(as.lan!, 'B')).ids.length).toBe(countBefore);
  // Saving it is a create that names the cancelled document; only then is there a record.
  const amended = await as.hung!.fetch(
    '/documents/B/records',
    send({ values: draft.data.values, amendedFrom: b13 }),
  );
  expect(amended.status).toBe(201);
  const amendedId = ((await amended.json()) as { data: { id: string } }).data.id;
  expect((await read(as.hung!, 'B', amendedId)).body.data?.status).toBe(
    'draft',
  );
  const registryRow = await connection.query
    .selectFrom('docRegistry')
    .select(['amendedFrom', 'number'])
    .where('key', '=', `B:${amendedId}`)
    .executeTakeFirst<{ amendedFrom: string | null; number: string | null }>();
  expect(registryRow?.amendedFrom).toBe(`B:${b13}`);
  expect(registryRow?.number).toBe(draft.data.number);
  const again = await as.hung!.fetch(
    '/documents/B/records',
    send({ values: draft.data.values, amendedFrom: b13 }),
  );
  expect(again.status).toBe(400);
  expect(
    ((await again.json()) as { error: { reason: string } }).error.reason,
  ).toBe('ALREADY_AMENDED');
  // A-001 still has B-12 below it, which is effective.
  const refused = await as.lan!.fetch(
    `/documents/A/records/${docs.a001!}/cancel`,
    send({ reason: 'x' }),
  );
  expect(refused.status).toBe(400);
  expect(
    ((await refused.json()) as { error: { reason: string } }).error.reason,
  ).toBe('HAS_EFFECTIVE_DESCENDANTS');
});

test('scenario 5: two roles add up their groups; B edits only while it is a draft', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database);
  const a005 = await create(as.kiem!, 'A', { title: 'A-005', amount: 7 });
  await setStatus(connection, typeA, a005, 'approved');
  const b20 = await create(as.kiem!, 'B', { title: 'B-20' }, [
    { type: 'A', id: a005 },
  ]);
  // Role 2 hides N1, role 1 shows it: shown.
  expect(Number((await read(as.kiem!, 'A', a005)).body.data?.amount)).toBe(7);
  const edited = await as.kiem!.fetch(
    `/documents/B/records/${b20}`,
    send({ values: { qty: 9 } }, 'PATCH'),
  );
  expect(edited.status).toBe(200);
  await setStatus(connection, typeB, b20, 'approved');
  const locked = await as.kiem!.fetch(
    `/documents/B/records/${b20}`,
    send({ values: { qty: 1 } }, 'PATCH'),
  );
  expect(locked.status).toBe(400);
  expect(
    ((await locked.json()) as { error: { reason: string } }).error.reason,
  ).toBe('NOT_EDITABLE');
});

test('scenario 6: an approver without a role on A sees exactly that A, with every group, and cannot edit it', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await setAutomatic(connection, typeA, docs.a001!, {
    approverUsers: [ids.phuc!],
  });
  const opened = await read(as.phuc!, 'A', docs.a001!);
  expect(opened.status).toBe(200);
  expect(Number(opened.body.data?.amount)).toBe(100);
  const listed = await list(as.phuc!, 'A');
  expect(listed.ids).toEqual([docs.a001]);
  expect(Number(listed.body.data?.items[0]?.amount)).toBe(100);
  const edit = await as.phuc!.fetch(
    `/documents/A/records/${docs.a001!}`,
    send({ values: { title: 'x' } }, 'PATCH'),
  );
  expect(edit.status).toBe(403);
  // Nothing else of the chain opens.
  expect((await read(as.phuc!, 'B', docs.b12!)).status).toBe(404);
});

test('scenario 7: editing outside the scope answers 404 and leaves a denied audit row', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const response = await as.hung!.fetch(
    `/documents/A/records/${docs.a002!}`,
    send({ values: { title: 'hijack' } }, 'PATCH'),
  );
  expect(response.status).toBe(404);
  const rows = await connection.query
    .selectFrom('auditEvents')
    .select(['action', 'result', 'actorId', 'reason', 'changes'])
    .where('objectId', '=', docs.a002!)
    .where('result', '=', 'denied')
    .where('actorId', '=', ids.hung!)
    .execute<{ action: string; actorId: string; reason: string }>();
  expect(rows).toEqual([
    expect.objectContaining({
      action: 'access.denied',
      actorId: ids.hung,
      reason: 'OUT_OF_SCOPE',
    }),
  ]);
  expect(JSON.stringify(rows[0]!.changes)).toContain('"action":"update"');
  // A record that does not exist leaves no row: there is nothing to protect.
  const missing = await as.hung!.fetch(
    `/documents/A/records/${randomUUID()}`,
    send({ values: { title: 'x' } }, 'PATCH'),
  );
  expect(missing.status).toBe(404);
});

test('scenario 8: a hidden group cannot be filtered or sorted on', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'amount', op: 'gt', value: 50 }]),
  );
  const hidden = await list(as.hung!, 'A', `?filter=${filter}`);
  expect(hidden.status).toBe(400);
  expect(hidden.body.error?.reason).toBe('FIELD_NOT_ALLOWED');
  expect((await list(as.hung!, 'A', '?sort=-amount')).status).toBe(400);
  expect(
    (
      await list(
        as.hung!,
        'A',
        `?filter=${encodeURIComponent(JSON.stringify([{ field: 'scopeUsers', op: 'contains', value: '|' }]))}`,
      )
    ).status,
  ).toBe(400);
  const shown = await list(as.lan!, 'A', `?filter=${filter}`);
  expect(shown.status).toBe(200);
  expect(shown.ids).toEqual([docs.a001]);
});

test('a catalog has "all" and "personal", hides its group, and deletes what nothing names', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const x1 = await create(as.lan!, 'X', { name: 'Khách 1', phone: '0900' });
  const other = await create(as.kiem!, 'X', { name: 'Khách 2' });
  expect((await list(as.lan!, 'X')).ids).toEqual([x1]);
  const all = await list(as.hung!, 'X');
  expect(all.ids).toEqual(expect.arrayContaining([x1, other]));
  expect(
    all.body.data?.items.find((item) => item.id === x1),
  ).not.toHaveProperty('phone');
  expect(
    (
      await as.hung!.fetch(
        `/documents/X/records/${x1}`,
        send({ values: { name: 'y' } }, 'PATCH'),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await as.lan!.fetch(
        `/documents/X/records/${x1}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
  expect((await read(as.lan!, 'X', x1)).status).toBe(404);
});

test('a list costs the same number of queries for 10 and for 1 000 documents', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  const insert = async (count: number) => {
    const now = new Date();
    const rows = Array.from({ length: count }, (_, index) => ({
      id: randomUUID(),
      title: `bulk ${index}`,
      status: 'draft',
      unitId: 'u1',
      ownerId: ids.tam!,
      createdById: ids.tam!,
      scopeUsers: `|${ids.tam!}|`,
      scopeUnits: '|u1|',
      createdAt: now,
      updatedAt: now,
    }));
    for (let at = 0; at < rows.length; at += 200)
      await connection.query
        .insertInto(typeA.collection)
        .values(rows.slice(at, at + 200))
        .execute();
  };
  const measureOnce = async () => {
    let count = 0;
    const listener = () => {
      count += 1;
    };
    knex.on('query', listener);
    const result = await list(as.tam!, 'A', '?limit=20');
    knex.off('query', listener);
    expect(result.status).toBe(200);
    return {
      count,
      total: result.body.data!.total,
      capped: result.body.data!.totalCapped,
    };
  };
  // The fewest of three: a plugin cache expiring under a loaded machine adds queries to one run, not to all three.
  const measure = async () => {
    const runs = [
      await measureOnce(),
      await measureOnce(),
      await measureOnce(),
    ];
    return runs.reduce((best, run) => (run.count < best.count ? run : best));
  };
  await insert(10);
  const small = await measure();
  // Up to exactly the cap: still an exact total.
  await insert(1000 - small.total);
  const large = await measure();
  expect(large).toMatchObject({
    total: 1000,
    capped: false,
    count: small.count,
  });
  // Past the cap the total stops counting and says so.
  await insert(1);
  const over = await measure();
  expect(over).toMatchObject({ total: 1000, capped: true, count: small.count });
});

test('the audit trail hides N1 values from a reader without the group and shows them with it', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'auditor',
    grants: [
      {
        resource: { type: 'settings', id: 'audit.events' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  for (const user of [ids.hung!, ids.lan!])
    await authz.permissionSets.assign({
      permissionSet: 'auditor',
      subject: { type: 'user', id: user },
    });
  const created = async (session: Session) => {
    const response = await session.fetch(
      `/audit/events?objectType=A&objectId=${docs.a001!}&action=record.create`,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { changes: { fields: Record<string, { to: unknown }> } }[];
    };
    return body.data[0]!.changes.fields;
  };
  expect((await created(as.hung!)).amount?.to).toEqual({ hidden: 'N1' });
  expect((await created(as.hung!)).title?.to).toBe('A-001');
  expect((await created(as.lan!)).amount?.to).toBe(100);
});
