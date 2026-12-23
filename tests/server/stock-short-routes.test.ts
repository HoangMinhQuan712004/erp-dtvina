// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import transit from '../../database/main/migrations/202612301000_transit_warehouse.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, create } from './accounting-fx-world.js';
import { buildWorld, strangerOf, type World } from './purchasing-cases.js';

/**
 * The routes the short screens of Kho and Tài sản added (what is coming to a warehouse, what moved a lot, the overview of Tài sản):
 * signed out, signed in without the permission, a person who may view but holds no money group, and the administrator. None of the
 * three answers money. Plus the migration that gives the goods-in-transit warehouse its type.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const MONEY = /"[A-Za-z]*(rate|amount|value|cost|price)[A-Za-z]*":/i;

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

async function viewer(
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
) {
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `kho${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: [
      ...['item', 'warehouse', 'uom', 'asset', 'location'].map((type) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: [{ action: 'view', policy: { type: 'composite', scopes: { records: 'erp.all' } } }],
      })),
      { resource: { type: 'settings', id: 'stock.ledger' }, actions: [{ action: 'read' }] },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  return who;
}

test('the three routes of the short screens: 401, 403, and no money for a person without the money groups', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const warehouse = await create(w.admin, 'warehouse', { name: `Kho ${randomUUID().slice(0, 6)}` });
  const stranger = await strangerOf(testApp, w);
  const person = await viewer(app, testApp, w);
  const paths = [
    `/stock/warehouses/${warehouse}/held`,
    '/stock/lots/moves?itemCode=none&batchNo=none',
    '/assets/home/board',
  ];
  for (const path of paths) {
    expect((await testApp.request(path)).status).toBe(401);
    const outside = await call(stranger, path);
    // Every account holds the paper "asset" within its own reach, so the overview answers it an empty board, not a refusal.
    if (path === '/assets/home/board')
      expect(outside.body.data).toMatchObject({ places: [], rows: [] });
    else expect(outside.status).toBe(403);
    for (const who of [person, w.admin]) {
      const reply = await call(who, path);
      // An unknown lot is a refusal of its own, not of the person.
      if (path.startsWith('/stock/lots/')) expect([200, 404]).toContain(reply.status);
      else expect(reply.status).toBe(200);
      // The holdings carry their value for the person who sees money, and no money key for the other.
      if (path.endsWith('/held') && who === w.admin)
        expect(reply.body.data).toHaveProperty('totalValue');
      else
        expect(
          JSON.stringify(reply.body).replace('"priced":false', ''),
        ).not.toMatch(MONEY);
    }
  }
  expect((await call(w.admin, '/assets/home/board?step=x')).status).toBe(400);
});

test('the transit warehouse migration runs down and up on existing data, and keeps a warehouse the company chose', async ({
  app,
  testApp,
  database,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const context = { builder: database.builder(), query: connection.query, connection } as unknown as MigrationContext;
  const id = 'default-warehouse-kho-hang-dang-chuyen';
  // The default warehouse is made when a company is first set up; this database gets one of the same id.
  const knex = await connection.client<import('knex').Knex>();
  if (!(await knex('warehouses').where({ id }).first('id'))) {
    const made = await create(w.admin, 'warehouse', { name: `Hàng đang chuyển ${randomUUID().slice(0, 6)}` });
    await knex('warehouses').where({ id: made }).update({ id });
  }
  const read = async () => ({
    type: (await connection.query.selectFrom('warehouses').select(['warehouseType']).where('id', '=', id).executeTakeFirstOrThrow<{ warehouseType: string | null }>()).warehouseType,
    chosen: (await connection.query.selectFrom('companies').select(['defaultInTransitWarehouse']).execute<{ defaultInTransitWarehouse: string | null }>()).map((row) => row.defaultInTransitWarehouse),
  });

  await transit.down!(context);
  const before = await read();
  expect(before.type).toBeNull();
  expect(before.chosen).not.toContain(id);

  await transit.up(context);
  const after = await read();
  expect(after.type).toBe('transit');
  expect(after.chosen.every((value) => value === id)).toBe(true);

  // A company that chose another warehouse keeps it.
  const own = await create((await worldOf(app, testApp)).admin, 'warehouse', { name: `Đi đường ${randomUUID().slice(0, 6)}` });
  await transit.down!(context);
  await connection.query.updateTable('companies').set({ defaultInTransitWarehouse: own }).where('id', 'is not', null).execute();
  await transit.up(context);
  expect((await read()).chosen.every((value) => value === own)).toBe(true);
});
