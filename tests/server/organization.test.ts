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

import { createStandaloneServer } from '../../server/standalone.js';
import { organizationServiceToken } from '../../server/organization/service.js';
import { requestTelemetryStore } from '../../server/telemetry/request-store.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  // Each test builds the same example tree, so each gets its own application and database.
  scope: 'test',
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

async function person(admin: Session, username: string): Promise<string> {
  const response = await admin.fetch(
    '/users',
    send({
      name: username,
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(response.status).toBe(201);
  return ((await response.json()) as { data: { id: string } }).data.id;
}

/** The example of organization.md, built through the API. */
async function buildExample(admin: Session) {
  const ids: Record<string, string> = {};
  for (const name of ['an', 'binh', 'bao', 'chi', 'dung', 'dat'])
    ids[name] = await person(
      admin,
      `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`,
    );
  const units = [
    { id: 'p1', title: 'Phòng 1', headId: ids.an },
    {
      id: 'p2',
      title: 'Phòng 2',
      parentId: 'p1',
      headId: ids.binh,
      deputyIds: [ids.bao],
    },
    { id: 'p3', title: 'Phòng 3', parentId: 'p2' },
    { id: 'p4', title: 'Phòng 4', parentId: 'p2', headId: ids.chi },
    { id: 'p5', title: 'Phòng 5', parentId: 'p4', headId: ids.dung },
  ];
  for (const unit of units)
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
  expect(
    (await admin.fetch('/org/units/p5/members', send({ userIds: [ids.dat] })))
      .status,
  ).toBe(200);
  return ids;
}

test('organisation routes need a session, then read or update on "Tổ chức"', async ({
  testApp,
}) => {
  expect((await testApp.request('/org/units')).status).toBe(401);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `plain${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  await person(admin, username);
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect((await plain.fetch('/org/units')).status).toBe(403);
  // A caller without the permission learns nothing about the input.
  expect(
    (await plain.fetch('/org/units', send({ id: 'bad code!' }))).status,
  ).toBe(403);
  expect((await admin.fetch('/org/units')).status).toBe(200);
});

test('builds the tree, refuses a cycle and a permanent code change, and never deletes a unit in use', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ids = await buildExample(admin);
  const error = async (response: Response) =>
    ((await response.json()) as { error: { reason: string } }).error.reason;

  const cycle = await admin.fetch(
    '/org/units/p2',
    send({ parentId: 'p5' }, 'PATCH'),
  );
  expect(cycle.status).toBe(400);
  expect(await error(cycle)).toBe('PARENT_CYCLE');
  const duplicate = await admin.fetch(
    '/org/units',
    send({ id: 'p1', title: 'Again' }),
  );
  expect(duplicate.status).toBe(409);
  expect(await error(duplicate)).toBe('UNIT_EXISTS');
  // The code is not part of what can change.
  expect(
    (await admin.fetch('/org/units/p3', send({ id: 'p9' }, 'PATCH'))).status,
  ).toBe(400);
  const unknownHead = await admin.fetch(
    '/org/units/p3',
    send({ headId: 'no-such-user' }, 'PATCH'),
  );
  expect(await error(unknownHead)).toBe('USER_NOT_FOUND');
  // A unit in use (sub-units, a head, members) is only turned off (UX review F1).
  const inUse = await admin.fetch('/org/units/p2', send(undefined, 'DELETE'));
  expect(inUse.status).toBe(400);
  expect(await error(inUse)).toBe('UNIT_IN_USE');

  expect(
    (await admin.fetch('/org/units/p2/active', send({ active: false }, 'PUT')))
      .status,
  ).toBe(204);
  const units = (
    (await (await admin.fetch('/org/units')).json()) as {
      data: { id: string; active: boolean; effective: boolean }[];
    }
  ).data;
  const p5 = units.find((unit) => unit.id === 'p5');
  // Phòng 5 is untouched but no longer counts.
  expect(p5).toMatchObject({ active: true, effective: false });
  const p2 = units.find((unit) => unit.id === 'p2');
  expect(p2).toMatchObject({
    head: { id: ids.binh },
    deputies: [{ id: ids.bao }],
  });
});

test('roles follow units, heads and deputies from the next request', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ids = await buildExample(admin);
  const authz = app.container.resolve(authorizationToken);
  const readers = {
    resource: { type: 'settings', id: 'audit.events' },
    actions: [{ action: 'read' }],
  };
  await authz.permissionSets.create({ key: 'unit-readers', grants: [readers] });
  await authz.permissionSets.assign({
    permissionSet: 'unit-readers',
    subject: { type: 'org.unit', id: 'p2' },
  });
  await authz.permissionSets.create({ key: 'head-readers', grants: [readers] });
  await authz.permissionSets.assign({
    permissionSet: 'head-readers',
    subject: { type: 'org.head', id: '*' },
  });

  const login = async (id: string) => {
    const user = (await (await admin.fetch(`/users/${id}`)).json()) as {
      data: { username: string };
    };
    return signIn(testApp, {
      username: user.data.username,
      password: PASSWORD,
    });
  };
  const dat = await login(ids.dat);
  const dung = await login(ids.dung);
  const status = async (session: Session) =>
    (await session.fetch('/audit/events')).status;

  // Đạt sits in Phòng 5, under Phòng 2: the role assigned to Phòng 2 reaches him.
  expect(await status(dat)).toBe(200);
  await admin.fetch(
    `/org/units/p5/members/${ids.dat}`,
    send(undefined, 'DELETE'),
  );
  expect(await status(dat)).toBe(403);
  await admin.fetch('/org/units/p5/members', send({ userIds: [ids.dat] }));
  expect(await status(dat)).toBe(200);
  await admin.fetch('/org/units/p2/active', send({ active: false }, 'PUT'));
  expect(await status(dat)).toBe(403);
  await admin.fetch('/org/units/p2/active', send({ active: true }, 'PUT'));
  expect(await status(dat)).toBe(200);

  // Dũng is not a member anywhere; heading Phòng 5 is what gives him the head role.
  expect(await status(dung)).toBe(200);
  await admin.fetch('/org/units/p5', send({ headId: null }, 'PATCH'));
  expect(await status(dung)).toBe(403);

  // Each change left its own trail, and a trail per person whose roles moved.
  const database = app.container.resolve(databaseManagerToken);
  const rows = await database
    .connection()
    .query.selectFrom('auditEvents')
    .select(['action', 'objectId'])
    .where('action', 'in', [
      'org.memberAdd',
      'org.memberRemove',
      'org.unitDeactivate',
      'permission.orgChange',
    ])
    .execute<{ action: string; objectId: string }>();
  const actions = rows.map((row) => `${row.action}:${row.objectId}`);
  expect(actions).toContain('org.memberRemove:p5');
  expect(actions).toContain('org.unitDeactivate:p2');
  expect(actions).toContain(`permission.orgChange:${ids.dat}`);
  expect(actions).toContain(`permission.orgChange:${ids.dung}`);
});

test('a person has one primary unit and a derived position', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ids = await buildExample(admin);
  const units = async (id: string) =>
    (
      (await (await admin.fetch(`/org/users/${id}`)).json()) as {
        data: {
          position: string | null;
          primaryUnitId: string | null;
          units: { id: string; isPrimary: boolean }[];
          headOf: { id: string }[];
          dispatcherOf: { id: string; title: string }[];
        };
      }
    ).data;

  // The first unit became primary by itself; a second one marked primary takes over.
  expect(await units(ids.dat)).toMatchObject({
    position: 'staff',
    primaryUnitId: 'p5',
  });
  await admin.fetch(
    '/org/units/p3/members',
    send({ userIds: [ids.dat], primary: true }),
  );
  const after = await units(ids.dat);
  expect(after.primaryUnitId).toBe('p3');
  expect(after.units.filter((unit) => unit.isPrimary)).toEqual([
    expect.objectContaining({ id: 'p3' }),
  ]);
  await admin.fetch(
    `/org/units/p5/members/${ids.dat}/primary`,
    send(undefined, 'PUT'),
  );
  expect((await units(ids.dat)).primaryUnitId).toBe('p5');
  // Removing the primary membership hands primary to the remaining unit.
  await admin.fetch(
    `/org/units/p5/members/${ids.dat}`,
    send(undefined, 'DELETE'),
  );
  expect((await units(ids.dat)).primaryUnitId).toBe('p3');

  expect(await units(ids.dung)).toMatchObject({
    position: 'head',
    headOf: [{ id: 'p5' }],
  });
  expect((await units(ids.bao)).position).toBe('deputy');

  // Named a dispatcher of Phòng 3 and Phòng 4 (`orgUnitDispatchers`): listed beside the seats, effective units only;
  // a head is not listed as a dispatcher of their own unit.
  expect((await units(ids.an)).dispatcherOf).toEqual([]);
  for (const unitId of ['p3', 'p4'])
    expect(
      (
        await admin.fetch(
          `/work/units/${unitId}/intake`,
          send({ mode: 'dispatch', dispatcherIds: [ids.an] }, 'PUT'),
        )
      ).status,
    ).toBe(200);
  expect(
    [...(await units(ids.an)).dispatcherOf].sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
  ).toEqual([
    { id: 'p3', title: 'Phòng 3' },
    { id: 'p4', title: 'Phòng 4' },
  ]);
  expect((await units(ids.dung)).dispatcherOf).toEqual([]);
  expect(
    (await admin.fetch('/org/units/p4/active', send({ active: false }, 'PUT')))
      .status,
  ).toBe(204);
  expect((await units(ids.an)).dispatcherOf).toEqual([
    { id: 'p3', title: 'Phòng 3' },
  ]);
});

test('reads the tree once per request and again only after a write', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await buildExample(admin);
  const organization = app.container.resolve(organizationServiceToken);
  const internals = organization as unknown as {
    load: (...args: unknown[]) => unknown;
    versionOf: (...args: unknown[]) => unknown;
  };
  const load = vi.spyOn(internals, 'load');
  const version = vi.spyOn(internals, 'versionOf');

  const first = await organization.snapshot();
  load.mockClear();
  version.mockClear();
  // Several permission checks of one request share one version read and no reload.
  await requestTelemetryStore.run({}, async () => {
    const all = await Promise.all([
      organization.snapshot(),
      organization.snapshot(),
      organization.snapshot(),
    ]);
    expect(all.every((snapshot) => snapshot === first)).toBe(true);
  });
  expect(version).toHaveBeenCalledTimes(1);
  expect(load).not.toHaveBeenCalled();

  await organization.updateUnit('p3', { title: 'Phòng 3 mới' });
  const after = await organization.snapshot();
  expect(after).not.toBe(first);
  expect(after.units.get('p3')?.title).toBe('Phòng 3 mới');
});

test('inside a transaction the tree costs one query while it is unchanged, and is read again once it changed (perf 3a)', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await buildExample(admin);
  const organization = app.container.resolve(organizationServiceToken);
  const connection = app.container.resolve(databaseManagerToken).connection();
  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  /** The queries `read` sends, and what it answers. */
  const counted = async <T>(read: () => Promise<T>) => {
    let queries = 0;
    const listener = () => {
      queries += 1;
    };
    knex.on('query', listener);
    try {
      return { value: await read(), queries };
    } finally {
      knex.off('query', listener);
    }
  };
  const held = await organization.snapshot();
  /** The transaction's BEGIN goes out with its first query: send that one before counting. */
  const begun = (tx: typeof connection) =>
    tx.query.selectFrom('orgState').select('id').execute();

  // Before: the version and the five tables, every time. After: the version only, and the snapshot already held.
  await connection.transaction(async (tx) => {
    await begun(tx);
    const before = await counted(() => organization.snapshotIn(tx));
    const after = await counted(() => organization.snapshotFor(tx));
    expect(before.queries).toBe(6);
    expect(after.queries).toBe(1);
    expect(after.value).toBe(held);
    expect(before.value.units.get('p3')?.title).toBe('Phòng 3');
  });

  // Another write committed since: the version differs, so the tree is read through the transaction, and the newer
  // tree is not kept from a transaction that may not commit.
  await organization.updateUnit('p3', { title: 'Phòng 3 mới' });
  await connection.transaction(async (tx) => {
    await begun(tx);
    const fresh = await counted(() => organization.snapshotFor(tx));
    expect(fresh.queries).toBe(6);
    expect(fresh.value.units.get('p3')?.title).toBe('Phòng 3 mới');
  });
  expect(organization.peek()).toBe(held);

  // A transaction that raised the version itself sees its own rows.
  const current = await organization.snapshot();
  await connection
    .transaction(async (tx) => {
      await tx.query
        .updateTable('orgUnits')
        .set({ title: 'Phòng 3 tạm' })
        .where('id', '=', 'p3')
        .execute();
      await tx.query
        .updateTable('orgState')
        .set({ version: current.version + 1 })
        .where('id', '=', 1)
        .execute();
      const own = await organization.snapshotFor(tx);
      expect(own.version).toBe(current.version + 1);
      expect(own.units.get('p3')?.title).toBe('Phòng 3 tạm');
      throw new Error('roll back');
    })
    .catch((error: Error) => expect(error.message).toBe('roll back'));
  await connection.transaction(async (tx) => {
    await begun(tx);
    const after = await counted(() => organization.snapshotFor(tx));
    expect(after.queries).toBe(1);
    expect(after.value.units.get('p3')?.title).toBe('Phòng 3 mới');
  });
});
