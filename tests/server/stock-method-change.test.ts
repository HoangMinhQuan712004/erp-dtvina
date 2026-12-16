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

import { methodOfItem, readStockContext } from '../../server/stock/context.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { stockMethodChangeServiceToken } from '../../server/stock/services.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Session,
} from './accounting-fx-world.js';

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
function world(
  testApp: Parameters<typeof signIn>[0],
  app: Application,
): Promise<World> {
  built ??= (async () => {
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
    await create(admin, 'fiscalYear', {
      name: '2026',
      yearStartDate: '2026-01-01',
      yearEndDate: '2026-12-31',
    });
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
  create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod,
  });

test('the company changes its inventory method from the first day of a fiscal year, and not in the middle of one', async ({
  app,
  testApp,
}) => {
  await world(testApp, app);
  const service = app.container.resolve(stockMethodChangeServiceToken);
  await expect(
    service.changeCompany(
      { toMethod: 'periodic', effectiveDate: '2026-03-01' },
      null,
    ),
  ).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
  });
  const changed = await service.changeCompany(
    {
      toMethod: 'periodic',
      effectiveDate: '2026-01-01',
      reason: 'Đổi chính sách',
    },
    null,
  );
  expect(changed).toMatchObject({
    scope: 'company',
    fromMethod: 'perpetual',
    toMethod: 'periodic',
  });
  const knex = await connectionOf(app).client<Knex>();
  expect(
    (
      await knex('companies')
        .where('id', 'main')
        .first('inventory_accounting_method')
    ).inventory_accounting_method,
  ).toBe('periodic');
  await service.changeCompany(
    { toMethod: 'perpetual', effectiveDate: '2026-01-01' },
    null,
  );
  expect((await service.list({ scope: 'company' })).length).toBe(2);
});

test('an item changes its method from the first day of the year; a voucher from that day, or a mid-year day, refuses it', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const service = app.container.resolve(stockMethodChangeServiceToken);
  const ledger = app.container.resolve(stockLedgerServiceToken);
  const free = await newItem(w, 'FIFO');
  await expect(
    service.changeItem(
      {
        itemCode: free,
        toMethod: 'Moving Average',
        effectiveDate: '2026-06-01',
      },
      null,
    ),
  ).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
  });
  await expect(
    service.changeItem(
      { itemCode: free, toMethod: 'LIFO', effectiveDate: '2026-01-01' },
      null,
    ),
  ).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_INVALID',
  });
  const made = await service.changeItem(
    {
      itemCode: free,
      toMethod: 'Moving Average',
      effectiveDate: '2026-01-01',
      reason: 'Thử',
    },
    null,
  );
  expect(made).toMatchObject({
    scope: 'item',
    itemCode: free,
    fromMethod: 'FIFO',
    toMethod: 'Moving Average',
  });
  const knex = await connectionOf(app).client<Knex>();
  expect(
    (await knex('items').where('id', free).first('valuation_method'))
      .valuation_method,
  ).toBe('Moving Average');
  const used = await newItem(w, 'FIFO');
  await connectionOf(app).transaction((tx) =>
    ledger.post(tx, {
      voucherType: 'stockTest',
      voucherId: `u-${used}`,
      postingDate: '2026-03-05',
      postingTime: '10:00:00',
      entries: [
        {
          itemCode: used,
          warehouse: w.warehouse,
          actualQty: 5,
          incomingRate: 3,
        },
      ],
    }),
  );
  await expect(
    service.changeItem(
      {
        itemCode: used,
        toMethod: 'Moving Average',
        effectiveDate: '2026-01-01',
      },
      null,
    ),
  ).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_USED',
  });
  // Book Rate needs its first rate with the command.
  const book = await newItem(w, 'FIFO');
  await expect(
    service.changeItem(
      { itemCode: book, toMethod: 'Book Rate', effectiveDate: '2026-01-01' },
      null,
    ),
  ).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_BOOK_RATE_MISSING',
  });
  await service.changeItem(
    {
      itemCode: book,
      toMethod: 'Book Rate',
      effectiveDate: '2026-01-01',
      rate: 12,
    },
    null,
  );
  expect(
    Number(
      (
        await knex('item_standard_costs')
          .where({ item_code: book, kind: 'book' })
          .first('rate')
      ).rate,
    ),
  ).toBe(12);
  expect(await service.list({ itemCode: free })).toHaveLength(1);
});

test('a method set for the first day of the next year waits, is read by the posting day, and can be cancelled (Q12)', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const service = app.container.resolve(stockMethodChangeServiceToken);
  const item = await newItem(w, 'FIFO');
  // The year after the last one is offered as a day to come.
  expect((await service.dates())[0]).toMatchObject({
    startDate: '2027-01-01',
    future: true,
    id: null,
  });
  const waiting = await service.changeItem(
    { itemCode: item, toMethod: 'Moving Average', effectiveDate: '2027-01-01' },
    null,
  );
  expect(waiting).toMatchObject({
    scope: 'item',
    itemCode: item,
    fromMethod: 'FIFO',
    toMethod: 'Moving Average',
    pending: true,
  });
  const knex = await connectionOf(app).client<Knex>();
  // Nothing is written, nothing is valued again: the column keeps the old method.
  expect(
    (await knex('items').where('id', item).first('valuation_method'))
      .valuation_method,
  ).toBe('FIFO');
  // A second change for the same item waits for the first to be cancelled.
  await expect(
    service.changeItem(
      {
        itemCode: item,
        toMethod: 'Moving Average',
        effectiveDate: '2027-01-01',
      },
      null,
    ),
  ).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
  });
  // The gate reads the method of the posting day: FIFO to the last day of the year, the new one from the first day of the next.
  const context = await readStockContext(connectionOf(app));
  const row = { id: item, valuationMethod: 'FIFO' };
  expect(methodOfItem(row, context, '2026-12-31')).toBe('FIFO');
  expect(methodOfItem(row, context, '2027-01-01')).toBe('Moving Average');
  expect(methodOfItem(row, context)).toBe('FIFO');
  // The company's inventory method does not wait: the postings of a day depend on it.
  await expect(
    service.changeCompany(
      { toMethod: 'periodic', effectiveDate: '2027-01-01' },
      null,
    ),
  ).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
  });
  await service.cancel(waiting.id, null);
  expect(
    await knex('inventory_method_changes').where({ id: waiting.id }).first(),
  ).toBeUndefined();
  expect(
    methodOfItem(row, await readStockContext(connectionOf(app)), '2027-01-01'),
  ).toBe('FIFO');
  // A change already in force is history, not undone.
  const done = await service.changeItem(
    { itemCode: item, toMethod: 'Moving Average', effectiveDate: '2026-01-01' },
    null,
  );
  await expect(service.cancel(done.id, null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_METHOD_CHANGE_INVALID',
  });
});

test('the default valuation method of the company is set for a day to come, and the items that follow it read it by the day', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const service = app.container.resolve(stockMethodChangeServiceToken);
  const follower = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  const before = await readStockContext(connectionOf(app));
  const from = methodOfItem({ id: follower, valuationMethod: null }, before);
  const to = from === 'Moving Average' ? 'FIFO' : 'Moving Average';
  const view = await service.changeCompanyValuation(
    { toMethod: to, effectiveDate: '2027-01-01' },
    null,
  );
  expect(view).toMatchObject({
    scope: 'companyValuation',
    fromMethod: from,
    toMethod: to,
    pending: true,
  });
  const context = await readStockContext(connectionOf(app));
  expect(
    methodOfItem(
      { id: follower, valuationMethod: null },
      context,
      '2026-12-31',
    ),
  ).toBe(from);
  expect(
    methodOfItem(
      { id: follower, valuationMethod: null },
      context,
      '2027-01-01',
    ),
  ).toBe(to);
  // An item with a method of its own keeps it.
  expect(
    methodOfItem(
      { id: follower, valuationMethod: 'FIFO' },
      context,
      '2027-06-01',
    ),
  ).toBe('FIFO');
  await service.cancel(view.id, null);
});

test('routes: the change needs its permission', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  expect((await call(w.admin, '/stock/valuation/method-changes')).status).toBe(
    200,
  );
  const item = await newItem(w, 'FIFO');
  const reply = await call(
    w.admin,
    '/stock/valuation/method-changes/item',
    send({
      itemCode: item,
      toMethod: 'Moving Average',
      effectiveDate: '2026-01-01',
    }),
  );
  expect(reply.status).toBe(201);
  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/stock/valuation/method-changes`,
    ),
  );
  expect(anonymous.status).toBe(401);
});

test('routes: Stock Settings takes the stock fields its page sends, and a waiting change is cancelled through the API', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const put = (body: Record<string, unknown>) =>
    call(w.admin, '/settings/stock', send(body, 'PUT'));
  const saved = await put({
    allowNegativeStock: true,
    stockFrozenUptoDays: 30,
  });
  expect(saved.status).toBe(200);
  expect(saved.body).toMatchObject({
    data: { allowNegativeStock: true, stockFrozenUptoDays: 30 },
  });
  expect(
    (await put({ allowNegativeStock: false, stockFrozenUptoDays: null }))
      .status,
  ).toBe(200);
  expect((await put({ noSuchField: 1 })).status).toBe(400);
  const item = await newItem(w, 'FIFO');
  const waiting = await call(
    w.admin,
    '/stock/valuation/method-changes/item',
    send({
      itemCode: item,
      toMethod: 'Moving Average',
      effectiveDate: '2027-01-01',
    }),
  );
  expect(waiting.status).toBe(201);
  const id = (waiting.body as { data: { id: string; pending: boolean } }).data;
  expect(id.pending).toBe(true);
  expect(
    (
      await call(
        w.admin,
        `/stock/valuation/method-changes/${id.id}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await call(
        w.admin,
        `/stock/valuation/method-changes/${id.id}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(400);
});

test('the default method chosen on Thiết lập kho is the one items without a method are valued by', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const knex = await connectionOf(app).client<Knex>();
  const save = (valuationMethod: string | null) =>
    call(
      w.admin,
      '/settings/stock',
      send({ valuationMethod }, 'PUT'),
    );
  const used = async () =>
    methodOfItem(
      { id: 'nobody', valuationMethod: null },
      await readStockContext(connectionOf(app)),
      '2026-06-01',
    );
  await knex('stock_ledger_entries').delete();
  await knex('inventory_method_changes').delete();
  for (const method of ['Moving Average', 'FIFO', 'Moving Average']) {
    expect((await save(method)).status).toBe(200);
    expect(await used()).toBe(method);
  }
  // Nothing chosen: FIFO, as ERPNext.
  expect((await save(null)).status).toBe(200);
  expect(await used()).toBe('FIFO');
});
