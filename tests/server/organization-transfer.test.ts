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
