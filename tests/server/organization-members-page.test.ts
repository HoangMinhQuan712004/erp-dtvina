// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import { organizationServiceToken } from '../../server/organization/service.js';
import {
  addMembers,
  holder,
  json,
  ORG_READ,
  ORG_UPDATE,
  person,
  send,
  tag,
  units,
} from './org-fixture.js';

/**
 * `GET /api/org/units/:unitId/members` by page (organization-ui.md, "Phiên T-S" 1): seat holders first, the head who
 * is not a member, the position filter and its counts, accent-insensitive search, paging, the branch, the old answer
 * kept for the current page, and no address for a reader.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Row {
  id: string;
  name: string;
  email: string | null;
  disabled: boolean;
  unitId: string;
  isMember: boolean;
  isPrimary: boolean;
  title: string | null;
  positions: string[];
  primaryUnit: { id: string; title: string } | null;
}
interface Page {
  data: Row[];
  meta: { hasMore: boolean; counts?: Record<string, number> };
}

test('members by page: seats first, filters, counts, search, paging, branch, and the address only for editors', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const [head, deputy, disp, an, binh, chi, off] = [
    await person(admin, `Trưởng ${t}`),
    await person(admin, `Phó ${t}`),
    await person(admin, `Điều phối ${t}`),
    await person(admin, `Nguyễn Văn An ${t}`),
    await person(admin, `Trần Bình ${t}`),
    await person(admin, `Lê Chí ${t}`),
    await person(admin, `Khoá ${t}`),
  ];
  const top = `m${t}`;
  const sub = `m${t}-s`;
  const other = `m${t}-o`;
  await units(admin, [
    { id: top, title: `Phòng ${t}`, headId: head.id, deputyIds: [deputy.id] },
    { id: sub, title: `Tổ ${t}`, parentId: top },
    { id: other, title: `Khác ${t}` },
  ]);
  // Chí's primary unit is elsewhere: kiêm nhiệm here.
  await addMembers(admin, other, [chi.id]);
  await addMembers(admin, top, [deputy.id, an.id, binh.id, chi.id, off.id]);
  expect(
    (
      await admin.fetch(
        `/org/units/${top}/members/${an.id}`,
        send({ title: 'Kế toán viên' }, 'PATCH'),
      )
    ).status,
  ).toBe(204);
  await addMembers(admin, sub, [binh.id]);
  await app.container
    .resolve(organizationServiceToken)
    .setIntake(top, { mode: 'dispatch', dispatcherIds: [disp.id] });
  expect(
    (await admin.fetch(`/users/${off.id}/disable`, send(undefined))).status,
  ).toBeLessThan(300);

  const base = `/org/units/${top}/members`;
  // 401 without a session, 403 without the read, 400 for a bad page or filter.
  expect((await testApp.request(`${base}?limit=10`)).status).toBe(401);
  const none = await holder(app, testApp, admin, `Không ${t}`, []);
  expect((await none.fetch(`${base}?limit=10`)).status).toBe(403);
  expect((await admin.fetch(`${base}?limit=0`)).status).toBe(400);
  expect((await admin.fetch(`${base}?limit=101`)).status).toBe(400);
  expect((await admin.fetch(`${base}?position=boss`)).status).toBe(400);
  expect((await admin.fetch(`${base}?unknown=1`)).status).toBe(400);
  expect(
    (await admin.fetch(`/org/units/nope${t}/members?limit=5`)).status,
  ).toBe(404);

  const first = await json<Page>(await admin.fetch(`${base}?limit=50`));
  // Head (not a member), deputy, dispatcher (not a member), then members by name.
  expect(first.data.slice(0, 3).map((row) => [row.id, row.positions])).toEqual([
    [head.id, ['head']],
    [deputy.id, ['deputy']],
    [disp.id, ['dispatcher']],
  ]);
  const byId = new Map(first.data.map((row) => [row.id, row]));
  expect(byId.get(head.id)).toMatchObject({ isMember: false, title: null });
  expect(byId.get(deputy.id)).toMatchObject({ isMember: true });
  expect(byId.get(an.id)).toMatchObject({
    isMember: true,
    isPrimary: true,
    title: 'Kế toán viên',
    email: an.email,
  });
  expect(byId.get(chi.id)).toMatchObject({
    isPrimary: false,
    primaryUnit: { id: other, title: `Khác ${t}` },
  });
  expect(byId.get(off.id)?.disabled).toBe(true);
  expect(first.meta.counts).toEqual({
    all: 7,
    head: 1,
    deputy: 1,
    dispatcher: 1,
    lead: 3,
    secondary: 1,
    nonMember: 2,
    disabled: 1,
  });

  const filtered = async (query: string) =>
    (await json<Page>(await admin.fetch(`${base}?${query}`))).data.map(
      (row) => row.id,
    );
  expect(await filtered('position=lead')).toEqual([
    head.id,
    deputy.id,
    disp.id,
  ]);
  expect(await filtered('position=nonMember')).toEqual([head.id, disp.id]);
  expect(await filtered('position=secondary')).toEqual([chi.id]);
  expect(await filtered('position=disabled')).toEqual([off.id]);
  // Accents and case do not matter; job titles are searched too.
  expect(await filtered('q=nguyen%20van')).toEqual([an.id]);
  expect(await filtered('q=ke%20toan')).toEqual([an.id]);

  // Pages of 2: `hasMore` until the last, counts only on the first page.
  const page1 = await json<Page>(await admin.fetch(`${base}?limit=2`));
  const page4 = await json<Page>(await admin.fetch(`${base}?limit=2&offset=6`));
  expect(page1.meta.hasMore).toBe(true);
  expect(page1.meta.counts?.all).toBe(7);
  expect(page4.data).toHaveLength(1);
  expect(page4.meta.hasMore).toBe(false);
  expect(page4.meta.counts).toBeUndefined();

  // The branch: Bình appears once per unit.
  const branch = await json<Page>(
    await admin.fetch(`${base}?limit=50&scope=subtree`),
  );
  expect(
    branch.data
      .filter((row) => row.id === binh.id)
      .map((row) => row.unitId)
      .sort(),
  ).toEqual([top, sub].sort());

  // The old answer stays for the current page: members only, an array.
  const legacy = await json<{ data: { id: string; email: string }[] }>(
    await admin.fetch(base),
  );
  expect(legacy.data.map((row) => row.id).sort()).toEqual(
    [deputy.id, an.id, binh.id, chi.id, off.id].sort(),
  );

  // A reader gets the same rows without any address, in the page and in the old answer.
  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  const read = await json<Page>(await reader.fetch(`${base}?limit=50`));
  expect(read.data.map((row) => row.id)).toEqual(
    first.data.map((row) => row.id),
  );
  expect(read.data.every((row) => row.email === null)).toBe(true);
  expect(JSON.stringify(read)).not.toContain('@example.test');
  const readLegacy = await reader.fetch(base);
  expect(await readLegacy.text()).not.toContain('@example.test');
  // An editor holding only the Tổ chức update sees addresses.
  const editor = await holder(app, testApp, admin, `Sửa ${t}`, [ORG_UPDATE]);
  const edited = await json<Page>(await editor.fetch(`${base}?limit=50`));
  expect(edited.data.find((row) => row.id === an.id)?.email).toBe(an.email);
});
