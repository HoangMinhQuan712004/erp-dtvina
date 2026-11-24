// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken, type MigrationContext } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { organizationServiceToken } from '../../server/organization/service.js';
import dropLeftAutoAssignees from '../../database/main/migrations/202611241000_drop_left_auto_assignees.js';
import {
  addMembers,
  json,
  person,
  send,
  tag,
  units,
  type Session,
} from './org-fixture.js';

/**
 * The independent review of the Tổ chức page (2026-11-24): a person moved or removed leaves the unit's Chia tự động
 * list and an undo puts them back; the people of a branch counted by one rule in the tree and the overview; the undo of
 * a move on the trail as its own action with where from and where to; "Người chưa có đơn vị" as the Users page counts.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Intake {
  mode: string;
  autoMode: string | null;
  autoAssignees: { id: string }[];
}

const intakeOf = async (admin: Session, unitId: string) =>
  (
    await json<{ data: Intake }>(
      await admin.fetch(`/work/units/${unitId}/intake`),
    )
  ).data;

test('moving or removing a member takes them off Chia tự động; the undo puts them back in place', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [an, binh, chi, dung] = [
    await person(admin, `An ${t}`),
    await person(admin, `Bình ${t}`),
    await person(admin, `Chí ${t}`),
    await person(admin, `Dũng ${t}`),
  ];
  const [p, q, r] = ['p', 'q', 'r'].map((code) => `a${t}-${code}`);
  await units(admin, [
    { id: p, title: `Phòng P ${t}` },
    { id: q, title: `Phòng Q ${t}` },
    { id: r, title: `Phòng R ${t}` },
  ]);
  await addMembers(admin, p, [an.id, binh.id, chi.id]);
  await addMembers(admin, r, [dung.id]);
  const organization = app.container.resolve(organizationServiceToken);
  await organization.setIntake(p, {
    mode: 'auto',
    autoMode: 'leastOpen',
    autoAssigneeIds: [an.id, binh.id],
  });
  await organization.setIntake(r, {
    mode: 'auto',
    autoMode: 'roundRobin',
    autoAssigneeIds: [dung.id],
  });

  // An moves to Q: off P's list, and P's Nhận việc saves again as the page sends it back.
  const body = { userIds: [an.id], targetId: q };
  expect(
    (await admin.fetch(`/org/units/${p}/members/transfer`, send(body))).status,
  ).toBe(200);
  const after = await intakeOf(admin, p);
  expect(after.autoAssignees.map((item) => item.id)).toEqual([binh.id]);
  expect(after.mode).toBe('auto');
  const saved = await admin.fetch(
    `/work/units/${p}/intake`,
    send(
      {
        mode: after.mode,
        autoMode: after.autoMode,
        autoAssigneeIds: after.autoAssignees.map((item) => item.id),
        dispatcherIds: [chi.id],
      },
      'PUT',
    ),
  );
  expect(saved.status).toBe(200);

  // The undo: An back at the head of the list.
  expect(
    (await admin.fetch(`/org/units/${p}/members/transfer/undo`, send(body)))
      .status,
  ).toBe(200);
  expect(
    (await intakeOf(admin, p)).autoAssignees.map((item) => item.id),
  ).toEqual([an.id, binh.id]);

  // Removing the last named person of R leaves R on Điều phối (an empty list would deal to every member); moving
  // them back with an undo is not possible here, so a move of the last named person of P shows the round trip.
  expect(
    (
      await admin.fetch(
        `/org/units/${r}/members/remove`,
        send({ userIds: [dung.id] }),
      )
    ).status,
  ).toBe(204);
  expect(await intakeOf(admin, r)).toMatchObject({
    mode: 'dispatch',
    autoMode: null,
    autoAssignees: [],
  });
  expect(
    (
      await admin.fetch(
        `/org/units/${p}/members/remove`,
        send({ userIds: [binh.id] }),
      )
    ).status,
  ).toBe(204);
  const both = { userIds: [an.id], targetId: q };
  await admin.fetch(`/org/units/${p}/members/transfer`, send(both));
  expect(await intakeOf(admin, p)).toMatchObject({
    mode: 'dispatch',
    autoAssignees: [],
  });
  await admin.fetch(`/org/units/${p}/members/transfer/undo`, send(both));
  expect(await intakeOf(admin, p)).toMatchObject({
    mode: 'auto',
    autoMode: 'leastOpen',
    autoAssignees: [{ id: an.id }],
  });

  // Each change of a list is on the trail as an `org.intake` row of the unit.
  const connection = app.container.resolve(databaseManagerToken).connection();
  const rows = await connection.query
    .selectFrom('auditEvents')
    .select(['objectId'])
    .where('action', '=', 'org.intake')
    .where('objectId', 'in', [p, r])
    .execute<{ objectId: string }>();
  // P: set, move, undo, save, remove, move, undo; R: set, remove.
  expect(rows.filter((row) => row.objectId === p)).toHaveLength(7);
  expect(rows.filter((row) => row.objectId === r)).toHaveLength(2);

  // The migration removes names left by people who went, and a list left empty goes to Điều phối.
  await connection.query
    .insertInto('orgUnitAutoAssignees')
    .values([
      { unitId: p, userId: dung.id, sortOrder: 5, createdAt: new Date() },
      { unitId: r, userId: an.id, sortOrder: 10, createdAt: new Date() },
    ])
    .execute();
  await connection.query
    .updateTable('orgUnits')
    .set({ intakeMode: 'auto', intakeAutoMode: 'roundRobin' })
    .where('id', '=', r)
    .execute();
  await dropLeftAutoAssignees.up({
    query: connection.query,
  } as unknown as MigrationContext);
  expect(await intakeOf(admin, p)).toMatchObject({
    mode: 'auto',
    autoAssignees: [{ id: an.id }],
  });
  const left = await connection.query
    .selectFrom('orgUnitAutoAssignees')
    .select(['unitId', 'userId'])
    .where('unitId', 'in', [p, r])
    .execute<{ unitId: string; userId: string }>();
  expect(left).toEqual([{ unitId: p, userId: an.id }]);
  expect(await intakeOf(admin, r)).toMatchObject({
    mode: 'dispatch',
    autoMode: null,
  });
});

test('one rule for the people of a branch, the undo of a move on the trail, and people in no unit in effect', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const people = [];
  for (let index = 0; index < 4; index += 1)
    people.push(await person(admin, `Người ${index} ${t}`));
  const [top, p, q, s] = ['t', 'p', 'q', 's'].map((code) => `b${t}-${code}`);
  await units(admin, [
    { id: top, title: `Khối ${t}` },
    { id: p, title: `Phòng P ${t}`, parentId: top },
    { id: q, title: `Tổ Q ${t}`, parentId: p },
    { id: s, title: `Phòng S ${t}`, parentId: top },
  ]);
  // Q, archived, holds three people; P holds nobody of its own.
  await addMembers(
    admin,
    q,
    people.slice(0, 3).map((item) => item.id),
  );
  expect(
    (
      await admin.fetch(
        `/org/units/${q}/active`,
        send({ active: false }, 'PUT'),
      )
    ).status,
  ).toBe(204);

  const listed = new Map(
    (
      await json<{
        data: { id: string; subtreeMemberCount: number }[];
      }>(await admin.fetch('/org/units'))
    ).data.map((row) => [row.id, row.subtreeMemberCount]),
  );
  interface Overview {
    counts: { people: number };
    issues: { key: string; count: number; samples: { id?: string }[] }[];
    children: { items: { id: string; subtreeMemberCount: number }[] };
    recent: {
      action: string;
      move: { from: { id: string }; to: { id: string } } | null;
    }[];
  }
  const overview = async (id: string) =>
    (
      await json<{ data: Overview }>(
        await admin.fetch(`/org/units/${id}/overview`),
      )
    ).data;
  const ofP = await overview(p);
  const ofTop = await overview(top);
  // P counts nobody: the tree, Tổng quan and the "Không có người" chip agree.
  expect(listed.get(p)).toBe(0);
  expect(ofP.counts.people).toBe(0);
  expect(
    ofTop.issues
      .find((issue) => issue.key === 'empty')
      ?.samples.map((item) => item.id),
  ).toContain(p);
  expect(
    ofTop.children.items.find((item) => item.id === p)?.subtreeMemberCount,
  ).toBe(0);
  expect(listed.get(top)).toBe(ofTop.counts.people);
  // Q itself, archived, still shows who is in it.
  expect(listed.get(q)).toBe(3);
  expect((await overview(q)).counts.people).toBe(3);

  // People in no unit in effect: the three in archived Q and the fourth in none, as the Users page counts them.
  const noUnit = new Set(
    (
      await json<{ data: { id: string }[] }>(
        await admin.fetch(`/org/people?noUnit=true&q=${t}&limit=50`),
      )
    ).data.map((row) => row.id),
  );
  expect(people.every((item) => noUnit.has(item.id))).toBe(true);
  const stats = (
    await json<{ data: { withoutUnit: number } }>(
      await admin.fetch('/erp/users/summary'),
    )
  ).data;
  const everyoneNoUnit = (
    await json<{ meta: { hasMore: boolean }; data: unknown[] }>(
      await admin.fetch('/org/people?noUnit=true&limit=50'),
    )
  ).data.length;
  expect(ofTop.issues.find((issue) => issue.key === 'noUnit')?.count).toBe(
    everyoneNoUnit,
  );
  expect(stats.withoutUnit).toBeGreaterThanOrEqual(everyoneNoUnit);

  // A move and its undo: two actions, each saying where from and where to.
  await addMembers(admin, s, [people[3]!.id]);
  const body = { userIds: [people[3]!.id], targetId: p };
  expect(
    (await admin.fetch(`/org/units/${s}/members/transfer`, send(body))).status,
  ).toBe(200);
  expect(
    (await admin.fetch(`/org/units/${s}/members/transfer/undo`, send(body)))
      .status,
  ).toBe(200);
  const recent = (await overview(top)).recent.slice(0, 2);
  expect(recent.map((row) => [row.action, row.move])).toEqual([
    [
      'org.memberTransferUndo',
      {
        from: { id: p, title: `Phòng P ${t}` },
        to: { id: s, title: `Phòng S ${t}` },
      },
    ],
    [
      'org.memberTransfer',
      {
        from: { id: s, title: `Phòng S ${t}` },
        to: { id: p, title: `Phòng P ${t}` },
      },
    ],
  ]);
  // The undo of an undo is not a thing: the same undo again changes nothing.
  const again = await admin.fetch(
    `/org/units/${s}/members/transfer/undo`,
    send(body),
  );
  expect(
    (await json<{ data: { restored: string[] } }>(again)).data.restored,
  ).toEqual([]);
});
