// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  addMembers,
  holder,
  json,
  ORG_READ,
  person,
  send,
  tag,
  units,
} from './org-fixture.js';

/**
 * `GET /api/org/units/:unitId/log`, a unit's Nhật ký tab (components.md, "A record's change log is its own Nhật ký
 * tab"): the unit's own `org.*` changes, with `subtree=true` those below it too, never another branch's and never a
 * row of another module; filtered by kind and actor; open to a reader of the organisation without an audit grant.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Line {
  id: string;
  action: string;
  objectId: string | null;
  unit: { id: string; title: string | null } | null;
  people: { id: string; name: string }[];
  peopleCount: number;
  fields: string[];
  count: number;
}
interface Page {
  data: Line[];
  meta: { nextCursor: string | null; partial: boolean };
}

test('a unit log: its own changes, the branch on request, filters, and who may read it', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [m1, m2, m3] = [
    await person(admin, `Một ${t}`),
    await person(admin, `Hai ${t}`),
    await person(admin, `Ba ${t}`),
  ];
  const a = `l${t}-a`;
  const a1 = `l${t}-a1`;
  const b = `l${t}-b`;
  await units(admin, [
    { id: a, title: `Phòng A ${t}` },
    { id: a1, title: `Tổ A1 ${t}`, parentId: a },
    { id: b, title: `Phòng B ${t}` },
  ]);
  await addMembers(admin, a, [m1.id]);
  await addMembers(admin, a1, [m2.id]);
  await addMembers(admin, b, [m3.id]);
  expect(
    (
      await admin.fetch(
        `/org/units/${a}`,
        send({ title: `Phòng A mới ${t}` }, 'PATCH'),
      )
    ).status,
  ).toBeLessThan(300);

  const path = `/org/units/${a}/log`;
  // Not signed in, and signed in without any grant on the organisation.
  expect((await testApp.request(path)).status).toBe(401);
  const none = await holder(app, testApp, admin, `Không ${t}`, []);
  expect((await none.fetch(path)).status).toBe(403);
  expect((await admin.fetch(`/org/units/nope${t}/log`)).status).toBe(404);
  expect((await admin.fetch(`${path}?kind=other`)).status).toBe(400);
  expect((await admin.fetch(`${path}?cursor=nonsense`)).status).toBe(400);

  // A reader of the organisation, without the audit page's grant, reads the unit's own lines only.
  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  expect((await reader.fetch('/audit/events')).status).toBe(403);
  const own = await json<Page>(await reader.fetch(path));
  const ownUnits = new Set(own.data.map((line) => line.unit?.id));
  expect(ownUnits).toEqual(new Set([a]));
  expect(own.data.every((line) => line.action.startsWith('org.'))).toBe(true);
  expect(own.meta).toEqual({ nextCursor: null, partial: false });
  const added = own.data.find((line) => line.action === 'org.memberAdd');
  expect(added).toMatchObject({
    people: [{ id: m1.id, name: m1.name }],
    peopleCount: 1,
  });
  expect(
    own.data.find((line) => line.action === 'org.unitUpdate')?.fields,
  ).toEqual(['title']);

  // The branch adds the unit below, never the other top-level unit.
  const branch = await json<Page>(await reader.fetch(`${path}?subtree=true`));
  expect(new Set(branch.data.map((line) => line.unit?.id))).toEqual(
    new Set([a, a1]),
  );
  expect(branch.data.some((line) => line.unit?.id === b)).toBe(false);
  expect(
    branch.data.some((line) =>
      line.people.some((somebody) => somebody.id === m3.id),
    ),
  ).toBe(false);

  // Kind and actor narrow it.
  const members = await json<Page>(
    await reader.fetch(`${path}?subtree=true&kind=members`),
  );
  expect(new Set(members.data.map((line) => line.action))).toEqual(
    new Set(['org.memberAdd']),
  );
  const byNobody = await json<Page>(
    await reader.fetch(`${path}?actorId=${m3.id}`),
  );
  expect(byNobody.data).toEqual([]);
});
