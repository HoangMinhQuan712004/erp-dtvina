// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612260200_items_follow_company_method.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * The valuation choices are made once at setup (owner decision 18/12/2026, docs/design/kho-fields/k1-phuong-phap.md 8): the default method
 * of the company, the inventory accounting method and the method of each item change freely until the stock ledger has its first row,
 * and never after (400 `ACCOUNTING_STOCK_METHOD_LOCKED`). There is no command to change them. Since 20/12/2026 no item takes a method of its own
 * (400 `ACCOUNTING_STOCK_METHOD_PER_COMPANY`); the migration clears the methods of the items that have no ledger row.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

interface World {
  admin: Session;
  warehouse: string;
  uom: string;
  itemGroup: string;
}

async function world(
  testApp: Parameters<typeof signIn>[0],
  app: Application,
): Promise<World> {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await call(
        admin,
        '/accounting/charts/load',
        send({ template: 'vn_tt99_2025' }),
      )
    ).status,
  ).toBe(200);
  const knex = await connectionOf(app).client<Knex>();
  const stock = await knex('accounts')
    .where('account_number', '155')
    .first('id');
  if (stock)
    await knex('companies')
      .where('id', 'main')
      .update({ default_inventory_account: stock.id });
  const mark = randomUUID().slice(0, 6);
  return {
    admin,
    uom: await create(admin, 'uom', { name: `Cái ${mark}` }),
    itemGroup: await create(admin, 'itemGroup', { name: `Nhóm ${mark}` }),
    warehouse: await create(admin, 'warehouse', { name: `Kho ${mark}` }),
  };
}

const lockedReason = (reply: { body: unknown }): boolean =>
  JSON.stringify(reply.body).includes('ACCOUNTING_STOCK_METHOD_LOCKED');

test("the company's valuation choices change before the first ledger row and are refused with 400 after it; no item takes a method of its own", async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const knex = await connectionOf(app).client<Knex>();
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: 'FIFO',
  });
  const other = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: 'FIFO',
  });
  const setCompany = (inventoryAccountingMethod: string) =>
    call(
      w.admin,
      '/accounting/company',
      send({ inventoryAccountingMethod }, 'PUT'),
    );
  const setDefault = (valuationMethod: string) =>
    call(w.admin, '/settings/stock', send({ valuationMethod }, 'PUT'));
  const setItem = (id: string, valuationMethod: string) =>
    call(
      w.admin,
      `/documents/item/records/${id}`,
      send({ values: { valuationMethod } }, 'PATCH'),
    );
  const stored = async () => ({
    inventory: (
      await knex('companies')
        .where('id', 'main')
        .first('inventory_accounting_method')
    ).inventory_accounting_method as string,
    valuation: (
      await knex('companies').where('id', 'main').first('valuation_method')
    ).valuation_method as string,
    item: (await knex('items').where('id', item).first('valuation_method'))
      .valuation_method as string,
  });

  // Before the first row: the lock is open and every choice can be corrected.
  expect(
    (await call(w.admin, '/stock/valuation/method-lock')).body.data,
  ).toMatchObject({ locked: false });
  expect((await setCompany('periodic')).status).toBe(200);
  expect((await stored()).inventory).toBe('periodic');
  expect((await setCompany('perpetual')).status).toBe(200);
  expect((await stored()).inventory).toBe('perpetual');
  expect((await setDefault('Moving Average')).status).toBe(200);
  expect((await stored()).valuation).toBe('Moving Average');
  expect((await setDefault('FIFO')).status).toBe(200);
  // Owner order 20/12/2026: no item takes a method of its own, before the first row or after it.
  const noOwn = await setItem(item, 'Moving Average');
  expect(noOwn.status).toBe(400);
  expect(noOwn.body.error?.reason).toBe('ACCOUNTING_STOCK_METHOD_PER_COMPANY');
  expect((await stored()).item).toBe('FIFO');
  // Periodic counting does not allow Moving Average (4.10): the change is refused and names the (older) item that holds it.
  await knex('items').where('id', other).update({ valuation_method: 'Moving Average' });
  const refused = await setCompany('periodic');
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_STOCK_METHOD_INVALID');
  await knex('items').where('id', other).update({ valuation_method: 'FIFO' });

  // The first ledger row.
  await connectionOf(app).transaction((tx) =>
    app.container.resolve(stockLedgerServiceToken).post(tx, {
      voucherType: 'stockTest',
      voucherId: `lock-${item}`,
      postingDate: '2026-03-05',
      postingTime: '10:00:00',
      entries: [
        {
          itemCode: item,
          warehouse: w.warehouse,
          actualQty: 5,
          incomingRate: 3,
        },
      ],
    }),
  );
  expect(
    (await call(w.admin, '/stock/valuation/method-lock')).body.data,
  ).toMatchObject({ locked: true });

  // After it: every one of the three is refused with 400 and nothing is written.
  const before = await stored();
  for (const reply of [await setCompany('periodic'), await setDefault('Moving Average')]) {
    expect(reply.status).toBe(400);
    expect(lockedReason(reply)).toBe(true);
  }
  expect((await setItem(item, 'Moving Average')).body.error?.reason).toBe('ACCOUNTING_STOCK_METHOD_PER_COMPANY');
  expect(await stored()).toEqual(before);
  // An item without ledger rows takes no method of its own either.
  expect((await setItem(other, 'Weighted Average (Period)')).status).toBe(400);
});

test('the command to change a method is gone', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  for (const path of [
    '/stock/valuation/method-changes',
    '/stock/valuation/method-changes/item',
    '/stock/valuation/method-changes/company',
    '/stock/valuation/method-changes/company-valuation',
  ])
    expect([404, 405]).toContain((await call(w.admin, path)).status);
});

test('the migration clears the own method of an item without ledger rows and keeps the one of an item that has them; down runs', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  const knex = await connectionOf(app).client<Knex>();
  const make = (name: string) =>
    create(w.admin, 'item', { name: `${name} ${randomUUID().slice(0, 6)}`, uom: w.uom, itemGroup: w.itemGroup, valuationMethod: 'Moving Average' });
  const unused = await make('Chưa có sổ');
  const used = await make('Đã có sổ');
  await connectionOf(app).transaction((tx) =>
    app.container.resolve(stockLedgerServiceToken).post(tx, {
      voucherType: 'stockTest',
      voucherId: `own-${used}`,
      postingDate: '2026-03-05',
      postingTime: '10:00:00',
      entries: [{ itemCode: used, warehouse: w.warehouse, actualQty: 5, incomingRate: 3 }],
    }),
  );
  const own = async (id: string) => (await knex('items').where('id', id).first('valuation_method')).valuation_method as string | null;
  expect(await own(unused)).toBe('Moving Average');
  const context = { connection: connectionOf(app) } as unknown as Parameters<typeof migration.up>[0];
  await migration.up(context);
  expect(await own(unused)).toBeNull();
  expect(await own(used)).toBe('Moving Average');
  // Running it again changes nothing, and `down` runs without an error (it cannot bring the cleared values back).
  await migration.up(context);
  expect(await own(used)).toBe('Moving Average');
  await expect(Promise.resolve(migration.down(context))).resolves.toBeUndefined();
  expect(await own(unused)).toBeNull();
});
