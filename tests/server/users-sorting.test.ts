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
 * Every column of the user lists sorts in the database (owner's request, 2026-11-21): `GET /api/erp/users` for
 * System settings → Users, and `sort` on `GET /api/erp/permissions/users`. The Users plugin itself sorts by name only.
 *
 * These queries read the plugins' tables (`user`, `authorizationPermissionSetAssignments`) and the organisation tables
 * directly; when a plugin upgrade renames one of their columns, this file fails.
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
const PASSWORD = 'Member-test-123!';
const tag = randomUUID().replaceAll('-', '').slice(0, 6);

interface Page {
  data: { id: string; name: string; roleScopes?: unknown }[];
  meta: { total: number; page: number; pageSize: number };
}
interface TabPage {
  data: { items: { name: string }[]; total: number };
}

test('sorts both user lists by every column in the database, paging across groups', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  // Names and email letters in different orders, so one sort is never another.
  const people = [
    { key: 'an', name: `An ${tag}`, mail: 'c' },
    { key: 'binh', name: `Bình ${tag}`, mail: 'b' },
    { key: 'dat', name: `Đạt ${tag}`, mail: 'a' },
    { key: 'chi', name: `Chi ${tag}`, mail: 'd' },
  ];
  const ids: Record<string, string> = {};
  for (const person of people) {
    const response = await admin.fetch(
      '/users',
      send({
        name: person.name,
        username: `${person.mail}${tag}`,
        email: `${person.mail}-${tag}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(response.status).toBe(201);
    ids[person.key] = (
      (await response.json()) as { data: { id: string } }
    ).data.id;
  }
  // An heads Phòng B, Bình is deputy of Phòng A, Đạt and Chi are staff with a primary unit each.
  for (const unit of [
    { id: `ua${tag}`, title: `Phòng A ${tag}`, deputyIds: [ids.binh] },
    { id: `ub${tag}`, title: `Phòng B ${tag}`, headId: ids.an },
  ])
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
  for (const [unit, member] of [
    [`ua${tag}`, ids.dat],
    [`ub${tag}`, ids.chi],
  ] as const)
    expect(
      (
        await admin.fetch(
          `/org/units/${unit}/members`,
          send({ userIds: [member] }),
        )
      ).status,
    ).toBe(200);
  // Disabled after the units: a disabled account cannot be made head.
  expect(
    (await admin.fetch(`/users/${ids.an}/disable`, send(undefined))).status,
  ).toBe(200);
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: `aaa${tag}`,
    title: `Aaa ${tag}`,
    grants: [],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: `aaa${tag}`,
    subject: { type: 'user', id: ids.chi! },
  });

  const list = async (query: string) => {
    const response = await admin.fetch(`/erp/users?q=${tag}&${query}`);
    expect(response.status).toBe(200);
    return (await response.json()) as Page;
  };
  const names = (page: Page) =>
    page.data.map((user) => user.name.replace(` ${tag}`, ''));

  expect(names(await list('sort=email&order=asc'))).toEqual([
    'Đạt',
    'Bình',
    'An',
    'Chi',
  ]);
  expect(names(await list('sort=email&order=desc'))).toEqual([
    'Chi',
    'An',
    'Bình',
    'Đạt',
  ]);
  // Enabled first, ties by name; descending puts the disabled An first.
  expect(names(await list('sort=status&order=asc'))).toEqual([
    'Bình',
    'Chi',
    'Đạt',
    'An',
  ]);
  expect(names(await list('sort=status&order=desc'))).toEqual([
    'An',
    'Bình',
    'Chi',
    'Đạt',
  ]);
  // A page that spans the enabled and disabled groups, with the total of the whole filtered list.
  const spanning = await list('sort=status&order=asc&page=2&pageSize=2');
  expect(names(spanning)).toEqual(['Đạt', 'An']);
  expect(spanning.meta).toEqual({ total: 4, page: 2, pageSize: 2 });
  // Chi holds the role named first ("Aaa …"), so Chi leads the roles column.
  const byRole = await list('sort=roles&order=asc');
  expect(names(byRole)[0]).toBe('Chi');
  expect(byRole.meta.total).toBe(4);
  // Records keep the plugin's shape, roles included.
  expect(byRole.data[0]).toHaveProperty('roleScopes');
  // Filters still apply: only enabled people.
  expect(names(await list('sort=email&status=enabled'))).toEqual([
    'Đạt',
    'Bình',
    'Chi',
  ]);
  // By name the plugin pages as before.
  expect(names(await list('sort=name&order=desc'))).toEqual([
    'Đạt',
    'Chi',
    'Bình',
    'An',
  ]);
  // A role filter must name its scope, as on the plugin's own route.
  for (const sort of ['name', 'email'])
    expect((await admin.fetch(`/erp/users?role=x&sort=${sort}`)).status).toBe(
      400,
    );
  // createdAt became a sort with the UX review (admin-review-users.test.ts); an unknown column is still refused.
  expect((await admin.fetch(`/erp/users?sort=password`)).status).toBe(400);

  // The route owns its security: signed out is 401, a person without "read users" is 403.
  expect((await testApp.request('/erp/users')).status).toBe(401);
  const plain = await signIn(testApp, {
    username: `b${tag}`,
    password: PASSWORD,
  });
  expect((await plain.fetch('/erp/users')).status).toBe(403);

  // The Người dùng tab of Phân quyền.
  const tab = async (query: string) => {
    const response = await admin.fetch(
      `/erp/permissions/users?search=${tag}&${query}`,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as TabPage;
    expect(body.data.total).toBe(4);
    return body.data.items.map((user) => user.name.replace(` ${tag}`, ''));
  };
  // Phòng A before Phòng B; people without a primary unit last in both directions.
  expect(await tab('sort=primaryUnit&order=asc')).toEqual([
    'Đạt',
    'Chi',
    'An',
    'Bình',
  ]);
  expect(await tab('sort=primaryUnit&order=desc')).toEqual([
    'Chi',
    'Đạt',
    'An',
    'Bình',
  ]);
  // By rank: Trưởng, Phó, Nhân viên.
  expect(await tab('sort=position&order=asc')).toEqual([
    'An',
    'Bình',
    'Chi',
    'Đạt',
  ]);
  expect(await tab('sort=position&order=desc')).toEqual([
    'Chi',
    'Đạt',
    'Bình',
    'An',
  ]);
  expect(await tab('sort=email&order=asc')).toEqual([
    'Đạt',
    'Bình',
    'An',
    'Chi',
  ]);
  expect((await tab('sort=roles&order=asc'))[0]).toBe('Chi');
  expect(await tab('sort=name&order=asc')).toEqual([
    'An',
    'Bình',
    'Chi',
    'Đạt',
  ]);
});
