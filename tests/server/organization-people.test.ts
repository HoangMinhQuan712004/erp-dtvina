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
  ORG_UPDATE,
  person,
  tag,
  units,
} from './org-fixture.js';

/**
 * `GET /api/org/people` (organization-ui.md, "Phiên T-S" 2): the person search a reader may use, with units and seats,
 * at most 20 by default; a reader never receives an address and cannot find someone by it (decision 4).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Found {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  disabled: boolean;
  primaryUnit: { id: string; title: string } | null;
  units: { id: string; isPrimary: boolean; jobTitle: string | null }[];
  positions: { unitId: string; position: string; effective: boolean }[];
}
interface Answer {
  data: Found[];
  meta: { hasMore: boolean };
}

test('finds people with their units and seats; a reader gets no address and cannot search by it', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const hoa = await person(admin, `Phạm Thị Hoà ${t}`);
  const loose = await person(admin, `Chưa có đơn vị ${t}`);
  const unit = `p${t}`;
  const second = `p${t}-b`;
  await units(admin, [
    { id: unit, title: `Phòng ${t}` },
    { id: second, title: `Ban ${t}`, headId: hoa.id },
  ]);
  await addMembers(admin, unit, [hoa.id], { title: 'Trưởng nhóm' });

  // 401 without a session, 403 without the read, 400 for a bad limit or an unknown parameter.
  expect((await testApp.request(`/org/people?q=${t}`)).status).toBe(401);
  const none = await holder(app, testApp, admin, `Không ${t}`, []);
  expect((await none.fetch(`/org/people?q=${t}`)).status).toBe(403);
  expect((await admin.fetch('/org/people?limit=51')).status).toBe(400);
  expect((await admin.fetch('/org/people?unit=x')).status).toBe(400);

  const editor = await holder(app, testApp, admin, `Sửa ${t}`, [ORG_UPDATE]);
  const found = await json<Answer>(
    await editor.fetch(`/org/people?q=pham%20thi%20hoa%20${t}`),
  );
  expect(found.data).toHaveLength(1);
  expect(found.data[0]).toMatchObject({
    id: hoa.id,
    email: hoa.email,
    username: hoa.username,
    primaryUnit: { id: unit, title: `Phòng ${t}` },
    units: [{ id: unit, isPrimary: true, jobTitle: 'Trưởng nhóm' }],
    positions: [{ unitId: second, position: 'head', effective: true }],
  });
  // An editor finds someone by address.
  expect(
    (
      await json<Answer>(
        await editor.fetch(`/org/people?q=${encodeURIComponent(hoa.email)}`),
      )
    ).data.map((row) => row.id),
  ).toEqual([hoa.id]);

  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  const read = await reader.fetch(`/org/people?q=${t}`);
  expect(read.status).toBe(200);
  const text = await read.text();
  expect(text).not.toContain('@example.test');
  const rows = (JSON.parse(text) as Answer).data;
  expect(rows.map((row) => row.id)).toContain(hoa.id);
  expect(rows.every((row) => row.email === null)).toBe(true);
  // The address is not searched for a reader: "is X's address …" stays unanswered.
  expect(
    (
      await json<Answer>(
        await reader.fetch(`/org/people?q=${encodeURIComponent(hoa.email)}`),
      )
    ).data,
  ).toEqual([]);
  // The username is.
  expect(
    (
      await json<Answer>(await reader.fetch(`/org/people?q=${hoa.username}`))
    ).data.map((row) => row.id),
  ).toEqual([hoa.id]);

  // People in no unit, enabled only.
  const noUnit = await json<Answer>(
    await reader.fetch(`/org/people?noUnit=true&q=${t}&limit=50`),
  );
  expect(noUnit.data.map((row) => row.id)).toContain(loose.id);
  expect(noUnit.data.map((row) => row.id)).not.toContain(hoa.id);

  // At most `limit`, and `hasMore` past it.
  const paged = await json<Answer>(
    await admin.fetch(`/org/people?q=${t}&limit=1`),
  );
  expect(paged.data).toHaveLength(1);
  expect(paged.meta.hasMore).toBe(true);
  const all = await json<Answer>(await admin.fetch('/org/people'));
  expect(all.data.length).toBeLessThanOrEqual(20);
});
