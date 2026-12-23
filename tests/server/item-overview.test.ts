// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, send } from './accounting-fx-world.js';
import { books, buildWorld, strangerOf } from './purchasing-cases.js';
import { reorderItem, stockUp } from './purchasing-requests-cases.js';

/** The one read of an item's opening screen, and its two standard prices (chủ dự án 2026-12-22). */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Overview {
  panel: { priced?: boolean; totalQty: number; totalValue: number };
  warehouses: {
    warehouse: string;
    qty: number;
    value: number;
    level: number | null;
    max: number | null;
    need: number;
  }[];
  recent: { qty: number; after: number }[];
  prices: Record<'buying' | 'selling', { price: number | null }> | null;
}

test('the overview says what each warehouse holds and misses, and money only with the price group', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  await books(app, true, w.admin);
  const store = await create(w.admin, 'warehouse', { name: 'Kho sơn' });
  const empty = await create(w.admin, 'warehouse', { name: 'Kho trống' });
  const item = await reorderItem(w, [
    { warehouse: store, reorderLevel: 800, maxLevel: 2000 },
    // A row from before the maximum: it keeps asking its quantity and its bar ends at minimum plus that.
    { warehouse: empty, reorderLevel: 10, reorderQty: 5 },
  ]);
  await stockUp(app, w, item, 620, store);

  // The figures stand under `overview`; the record and the numbers of the tabs beside them.
  const read = async (who = w.admin) => {
    const data = (await call(who, `/stock/items/${item}/page`)).body
      .data as unknown as { overview: Overview };
    return { ...data, ...data.overview };
  };
  const seen = await read();
  expect(seen.warehouses).toHaveLength(2);
  const of = (id: string) =>
    seen.warehouses.find((row) => row.warehouse === id);
  expect(of(store)).toMatchObject({
    qty: 620,
    level: 800,
    max: 2000,
    need: 1380,
  });
  // 5 a time does not pass the minimum of 10, so the shortfall of 10 is added to it (the old rule).
  expect(of(empty)).toMatchObject({ qty: 0, level: 10, max: 15, need: 15 });
  expect(seen.recent).toHaveLength(1);
  expect(seen.recent[0]).toMatchObject({ qty: 620, after: 620 });
  expect(seen.panel.totalValue).toBeGreaterThan(0);
  // The one call of the screen also carries the record, the type and the numbers its tabs show.
  expect(seen).toMatchObject({
    record: { id: item },
    description: { key: 'item' },
    priceLists: { total: 0 },
  });
  expect(
    (seen as unknown as { activityCount: number }).activityCount,
  ).toBeGreaterThan(0);

  // The two lists the default masters install.
  await create(w.admin, 'priceList', {
    name: 'Bảng giá mua chuẩn',
    buying: true,
    selling: false,
  });
  await create(w.admin, 'priceList', { name: 'Bảng giá bán chuẩn' });
  const set = await call(
    w.admin,
    `/stock/items/${item}/prices`,
    send({ buying: 24500, selling: 31000 }, 'PUT'),
  );
  expect({ status: set.status, error: set.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const priced = await read();
  expect(priced.prices?.buying.price).toBe(24500);
  expect(priced.prices?.selling.price).toBe(31000);
  await call(
    w.admin,
    `/stock/items/${item}/prices`,
    send({ buying: null }, 'PUT'),
  );
  const removed = await read();
  expect(removed.prices?.buying.price).toBeNull();
  expect(removed.prices?.selling.price).toBe(31000);

  // A person who views items without the group "price": no money leaves, and none can be written.
  const worker = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `ov${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: ['item', 'warehouse', 'uom'].map((type) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: [
        {
          action: 'view',
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        },
      ],
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: worker.userId },
  });
  const blind = await read(worker);
  expect(blind.prices).toBeNull();
  expect(blind.panel.priced).toBe(false);
  expect(blind.panel.totalValue).toBe(0);
  expect(blind.warehouses.map((row) => row.value)).toEqual([0, 0]);
  const refused = await call(
    worker,
    `/stock/items/${item}/prices`,
    send({ selling: 1 }, 'PUT'),
  );
  expect(refused.status).toBe(403);
  expect(
    (await testApp.request(`/stock/items/${item}/page`)).status,
  ).toBe(401);
});
