// @vitest-environment node
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { holder, json, send, tag, units } from './org-fixture.js';

/**
 * `/api/erp/settingsFront`: the one read of the front page of System settings, and the jobs a person puts off. Each part
 * is there only for who holds the permission of its module.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const grant = (type: string, id: string, ...actions: string[]) => ({
  resource: { type, id },
  actions,
});
const BASE = '/erp/settingsFront';
const PARTS = [
  'features',
  'company',
  'people',
  'organization',
  'roles',
  'push',
  'approvals',
  'numbering',
];

type Front = {
  data: {
    modules: { key: string; enabled: boolean }[];
    postponed: string[];
    company?: { phone: string; hasLogo: boolean; mayEdit: boolean };
    people?: { total: number; withoutUnit: number };
    organization?: { units: number; withoutHead: number; withPeople: number };
  } & Record<string, unknown>;
};

test('refuses a stranger and gives a person only the parts of the modules they may open', async ({
  app,
  testApp,
}) => {
  expect((await testApp.request(BASE)).status).toBe(401);
  expect(
    (
      await testApp.request(
        `${BASE}/postponed`,
        send({ keys: ['heads'], postponed: true }, 'PUT'),
      )
    ).status,
  ).toBe(401);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();

  const nobody = await holder(app, testApp, admin, `Không quyền ${t}`, [
    grant('settings', 'files', 'read'),
  ]);
  const bare = (await json<Front>(await nobody.fetch(BASE))).data;
  expect(PARTS.filter((part) => part in bare)).toEqual([]);
  expect(bare.postponed).toEqual([]);

  const reader = await holder(app, testApp, admin, `Đọc tổ chức ${t}`, [
    grant('settings', 'org.units', 'read'),
  ]);
  const some = (await json<Front>(await reader.fetch(BASE))).data;
  expect(PARTS.filter((part) => part in some)).toEqual(['organization']);
});

test('counts what an administrator sees, and saves the letterhead through the company route', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const read = async () => (await json<Front>(await admin.fetch(BASE))).data;
  const before = await read();
  expect(PARTS.filter((part) => !(part in before))).toEqual([]);
  for (const part of PARTS)
    expect({ part, value: before[part] }).not.toEqual({
      part,
      value: { failed: true },
    });
  expect(before.modules.map((module) => module.key)).toContain('sales');
  expect(before.company).toMatchObject({
    phone: '',
    hasLogo: false,
    mayEdit: true,
  });

  const t = tag();
  await units(admin, [{ id: `u${t}`, title: `Phòng ${t}` }]);
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  expect(
    (
      await admin.fetch(
        '/accounting/company',
        send({ companyLogo: png, phoneNo: '028 3790 0000' }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  const after = await read();
  expect(after.company).toMatchObject({
    phone: '028 3790 0000',
    hasLogo: true,
  });
  expect(after.organization!.units).toBe(before.organization!.units + 1);
  expect(after.organization!.withoutHead).toBe(
    before.organization!.withoutHead + 1,
  );
});

test('keeps what each person puts off for that person alone, and brings it back', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const other = await holder(app, testApp, admin, `Người khác ${tag()}`, [
    grant('settings', 'files', 'read'),
  ]);
  const put = (keys: string[], postponed: boolean) =>
    admin.fetch(`${BASE}/postponed`, send({ keys, postponed }, 'PUT'));
  const listOf = async (who: typeof admin) =>
    (await json<Front>(await who.fetch(BASE))).data.postponed;

  expect((await put(['heads'], true)).status).toBe(200);
  expect((await put(['letterHead', 'heads'], true)).status).toBe(200);
  expect((await listOf(admin)).sort()).toEqual(['heads', 'letterHead']);
  expect(await listOf(other)).toEqual([]);
  // The backup is never put off.
  expect((await put(['backup'], true)).status).toBe(400);

  expect((await put(['heads'], false)).status).toBe(200);
  expect(await listOf(admin)).toEqual(['letterHead']);

  // The list is not one of the person's table settings.
  const tables = await json<{ data: { tableId: string }[] }>(
    await admin.fetch('/me/tableSettings'),
  );
  expect(tables.data.map((row) => row.tableId)).not.toContain(
    'page.settingsHome',
  );
});
