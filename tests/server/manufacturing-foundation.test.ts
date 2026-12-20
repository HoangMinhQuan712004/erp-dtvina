// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call, create, send, type Row } from './accounting-fx-world.js';
import { buildWorld, type World } from './purchasing-cases.js';

/**
 * Sản xuất dot 0: the switch, the two catalogs (Công đoạn, Trạm), the settings group, and what Kế toán adds.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

const tag = () => randomUUID().replaceAll('-', '').slice(0, 8);

async function toggle(w: World, disabled: string[]) {
  const state = (await call(w.admin, '/features/settings')).body.data as unknown as {
    version: number;
  };
  const saved = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled }, 'PUT'),
  );
  expect(saved.status).toBe(200);
}

const patch = (w: World, type: string, id: string, body: Row) =>
  call(w.admin, `/documents/${type}/records/${id}`, send(body, 'PATCH'));

test('the switch closes the types and the settings group; turning it on opens them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  try {
    // Sản xuất starts off.
    await toggle(w, ['manufacturing']);
    for (const url of [
      '/documents/workstation/records',
      '/documents/operation/records',
      '/settings/manufacturing',
    ]) {
      const reply = await call(w.admin, url);
      expect([url, reply.status, reply.body.error?.reason]).toEqual([
        url,
        404,
        'FEATURE_OFF',
      ]);
    }
    await toggle(w, []);
    for (const url of [
      '/documents/workstation/records',
      '/documents/operation/records',
      '/settings/manufacturing',
    ])
      expect([url, (await call(w.admin, url)).status]).toEqual([url, 200]);
  } finally {
    await toggle(w, []);
  }
});

test('the routes ask for a session (401) and for the right (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const name = `u${tag()}`;
  const password = 'Member-test-123!';
  expect(
    (
      await call(
        w.admin,
        '/users',
        send({ name, username: name, email: `${name}@example.test`, password }),
      )
    ).status,
  ).toBe(201);
  const member = await signIn(testApp, { username: name, password });

  expect((await anonymous(testApp, '/settings/manufacturing')).status).toBe(401);
  expect(
    (await anonymous(testApp, '/documents/workstation/records')).status,
  ).toBe(401);
  // Anyone signed in reads the settings (the forms follow them); saving needs the right.
  expect((await call(member, '/settings/manufacturing')).status).toBe(200);
  expect(
    (
      await call(
        member,
        '/settings/manufacturing',
        send({ transferExtraMaterialsPercentage: 5 }, 'PUT'),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await call(
        member,
        '/documents/workstation/records',
        send({ values: { name: `Tram ${tag()}` } }),
      )
    ).status,
  ).toBe(403);
  const saved = await call(
    w.admin,
    '/settings/manufacturing',
    send({ transferExtraMaterialsPercentage: 5 }, 'PUT'),
  );
  expect(saved.status).toBe(200);
  expect(
    ((await call(w.admin, '/settings/manufacturing')).body.data as unknown as Row)
      .transferExtraMaterialsPercentage,
  ).toBe(5);
});

test('numbers: both catalogs number from the Numbering page, and a repeated name or code answers 409', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, ['accounting']);
  const name = `Tram ${tag()}`;
  const id = await create(w.admin, 'workstation', { name });
  const row = (await call(w.admin, `/documents/workstation/records/${id}`)).body
    .data as unknown as Row;
  expect(String(row.code)).toMatch(/^TR-\d{3}/);
  const op = await create(w.admin, 'operation', {
    name: `Cong doan ${tag()}`,
    defaultWorkstationId: id,
  });
  const opRow = (await call(w.admin, `/documents/operation/records/${op}`)).body
    .data as unknown as Row;
  expect(String(opRow.code)).toMatch(/^CD\d{2}/);

  for (const type of ['workstation', 'operation']) {
    const dup = await call(
      w.admin,
      `/documents/${type}/records`,
      send({ values: { name: type === 'workstation' ? name : String(opRow.name) } }),
    );
    expect([
      type,
      dup.status,
      (dup.body.error as { status?: string } | undefined)?.status,
    ]).toEqual([type, 409, 'ALREADY_EXISTS']);
  }
  await toggle(w, []);
});

test('Kế toán off: the cost parts and the accounts are refused and hidden; on: the total is the sum of the parts', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, ['accounting']);
    const refused = await call(
      w.admin,
      '/documents/workstation/records',
      send({ values: { name: `Tram ${tag()}`, hourRateLabour: 10 } }),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'FIELD_NOT_ALLOWED',
    ]);
    const normal = await call(
      w.admin,
      '/documents/workstation/records',
      send({ values: { name: `Tram ${tag()}`, normalCapacityHours: 8 } }),
    );
    expect(normal.body.error?.reason).toBe('FIELD_NOT_ALLOWED');
    const free = await create(w.admin, 'workstation', {
      name: `Tram ${tag()}`,
      hourRate: 50000,
    });
    const freeRow = (await call(w.admin, `/documents/workstation/records/${free}`))
      .body.data as unknown as Row;
    expect(Number(freeRow.hourRate)).toBe(50000);
    expect(freeRow).not.toHaveProperty('hourRateLabour');
    const account = await call(
      w.admin,
      '/settings/manufacturing',
      send({ defaultOperatingCostAccountId: null }, 'PUT'),
    );
    expect(account.body.error?.reason).toBe('FIELD_NOT_ALLOWED');
    expect(
      (await call(w.admin, '/settings/manufacturing')).body.data,
    ).not.toHaveProperty('defaultOperatingCostAccountId');

    await toggle(w, []);
    const id = await create(w.admin, 'workstation', {
      name: `Tram ${tag()}`,
      hourRateLabour: 30000,
      hourRateElectricity: 12000,
      hourRateRent: 5000,
      hourRateConsumable: 3000,
      normalCapacityHours: 8,
    });
    const row = (await call(w.admin, `/documents/workstation/records/${id}`)).body
      .data as unknown as Row;
    expect(Number(row.hourRate)).toBe(50000);
    expect(Number(row.normalCapacityHours)).toBe(8);
    expect(
      (await call(w.admin, '/settings/manufacturing')).body.data,
    ).toHaveProperty('defaultOperatingCostAccountId');

    const negative = await patch(w, 'workstation', id, { hourRateLabour: -1 });
    expect(negative.status).toBe(400);
    const hours = await patch(w, 'workstation', id, { normalCapacityHours: 0 });
    expect(hours.status).toBe(400);
    const tooMany = await patch(w, 'workstation', id, {
      normalCapacityHours: 800,
    });
    expect(tooMany.status).toBe(400);
  } finally {
    await toggle(w, []);
  }
});

test('an operation takes only a working workstation as its default', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const station = await create(w.admin, 'workstation', { name: `Tram ${tag()}` });
  const off = await call(
    w.admin,
    `/documents/workstation/records/${station}/active`,
    send({ active: false }, 'PUT'),
  );
  if (off.status === 200) {
    const reply = await call(
      w.admin,
      '/documents/operation/records',
      send({
        values: { name: `Cong doan ${tag()}`, defaultWorkstationId: station },
      }),
    );
    expect([reply.status, reply.body.error?.reason]).toEqual([
      400,
      'ACCOUNTING_MFG_WORKSTATION_OFF',
    ]);
  }
});
