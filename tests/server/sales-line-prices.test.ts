// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call, create, type Row } from './accounting-fx-world.js';
import { buildWorld, strangerOf, today } from './purchasing-cases.js';

/** The price the short quotation and the short order show on choosing an item (chủ dự án 2026-12-22). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

// Both tests run on one app, and a company is set up once on it.
let built: ReturnType<typeof buildWorld> | undefined;
const world = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

test('the form reads the price the save puts on the line', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const box = await create(w.admin, 'uom', { name: 'Thùng giá thử' });
  const item = await create(
    w.admin,
    'item',
    { name: 'Hàng có giá', uom: w.uom, itemGroup: w.itemGroup },
    { lines: { uoms: [{ values: { uom: box, conversionFactor: 24 } }] } },
  );
  const unlisted = await create(w.admin, 'item', {
    name: 'Hàng chưa có giá',
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  const list = await create(
    w.admin,
    'priceList',
    { name: 'Giá bán thử', selling: true },
    { lines: { items: [{ values: { item, price: 1000 } }] } },
  );
  const customer = await create(w.admin, 'customer', {
    name: 'Khách có bảng giá',
    defaultPriceList: list,
  });
  const path = `/sales/linePrices?type=order&customer=${customer}&lines=${item}:,${item}:${box},${unlisted}:`;
  const read = await call(w.admin, path);
  expect(read.status).toBe(200);
  // The stock unit, another unit by its factor, and nothing for the item without a price.
  expect(read.body.data).toEqual({
    [`${item}:`]: 1000,
    [`${item}:${box}`]: 24_000,
  });

  // The same figure the save writes.
  const id = await create(
    w.admin,
    'quotation',
    { customer, transactionDate: today },
    { lines: { items: [{ values: { itemCode: item, uom: box, qty: 1 } }] } },
  );
  const saved = await call(w.admin, `/documents/quotation/records/${id}`);
  expect(Number((saved.body.data as unknown as Row).netTotal)).toBe(24_000);

  expect((await anonymous(testApp, path)).status).toBe(401);
  const who = await strangerOf(testApp, w);
  expect((await call(who, path)).status).toBe(403);

  // May write orders but holds no group "Giá": no price.
  const key = `noprice${randomUUID().slice(0, 8)}`;
  const authz = app.container.resolve(authorizationToken);
  const order = app.container.resolve(documentRegistryToken).get('salesOrder')!;
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: { type: 'composite', id: order.compositeId },
        actions: ['view', 'create'].map((action) => ({ action, policy: all })),
      },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  const blind = await call(who, path);
  expect([blind.status, blind.body.data]).toEqual([200, {}]);

  // A list of another currency than the document's gives nothing.
  const other = await call(w.admin, `${path}&currency=USD`);
  expect(other.body.data).toEqual({});
});

test('a unit price keeps two decimals in the database: 350 less 5% is 332.5', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await create(w.admin, 'item', {
    name: 'Nắp lẻ đồng',
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  const customer = await create(w.admin, 'customer', { name: 'Khách giá lẻ' });
  const id = await create(
    w.admin,
    'quotation',
    { customer, transactionDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              uom: w.uom,
              qty: 10000,
              priceListRate: 350,
              discountPercentage: 5,
            },
          },
        ],
      },
    },
  );
  const saved = await call(w.admin, `/documents/quotation/records/${id}`);
  const line = (saved.body.data as { lines: { items: Row[] } }).lines.items[0];
  expect([line.rate, line.netRate, line.amount].map(Number)).toEqual([
    332.5, 332.5, 3_325_000,
  ]);
});
