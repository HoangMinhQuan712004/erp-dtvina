// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';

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
 * `POST /api/org/units/:unitId/members/transfer` (organization-ui.md, "Phiên T-S" 3): one transaction, job titles
 * kept, the primary unit follows, one trail row per person, and a retry changes nothing.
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
}

test('moves members to another unit with their titles and primary unit, once, on the trail', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [an, binh, chi, outsider] = [
    await person(admin, `An ${t}`),
    await person(admin, `Bình ${t}`),
    await person(admin, `Chí ${t}`),
    await person(admin, `Ngoài ${t}`),
  ];
  const from = `t${t}-a`;
  const to = `t${t}-b`;
  const off = `t${t}-c`;
  await units(admin, [
    { id: from, title: `Phòng A ${t}` },
    { id: to, title: `Phòng B ${t}` },
    { id: off, title: `Phòng C ${t}` },
  ]);
  // An: primary here, titled. Bình: secondary here (primary in B already), titled here, untitled in B. Chí: only here.
  await addMembers(admin, from, [an.id], { title: 'Kế toán' });
  await addMembers(admin, to, [binh.id]);
  await addMembers(admin, from, [binh.id], { title: 'Thủ quỹ' });
  await addMembers(admin, from, [chi.id]);
  expect(
    (
      await admin.fetch(
        `/org/units/${off}/active`,
        send({ active: false }, 'PUT'),
      )
    ).status,
  ).toBe(204);

  const path = `/org/units/${from}/members/transfer`;
  const body = { userIds: [an.id, binh.id], targetId: to };
  expect((await testApp.request(path, send(body))).status).toBe(401);
  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  expect((await reader.fetch(path, send(body))).status).toBe(403);
  expect(
    (await admin.fetch(path, send({ userIds: [], targetId: to }))).status,
  ).toBe(400);
  expect((await admin.fetch(path, send({ userIds: [an.id] }))).status).toBe(
    400,
  );
  for (const targetId of [from, off, `nope${t}`]) {
    const refused = await admin.fetch(
      path,
      send({ userIds: [an.id], targetId }),
    );
    expect(refused.status).toBe(400);
    expect(await reasonOf(refused)).toBe('TRANSFER_TARGET_INVALID');
  }
  const stranger = await admin.fetch(
    path,
    send({ userIds: [an.id, outsider.id], targetId: to }),
  );
  expect(stranger.status).toBe(404);
  expect(await reasonOf(stranger)).toBe('MEMBER_NOT_FOUND');
  expect(
    (await admin.fetch(`/org/units/nope${t}/members/transfer`, send(body)))
      .status,
  ).toBe(404);

  const moved = await admin.fetch(path, send(body));
  expect(moved.status).toBe(200);
  const answer = (
    await json<{
      data: {
        moved: string[];
        replacedPrimary: { userId: string; unitId: string | null }[];
      };
    }>(moved)
  ).data;
  expect(answer.moved.sort()).toEqual([an.id, binh.id].sort());
  expect(answer.replacedPrimary).toEqual([
    { userId: an.id, unitId: from, title: `Phòng A ${t}` },
  ]);

  const unitsOf = async (id: string) =>
    (await json<{ data: UserUnits }>(await admin.fetch(`/org/users/${id}`)))
      .data;
  expect(await unitsOf(an.id)).toMatchObject({
    primaryUnitId: to,
    units: [{ id: to, isPrimary: true, jobTitle: 'Kế toán' }],
  });
  // Bình was already in B without a title: one membership, B's primary stays, the title comes along.
  expect(await unitsOf(binh.id)).toMatchObject({
    primaryUnitId: to,
    units: [{ id: to, isPrimary: true, jobTitle: 'Thủ quỹ' }],
  });
  // Chí stayed.
  expect((await unitsOf(chi.id)).units.map((unit) => unit.id)).toEqual([from]);

  // One trail row per person, linked to both units.
  const connection = app.container.resolve(databaseManagerToken).connection();
  const rows = await connection.query
    .selectFrom('auditEvents')
    .select(['id', 'objectId'])
    .where('action', '=', 'org.memberTransfer')
    .where('objectId', 'in', [an.id, binh.id])
    .execute<{ id: string; objectId: string }>();
  expect(rows.map((row) => row.objectId).sort()).toEqual(
    [an.id, binh.id].sort(),
  );
  const links = await connection.query
    .selectFrom('auditLinks')
    .select(['objectId'])
    .where(
      'eventId',
      'in',
      rows.map((row) => row.id),
    )
    .execute<{ objectId: string }>();
  expect(links.filter((row) => row.objectId === from)).toHaveLength(2);
  expect(links.filter((row) => row.objectId === to)).toHaveLength(2);

  // The same request again: nothing moves, nothing more on the trail.
  const again = await admin.fetch(path, send(body));
  expect(again.status).toBe(200);
  expect((await json<{ data: { moved: string[] } }>(again)).data.moved).toEqual(
    [],
  );
  const after = await connection.query
    .selectFrom('auditEvents')
    .select(['id'])
    .where('action', '=', 'org.memberTransfer')
    .where('objectId', 'in', [an.id, binh.id])
    .execute();
  expect(after).toHaveLength(2);
});

test('undoing a move puts back the units, their order, join dates, titles and primary unit', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [son, lan] = [
    await person(admin, `Sơn ${t}`),
    await person(admin, `Lan ${t}`),
  ];
  const [first, from, later, to] = ['p', 's', 'o', 't'].map(
    (code) => `u${t}-${code}`,
  );
  await units(admin, [
    { id: first, title: `Tổ dự án ${t}` },
    { id: from, title: `Phòng Kế toán ${t}` },
    { id: later, title: `Ban khác ${t}` },
    { id: to, title: `Phòng Tài chính ${t}` },
  ]);
  // Sơn: Tổ dự án (primary, first), then Kế toán (titled), then Ban khác. Lan: Kế toán (primary), already in Tài
  // chính without a title, so the move changes her title and primary unit there.
  await addMembers(admin, first, [son.id]);
  await addMembers(admin, from, [son.id], { title: 'Kế toán viên' });
  await addMembers(admin, later, [son.id]);
  await addMembers(admin, from, [lan.id], { title: 'Thủ quỹ' });
  await addMembers(admin, to, [lan.id]);

  const connection = app.container.resolve(databaseManagerToken).connection();
  const state = async () => ({
    son: (
      await json<{ data: unknown }>(await admin.fetch(`/org/users/${son.id}`))
    ).data,
    lan: (
      await json<{ data: unknown }>(await admin.fetch(`/org/users/${lan.id}`))
    ).data,
    rows: await connection.query
      .selectFrom('orgMemberships')
      .select(['unitId', 'userId', 'isPrimary', 'title', 'createdAt'])
      .where('userId', 'in', [son.id, lan.id])
      .orderBy('userId')
      .orderBy('unitId')
      .execute(),
  });
  const before = await state();
  expect(
    (before.son as { units: { id: string }[] }).units.map((unit) => unit.id),
  ).toEqual([first, from, later]);

  const body = { userIds: [son.id, lan.id], targetId: to };
  const undo = `/org/units/${from}/members/transfer/undo`;
  expect(
    (await admin.fetch(`/org/units/${from}/members/transfer`, send(body)))
      .status,
  ).toBe(200);
  expect(await state()).not.toEqual(before);

  // 401, 403, 400 on the undo too.
  expect((await testApp.request(undo, send(body))).status).toBe(401);
  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  expect((await reader.fetch(undo, send(body))).status).toBe(403);
  expect((await admin.fetch(undo, send({ userIds: [son.id] }))).status).toBe(
    400,
  );
  // Another move is not this one: refused, nothing changes.
  const wrong = await admin.fetch(
    `/org/units/${first}/members/transfer/undo`,
    send(body),
  );
  expect(wrong.status).toBe(400);
  expect(await reasonOf(wrong)).toBe('TRANSFER_UNDO_STALE');

  const undone = await admin.fetch(undo, send(body));
  expect(undone.status).toBe(200);
  expect(
    (await json<{ data: { restored: string[] } }>(undone)).data.restored.sort(),
  ).toEqual([son.id, lan.id].sort());
  expect(await state()).toEqual(before);
  // The same undo again changes nothing.
  const again = await admin.fetch(undo, send(body));
  expect(
    (await json<{ data: { restored: string[] } }>(again)).data.restored,
  ).toEqual([]);
  expect(await state()).toEqual(before);

  // A membership changed after the move: the undo is refused and leaves everything as it is.
  expect(
    (
      await admin.fetch(
        `/org/units/${from}/members/transfer`,
        send({ userIds: [son.id], targetId: to }),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await admin.fetch(
        `/org/units/${to}/members/${son.id}`,
        send({ title: 'Đổi sau' }, 'PATCH'),
      )
    ).status,
  ).toBe(204);
  const changed = await state();
  const stale = await admin.fetch(
    undo,
    send({ userIds: [son.id], targetId: to }),
  );
  expect(stale.status).toBe(400);
  expect(await reasonOf(stale)).toBe('TRANSFER_UNDO_STALE');
  expect(await state()).toEqual(changed);
});
