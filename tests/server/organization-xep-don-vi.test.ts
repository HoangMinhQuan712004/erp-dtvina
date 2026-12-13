// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { organizationServiceToken } from '../../server/organization/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  addMembers,
  holder,
  json,
  ORG_READ,
  person,
  reasonOf,
  send,
  tag,
  units,
} from './org-fixture.js';

/**
 * "Xếp vào đơn vị" (storage/ui-workflow/vong-3/cai-dat-5-man-v2, 02-xep-don-vi): the move route also takes the seat in
 * the new unit, the job title there and the primary flag, and its Hoàn tác gives all three back; and the list "Người
 * chưa có đơn vị" (`GET /org/people?noUnit=true`) carries each person's roles by name and when the account was made.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface UserUnits {
  primaryUnitId: string | null;
  units: { id: string; isPrimary: boolean; jobTitle: string | null }[];
  headOf: { id: string }[];
  deputyOf: { id: string }[];
  dispatcherOf: { id: string }[];
}

test('a move takes the seat, the title and the primary unit, and Hoàn tác gives all three back', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [an, binh, chi, oldHead] = [
    await person(admin, `An ${t}`),
    await person(admin, `Bình ${t}`),
    await person(admin, `Chí ${t}`),
    await person(admin, `Trưởng cũ ${t}`),
  ];
  const [other, from, to] = ['o', 'f', 't'].map((code) => `x${t}-${code}`);
  await units(admin, [
    { id: other, title: `Khối ${t}` },
    { id: from, title: `Phòng nguồn ${t}` },
    { id: to, title: `Phòng đích ${t}`, headId: oldHead.id },
  ]);
  // An: primary in Khối, a second post here with a title. Bình and Chí: only here.
  await addMembers(admin, other, [an.id]);
  await addMembers(admin, from, [an.id], { title: 'Kế toán' });
  await addMembers(admin, from, [binh.id, chi.id]);

  const path = `/org/units/${from}/members/transfer`;
  const undoPath = `${path}/undo`;
  const head = {
    userIds: [an.id],
    targetId: to,
    position: 'head',
    title: 'Trưởng phòng',
    primary: true,
  };
  expect((await testApp.request(path, send(head))).status).toBe(401);
  expect((await testApp.request(undoPath, send(head))).status).toBe(401);
  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  expect((await reader.fetch(path, send(head))).status).toBe(403);
  // One head only; a position outside the four; the title is bounded.
  const two = await admin.fetch(
    path,
    send({ ...head, userIds: [an.id, binh.id] }),
  );
  expect(two.status).toBe(400);
  expect(await reasonOf(two)).toBe('TRANSFER_SEAT_INVALID');
  expect(
    (await admin.fetch(path, send({ ...head, position: 'boss' }))).status,
  ).toBe(400);
  expect(
    (await admin.fetch(path, send({ ...head, title: 'x'.repeat(101) }))).status,
  ).toBe(400);
  expect(
    (await admin.fetch(path, send({ ...head, primary: 'yes' }))).status,
  ).toBe(400);

  const unitsOf = async (id: string) =>
    (await json<{ data: UserUnits }>(await admin.fetch(`/org/users/${id}`)))
      .data;
  const before = {
    an: await unitsOf(an.id),
    oldHead: await unitsOf(oldHead.id),
  };
  expect(before.oldHead.headOf.map((unit) => unit.id)).toEqual([to]);

  const moved = await admin.fetch(path, send(head));
  expect(moved.status).toBe(200);
  expect((await json<{ data: { moved: string[] } }>(moved)).data.moved).toEqual(
    [an.id],
  );
  // The new title, the target as primary (taken from Khối), the headship; the old head loses it.
  const after = await unitsOf(an.id);
  expect(after.primaryUnitId).toBe(to);
  expect(
    after.units
      .map(({ id, isPrimary, jobTitle }) => ({ id, isPrimary, jobTitle }))
      .sort((x, y) => x.id.localeCompare(y.id)),
  ).toEqual(
    [
      { id: other, isPrimary: false, jobTitle: null },
      { id: to, isPrimary: true, jobTitle: 'Trưởng phòng' },
    ].sort((x, y) => x.id.localeCompare(y.id)),
  );
  expect(after.headOf.map((unit) => unit.id)).toEqual([to]);
  expect((await unitsOf(oldHead.id)).headOf).toEqual([]);

  // Hoàn tác: the post here with its title, Khối primary again, no headship, the old head back.
  const undone = await admin.fetch(
    undoPath,
    send({ userIds: [an.id], targetId: to }),
  );
  expect(undone.status).toBe(200);
  expect(
    (await json<{ data: { restored: string[] } }>(undone)).data.restored,
  ).toEqual([an.id]);
  const restored = await unitsOf(an.id);
  expect(restored.primaryUnitId).toBe(other);
  expect(
    restored.units
      .map(({ id, isPrimary, jobTitle }) => ({ id, isPrimary, jobTitle }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  ).toEqual(
    [
      { id: other, isPrimary: true, jobTitle: null },
      { id: from, isPrimary: false, jobTitle: 'Kế toán' },
    ].sort((a, b) => a.id.localeCompare(b.id)),
  );
  expect(restored.headOf).toEqual([]);
  expect((await unitsOf(oldHead.id)).headOf.map((unit) => unit.id)).toEqual([
    to,
  ]);

  // A deputy and a dispatcher seat, each undone by itself.
  const deputy = { userIds: [binh.id], targetId: to, position: 'deputy' };
  expect((await admin.fetch(path, send(deputy))).status).toBe(200);
  expect((await unitsOf(binh.id)).deputyOf.map((unit) => unit.id)).toEqual([
    to,
  ]);
  expect(
    (await admin.fetch(undoPath, send({ userIds: [binh.id], targetId: to })))
      .status,
  ).toBe(200);
  const bare = await unitsOf(binh.id);
  expect(bare.deputyOf).toEqual([]);
  expect(bare.units.map((unit) => unit.id)).toEqual([from]);

  const dispatcher = {
    userIds: [chi.id],
    targetId: to,
    position: 'dispatcher',
    title: 'Điều phối viên',
  };
  expect((await admin.fetch(path, send(dispatcher))).status).toBe(200);
  const seated = await unitsOf(chi.id);
  expect(seated.dispatcherOf.map((unit) => unit.id)).toEqual([to]);
  expect(seated.units[0]).toMatchObject({ id: to, jobTitle: 'Điều phối viên' });
  // The seat changed since: the undo is refused whole, and nothing is put back.
  await app.container
    .resolve(organizationServiceToken)
    .setIntake(to, { mode: 'dispatch', dispatcherIds: [] });
  const stale = await admin.fetch(
    undoPath,
    send({ userIds: [chi.id], targetId: to }),
  );
  expect(stale.status).toBe(400);
  expect(await reasonOf(stale)).toBe('TRANSFER_UNDO_STALE');
  expect((await unitsOf(chi.id)).units.map((unit) => unit.id)).toEqual([to]);
});

test('"Người chưa có đơn vị" lists each person with the full names of their roles and when they were made, in one request', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [withRoles, bare] = [
    await person(admin, `Có vai trò ${t}`),
    await person(admin, `Chưa vai trò ${t}`),
  ];
  const authz = app.container.resolve(authorizationToken);
  const [one, two] = [`va${t}`, `vb${t}`];
  const full = `Nhân viên kinh doanh khu vực miền Trung ${t}`;
  await authz.permissionSets.create({
    key: one,
    title: full,
    grants: [],
  } as never);
  await authz.permissionSets.create({
    key: two,
    title: `Thủ kho ${t}`,
    grants: [],
  } as never);
  for (const key of [one, two])
    await authz.permissionSets.assign({
      permissionSet: key,
      subject: { type: 'user', id: withRoles.id },
    });

  const path = `/org/people?noUnit=true&q=${t}&limit=50`;
  expect((await testApp.request(path)).status).toBe(401);
  const nobody = await holder(app, testApp, admin, `Không ${t}`, []);
  expect((await nobody.fetch(path)).status).toBe(403);
  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  const answer = await reader.fetch(path);
  expect(answer.status).toBe(200);
  const rows = (
    await json<{
      data: {
        id: string;
        createdAt: string | null;
        roles: { key: string; title?: string }[];
      }[];
    }>(answer)
  ).data;
  const mine = rows.find((row) => row.id === withRoles.id);
  // Every new account also holds the platform's own `member` role; the two given here come with it, by name.
  expect(mine?.roles.map((role) => role.key)).toEqual(
    expect.arrayContaining([one, two]),
  );
  expect(mine?.roles.find((role) => role.key === two)?.title).toBe(
    `Thủ kho ${t}`,
  );
  expect(mine?.roles.find((role) => role.key === one)?.title).toBe(full);
  expect(
    rows.find((row) => row.id === bare.id)?.roles.map((role) => role.key),
  ).not.toEqual(expect.arrayContaining([one]));
  // The creation time of the account, read with the directory: today, as an instant.
  const made = Date.parse(mine?.createdAt ?? '');
  expect(Number.isNaN(made)).toBe(false);
  expect(Math.abs(Date.now() - made)).toBeLessThan(10 * 60 * 1000);

  // The list of everyone, not the "no unit" one, stays as it was: no roles, no time.
  const plain = (
    await json<{ data: { id: string; roles?: unknown }[] }>(
      await reader.fetch(`/org/people?q=${t}`),
    )
  ).data;
  expect(plain.every((row) => row.roles === undefined)).toBe(true);
});
