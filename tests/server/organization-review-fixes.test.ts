// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import { addMembers, json, person, send, tag, units } from './org-fixture.js';

/**
 * The independent review of the Tổ chức page (2026-11-24): the people of a branch counted by one rule in the tree and the overview; the undo of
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
