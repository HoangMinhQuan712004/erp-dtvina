// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The organisation additions of the Organization page redo (build-decisions.md, "Làm lại Tổ chức (2026-11-21)"): a unit's
 * stored identity tone (visual-language.md step 5), people counted once per branch and across the organisation, and a
 * unit's members together with those of the units below it.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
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

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function person(
  admin: Session,
  name: string,
): Promise<{ id: string; username: string }> {
  const username = `u${randomUUID().replaceAll('-', '').slice(0, 10)}`;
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
  return {
    id: (await json<{ data: { id: string } }>(response)).data.id,
    username,
  };
}

interface UnitRow {
  id: string;
  tone: string | null;
  memberCount: number;
  subtreeMemberCount: number;
}
const units = async (session: Session) =>
  new Map(
    (
      await json<{ data: UnitRow[] }>(await session.fetch('/org/units'))
    ).data.map((unit) => [unit.id, unit]),
  );

test('a unit keeps the tone picked for it, null hashes it, and only identity tones are accepted', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: 'tn1', title: 'Khối 1', tone: 'violet' }),
      )
    ).status,
  ).toBe(201);
  expect(
    (await admin.fetch('/org/units', send({ id: 'tn2', title: 'Khối 2' })))
      .status,
  ).toBe(201);
  let list = await units(admin);
  expect(list.get('tn1')?.tone).toBe('violet');
  expect(list.get('tn2')?.tone).toBeNull();

  expect(
    (await admin.fetch('/org/units/tn2', send({ tone: 'amber' }, 'PATCH')))
      .status,
  ).toBe(204);
  expect(
    (await admin.fetch('/org/units/tn1', send({ tone: null }, 'PATCH'))).status,
  ).toBe(204);
  list = await units(admin);
  expect(list.get('tn1')?.tone).toBeNull();
  expect(list.get('tn2')?.tone).toBe('amber');

  // The neutral slate and unknown names are refused; nothing changes.
  for (const tone of ['slate', 'red', '#ff0000'])
    expect(
      (await admin.fetch('/org/units/tn2', send({ tone }, 'PATCH'))).status,
    ).toBe(400);
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: 'tn3', title: 'Khối 3', tone: 'slate' }),
      )
    ).status,
  ).toBe(400);
  expect((await units(admin)).get('tn2')?.tone).toBe('amber');
});

test('a branch counts each person once, the summary counts people and memberships in effect', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  for (const [id, parentId] of [
    ['cty', null],
    ['kd', 'cty'],
    ['kt', 'cty'],
    ['old', null],
  ] as const)
    expect(
      (
        await admin.fetch(
          '/org/units',
          send({ id, title: id.toUpperCase(), parentId }),
        )
      ).status,
    ).toBe(201);
  const lan = await person(admin, 'Lan');
  const binh = await person(admin, 'Bình');
  // Lan is in both departments, Bình in one and in the unit that will be archived.
  await admin.fetch(
    '/org/units/kd/members',
    send({ userIds: [lan.id, binh.id] }),
  );
  await admin.fetch('/org/units/kt/members', send({ userIds: [lan.id] }));
  await admin.fetch('/org/units/old/members', send({ userIds: [binh.id] }));

  const list = await units(admin);
  expect(list.get('cty')).toMatchObject({
    memberCount: 0,
    subtreeMemberCount: 2,
  });
  expect(list.get('kd')).toMatchObject({
    memberCount: 2,
    subtreeMemberCount: 2,
  });
  expect(list.get('kt')).toMatchObject({
    memberCount: 1,
    subtreeMemberCount: 1,
  });

  const summary = async () =>
    (
      await json<{ data: { people: number; memberships: number } }>(
        await admin.fetch('/org/summary'),
      )
    ).data;
  const before = await summary();
  expect(before.memberships - before.people).toBeGreaterThanOrEqual(2);
  // Archiving a unit takes its memberships out; Bình is still counted once through KD.
  expect(
    (await admin.fetch('/org/units/old/active', send({ active: false }, 'PUT')))
      .status,
  ).toBe(204);
  const after = await summary();
  expect(after.people).toBe(before.people);
  expect(after.memberships).toBe(before.memberships - 1);
});

test('members of a branch: one row per membership naming its unit, read permission enough', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  for (const [id, parentId] of [
    ['b1', null],
    ['b2', 'b1'],
    ['b3', 'b2'],
  ] as const)
    await admin.fetch(
      '/org/units',
      send({ id, title: `Đơn vị ${id}`, parentId }),
    );
  const an = await person(admin, 'An');
  const chi = await person(admin, 'Chi');
  await admin.fetch('/org/units/b1/members', send({ userIds: [an.id] }));
  await admin.fetch(
    '/org/units/b3/members',
    send({ userIds: [an.id, chi.id] }),
  );

  type Row = { id: string; unitId: string; unitTitle: string };
  const rows = async (session: Session, path: string) =>
    (await json<{ data: Row[] }>(await session.fetch(path))).data;
  expect(
    (await rows(admin, '/org/units/b1/members')).map((row) => row.unitId),
  ).toEqual(['b1']);
  const branch = await rows(admin, '/org/units/b1/members?scope=subtree');
  expect(
    branch.map((row) => [row.id, row.unitId, row.unitTitle]).sort(),
  ).toEqual(
    [
      [an.id, 'b1', 'Đơn vị b1'],
      [an.id, 'b3', 'Đơn vị b3'],
      [chi.id, 'b3', 'Đơn vị b3'],
    ].sort(),
  );
  expect(
    (await admin.fetch('/org/units/b1/members?scope=everything')).status,
  ).toBe(400);

  // Anonymous: 401. Signed in without the Organization permission: 403. With read only: allowed.
  for (const path of ['/org/units/b1/members?scope=subtree', '/org/summary'])
    expect((await testApp.request(path)).status).toBe(401);
  const outsider = await person(admin, 'Người ngoài');
  const as = await signIn(testApp, {
    username: outsider.username,
    password: PASSWORD,
  });
  for (const path of ['/org/units/b1/members?scope=subtree', '/org/summary'])
    expect((await as.fetch(path)).status).toBe(403);
  expect(
    (await as.fetch('/org/units/b1', send({ tone: 'blue' }, 'PATCH'))).status,
  ).toBe(403);
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'orgReaderTone',
    grants: [
      {
        resource: { type: 'settings', id: 'org.units' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'orgReaderTone',
    subject: { type: 'user', id: outsider.id },
  });
  expect((await as.fetch('/org/summary')).status).toBe(200);
  expect((await as.fetch('/org/units/b1/members?scope=subtree')).status).toBe(
    200,
  );
  // Reading is not changing: the tone still needs update.
  expect(
    (await as.fetch('/org/units/b1', send({ tone: 'blue' }, 'PATCH'))).status,
  ).toBe(403);
});
