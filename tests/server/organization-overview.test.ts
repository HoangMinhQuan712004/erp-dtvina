// @vitest-environment node
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { assignmentServiceToken } from '../../server/assignment/service.js';
import { organizationServiceToken } from '../../server/organization/service.js';
import {
  addMembers,
  holder,
  json,
  ORG_READ,
  person,
  type Person,
  send,
  tag,
  units,
} from './org-fixture.js';

/**
 * `GET /api/org/units/:unitId/overview` and `GET /api/org/units/:unitId/archiveImpact` (organization-ui.md, "Phiên
 * T-S" 5 and 6): a branch's numbers, the seven things to fix, who leads it, its direct sub-units and recent changes;
 * and what archiving would do. On a generated tree like the prototype's (401 units, 7 levels, 40 branches under one
 * unit) the answer stays bounded and its queries do not grow with the branch.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Issue {
  key: string;
  count: number;
  samples: ({ id: string; title: string } | { userId: string; name: string })[];
}
interface Overview {
  counts: Record<string, number>;
  issues: Issue[];
  lead: {
    head: { id: string; isMember: boolean } | null;
    intake: { mode: string };
    steps: number;
  };
  children: { total: number; items: { id: string }[] };
  recent: { action: string; objectId: string | null }[];
}

const issue = (overview: Overview, key: string) =>
  overview.issues.find((item) => item.key === key);

test('overview of a small branch: numbers, issues, lead, children, recent; and the archive impact', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [head, m1, m2, m3, m4] = [
    await person(admin, `Trưởng ${t}`),
    await person(admin, `Một ${t}`),
    await person(admin, `Hai ${t}`),
    await person(admin, `Ba ${t}`),
    await person(admin, `Bốn ${t}`),
  ];
  const top = `o${t}`;
  const s = `o${t}-s`;
  const a = `o${t}-a`;
  const b = `o${t}-b`;
  const z = `o${t}-z`;
  await units(admin, [
    { id: top, title: `Khối ${t}` },
    { id: s, title: `Phòng ${t}`, parentId: top, headId: head.id },
    { id: a, title: `Tổ A ${t}`, parentId: s },
    { id: b, title: `Tổ B ${t}`, parentId: s },
    { id: z, title: `Tổ Z ${t}`, parentId: s },
  ]);
  await addMembers(admin, top, [m2.id]);
  await addMembers(admin, s, [m1.id, m2.id]);
  await addMembers(admin, a, [m3.id, m4.id]);
  const organization = app.container.resolve(organizationServiceToken);
  await organization.setIntake(a, { mode: 'pool' });
  expect(
    (
      await admin.fetch(
        `/org/units/${z}/active`,
        send({ active: false }, 'PUT'),
      )
    ).status,
  ).toBe(204);
  expect(
    (await admin.fetch(`/users/${m4.id}/disable`, send(undefined))).status,
  ).toBe(200);
  // No document type of this application declares a work step yet: the step counts come from a stand-in.
  const steps = new Map([
    [a, 1],
    [b, 2],
    [z, 1],
  ]);
  vi.spyOn(
    app.container.resolve(assignmentServiceToken),
    'stepCountsTo',
  ).mockImplementation(async (ids) => {
    const wanted = new Set(ids);
    return new Map([...steps].filter(([id]) => wanted.has(id)));
  });

  // The steps by name, for "Lưu trữ…": one on A, two on B, one on the archived Z (which does not count).
  const named = (unitId: string, id: string) => ({
    unitId,
    id,
    sourceType: 'sales',
    title: `step.${id}`,
    typeTitle: `type.${id}`,
  });
  const stepList = vi
    .spyOn(app.container.resolve(assignmentServiceToken), 'stepListTo')
    .mockImplementation(async (ids) => {
      const wanted = new Set(ids);
      return [
        named(a, 'a1'),
        named(b, 'b1'),
        named(b, 'b2'),
        named(z, 'z1'),
      ].filter((step) => wanted.has(step.unitId));
    });

  const path = `/org/units/${s}/overview`;
  expect((await testApp.request(path)).status).toBe(401);
  const none = await holder(app, testApp, admin, `Không ${t}`, []);
  expect((await none.fetch(path)).status).toBe(403);
  expect((await admin.fetch('/org/units/bad%20code!/overview')).status).toBe(
    400,
  );
  expect((await admin.fetch(`/org/units/nope${t}/overview`)).status).toBe(404);

  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  const response = await reader.fetch(path);
  expect(response.status).toBe(200);
  const overview = (await json<{ data: Overview }>(response)).data;
  expect(overview.counts).toEqual({
    people: 4,
    direct: 2,
    secondary: 1,
    units: 2,
    depth: 1,
    archived: 1,
  });
  expect(overview.issues.map((item) => item.key)).toEqual([
    'noHead',
    'empty',
    'noDispatcher',
    'noReceiver',
    'archivedSteps',
    'disabledMembers',
  ]);
  expect(issue(overview, 'noHead')).toEqual({
    key: 'noHead',
    count: 2,
    samples: [
      { id: a, title: `Tổ A ${t}` },
      { id: b, title: `Tổ B ${t}` },
    ],
  });
  expect(issue(overview, 'empty')?.count).toBe(1);
  // Tổ A takes work from a shared queue its enabled member can claim; Tổ B has nobody.
  expect(issue(overview, 'noDispatcher')?.samples).toEqual([
    { id: b, title: `Tổ B ${t}` },
  ]);
  expect(issue(overview, 'noReceiver')?.samples).toEqual([
    { id: b, title: `Tổ B ${t}` },
  ]);
  expect(issue(overview, 'archivedSteps')?.samples).toEqual([
    { id: z, title: `Tổ Z ${t}` },
  ]);
  expect(issue(overview, 'disabledMembers')?.samples).toEqual([
    { userId: m4.id, name: `Bốn ${t}` },
  ]);
  expect(overview.lead.head).toMatchObject({ id: head.id, isMember: false });
  expect(overview.lead.intake.mode).toBe('dispatch');
  expect(overview.children).toEqual({
    total: 2,
    items: [
      expect.objectContaining({ id: a, subtreeMemberCount: 2, childCount: 0 }),
      expect.objectContaining({ id: b, subtreeMemberCount: 0 }),
    ],
  });
  expect(overview.recent.length).toBeGreaterThan(0);
  expect(overview.recent.length).toBeLessThanOrEqual(6);
  expect(overview.recent.every((row) => row.action.startsWith('org.'))).toBe(
    true,
  );
  // The same rules per unit in `GET /org/units?issues=true`, with each unit's intake.
  const unitsPath = '/org/units?issues=true';
  expect((await testApp.request(unitsPath)).status).toBe(401);
  expect((await none.fetch(unitsPath)).status).toBe(403);
  expect((await admin.fetch('/org/units?issues=maybe')).status).toBe(400);
  const listed = (
    await json<{
      data: { id: string; intake: { mode: string }; issues?: string[] }[];
    }>(await reader.fetch(unitsPath))
  ).data;
  const flags = new Map(listed.map((row) => [row.id, row.issues]));
  expect([s, a, b, z].map((id) => flags.get(id))).toEqual([
    [],
    [],
    ['noDisp', 'noRecv'],
    ['archSteps'],
  ]);
  expect(listed.find((row) => row.id === a)?.intake).toEqual({
    mode: 'pool',
    assigneeId: null,
    autoMode: null,
  });
  // Agrees with the overview of the branch.
  const flagged = (flag: string) =>
    [s, a, b, z].filter((id) => flags.get(id)?.includes(flag));
  const sampled = (key: string) =>
    (issue(overview, key)?.samples ?? []).map((item) =>
      'id' in item ? item.id : item.userId,
    );
  expect(flagged('noDisp')).toEqual(sampled('noDispatcher'));
  expect(flagged('noRecv')).toEqual(sampled('noReceiver'));
  expect(flagged('archSteps')).toEqual(sampled('archivedSteps'));
  // Without `issues=true`: no flags, and no read of the steps.
  const plain = (
    await json<{ data: { id: string; issues?: string[] }[] }>(
      await reader.fetch('/org/units'),
    )
  ).data;
  expect(plain.every((row) => row.issues === undefined)).toBe(true);

  // A person moved between two units of the branch shows first, through the trail row's links.
  expect(
    (
      await admin.fetch(
        `/org/units/${a}/members/transfer`,
        send({ userIds: [m3.id], targetId: b }),
      )
    ).status,
  ).toBe(200);
  const later = (await json<{ data: Overview }>(await reader.fetch(path))).data;
  expect(later.recent[0]).toMatchObject({
    action: 'org.memberTransfer',
    objectId: m3.id,
  });
  // A top-level unit also counts the people in no unit.
  const atTop = (
    await json<{ data: Overview }>(
      await reader.fetch(`/org/units/${top}/overview`),
    )
  ).data;
  expect(issue(atTop, 'noUnit')?.count).toBeGreaterThan(0);

  // Archive impact: the role given to the unit reaches its members and those below; someone holding it directly
  // keeps it.
  const authz = app.container.resolve(authorizationToken);
  const role = `ar${t}`;
  await authz.permissionSets.create({ key: role, grants: [] } as never);
  await authz.permissionSets.assign({
    permissionSet: role,
    subject: { type: 'org.unit', id: s },
  });
  await authz.permissionSets.assign({
    permissionSet: role,
    subject: { type: 'user', id: m1.id },
  });
  const impactPath = `/org/units/${s}/archiveImpact`;
  expect((await testApp.request(impactPath)).status).toBe(401);
  expect((await reader.fetch(impactPath)).status).toBe(403);
  expect(
    (await admin.fetch('/org/units/bad%20code!/archiveImpact')).status,
  ).toBe(400);
  expect((await admin.fetch(`/org/units/nope${t}/archiveImpact`)).status).toBe(
    404,
  );
  const impact = await admin.fetch(impactPath);
  expect(impact.status).toBe(200);
  expect((await json<{ data: unknown }>(impact)).data).toEqual({
    unitId: s,
    archived: false,
    units: 2,
    people: 4,
    // m2 keeps a membership in the Khối above, which stays in effect; the other three belong only to the branch.
    noUnit: 3,
    // m2 keeps a membership in the Khối, above the unit the role is given to, which does not carry it: m2 loses it.
    // m3 sits in Tổ B since the move; m4 is disabled but still a member, so counted.
    roleLosses: { people: 3, roles: [{ key: role, people: 3 }] },
    steps: {
      count: 3,
      units: 2,
      // By name, in the order of the branch (a unit, then those below it) and of the steps; the archived Z is left out.
      items: [
        { id: 'a1', title: 'step.a1', typeTitle: 'type.a1' },
        { id: 'b1', title: 'step.b1', typeTitle: 'type.b1' },
        { id: 'b2', title: 'step.b2', typeTitle: 'type.b2' },
      ],
      more: 0,
    },
    roleUnitLimits: { assignments: 0, people: 0, roles: 0 },
  });

  // Seven steps: five by name and the number left over.
  stepList.mockImplementation(async () =>
    Array.from({ length: 7 }, (_, index) => named(b, `s${index}`)),
  );
  const many = (
    await json<{
      data: { steps: { count: number; items: { id: string }[]; more: number } };
    }>(await admin.fetch(impactPath))
  ).data.steps;
  expect(many.count).toBe(7);
  expect(many.items.map((item) => item.id)).toEqual([
    's0',
    's1',
    's2',
    's3',
    's4',
  ]);
  expect(many.more).toBe(2);
});

test('a generated tree of 401 units: bounded answer, queries that do not grow with the branch', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const people: Person[] = [];
  for (let index = 0; index < 8; index += 1)
    people.push(await person(admin, `Người ${index} ${t}`));
  const root = `g${t}`;
  // Through the API, so the version row exists; the rest is written directly and the version raised once.
  await units(admin, [
    { id: root, title: `Công ty ${t}`, headId: people[0].id },
  ]);
  // `GET /org/units?issues=true` before the 400 units: its queries, warm, to compare with after.
  const unitsReading = async () => {
    const client = await app.container
      .resolve(databaseManagerToken)
      .connection()
      .client<{
        on(event: 'query', listener: () => void): void;
        off(event: 'query', listener: () => void): void;
      }>();
    await admin.fetch('/org/units?issues=true');
    let queries = 0;
    const listener = () => {
      queries += 1;
    };
    client.on('query', listener);
    try {
      const response = await admin.fetch('/org/units?issues=true');
      expect(response.status).toBe(200);
      const body = await json<{ data: { id: string; issues?: string[] }[] }>(
        response,
      );
      return { queries, count: body.data.length };
    } finally {
      client.off('query', listener);
    }
  };
  // The application still writes its start-up data (print templates) while this runs, and the listener hears every
  // statement of the connection: the fewest of three reads is the request's own. A query per unit would be in all three.
  const unitsQueries = async () => {
    const reads = [
      await unitsReading(),
      await unitsReading(),
      await unitsReading(),
    ];
    return reads.reduce((least, one) => (one.queries < least.queries ? one : least));
  };
  const fewUnits = await unitsQueries();
  const rows: {
    id: string;
    title: string;
    parentId: string;
    headId: string | null;
    sortOrder: number;
    active: boolean;
    createdAt: Date;
    updatedAt: Date;
  }[] = [];
  const now = new Date();
  const add = (id: string, parentId: string, index: number) =>
    rows.push({
      id,
      title: `Đơn vị ${id}`,
      parentId,
      headId: index % 4 === 0 ? people[index % people.length].id : null,
      sortOrder: index,
      active: index % 37 !== 5,
      createdAt: now,
      updatedAt: now,
    });
  // 40 branches under the root, each a chain to depth 6 (7 levels with the root) and four leaves at depth 4: 401 units.
  for (let branch = 0; branch < 40; branch += 1) {
    const top = `${root}-c${branch}`;
    add(top, root, rows.length);
    let parent = top;
    for (let depth = 1; depth <= 5; depth += 1) {
      const id = `${top}-d${depth}`;
      add(id, parent, rows.length);
      if (depth === 2)
        for (let leaf = 0; leaf < 4; leaf += 1)
          add(`${top}-l${leaf}`, id, rows.length);
      parent = id;
    }
  }
  const connection = app.container.resolve(databaseManagerToken).connection();
  for (let at = 0; at < rows.length; at += 50)
    await connection.query
      .insertInto('orgUnits')
      .values(rows.slice(at, at + 50))
      .execute();
  const memberships = rows
    .filter((_, index) => index % 3 === 0)
    .map((row, index) => ({
      unitId: row.id,
      userId: people[index % people.length].id,
      isPrimary: false,
      createdAt: now,
    }));
  for (let at = 0; at < memberships.length; at += 50)
    await connection.query
      .insertInto('orgMemberships')
      .values(memberships.slice(at, at + 50))
      .execute();
  const state = await connection.query
    .selectFrom('orgState')
    .select('version')
    .where('id', '=', 1)
    .executeTakeFirst<{ version: number }>();
  await connection.query
    .updateTable('orgState')
    .set({ version: Number(state?.version ?? 0) + 1 })
    .where('id', '=', 1)
    .execute();
  expect(rows).toHaveLength(400);
  const manyUnits = await unitsQueries();
  expect(manyUnits.count).toBe(fewUnits.count + 400);
  expect(manyUnits.queries).toBe(fewUnits.queries);

  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  const countedOnce = async (path: string) => {
    let queries = 0;
    const listener = () => {
      queries += 1;
    };
    knex.on('query', listener);
    try {
      const response = await admin.fetch(path);
      expect(response.status).toBe(200);
      return { body: await json<{ data: Overview }>(response), queries };
    } finally {
      knex.off('query', listener);
    }
  };
  // As above: the start-up writes still under way are heard too, so the fewest of three reads is the request's own.
  const counted = async (path: string) => {
    const reads = [
      await countedOnce(path),
      await countedOnce(path),
      await countedOnce(path),
    ];
    return reads.reduce((least, one) => (one.queries < least.queries ? one : least));
  };
  const leaf = `${root}-c7-d5`;
  // Warm: the snapshot and the people index are loaded once.
  await counted(`/org/units/${leaf}/overview`);
  const small = await counted(`/org/units/${leaf}/overview`);
  const whole = await counted(`/org/units/${root}/overview`);
  expect(whole.queries).toBe(small.queries);

  const overview = whole.body.data;
  expect(overview.children.total).toBeLessThanOrEqual(40);
  expect(overview.children.items).toHaveLength(12);
  expect(overview.counts.depth).toBe(6);
  expect(overview.counts.archived).toBeGreaterThan(0);
  for (const item of overview.issues)
    expect(item.samples.length).toBeLessThanOrEqual(3);
  expect(overview.recent.length).toBeLessThanOrEqual(6);
  expect(issue(overview, 'noUnit')).toBeDefined();

  // The members of the whole organisation, one page at a time.
  const page = await admin.fetch(
    `/org/units/${root}/members?scope=subtree&limit=100`,
  );
  const members = await json<{
    data: unknown[];
    meta: { counts: { all: number } };
  }>(page);
  expect(members.data.length).toBeLessThanOrEqual(100);
  expect(members.meta.counts.all).toBeGreaterThan(100);
});
