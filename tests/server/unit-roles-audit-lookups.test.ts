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
import { AUDIT_TABLE } from '../../server/audit/service.js';

/**
 * Two gaps closed in phase 13 (decisions-summary.md, "Cần anh/chị xem lại"):
 *
 * - the Roles tab of the Organisation page needs the Users permission "Gán vai trò" (`user:*` assign-role), as
 *   organization.md says, not the Roles permission (`/api/erp/permissions/units/:unitId/roles`); since
 *   access-redesign.md, reading it ("Vai trò nhận qua đơn vị này") needs only the Organisation view, and offers
 *   nothing to give without "Gán vai trò";
 * - the person and unit pickers of the audit filters answer on the audit permission alone
 *   (`/api/audit/options/people|units`), so a viewer with only that permission can pick them.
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

type Grant = { resource: { type: string; id: string }; actions: string[] };
const ORG_READ: Grant = {
  resource: { type: 'settings', id: 'org.units' },
  actions: ['read'],
};
const ASSIGN_ROLE: Grant = {
  resource: { type: 'user', id: '*' },
  actions: ['assign-role'],
};
const ROLES_FULL: Grant = {
  resource: { type: 'settings', id: 'authorization.permission-sets' },
  actions: ['read', 'assign'],
};
const AUDIT_READ: Grant = {
  resource: { type: 'settings', id: 'audit.events' },
  actions: ['read'],
};

/** A person holding exactly one role made of `grants`, signed in. */
async function holder(
  app: Parameters<Parameters<typeof test>[1]>[0]['app'],
  testApp: Parameters<Parameters<typeof test>[1]>[0]['testApp'],
  admin: Session,
  name: string,
  grants: readonly Grant[],
): Promise<Session> {
  const authz = app.container.resolve(authorizationToken);
  const who = await person(admin, name);
  const key = `t${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  await authz.permissionSets.create({
    key,
    grants: grants.map((grant) => ({
      resource: grant.resource,
      actions: grant.actions.map((action) => ({ action })),
    })) as never,
  });
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.id },
  });
  return signIn(testApp, { username: who.username, password: PASSWORD });
}

interface UnitRoles {
  held: { key: string; everyone: boolean }[];
  assignable: { key: string }[];
}

test('the Roles tab of a unit needs "Người dùng: gán vai trò", not the Roles permission', async ({
  app,
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const tag = randomUUID().replaceAll('-', '').slice(0, 6);
  const unit = `r${tag}`;
  expect(
    (await admin.fetch('/org/units', send({ id: unit, title: `Phòng ${tag}` })))
      .status,
  ).toBe(201);
  const authz = app.container.resolve(authorizationToken);
  const role = `sales${tag}`;
  await authz.permissionSets.create({
    key: role,
    title: `Bán hàng ${tag}`,
    grants: [],
  } as never);

  const assigner = await holder(app, testApp, admin, 'Người gán', [
    ORG_READ,
    ASSIGN_ROLE,
  ]);
  // The old check: Roles read and assign, with the Organisation read, is no longer enough.
  const rolesAdmin = await holder(app, testApp, admin, 'Quản lý vai trò', [
    ORG_READ,
    ROLES_FULL,
  ]);
  // "Gán vai trò" without the Organisation read: the page itself is closed to them.
  const noOrg = await holder(app, testApp, admin, 'Không xem tổ chức', [
    ASSIGN_ROLE,
  ]);
  const base = `/erp/permissions/units/${unit}/roles`;
  const calls: [string, string][] = [
    [base, 'GET'],
    [`${base}/${role}`, 'PUT'],
    [`${base}/${role}`, 'DELETE'],
  ];
  for (const [path, method] of calls) {
    const init = method === 'GET' ? {} : send(undefined, method);
    expect({
      path,
      method,
      status: (await testApp.request(path, init)).status,
    }).toEqual({ path, method, status: 401 });
    for (const session of method === 'GET' ? [noOrg] : [rolesAdmin, noOrg])
      expect({
        path,
        method,
        status: (await session.fetch(path, init)).status,
      }).toEqual({ path, method, status: 403 });
  }
  // Reading with the Organisation view alone: what the unit holds, nothing offered.
  const viewOnly = await rolesAdmin.fetch(base);
  expect(viewOnly.status).toBe(200);
  expect((await json<{ data: UnitRoles }>(viewOnly)).data.assignable).toEqual(
    [],
  );

  const read = await assigner.fetch(base);
  expect(read.status).toBe(200);
  const before = (await json<{ data: UnitRoles }>(read)).data;
  expect(before.held.map((item) => item.key)).not.toContain(role);
  expect(before.assignable.map((item) => item.key)).toContain(role);
  // A role that skips authorization is never offered, and cannot be given to a unit.
  expect(before.assignable.map((item) => item.key)).not.toContain('root');
  const rootPut = await assigner.fetch(`${base}/root`, send(undefined, 'PUT'));
  expect(rootPut.status).toBe(403);
  expect(
    (await json<{ error: { reason: string } }>(rootPut)).error.reason,
  ).toBe('ROLE_PROTECTED');

  const given = await assigner.fetch(`${base}/${role}`, send(undefined, 'PUT'));
  expect(given.status).toBe(200);
  expect((await json<{ data: UnitRoles }>(given)).data.held).toContainEqual(
    expect.objectContaining({ key: role, everyone: false }),
  );
  expect(
    (await authz.permissionSets.listAssignments(role)).map(
      (row) => row.subject,
    ),
  ).toEqual([{ type: 'org.unit', id: unit }]);
  // Giving it again changes nothing; the trail has one row, on the role, linked to the unit.
  expect(
    (await assigner.fetch(`${base}/${role}`, send(undefined, 'PUT'))).status,
  ).toBe(200);
  const trail = await connection.query
    .selectFrom(AUDIT_TABLE)
    .select(['action', 'objectType', 'objectId'])
    .where('objectId', '=', role)
    .where('action', 'in', ['permission.assign', 'permission.unassign'])
    .execute<{ action: string; objectType: string; objectId: string }>();
  expect(trail).toEqual([
    { action: 'permission.assign', objectType: 'role', objectId: role },
  ]);

  const taken = await assigner.fetch(
    `${base}/${role}`,
    send(undefined, 'DELETE'),
  );
  expect(taken.status).toBe(200);
  expect(
    (await json<{ data: UnitRoles }>(taken)).data.held.map((item) => item.key),
  ).not.toContain(role);
  expect(await authz.permissionSets.listAssignments(role)).toEqual([]);
  // An unknown unit.
  expect(
    (await assigner.fetch('/erp/permissions/units/nope/roles')).status,
  ).toBe(400);
});

test('a viewer with only the audit permission picks people and units in the audit filters, without accents', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const tag = randomUUID().replaceAll('-', '').slice(0, 6);
  const tuan = await person(admin, `Tuấn ${tag}`);
  const unit = `k${tag}`;
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: unit, title: `Phòng Kế toán ${tag}` }),
      )
    ).status,
  ).toBe(201);
  // A disabled person's rows stay in the trail, so they stay pickable.
  expect(
    (await admin.fetch(`/users/${tuan.id}/disable`, send(undefined))).status,
  ).toBeLessThan(300);

  const auditor = await holder(app, testApp, admin, 'Kiểm toán', [AUDIT_READ]);
  const other = await holder(app, testApp, admin, 'Không kiểm toán', [
    ORG_READ,
  ]);
  // What the pickers used to borrow is closed to the auditor.
  expect((await auditor.fetch('/erp/users')).status).toBe(403);
  expect((await auditor.fetch('/org/units')).status).toBe(403);

  for (const path of ['/audit/options/people', '/audit/options/units']) {
    expect((await testApp.request(path)).status).toBe(401);
    expect((await other.fetch(path)).status).toBe(403);
  }
  const people = await auditor.fetch(
    `/audit/options/people?search=${encodeURIComponent(`TUAN ${tag}`)}`,
  );
  expect(people.status).toBe(200);
  expect((await json<{ data: unknown[] }>(people)).data).toEqual([
    { id: tuan.id, name: `Tuấn ${tag}` },
  ]);
  const units = await auditor.fetch(
    `/audit/options/units?search=${encodeURIComponent(`phong ke toan ${tag}`)}`,
  );
  expect(units.status).toBe(200);
  expect((await json<{ data: unknown[] }>(units)).data).toEqual([
    { id: unit, name: `Phòng Kế toán ${tag}`, parentId: null },
  ]);
  // Without a search: up to twenty, id and name only.
  const everyone = (
    await json<{ data: Record<string, unknown>[] }>(
      await auditor.fetch('/audit/options/people'),
    )
  ).data;
  expect(everyone.length).toBeGreaterThan(0);
  expect(everyone.length).toBeLessThanOrEqual(20);
  expect(everyone.every((item) => Object.keys(item).length === 2)).toBe(true);
});
