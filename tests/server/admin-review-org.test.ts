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
import { AUDIT_TABLE } from '../../server/audit/service.js';

/**
 * The organisation side of the fixes after the UX review of the administration pages (build-decisions.md, "Sửa sau rà
 * soát UX trang quản trị (2026-11-21): phần server"): the shared code rule and suggestion, head ≠ deputy, creating
 * under a parent and moving, a person's units and titles, the primary unit replaced, accent-insensitive pickers, and
 * the deletion policy (a unit never used is deleted, a used one only turned off).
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

test('every new organisation route needs a session, then the Organization permission', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const outsider = await person(admin, 'Người ngoài');
  const as = await signIn(testApp, {
    username: outsider.username,
    password: PASSWORD,
  });
  expect(
    (await admin.fetch('/org/units', send({ id: 'a1', title: 'A1' }))).status,
  ).toBe(201);
  const routes: [string, string, unknown][] = [
    ['/org/units/a1/move', 'POST', { targetId: null, position: 'into' }],
    ['/org/units/deletionCheck', 'POST', { unitIds: ['a1'] }],
    ['/org/units/delete', 'POST', { unitIds: ['a1'] }],
    ['/org/units/a1', 'DELETE', undefined],
    ['/org/units/a1/members/remove', 'POST', { userIds: [outsider.id] }],
    [`/org/units/a1/members/${outsider.id}`, 'PATCH', { title: 'X' }],
    [`/org/users/${outsider.id}/units`, 'PUT', { units: [] }],
    ['/org/unitOptions', 'GET', undefined],
    [`/org/primaryUnits?userIds=${outsider.id}`, 'GET', undefined],
    ['/org/userOptions?purpose=deputy&unitId=a1', 'GET', undefined],
    ['/erp/codes/suggest?kind=unit&name=A', 'GET', undefined],
    ['/erp/codes/check?kind=role&code=a', 'GET', undefined],
  ];
  for (const [path, method, body] of routes) {
    const anonymous = await testApp.request(
      path,
      method === 'GET' ? {} : send(body, method),
    );
    expect({ path, status: anonymous.status }).toEqual({ path, status: 401 });
    const denied = await as.fetch(
      path,
      method === 'GET' ? {} : send(body, method),
    );
    expect({ path, status: denied.status }).toEqual({ path, status: 403 });
  }
  // Reading a unit picker needs only the read permission.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'orgReader',
    grants: [
      {
        resource: { type: 'settings', id: 'org.units' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'orgReader',
    subject: { type: 'user', id: outsider.id },
  });
  expect((await as.fetch('/org/unitOptions')).status).toBe(200);
  expect(
    (await as.fetch('/org/units/deletionCheck', send({ unitIds: ['a1'] })))
      .status,
  ).toBe(403);
});

test('codes follow one rule, never silently rewritten, and are suggested from a name without accents', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const bad = await admin.fetch(
    '/org/units',
    send({ id: 'Phòng KT', title: 'Phòng KT' }),
  );
  expect(bad.status).toBe(400);
  const body = await json<{
    error: {
      reason: string;
      fieldViolations: { field: string; reason: string; description: string }[];
      metadata: { problem: string; characters: string[] };
    };
  }>(bad);
  expect(body.error.reason).toBe('INVALID_UNIT_CODE');
  expect(body.error.fieldViolations[0]).toMatchObject({
    field: 'id',
    reason: 'BAD_CHARACTERS',
  });
  expect(body.error.metadata.characters).toEqual(['ò', ' ']);
  expect(
    (await admin.fetch('/org/units', send({ id: '-kt', title: 'X' }))).status,
  ).toBe(400);
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: 'KT.TH', title: 'Kế toán tổng hợp' }),
      )
    ).status,
  ).toBe(201);
  // Unique ignoring case.
  const clash = await admin.fetch(
    '/org/units',
    send({ id: 'kt.th', title: 'Again' }),
  );
  expect(await reasonOf(clash)).toBe('UNIT_EXISTS');

  const suggest = async (kind: string, name: string) =>
    (
      await json<{ data: { code: string } }>(
        await admin.fetch(
          `/erp/codes/suggest?kind=${kind}&name=${encodeURIComponent(name)}`,
        ),
      )
    ).data.code;
  expect(await suggest('unit', 'Phòng Đào tạo (HN)')).toBe('phong-dao-tao-hn');
  expect(await suggest('unit', 'Kế toán tổng hợp')).toBe('ke-toan-tong-hop');
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: 'ke-toan-tong-hop', title: 'X' }),
      )
    ).status,
  ).toBe(201);
  expect(await suggest('unit', 'Kế toán tổng hợp')).toBe('ke-toan-tong-hop-2');
  expect(await suggest('unit', '!!!')).toBe('');
  const check = await json<{
    data: {
      valid: boolean;
      problem: string | null;
      characters: string[];
      taken: boolean;
    };
  }>(await admin.fetch('/erp/codes/check?kind=unit&code=kt.th'));
  expect(check.data).toMatchObject({
    valid: false,
    problem: null,
    taken: true,
  });
  const accents = await json<{
    data: { problem: string; characters: string[] };
  }>(
    await admin.fetch(
      `/erp/codes/check?kind=role&code=${encodeURIComponent('kế-toán')}`,
    ),
  );
  expect(accents.data).toMatchObject({
    problem: 'BAD_CHARACTERS',
    characters: ['ế', 'á'],
  });

  // Role keys: the same rule and the same answer.
  const role = await admin.fetch(
    '/erp/permissions/roles',
    send({ key: 'kế toán', title: 'Kế toán' }),
  );
  expect(role.status).toBe(400);
  expect(await reasonOf(role)).toBe('INVALID_ROLE_KEY');
  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles',
        send({ key: 'KeToan', title: 'Kế toán' }),
      )
    ).status,
  ).toBe(201);
  const roleClash = await admin.fetch(
    '/erp/permissions/roles',
    send({ key: 'ketoan', title: 'Kế toán 2' }),
  );
  expect(roleClash.status).toBe(409);
  expect(await reasonOf(roleClash)).toBe('ROLE_EXISTS');
});

test('a head is never a deputy of the same unit, and the deputy picker leaves the head out', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const an = await person(admin, 'Trần Văn An');
  const binh = await person(admin, 'Đỗ Thị Bình');
  const both = await admin.fetch(
    '/org/units',
    send({ id: 'p1', title: 'Phòng 1', headId: an.id, deputyIds: [an.id] }),
  );
  expect(both.status).toBe(400);
  expect(await reasonOf(both)).toBe('HEAD_IS_DEPUTY');
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: 'p1', title: 'Phòng 1', headId: an.id }),
      )
    ).status,
  ).toBe(201);
  const patch = await admin.fetch(
    '/org/units/p1',
    send({ deputyIds: [an.id, binh.id] }, 'PATCH'),
  );
  expect(patch.status).toBe(400);
  const violation = await json<{
    error: { fieldViolations: { field: string }[] };
  }>(patch);
  expect(violation.error.fieldViolations[0]?.field).toBe('deputyIds');
  // Changing the title alone never trips the rule.
  expect(
    (await admin.fetch('/org/units/p1', send({ title: 'Phòng Một' }, 'PATCH')))
      .status,
  ).toBe(204);

  const options = async (query: string) =>
    (
      await json<{ data: { id: string; name: string }[] }>(
        await admin.fetch(`/org/userOptions?${query}`),
      )
    ).data.map((row) => row.id);
  expect(await options('unitId=p1&purpose=deputy&search=tran')).not.toContain(
    an.id,
  );
  expect(await options('search=TRAN%20VAN')).toContain(an.id);
  // "d" finds "Đ", and accents and case never matter.
  expect(await options('search=do%20thi%20binh')).toContain(binh.id);
  expect(await options(`search=binh&exclude=${binh.id}`)).not.toContain(
    binh.id,
  );
  expect(
    (
      await admin.fetch(
        '/org/units/p1',
        send({ deputyIds: [binh.id] }, 'PATCH'),
      )
    ).status,
  ).toBe(204);
  expect(await options('unitId=p1&purpose=head&search=binh')).not.toContain(
    binh.id,
  );
});

test('units are created under a parent, moved into, before and after others, and found without accents', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  for (const unit of [
    { id: 'ct', title: 'Công ty' },
    { id: 'kd', title: 'Phòng Kinh doanh', parentId: 'ct' },
    { id: 'kt', title: 'Phòng Kế toán', parentId: 'ct' },
    { id: 'dt', title: 'Ban Đào tạo', parentId: 'ct' },
    { id: 'kt1', title: 'Tổ Thuế', parentId: 'kt' },
  ])
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
  const tree = async () =>
    (
      await json<{
        data: { id: string; parentId: string | null; sortOrder: number }[];
      }>(await admin.fetch('/org/units'))
    ).data;
  const childrenOf = async (parent: string) =>
    (await tree())
      .filter((unit) => unit.parentId === parent)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((unit) => unit.id);
  const move = (id: string, targetId: string | null, position: string) =>
    admin.fetch(`/org/units/${id}/move`, send({ targetId, position }));

  // Equal sort orders show by name: Ban Đào tạo, Phòng Kế toán, Phòng Kinh doanh.
  expect((await move('dt', 'kd', 'before')).status).toBe(204);
  expect(await childrenOf('ct')).toEqual(['kt', 'dt', 'kd']);
  expect((await move('dt', 'kd', 'after')).status).toBe(204);
  expect(await childrenOf('ct')).toEqual(['kt', 'kd', 'dt']);
  expect((await move('kd', 'kt', 'before')).status).toBe(204);
  expect(await childrenOf('ct')).toEqual(['kd', 'kt', 'dt']);
  expect((await move('dt', 'kt', 'into')).status).toBe(204);
  expect(await childrenOf('kt')).toEqual(['kt1', 'dt']);
  const cycle = await move('kt', 'kt1', 'into');
  expect(cycle.status).toBe(400);
  expect(await reasonOf(cycle)).toBe('PARENT_CYCLE');
  expect(await reasonOf(await move('kt', 'kt', 'before'))).toBe(
    'MOVE_TARGET_INVALID',
  );
  expect((await move('dt', null, 'into')).status).toBe(204);
  expect((await tree()).find((unit) => unit.id === 'dt')?.parentId).toBeNull();

  const unitOptions = async (query: string) =>
    (
      await json<{ data: { id: string; path: string }[] }>(
        await admin.fetch(`/org/unitOptions?${query}`),
      )
    ).data;
  // The path counts too: Tổ Thuế sits under Phòng Kế toán.
  expect(
    (await unitOptions('search=phong%20ke%20toan')).map((u) => u.id),
  ).toEqual(['kt', 'kt1']);
  expect((await unitOptions('search=dao%20tao')).map((u) => u.id)).toEqual([
    'dt',
  ]);
  // The path counts: "cong ty thue" finds Tổ Thuế under Công ty.
  expect(await unitOptions('search=cong%20ty%20thue')).toEqual([
    expect.objectContaining({
      id: 'kt1',
      path: 'Công ty / Phòng Kế toán / Tổ Thuế',
    }),
  ]);
  expect(
    (await unitOptions('excludeSubtreeOf=kt')).map((u) => u.id).sort(),
  ).toEqual(['ct', 'dt', 'kd']);
  expect(
    (await admin.fetch('/org/units/kd/active', send({ active: false }, 'PUT')))
      .status,
  ).toBe(204);
  expect((await unitOptions('search=kinh')).length).toBe(0);
  expect((await unitOptions('search=kinh&includeArchived=true')).length).toBe(
    1,
  );
});

test("a person's units, titles and primary unit are set from one place, and the replaced primary is named", async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const binh = await person(admin, 'Bình');
  const chi = await person(admin, 'Chi');
  for (const unit of [
    { id: 'kd', title: 'Kinh doanh' },
    { id: 'kt', title: 'Kỹ thuật' },
  ])
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
  const first = await admin.fetch(
    '/org/units/kd/members',
    send({ userIds: [binh.id, chi.id], title: 'Nhân viên' }),
  );
  expect(first.status).toBe(200);
  expect(
    (await json<{ data: { replacedPrimary: unknown[] } }>(first)).data,
  ).toEqual({
    replacedPrimary: [],
  });
  const second = await admin.fetch(
    '/org/units/kt/members',
    send({ userIds: [binh.id], primary: true }),
  );
  expect(
    (await json<{ data: { replacedPrimary: unknown[] } }>(second)).data
      .replacedPrimary,
  ).toEqual([{ userId: binh.id, unitId: 'kd', title: 'Kinh doanh' }]);
  const primaries = await json<{
    data: { userId: string; unitId: string | null }[];
  }>(await admin.fetch(`/org/primaryUnits?userIds=${binh.id},${chi.id}`));
  expect(primaries.data).toEqual([
    { userId: binh.id, unitId: 'kt', title: 'Kỹ thuật' },
    { userId: chi.id, unitId: 'kd', title: 'Kinh doanh' },
  ]);
  const back = await admin.fetch(
    `/org/units/kd/members/${binh.id}/primary`,
    send(undefined, 'PUT'),
  );
  expect(
    (await json<{ data: { replacedPrimary: unknown[] } }>(back)).data
      .replacedPrimary,
  ).toEqual([{ userId: binh.id, unitId: 'kt', title: 'Kỹ thuật' }]);

  const members = async (unit: string) =>
    (
      await json<{
        data: { id: string; title: string | null; isPrimary: boolean }[];
      }>(await admin.fetch(`/org/units/${unit}/members`))
    ).data;
  expect((await members('kd')).map((row) => row.title)).toEqual([
    'Nhân viên',
    'Nhân viên',
  ]);
  expect(
    (
      await admin.fetch(
        `/org/units/kd/members/${chi.id}`,
        send({ title: 'Trưởng nhóm' }, 'PATCH'),
      )
    ).status,
  ).toBe(204);
  expect((await members('kd')).find((row) => row.id === chi.id)?.title).toBe(
    'Trưởng nhóm',
  );

  const replace = await admin.fetch(
    `/org/users/${chi.id}/units`,
    send(
      {
        units: [
          { unitId: 'kt', primary: true, title: 'Kỹ sư' },
          { unitId: 'kd', title: null },
        ],
      },
      'PUT',
    ),
  );
  expect(replace.status).toBe(200);
  expect(
    (await json<{ data: { replacedPrimary: unknown[] } }>(replace)).data
      .replacedPrimary,
  ).toEqual([{ userId: chi.id, unitId: 'kd', title: 'Kinh doanh' }]);
  expect(await members('kt')).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: chi.id, title: 'Kỹ sư', isPrimary: true }),
    ]),
  );
  const two = await admin.fetch(
    `/org/users/${chi.id}/units`,
    send(
      {
        units: [
          { unitId: 'kt', primary: true },
          { unitId: 'kd', primary: true },
        ],
      },
      'PUT',
    ),
  );
  expect(await reasonOf(two)).toBe('PRIMARY_NOT_UNIQUE');

  // Bulk removal.
  expect(
    (
      await admin.fetch(
        '/org/units/kd/members/remove',
        send({ userIds: [binh.id, chi.id] }),
      )
    ).status,
  ).toBe(204);
  expect(await members('kd')).toEqual([]);
  expect(
    (
      await admin.fetch(
        `/org/users/${chi.id}/units`,
        send({ units: [] }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect(await members('kt')).toEqual([
    expect.objectContaining({ id: binh.id, isPrimary: true }),
  ]);
});

test('a unit never used is deleted for real; a used one is refused with its reasons, also in a mixed batch', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(admin, 'Lan');
  for (const unit of [
    { id: 'empty', title: 'Đơn vị trống' },
    { id: 'parent', title: 'Đơn vị cha' },
    { id: 'child', title: 'Đơn vị con', parentId: 'parent' },
    { id: 'people', title: 'Có người' },
    { id: 'past', title: 'Từng có người' },
    { id: 'role', title: 'Có vai trò' },
  ])
    expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
  await admin.fetch('/org/units/people/members', send({ userIds: [lan.id] }));
  await admin.fetch('/org/units/past/members', send({ userIds: [lan.id] }));
  await admin.fetch(
    `/org/units/past/members/${lan.id}`,
    send(undefined, 'DELETE'),
  );
  const sets = app.container.resolve(authorizationToken).permissionSets;
  await sets.create({ key: 'unitRole', grants: [] as never });
  await sets.assign({
    permissionSet: 'unitRole',
    subject: { type: 'org.unit', id: 'role' },
  });

  const check = await json<{
    data: {
      id: string;
      deletable: boolean;
      reasons: string[];
      archivable: boolean;
    }[];
  }>(
    await admin.fetch(
      '/org/units/deletionCheck',
      send({ unitIds: ['empty', 'parent', 'people', 'past', 'role', 'nope'] }),
    ),
  );
  const byId = Object.fromEntries(check.data.map((row) => [row.id, row]));
  expect(byId.empty).toMatchObject({ deletable: true, reasons: [] });
  expect(byId.parent).toMatchObject({
    deletable: false,
    reasons: ['HAS_CHILDREN'],
    archivable: true,
  });
  expect(byId.people?.reasons).toContain('HAS_PEOPLE');
  expect(byId.past?.reasons).toEqual(['HAD_PEOPLE']);
  expect(byId.role?.reasons).toEqual(['HAS_ROLE_ASSIGNMENTS']);
  expect(byId.nope?.reasons).toEqual(['UNIT_NOT_FOUND']);
  // A parent deleted together with its unused child is not "used" by it.
  expect(
    (
      await json<{ data: { id: string; deletable: boolean }[] }>(
        await admin.fetch(
          '/org/units/deletionCheck',
          send({ unitIds: ['parent', 'child'] }),
        ),
      )
    ).data.every((row) => row.deletable),
  ).toBe(true);

  const single = await admin.fetch(
    '/org/units/people',
    send(undefined, 'DELETE'),
  );
  expect(single.status).toBe(400);
  const refused = await json<{
    error: { reason: string; metadata: { reasons: string[] } };
  }>(single);
  expect(refused.error).toMatchObject({
    reason: 'UNIT_IN_USE',
    metadata: { reasons: ['HAS_PEOPLE', 'HAD_PEOPLE'] },
  });
  expect(
    (await admin.fetch('/org/units/empty', send(undefined, 'DELETE'))).status,
  ).toBe(204);
  expect(
    (await admin.fetch('/org/units/empty', send(undefined, 'DELETE'))).status,
  ).toBe(404);

  const batch = await json<{
    data: { id: string; deleted: boolean; reasons: string[] }[];
  }>(
    await admin.fetch(
      '/org/units/delete',
      send({ unitIds: ['parent', 'child', 'past', 'role'] }),
    ),
  );
  expect(
    Object.fromEntries(batch.data.map((row) => [row.id, row.deleted])),
  ).toEqual({ parent: true, child: true, past: false, role: false });
  const left = (
    await json<{ data: { id: string }[] }>(await admin.fetch('/org/units'))
  ).data.map((unit) => unit.id);
  expect(left.sort()).toEqual(['past', 'people', 'role']);

  // Each deletion is on the trail, naming the unit.
  const rows = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom(AUDIT_TABLE)
    .select(['objectId', 'objectLabel'])
    .where('action', '=', 'org.unitDelete')
    .execute<{ objectId: string; objectLabel: string }>();
  expect(
    rows.map((row) => `${row.objectId}:${row.objectLabel}`).sort(),
  ).toEqual(['child:Đơn vị con', 'empty:Đơn vị trống', 'parent:Đơn vị cha']);
  // The member trail names the person.
  const memberRows = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom(AUDIT_TABLE)
    .select(['objectLabel'])
    .where('action', '=', 'permission.orgChange')
    .where('objectId', '=', lan.id)
    .execute<{ objectLabel: string }>();
  expect(memberRows.length).toBeGreaterThan(0);
  expect(memberRows.every((row) => row.objectLabel === 'Lan')).toBe(true);
});
