// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { stockMethodChangeServiceToken } from '../../server/stock/services.js';
import { call, connectionOf, create, send, type Session } from './accounting-fx-world.js';

/** The change of a method from the first day of a fiscal year (k1-phuong-phap.md 4.9): refused in the middle of a year or over stock, made from the first day. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface World {
  admin: Session;
  warehouse: string;
  uom: string;
  itemGroup: string;
}

let built: Promise<World> | undefined;
function world(testApp: Parameters<typeof signIn>[0], app: Application): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect((await call(admin, '/accounting/charts/load', send({ template: 'vn_tt99_2025' }))).status).toBe(200);
    const knex = await connectionOf(app).client<Knex>();
    const stock = await knex('accounts').where('account_number', '155').first('id');
    if (stock) await knex('companies').where('id', 'main').update({ default_inventory_account: stock.id });
    await create(admin, 'fiscalYear', { name: '2026', yearStartDate: '2026-01-01', yearEndDate: '2026-12-31' });
    const mark = randomUUID().slice(0, 6);
    return {
      admin,
      uom: await create(admin, 'uom', { name: `Cái ${mark}` }),
      itemGroup: await create(admin, 'itemGroup', { name: `Nhóm ${mark}` }),
      warehouse: await create(admin, 'warehouse', { name: `Kho ${mark}` }),
    };
  })();
  return built;
}

const newItem = (w: World, valuationMethod: string) =>
  create(w.admin, 'item', { name: `Hàng ${randomUUID().slice(0, 6)}`, uom: w.uom, itemGroup: w.itemGroup, valuationMethod });

test('the company changes its inventory method from the first day of a fiscal year, and not in the middle of one', async ({ app, testApp }) => {
  await world(testApp, app);
  const service = app.container.resolve(stockMethodChangeServiceToken);
  await expect(service.changeCompany({ toMethod: 'periodic', effectiveDate: '2026-03-01' }, null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
  });
  const changed = await service.changeCompany({ toMethod: 'periodic', effectiveDate: '2026-01-01', reason: 'Đổi chính sách' }, null);
  expect(changed).toMatchObject({ scope: 'company', fromMethod: 'perpetual', toMethod: 'periodic' });
  const knex = await connectionOf(app).client<Knex>();
  expect((await knex('companies').where('id', 'main').first('inventory_accounting_method')).inventory_accounting_method).toBe('periodic');
  await service.changeCompany({ toMethod: 'perpetual', effectiveDate: '2026-01-01' }, null);
  expect((await service.list({ scope: 'company' })).length).toBe(2);
});

test('an item changes its method from the first day of the year; a voucher from that day, or a mid-year day, refuses it', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  const service = app.container.resolve(stockMethodChangeServiceToken);
  const ledger = app.container.resolve(stockLedgerServiceToken);
  const free = await newItem(w, 'FIFO');
  await expect(service.changeItem({ itemCode: free, toMethod: 'Moving Average', effectiveDate: '2026-06-01' }, null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
  });
  await expect(service.changeItem({ itemCode: free, toMethod: 'LIFO', effectiveDate: '2026-01-01' }, null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_INVALID',
  });
  const made = await service.changeItem({ itemCode: free, toMethod: 'Moving Average', effectiveDate: '2026-01-01', reason: 'Thử' }, null);
  expect(made).toMatchObject({ scope: 'item', itemCode: free, fromMethod: 'FIFO', toMethod: 'Moving Average' });
  const knex = await connectionOf(app).client<Knex>();
  expect((await knex('items').where('id', free).first('valuation_method')).valuation_method).toBe('Moving Average');
  const used = await newItem(w, 'FIFO');
  await connectionOf(app).transaction((tx) =>
    ledger.post(tx, {
      voucherType: 'stockTest',
      voucherId: `u-${used}`,
      postingDate: '2026-03-05',
      postingTime: '10:00:00',
      entries: [{ itemCode: used, warehouse: w.warehouse, actualQty: 5, incomingRate: 3 }],
    }),
  );
  await expect(service.changeItem({ itemCode: used, toMethod: 'Moving Average', effectiveDate: '2026-01-01' }, null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_USED',
  });
  // Book Rate needs its first rate with the command.
  const book = await newItem(w, 'FIFO');
  await expect(service.changeItem({ itemCode: book, toMethod: 'Book Rate', effectiveDate: '2026-01-01' }, null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_BOOK_RATE_MISSING',
  });
  await service.changeItem({ itemCode: book, toMethod: 'Book Rate', effectiveDate: '2026-01-01', rate: 12 }, null);
  expect(Number((await knex('item_standard_costs').where({ item_code: book, kind: 'book' }).first('rate')).rate)).toBe(12);
  expect(await service.list({ itemCode: free })).toHaveLength(1);
});

test('routes: the change needs its permission', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  expect((await call(w.admin, '/stock/valuation/method-changes')).status).toBe(200);
  const item = await newItem(w, 'FIFO');
  const reply = await call(
    w.admin,
    '/stock/valuation/method-changes/item',
    send({ itemCode: item, toMethod: 'Moving Average', effectiveDate: '2026-01-01' }),
  );
  expect(reply.status).toBe(201);
  const anonymous = await testApp.fetch(new Request(`http://localhost${testApp.publicBasePath}/api/stock/valuation/method-changes`));
  expect(anonymous.status).toBe(401);
});
