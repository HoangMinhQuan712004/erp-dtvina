// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { AUDIT_LINKS_TABLE, AUDIT_TABLE } from '../../server/audit/service.js';
import { userAdminServiceToken } from '../../server/users/admin.js';

/**
 * The account and role side of the fixes after the UX review of the administration pages (build-decisions.md, "Sửa
 * sau rà soát UX trang quản trị (2026-11-21): phần server"): the deletion policy, the guards (self, last
 * administrator, administrator accounts), bulk actions, errors that name the field and the holder, accent-insensitive
 * search, the list's new columns and filters, role deletion with its assignments, comparing roles, and trail rows
 * that name the person.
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
const reasonOf = async (response: Response) =>
  (await json<{ error: { reason: string } }>(response)).error.reason;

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

test('every new account route needs a session, then the Users permission', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const other = await person(admin, 'Khác');
  const as = await signIn(testApp, {
    username: other.username,
    password: PASSWORD,
  });
  const routes: [string, string, unknown][] = [
    ['/erp/users/summary', 'GET', undefined],
    [`/erp/users/${admin.user.id}/sessions`, 'GET', undefined],
    ['/erp/users/passwordPolicy', 'GET', undefined],
    ['/erp/users/availability?email=a@b.c', 'GET', undefined],
    [
      '/erp/users',
      'POST',
      { name: 'X', email: 'x@example.test', password: PASSWORD },
    ],
    [`/erp/users/${admin.user.id}`, 'PATCH', { name: 'X' }],
    ['/erp/users/deletionCheck', 'POST', { userIds: [admin.user.id] }],
    ['/erp/users/delete', 'POST', { userIds: [admin.user.id] }],
    [`/erp/users/${admin.user.id}`, 'DELETE', undefined],
    ['/erp/users/disable', 'POST', { userIds: [admin.user.id] }],
    ['/erp/users/enable', 'POST', { userIds: [admin.user.id] }],
    ['/erp/users/revokeSessions', 'POST', { userIds: [admin.user.id] }],
    ['/erp/permissions/roles/member/users', 'POST', { add: [other.id] }],
  ];
  for (const [path, method, body] of routes) {
    const anonymous = await testApp.request(
      path,
      method === 'GET' ? {} : send(body, method),
    );
    expect({ path, method, status: anonymous.status }).toEqual({
      path,
      method,
      status: 401,
    });
    const denied = await as.fetch(
      path,
      method === 'GET' ? {} : send(body, method),
    );
    expect({ path, method, status: denied.status }).toEqual({
      path,
      method,
      status: 403,
    });
  }
  // The guard in front of the plugin's routes never speaks for a caller without the permission.
  expect(
    (await as.fetch(`/users/${admin.user.id}/disable`, send(undefined))).status,
  ).toBe(403);
});

test('an account never used is deleted for real; a used one is refused with its reasons, also in a mixed batch', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const fresh = await person(admin, 'Mới Tinh');
  const second = await person(admin, 'Chưa Dùng');
  const used = await person(admin, 'Đã Dùng');
  await signIn(testApp, { username: used.username, password: PASSWORD });
  expect(
    (await admin.fetch('/org/units', send({ id: 'p1', title: 'Phòng 1' })))
      .status,
  ).toBe(201);
  await admin.fetch('/org/units/p1/members', send({ userIds: [fresh.id] }));
  await admin.fetch(
    '/erp/permissions/roles/member/users',
    send({ add: [fresh.id] }),
  );

  const check = await json<{
    data: {
      id: string;
      deletable: boolean;
      reasons: string[];
      archivable: boolean;
    }[];
  }>(
    await admin.fetch(
      '/erp/users/deletionCheck',
      send({ userIds: [fresh.id, used.id, admin.user.id, 'nobody'] }),
    ),
  );
  const byId = Object.fromEntries(check.data.map((row) => [row.id, row]));
  // A unit and a role do not make an account "used": they are removed with it.
  expect(byId[fresh.id]).toMatchObject({ deletable: true, reasons: [] });
  expect(byId[used.id]).toMatchObject({
    deletable: false,
    reasons: ['SIGNED_IN'],
    archivable: true,
  });
  expect(byId[admin.user.id]?.reasons).toEqual(
    expect.arrayContaining(['SELF_DELETE_NOT_ALLOWED', 'SIGNED_IN']),
  );
  expect(byId.nobody?.reasons).toEqual(['USER_NOT_FOUND']);

  const refused = await admin.fetch(
    `/erp/users/${used.id}`,
    send(undefined, 'DELETE'),
  );
  expect(refused.status).toBe(400);
  expect(
    (
      await json<{
        error: { reason: string; metadata: { reasons: string[] } };
      }>(refused)
    ).error,
  ).toMatchObject({
    reason: 'USER_IN_USE',
    metadata: { reasons: ['SIGNED_IN'] },
  });
  expect(
    await reasonOf(
      await admin.fetch(
        `/erp/users/${admin.user.id}`,
        send(undefined, 'DELETE'),
      ),
    ),
  ).toBe('SELF_DELETE_NOT_ALLOWED');
  expect(
    (await admin.fetch(`/erp/users/${fresh.id}`, send(undefined, 'DELETE')))
      .status,
  ).toBe(204);
  expect(
    (await admin.fetch(`/erp/users/${fresh.id}`, send(undefined, 'DELETE')))
      .status,
  ).toBe(404);

  const batch = await json<{
    data: { id: string; deleted: boolean; reasons: string[] }[];
  }>(
    await admin.fetch(
      '/erp/users/delete',
      send({ userIds: [second.id, used.id] }),
    ),
  );
  expect(
    Object.fromEntries(batch.data.map((row) => [row.id, row.deleted])),
  ).toEqual({
    [second.id]: true,
    [used.id]: false,
  });

  // The person left the unit and the role, each on the trail naming them, then the account went.
  const connection = app.container.resolve(databaseManagerToken).connection();
  const rows = await connection.query
    .selectFrom(AUDIT_TABLE)
    .select(['id', 'action', 'objectLabel'])
    .where('objectId', '=', fresh.id)
    .where('action', 'in', [
      'user.delete',
      'permission.unassign',
      'permission.orgChange',
    ])
    .execute<{ id: string; action: string; objectLabel: string }>();
  expect(new Set(rows.map((row) => row.action))).toEqual(
    new Set(['user.delete', 'permission.unassign', 'permission.orgChange']),
  );
  expect(rows.every((row) => row.objectLabel === 'Mới Tinh')).toBe(true);
  const links = await connection.query
    .selectFrom(AUDIT_LINKS_TABLE)
    .select(['objectType', 'objectId'])
    .where(
      'eventId',
      'in',
      rows
        .filter((row) => row.action === 'permission.unassign')
        .map((row) => row.id),
    )
    .execute<{ objectType: string; objectId: string }>();
  expect(links).toEqual([{ objectType: 'role', objectId: 'member' }]);
  expect(
    (
      await json<{ data: { id: string }[] }>(
        await admin.fetch('/org/units/p1/members'),
      )
    ).data,
  ).toEqual([]);
  // The list no longer shows them; their name still reads where it was recorded.
  const list = await json<{ data: { id: string }[] }>(
    await admin.fetch('/erp/users?q=moi%20tinh'),
  );
  expect(list.data).toEqual([]);
});

test('nobody disables or deletes themselves, the last administrator stays, and only an administrator changes one', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const helper = await person(admin, 'Nhân sự');
  const staff = await person(admin, 'Nhân viên');
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'hr',
    grants: [
      {
        resource: { type: 'user', id: '*' },
        actions: [
          'read',
          'update',
          'disable',
          'enable',
          'reset-password',
          'revoke-sessions',
          'delete',
        ].map((action) => ({ action })),
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'hr',
    subject: { type: 'user', id: helper.id },
  });
  const hr = await signIn(testApp, {
    username: helper.username,
    password: PASSWORD,
  });

  // Self: through the plugin's own route and through the bulk route.
  const self = await admin.fetch(
    `/users/${admin.user.id}/disable`,
    send(undefined),
  );
  expect(self.status).toBe(400);
  expect(await reasonOf(self)).toBe('SELF_DISABLE_NOT_ALLOWED');
  // A delegated "Users" role cannot touch an administrator's account.
  const protectedAccount = await hr.fetch(
    `/users/${admin.user.id}/disable`,
    send(undefined),
  );
  expect(protectedAccount.status).toBe(403);
  expect(await reasonOf(protectedAccount)).toBe('PROTECTED_ACCOUNT');
  expect(
    await reasonOf(
      await hr.fetch(
        `/users/${admin.user.id}/resetPassword`,
        send({ password: 'Another-pass-123!' }),
      ),
    ),
  ).toBe('PROTECTED_ACCOUNT');
  // But works on an ordinary account.
  expect(
    (await hr.fetch(`/users/${staff.id}/disable`, send(undefined))).status,
  ).toBeLessThan(300);
  expect(
    (await hr.fetch(`/users/${staff.id}/enable`, send(undefined))).status,
  ).toBeLessThan(300);

  const bulk = await json<{
    data: { id: string; ok: boolean; reason?: string }[];
  }>(
    await hr.fetch(
      '/erp/users/disable',
      send({ userIds: [staff.id, helper.id, admin.user.id, 'nobody'] }),
    ),
  );
  expect(
    Object.fromEntries(bulk.data.map((row) => [row.id, row.reason ?? 'ok'])),
  ).toEqual({
    [staff.id]: 'ok',
    [helper.id]: 'SELF_DISABLE_NOT_ALLOWED',
    [admin.user.id]: 'PROTECTED_ACCOUNT',
    nobody: 'USER_NOT_FOUND',
  });
  const disabled = await json<{ data: { disabledAt: string | null }[] }>(
    await admin.fetch(`/erp/users?q=nhan%20vien`),
  );
  expect(disabled.data[0]?.disabledAt).not.toBeNull();
  const enabled = await json<{ data: { ok: boolean }[] }>(
    await admin.fetch('/erp/users/enable', send({ userIds: [staff.id] })),
  );
  expect(enabled.data[0]?.ok).toBe(true);
  const revoked = await json<{ data: { ok: boolean }[] }>(
    await admin.fetch(
      '/erp/users/revokeSessions',
      send({ userIds: [helper.id] }),
    ),
  );
  expect(revoked.data[0]?.ok).toBe(true);

  // The last enabled administrator: refused even to another unrestricted actor.
  const service = app.container.resolve(userAdminServiceToken);
  expect(
    await service.guardReason('disable', admin.user.id, {
      id: staff.id,
      unrestricted: true,
    }),
  ).toBe('LAST_ADMINISTRATOR');
  expect(
    await service.guardReason('delete', admin.user.id, {
      id: staff.id,
      unrestricted: true,
    }),
  ).toBe('LAST_ADMINISTRATOR');
  // With a second administrator either may go.
  await authz.permissionSets.assign({
    permissionSet: 'root',
    subject: { type: 'user', id: staff.id },
  });
  expect(
    await service.guardReason('disable', admin.user.id, {
      id: staff.id,
      unrestricted: true,
    }),
  ).toBeUndefined();
  // Bulk trail rows name the person.
  const rows = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom(AUDIT_TABLE)
    .select(['objectLabel'])
    .where('action', '=', 'user.disable')
    .where('objectId', '=', staff.id)
    .execute<{ objectLabel: string }>();
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((row) => row.objectLabel === 'Nhân viên')).toBe(true);
});

test('creating and editing name the field, the holder and the password rule', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const holder = await person(admin, 'Chủ Email');
  const policy = await json<{ data: { minLength: number; maxLength: number } }>(
    await admin.fetch('/erp/users/passwordPolicy'),
  );
  expect(policy.data).toEqual({ minLength: 8, maxLength: 128 });

  const taken = await admin.fetch(
    '/erp/users',
    send({
      name: 'Trùng',
      email: `${holder.username}@example.test`,
      username: holder.username,
      password: PASSWORD,
    }),
  );
  expect(taken.status).toBe(409);
  const body = await json<{
    error: {
      fieldViolations: { field: string; reason: string; description: string }[];
      metadata: { holders: Record<string, { id: string; name: string }> };
    };
  }>(taken);
  expect(body.error.fieldViolations.map((item) => item.field)).toEqual([
    'email',
    'username',
  ]);
  expect(body.error.fieldViolations[0]?.description).toContain('Chủ Email');
  expect(body.error.metadata.holders.email).toMatchObject({
    id: holder.id,
    name: 'Chủ Email',
  });

  const short = await admin.fetch(
    '/erp/users',
    send({ name: 'Ngắn', email: 'short@example.test', password: 'abc' }),
  );
  expect(short.status).toBe(400);
  expect(
    await json<{
      error: {
        reason: string;
        fieldViolations: { field: string }[];
        metadata: unknown;
      };
    }>(short),
  ).toMatchObject({
    error: {
      reason: 'PASSWORD_TOO_SHORT',
      fieldViolations: [{ field: 'password' }],
      metadata: { policy: { minLength: 8, maxLength: 128 } },
    },
  });

  // A username outside the Authentication plugin's rule is a 400 on the field, not the plugin's 500.
  const badUsername = await admin.fetch(
    '/erp/users',
    send({
      name: 'Tên sai',
      email: 'bad-username@example.test',
      username: 'co-gach-ngang',
      password: 'abcdefgh1',
    }),
  );
  expect(badUsername.status).toBe(400);
  expect(
    await json<{
      error: { reason: string; fieldViolations: { field: string }[] };
    }>(badUsername),
  ).toMatchObject({
    error: {
      reason: 'USERNAME_INVALID',
      fieldViolations: [{ field: 'username' }],
    },
  });

  const created = await admin.fetch(
    '/erp/users',
    send({
      name: 'Đinh Thị Hoa',
      email: 'hoa@example.test',
      password: PASSWORD,
      roleScopes: { app: ['member'] },
    }),
  );
  expect(created.status).toBe(201);
  const hoa = (await json<{ data: { id: string } }>(created)).data.id;
  const rename = await admin.fetch(
    `/erp/users/${hoa}`,
    send({ email: `${holder.username}@example.test` }, 'PATCH'),
  );
  expect(await reasonOf(rename)).toBe('USER_EMAIL_CONFLICT');
  expect(
    (
      await admin.fetch(
        `/erp/users/${hoa}`,
        send({ name: 'Đinh Thị Hoa (HN)' }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  const availability = await json<{
    data: {
      email: { available: boolean; holder?: { id: string } };
      username: { available: boolean };
    };
  }>(
    await admin.fetch(
      `/erp/users/availability?email=${holder.username}@example.test&username=free-name`,
    ),
  );
  expect(availability.data.email).toMatchObject({
    available: false,
    holder: { id: holder.id },
  });
  expect(availability.data.username).toEqual({ available: true });
});

test('people are found without accents, and the list carries units, sign-ins, sorts and filters', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const dao = await person(admin, 'Trần Thị Đào');
  const an = await person(admin, 'Lê An');
  await signIn(testApp, { username: an.username, password: PASSWORD });
  expect(
    (await admin.fetch('/org/units', send({ id: 'kt', title: 'Kế toán' })))
      .status,
  ).toBe(201);
  await admin.fetch(
    '/org/units/kt/members',
    send({ userIds: [dao.id], title: 'Kế toán viên' }),
  );

  const names = async (query: string) =>
    (
      await json<{ data: { name: string }[] }>(
        await admin.fetch(`/erp/users?${query}`),
      )
    ).data.map((row) => row.name);
  for (const q of ['tran thi dao', 'TRAN', 'Đào', 'dao', 'trần thị'])
    expect(await names(`q=${encodeURIComponent(q)}`)).toEqual(['Trần Thị Đào']);
  expect(
    (
      await json<{ data: { items: { id: string }[] } }>(
        await admin.fetch('/erp/permissions/users?search=tran%20dao'),
      )
    ).data.items.map((row) => row.id),
  ).toEqual([dao.id]);

  const rows = await json<{
    data: {
      id: string;
      primaryUnit: { id: string; title: string } | null;
      unitCount: number;
      jobTitle: string | null;
      position: string | null;
      lastSignInAt: string | null;
    }[];
  }>(await admin.fetch('/erp/users?pageSize=100'));
  const byId = Object.fromEntries(rows.data.map((row) => [row.id, row]));
  expect(byId[dao.id]).toMatchObject({
    primaryUnit: { id: 'kt', title: 'Kế toán' },
    unitCount: 1,
    jobTitle: 'Kế toán viên',
    position: 'staff',
    lastSignInAt: null,
  });
  expect(byId[an.id]?.lastSignInAt).not.toBeNull();

  const ids = async (query: string) =>
    (
      await json<{ data: { id: string }[] }>(
        await admin.fetch(`/erp/users?${query}`),
      )
    ).data.map((row) => row.id);
  expect(await ids('signIn=never')).toEqual([dao.id]);
  // An signed in after the administrator.
  expect(await ids('unit=none&sort=lastSignInAt&order=desc')).toEqual([
    an.id,
    admin.user.id,
  ]);
  expect((await ids('sort=primaryUnit'))[0]).toBe(dao.id);
  expect((await ids('sort=primaryUnit&order=desc'))[0]).toBe(dao.id);
  expect((await ids('sort=lastSignInAt'))[2]).toBe(dao.id);
  for (const sort of ['username', 'createdAt'])
    expect((await ids(`sort=${sort}`)).length).toBe(3);
  expect(await ids(`q=${an.username}&sort=createdAt&order=desc`)).toEqual([
    an.id,
  ]);

  const summary = await json<{ data: Record<string, number> }>(
    await admin.fetch('/erp/users/summary'),
  );
  expect(summary.data).toMatchObject({
    total: 3,
    enabled: 3,
    disabled: 0,
    withoutUnit: 2,
    neverSignedIn: 1,
    createdThisWeek: 3,
  });
  const sessions = await json<{
    data: { id: string; userAgent: string | null }[];
  }>(await admin.fetch(`/erp/users/${an.id}/sessions`));
  expect(sessions.data.length).toBe(1);
  expect(JSON.stringify(sessions.data)).not.toContain('token');
  const units = await json<{ data: { units: { jobTitle: string | null }[] } }>(
    await admin.fetch(`/org/users/${dao.id}`),
  );
  expect(units.data.units[0]?.jobTitle).toBe('Kế toán viên');
});

test('a held role is deleted with its assignments in one go, roles compare in twos to fours, and role history names people', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const an = await person(admin, 'An');
  const dung = await person(admin, 'Dũng');
  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles',
        send({ key: 'sales', title: 'Bán hàng' }),
      )
    ).status,
  ).toBe(201);
  expect(
    (await admin.fetch('/org/units', send({ id: 'kd', title: 'Kinh doanh' })))
      .status,
  ).toBe(201);
  const added = await admin.fetch(
    '/erp/permissions/roles/sales/users',
    send({ add: [an.id, dung.id] }),
  );
  expect(added.status).toBe(200);
  expect(
    (
      await json<{ data: { users: { id: string; name: string }[] } }>(added)
    ).data.users.map((u) => u.name),
  ).toEqual(['An', 'Dũng']);
  const assignments = await json<{
    data: { users: unknown[]; units: unknown[] };
  }>(
    await admin.fetch('/erp/permissions/roles/sales/assignments', {
      method: 'PUT',
      ...send(
        {
          users: [an.id, dung.id],
          units: ['kd'],
          heads: false,
          deputies: false,
        },
        'PUT',
      ),
    }),
  );
  expect(assignments.data.units.length).toBe(1);
  expect(
    (
      await json<{ data: { users: { id: string }[] } }>(
        await admin.fetch(
          '/erp/permissions/roles/sales/users',
          send({ remove: [dung.id] }),
        ),
      )
    ).data.users.map((u) => u.id),
  ).toEqual([an.id]);

  // The role's history lists the direct assignments, which stay on the people, and names them.
  const log = await json<{
    data: { action: string; objectLabel: string | null; objectType: string }[];
  }>(await admin.fetch('/erp/permissions/log?role=sales'));
  const people = log.data.filter((row) => row.objectType === 'user');
  expect(
    people.map((row) => `${row.action}:${row.objectLabel}`).sort(),
  ).toEqual([
    'permission.assign:An',
    'permission.assign:Dũng',
    'permission.unassign:Dũng',
  ]);

  const compareOne = await admin.fetch('/erp/permissions/compare?keys=sales');
  expect(compareOne.status).toBe(400);
  const compared = await json<{ data: { key: string }[] }>(
    await admin.fetch('/erp/permissions/compare?keys=sales,member'),
  );
  expect(compared.data.map((role) => role.key).sort()).toEqual([
    'member',
    'sales',
  ]);

  const held = await admin.fetch(
    '/erp/permissions/roles/sales',
    send(undefined, 'DELETE'),
  );
  expect(await reasonOf(held)).toBe('ROLE_IN_USE');
  const gone = await admin.fetch(
    '/erp/permissions/roles/sales?removeAssignments=true',
    send(undefined, 'DELETE'),
  );
  expect(gone.status).toBe(204);
  expect((await admin.fetch('/erp/permissions/roles/sales')).status).toBe(404);
  const authz = app.container.resolve(authorizationToken);
  expect(
    (await authz.permissionSets.listAssignments()).filter(
      (row) => row.permissionSet === 'sales',
    ),
  ).toEqual([]);
  const rows = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom(AUDIT_TABLE)
    .select(['action', 'objectType', 'objectLabel'])
    .where('action', 'in', ['permission.unassign', 'permission.roleDelete'])
    .execute<{ action: string; objectType: string; objectLabel: string }>();
  expect(
    rows
      .map((row) => `${row.action}:${row.objectType}:${row.objectLabel}`)
      .sort(),
  ).toEqual([
    'permission.roleDelete:role:Bán hàng',
    'permission.unassign:role:Bán hàng',
    'permission.unassign:user:An',
    'permission.unassign:user:Dũng',
  ]);

  // The matrix's "Người dùng" section: offered by the catalog, saved and read back like any administration item.
  const catalog = await json<{
    data: {
      userAccounts: {
        resource: { type: string; id: string };
        actions: { name: string }[];
      };
    };
  }>(await admin.fetch('/erp/permissions/catalog'));
  expect(catalog.data.userAccounts.resource).toEqual({ type: 'user', id: '*' });
  expect(
    catalog.data.userAccounts.actions.map((action) => action.name),
  ).toEqual(
    expect.arrayContaining([
      'read',
      'create',
      'update',
      'disable',
      'reset-password',
    ]),
  );
  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles',
        send({ key: 'hr', title: 'Nhân sự' }),
      )
    ).status,
  ).toBe(201);
  const role = await json<{ data: { revision: string } }>(
    await admin.fetch('/erp/permissions/roles/hr'),
  );
  const saved = await admin.fetch(
    '/erp/permissions/roles/hr',
    send(
      {
        expectedRevision: role.data.revision,
        matrix: {
          documents: {},
          admin: [
            {
              resource: { type: 'user', id: '*' },
              actions: ['read', 'create', 'disable', 'reset-password'],
            },
          ],
        },
      },
      'PUT',
    ),
  );
  expect(saved.status).toBe(200);
  expect(
    (await json<{ data: { matrix: { admin: unknown[] } } }>(saved)).data.matrix
      .admin,
  ).toEqual([
    {
      resource: { type: 'user', id: '*' },
      actions: ['read', 'create', 'disable', 'reset-password'],
    },
  ]);
});
