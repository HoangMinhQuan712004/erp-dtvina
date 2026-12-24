// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';

import { assignmentServiceToken } from '../../server/assignment/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * Who receives work, by module and on a role (assignment.md, "Nhận việc theo module"): an approved A makes "Lập B",
 * received by whichever role B is set on. One scenario through the three ways, a move to another role, a role with no
 * head, a person locked out, and people outside the role.
 */
vi.setConfig({ testTimeout: 900_000 });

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
const PEOPLE = ['truong', 'lan', 'mai', 'khac', 'le'] as const;
type Person = (typeof PEOPLE)[number];

interface Item {
  id: string;
  holderUnitId: string | null;
  assigneeId: string | null;
  queueKind: string | null;
  status: string;
}
interface View {
  role: {
    holders: { id: string }[];
    heads: { id: string }[];
    noHead: boolean;
  } | null;
  modules: {
    type: string;
    version: number;
    receiver: { roleKey: string; mode: string } | null;
    warnings: string[];
  }[];
}

test('gives the work of a module to the holders of one role', async ({
  app,
  testApp,
}) => {
  const database = app.container.resolve(databaseManagerToken);
  await registerFakeTypes(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const call = async (
    session: Session,
    path: string,
    body?: unknown,
    method = body === undefined ? 'GET' : 'POST',
  ) => {
    const response = await session.fetch(
      path,
      method === 'GET' ? undefined : send(body, method),
    );
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : {}) as {
        data?: unknown;
        error?: { reason: string; metadata?: unknown };
      },
    };
  };

  const ids = {} as Record<Person, string>;
  const as = {} as Record<Person, Session>;
  for (const name of PEOPLE) {
    const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const made = await call(admin, '/users', {
      name,
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    });
    expect(made.status).toBe(201);
    ids[name] = (made.body.data as { id: string }).id;
    as[name] = await signIn(testApp, { username, password: PASSWORD });
  }
  // `truong` heads the unit of `lan` and `mai`; `le` is in no unit, so nobody heads them.
  expect(
    (await call(admin, '/org/units', { id: 'rk', title: 'Kho' })).status,
  ).toBe(201);
  expect(
    (
      await call(admin, '/org/units/rk/members', {
        userIds: [ids.truong, ids.lan, ids.mai],
        primary: true,
      })
    ).status,
  ).toBe(200);
  expect(
    (await call(admin, '/org/units/rk', { headId: ids.truong }, 'PATCH'))
      .status,
  ).toBeLessThan(300);

  const authz = app.container.resolve(authorizationToken);
  const grant = (actions: string[]) =>
    [
      {
        resource: { type: 'composite', id: 'doc.B' },
        actions: actions.map((action) => ({
          action,
          policy: {
            type: 'composite',
            scopes: action === 'create' ? {} : { records: 'erp.personal' },
          },
        })),
      },
    ] as never;
  for (const [key, actions] of [
    ['receiving', ['view', 'create', 'submit']],
    ['second', ['view', 'create', 'submit']],
    ['looking', ['view']],
  ] as const)
    await authz.permissionSets.create({ key, grants: grant([...actions]) });
  const assign = (permissionSet: string, name: Person) =>
    authz.permissionSets.assign({
      permissionSet,
      subject: { type: 'user', id: ids[name] },
    });
  await assign('receiving', 'lan');
  await assign('receiving', 'mai');
  await assign('second', 'le');
  // As a real role does, the receivers may read what their work comes from.
  await authz.permissionSets.create({
    key: 'reading',
    grants: [
      {
        resource: { type: 'composite', id: 'doc.A' },
        actions: [
          {
            action: 'view',
            policy: {
              type: 'composite',
              scopes: { records: 'erp.all' },
            },
          },
        ],
      },
    ] as never,
  });
  await assign('reading', 'lan');
  await assign('reading', 'mai');

  const view = async (role?: string) =>
    (
      await call(admin, `/work/receivers${role ? `?role=${role}` : ''}`)
    ).body.data as View;
  const ofB = async () =>
    (await view()).modules.find((module) => module.type === 'B')!;
  const receive = async (
    roleKey: string | null,
    mode = 'dispatch',
    assigneeId?: string,
    version?: number,
  ) =>
    call(
      admin,
      '/work/receivers',
      {
        changes: [
          {
            type: 'B',
            roleKey,
            mode,
            ...(assigneeId ? { assigneeId } : {}),
            version: version ?? (await ofB()).version,
          },
        ],
      },
      'PUT',
    );
  const approvedA = async () => {
    const made = await call(admin, '/documents/A/records', {
      values: { title: `R ${randomUUID().slice(0, 8)}` },
      lines: { items: [{ values: { product: 'P1', qty: 1 } }] },
    });
    expect(made.status).toBe(201);
    const id = (made.body.data as { id: string }).id;
    expect(
      (await call(admin, `/documents/A/records/${id}/transitions/submit`, {}))
        .status,
    ).toBe(200);
    return id;
  };
  const workOf = (sourceId: string) =>
    database
      .connection()
      .query.selectFrom('workItems')
      .selectAll()
      .where('sourceId', '=', sourceId)
      .execute<Item>();
  const sees = async (name: Person, itemId: string, list = 'queue') =>
    (
      (await call(as[name], `/work/items?view=${list}`)).body.data as {
        items: { id: string }[];
      }
    ).items.some((item) => item.id === itemId);

  // Nobody receives B yet: no work is made.
  expect(await workOf(await approvedA())).toHaveLength(0);

  // Reading and setting it needs the rights of the role screen; a role that cannot make B cannot receive it.
  expect((await call(as.khac, '/work/receivers')).status).toBe(403);
  expect((await testApp.request('/work/receivers')).status).toBe(401);
  expect((await receive('looking')).status).toBe(400);
  expect((await ofB()).receiver).toBeNull();

  // Trưởng phòng chia: the head of the holders' unit shares it out, among holders only.
  expect((await receive('receiving')).status).toBe(200);
  const told = await view('receiving');
  expect(told.role!.holders.map((person) => person.id).sort()).toEqual(
    [ids.lan, ids.mai].sort(),
  );
  expect(told.role!.heads.map((person) => person.id)).toEqual([ids.truong]);
  const [shared] = await workOf(await approvedA());
  expect(shared).toMatchObject({
    holderUnitId: '@receiving',
    queueKind: 'dispatch',
    assigneeId: null,
  });
  expect(await sees('truong', shared!.id)).toBe(true);
  expect(await sees('lan', shared!.id)).toBe(false);
  expect(await sees('khac', shared!.id)).toBe(false);
  expect(
    (await call(as.khac, `/work/items/${shared!.id}`)).status,
  ).toBeGreaterThanOrEqual(403);
  expect(
    (
      await call(as.truong, '/work/items/dispatch', {
        itemIds: [shared!.id],
        userId: ids.khac,
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await call(as.truong, '/work/items/dispatch', {
        itemIds: [shared!.id],
        userId: ids.lan,
      })
    ).status,
  ).toBe(200);
  expect(await sees('lan', shared!.id, 'mine')).toBe(true);

  // Ai rảnh thì nhận: every holder.
  expect((await receive('receiving', 'pool')).status).toBe(200);
  const [pooled] = await workOf(await approvedA());
  expect(pooled!.queueKind).toBe('pool');
  expect(await sees('lan', pooled!.id)).toBe(true);
  expect(await sees('mai', pooled!.id)).toBe(true);
  expect(await sees('khac', pooled!.id)).toBe(false);

  // A holder who loses the role leaves a shared queue shared: the others still take it, no head in between. Who
  // shares the queue out and took the work keeps it, though they do not hold the role.
  const service = app.container.resolve(assignmentServiceToken);
  expect(
    (await call(as.mai, `/work/items/${pooled!.id}/claim`, {})).status,
  ).toBe(200);
  const hold = (await authz.permissionSets.listAssignments('receiving')).find(
    (row) => row.subject.id === ids.mai,
  )!;
  await authz.permissionSets.revoke(hold.id);
  const own = await approvedA();
  const [mine] = await workOf(own);
  expect(
    (await call(as.truong, '/work/items/selfAssign', { itemIds: [mine!.id] }))
      .status,
  ).toBe(200);
  expect(await service.requeueDeparted()).toBe(1);
  expect(await sees('lan', pooled!.id)).toBe(true);
  expect((await workOf(own))[0]).toMatchObject({ status: 'assigned' });
  await assign('receiving', 'mai');

  // Pressing on the document itself takes the work: two members at once, one of them gets it and the other reads who.
  const source = await approvedA();
  const makeB = (session: Session) =>
    call(session, '/documents/B/records', {
      sources: [{ type: 'A', id: source }],
      values: { title: `B ${randomUUID().slice(0, 8)}` },
      lines: { items: [{ values: { product: 'P1', qty: 1 } }] },
    });
  const both = await Promise.all([makeB(as.lan), makeB(as.mai)]);
  expect(both.map((one) => one.status).sort()).toEqual([201, 403]);
  expect(both.find((one) => one.status === 403)!.body.error).toMatchObject({
    metadata: { context: 'held' },
  });
  const [taken] = await workOf(source);
  const winner = both[0]!.status === 201 ? ids.lan : ids.mai;
  expect(taken).toMatchObject({ status: 'assigned', assigneeId: winner });
  // Cancelling what was made gives the work back to the one who did it.
  const madeB = (both.find((one) => one.status === 201)!.body.data as Item).id;
  for (const step of ['submit', 'cancel'])
    expect(
      (
        await call(
          admin,
          `/documents/B/records/${madeB}/transitions/${step}`,
          step === 'cancel' ? { reason: 'sai' } : {},
        )
      ).status,
    ).toBe(200);
  expect((await workOf(source))[0]).toMatchObject({
    status: 'assigned',
    assigneeId: winner,
  });

  // Trưởng phòng chia: nobody takes it for themselves; they read that the head has yet to give it out.
  expect((await receive('receiving', 'dispatch')).status).toBe(200);
  const waiting = await approvedA();
  const early = await call(as.lan, '/documents/B/records', {
    sources: [{ type: 'A', id: waiting }],
    values: { title: 'B sớm' },
    lines: { items: [{ values: { product: 'P1', qty: 1 } }] },
  });
  expect(early.status).toBe(403);
  expect(early.body.error).toMatchObject({
    metadata: { context: 'waiting' },
  });
  expect((await receive('receiving', 'pool')).status).toBe(200);

  // Luôn giao một người: a holder, until they are locked; then it goes to the head.
  expect((await receive('receiving', 'direct', ids.khac)).status).toBe(400);
  expect((await receive('receiving', 'direct', ids.mai)).status).toBe(200);
  const [direct] = await workOf(await approvedA());
  expect(direct).toMatchObject({ assigneeId: ids.mai, status: 'assigned' });
  expect(
    (await call(admin, `/users/${ids.mai}/disable`, undefined, 'POST')).status,
  ).toBeLessThan(300);
  expect((await ofB()).warnings).toContain('assigneeGone');
  const [left] = await workOf(await approvedA());
  expect(left).toMatchObject({ assigneeId: null, queueKind: 'dispatch' });
  expect(await sees('truong', left!.id)).toBe(true);

  // Moving B to another role; its people have no head, so the administrators share it out.
  const before = (await ofB()).version;
  expect((await receive('second')).status).toBe(200);
  expect((await receive('receiving', 'dispatch', undefined, before)).status).toBe(
    409,
  );
  expect((await ofB()).receiver?.roleKey).toBe('second');
  expect((await ofB()).warnings).toContain('noHead');
  expect((await view('second')).role!.noHead).toBe(true);
  const [moved] = await workOf(await approvedA());
  expect(moved!.holderUnitId).toBe('@second');
  expect(await sees('truong', moved!.id)).toBe(false);
  expect(
    (
      (await call(admin, '/work/items?view=queue')).body.data as {
        items: { id: string }[];
      }
    ).items.some((item) => item.id === moved!.id),
  ).toBe(true);

  // A team with no head answers to the head above it: its own head when it has one who can still sign in, the
  // administrators only when the whole branch has none.
  const unit = async (id: string, parentId: string | null, name: Person) => {
    expect(
      (await call(admin, '/org/units', { id, title: id, parentId })).status,
    ).toBe(201);
    expect(
      (await call(admin, `/org/units/${id}/members`, { userIds: [ids[name]] }))
        .status,
    ).toBe(200);
  };
  const head = async (id: string, name: Person | null) =>
    expect(
      (
        await call(
          admin,
          `/org/units/${id}`,
          { headId: name ? ids[name] : null },
          'PATCH',
        )
      ).status,
    ).toBeLessThan(300);
  const headsNow = async () => {
    const { role } = await view('second');
    return role!.noHead ? [] : role!.heads.map((person) => person.id);
  };
  await unit('sx', null, 'khac');
  await unit('to', 'sx', 'le');
  expect(await headsNow()).toEqual([]);
  await head('sx', 'khac');
  expect(await headsNow()).toEqual([ids.khac]);
  expect((await ofB()).warnings).not.toContain('noHead');
  const [up] = await workOf(await approvedA());
  expect(await sees('khac', up!.id)).toBe(true);
  expect(
    (await call(admin, '/org/units/to/members', { userIds: [ids.truong] }))
      .status,
  ).toBe(200);
  await head('to', 'truong');
  expect(await headsNow()).toEqual([ids.truong]);
  expect(
    (await call(admin, `/users/${ids.truong}/disable`, undefined, 'POST'))
      .status,
  ).toBeLessThan(300);
  expect(await headsNow()).toEqual([ids.khac]);

  // The role page saves it with the levels, in one transaction.
  const revision = async (key: string) =>
    (
      (await call(admin, `/erp/permissions/roles/${key}`)).body.data as {
        revision: string;
      }
    ).revision;
  const levels = async (key: string, on: boolean) =>
    call(
      admin,
      `/erp/permissions/roles/${key}/levels`,
      {
        expectedRevision: await revision(key),
        receivers: [{ type: 'B', on, version: (await ofB()).version }],
      },
      'PUT',
    );
  expect((await levels('looking', true)).status).toBe(400);
  expect((await levels('receiving', true)).status).toBe(200);
  expect((await ofB()).receiver?.roleKey).toBe('receiving');
  // Switching off a role that does not receive it changes nothing; switching off the receiver leaves nobody.
  expect((await levels('second', false)).status).toBe(200);
  expect((await ofB()).receiver?.roleKey).toBe('receiving');
  expect((await levels('receiving', false)).status).toBe(200);
  expect((await ofB()).receiver).toBeNull();
});
