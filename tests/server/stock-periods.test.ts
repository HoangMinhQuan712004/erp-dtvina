// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { buildStockGl } from '../../server/stock/gl.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { RepostService } from '../../server/stock/repost.js';
import {
  stockPeriodServiceToken,
  stockRatesServiceToken,
} from '../../server/stock/services.js';
import { call, connectionOf, create, send, type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * The valuation methods of K1b: the period price (3.3, hand numbers), the book rate with its factor (3.7), Retail with its margin
 * lookup, the close of a period (counter accounts, run twice, previous month open, back-dated write), and the routes.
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
  other: string;
  waItem: string;
  bookItem: string;
  retailItem: string;
  maItem: string;
  uom: string;
  itemGroup: string;
}

let built: Promise<World> | undefined;
function world(testApp: Parameters<typeof signIn>[0], app: Application): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'vn_tt99_2025' }))).status,
    ).toBe(200);
    const knex = await connectionOf(app).client<Knex>();
    // Stock kept on 155 (finished goods): every method of the circular is open to it.
    const stock = await knex('accounts').where('account_number', '155').first('id');
    if (stock) await knex('companies').where('id', 'main').update({ default_inventory_account: stock.id });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
    const item = (name: string, valuationMethod: string) =>
      create(admin, 'item', { name: `${name} ${mark}`, uom, itemGroup, valuationMethod });
    const waItem = await item('Cuối kỳ', 'Weighted Average (Period)');
    const bookItem = await item('Hạch toán', 'Book Rate');
    const retailItem = await item('Bán lẻ', 'Retail');
    const maItem = await item('Bình quân', 'Moving Average');
    const warehouse = await create(admin, 'warehouse', { name: `Kho ${mark}` });
    const other = await create(admin, 'warehouse', { name: `Kho phụ ${mark}` });
    return { admin, warehouse, other, waItem, bookItem, retailItem, maItem, uom, itemGroup };
  })();
  return built;
}

async function post(
  app: Application,
  warehouse: string,
  id: string,
  postingDate: string,
  item: string,
  qty: number,
  rate = 0,
  time = '10:00:00',
) {
  const service = app.container.resolve(stockLedgerServiceToken);
  return connectionOf(app).transaction((tx) =>
    service.post(tx, {
      voucherType: 'stockTest',
      voucherId: id,
      postingDate,
      postingTime: time,
      entries: [{ itemCode: item, warehouse, actualQty: qty, incomingRate: rate }],
    }),
  );
}

async function settle(app: Application) {
  const repost = new RepostService({ database: () => connectionOf(app) });
  const knex = await connectionOf(app).client<Knex>();
  for (let turn = 0; turn < 200; turn += 1) {
    await repost.runPending();
    const open = await knex('repost_item_valuations').whereIn('status', ['Queued', 'In Progress']).first('id');
    if (!open) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The repost orders did not finish.');
}

const rowsOf = async (app: Application, item: string) =>
  (await connectionOf(app).client<Knex>())('stock_ledger_entries')
    .where({ item_code: item, is_cancelled: false })
    .orderBy('posting_datetime')
    .orderBy('seq');

async function close(app: Application, period: string) {
  const service = app.container.resolve(stockPeriodServiceToken);
  await service.request(period, null);
  // The commit hook of the provider may already be running the month: wait for it to end.
  for (let turn = 0; turn < 400; turn += 1) {
    await service.runPending();
    const view = await service.get(period);
    if (view.status === 'Closed' || view.status === 'Failed') break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await settle(app);
  const view = await service.get(period);
  if (view.status !== 'Closed') throw new Error(`period ${period}: ${JSON.stringify(view)}`);
  return view;
}

test('January: a month with receipts only closes, so February has a closed month before it', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  await app.container.resolve(stockRatesServiceToken).createCost(
    { itemCode: w.bookItem, kind: 'book', rate: 10, effectiveDate: '2026-01-01' },
    null,
  );
  await post(app, w.warehouse, 'wa-open', '2026-01-15', w.waItem, 100, 10.5);
  await post(app, w.warehouse, 'bk-open', '2026-01-15', w.bookItem, 100, 10.5);
  const view = await close(app, '2026-01');
  expect(view.status).toBe('Closed');
});

test('February: 3.3 and 3.7 to the đồng, the entries on the right accounts, a second run changes nothing', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  for (const item of [w.waItem, w.bookItem]) {
    // 50 out of the opening 100, then 200 in at 11.5 (value 2.300), then 100 out: 150 issued in all.
    await post(app, w.warehouse, `${item}-o1`, '2026-02-03', item, -50);
    await post(app, w.warehouse, `${item}-i1`, '2026-02-05', item, 200, 11.5);
    await post(app, w.warehouse, `${item}-o2`, '2026-02-20', item, -100);
  }
  const service = app.container.resolve(stockPeriodServiceToken);
  const preview = await service.preview('2026-02');
  expect(JSON.stringify(preview)).toContain(w.waItem);
  const view = await close(app, '2026-02');
  expect(view.status).toBe('Closed');
  const knex = await connectionOf(app).client<Knex>();
  for (const [item, factor] of [
    [w.waItem, undefined],
    [w.bookItem, 3350 / 3000],
  ] as const) {
    const rows = (await rowsOf(app, item)).filter((row) => Number(row.actual_qty) < 0);
    const issued = rows.reduce((sum, row) => sum + Math.abs(Number(row.stock_value_difference)), 0);
    expect(Math.round(issued)).toBe(1675);
    expect(rows.every((row) => !(row.is_provisional_rate === true || row.is_provisional_rate === 1))).toBe(true);
    const last = (await rowsOf(app, item)).at(-1)!;
    expect(Math.round(Number(last.stock_value))).toBe(1675);
    const done = await knex('stock_valuation_period_items').where({ period: '2026-02', item_code: item }).first();
    expect(done).toBeTruthy();
    if (factor) expect(Number(done.factor)).toBeCloseTo(factor, 5);
  }
  // The entries of the last issue are the final ones: the stock account is credited, the adjustment account debited.
  const lines = await connectionOf(app).transaction((tx) => buildStockGl(tx, { type: 'stockTest', id: `${w.waItem}-o2` }));
  expect(lines).toHaveLength(2);
  const issue = (await rowsOf(app, w.waItem)).find((row) => row.voucher_no === `${w.waItem}-o2`)!;
  expect(lines.find((line) => line.credit > 0)!.credit).toBeCloseTo(Math.abs(Number(issue.stock_value_difference)), 2);
  // A second run, and a second request, change no row.
  const snapshot = JSON.stringify(await rowsOf(app, w.waItem));
  await service.run('2026-02');
  expect(JSON.stringify(await rowsOf(app, w.waItem))).toBe(snapshot);
  expect((await service.get('2026-02')).status).toBe('Closed');
});

test('a write dated in a closed month is refused', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  await expect(post(app, w.warehouse, 'late', '2026-02-10', w.waItem, 1, 5)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_CLOSED',
  });
});

test('Retail: the margin by day, a warehouse without one and an item without a price block the issue', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  const rates = app.container.resolve(stockRatesServiceToken);
  const knex = await connectionOf(app).client<Knex>();
  await knex('items').where('id', w.retailItem).update({ standard_price: 100 });
  await rates.createMargin({ warehouse: w.warehouse, marginPercent: 10, effectiveFrom: '2026-03-01' }, null);
  await rates.createMargin({ warehouse: w.warehouse, marginPercent: 25, effectiveFrom: '2026-03-10' }, null);
  await post(app, w.warehouse, 'r-in', '2026-03-02', w.retailItem, 10, 50);
  await post(app, w.warehouse, 'r-o1', '2026-03-05', w.retailItem, -2);
  await post(app, w.warehouse, 'r-o2', '2026-03-12', w.retailItem, -2);
  const rows = (await rowsOf(app, w.retailItem)).filter((row) => Number(row.actual_qty) < 0);
  expect(rows.map((row) => Number(row.stock_value_difference))).toEqual([-180, -150]);
  expect(rows.map((row) => Number(row.retail_price))).toEqual([100, 100]);
  // A warehouse with no margin row: the issue is refused with its own reason.
  await post(app, w.other, 'r-in2', '2026-03-02', w.retailItem, 5, 50);
  await expect(post(app, w.other, 'r-o3', '2026-03-06', w.retailItem, -1)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_RETAIL_MARGIN_MISSING',
  });
  // A margin on the group warehouse above is found from the warehouse below.
  const group = await create(w.admin, 'warehouse', { name: `Nhóm kho ${randomUUID().slice(0, 6)}`, isGroup: true });
  const child = await create(w.admin, 'warehouse', { name: `Kho con ${randomUUID().slice(0, 6)}`, parentWarehouse: group });
  await rates.createMargin({ warehouse: group, marginPercent: 20, effectiveFrom: '2026-03-01' }, null);
  await post(app, child, 'r-in3', '2026-03-02', w.retailItem, 5, 50);
  await post(app, child, 'r-o4', '2026-03-06', w.retailItem, -1);
  const viaParent = (await rowsOf(app, w.retailItem)).find((row) => row.voucher_no === 'r-o4')!;
  expect(Number(viaParent.stock_value_difference)).toBe(-80);
  // No price: the item is refused where it has none.
  await knex('items').where('id', w.retailItem).update({ standard_price: 0 });
  await post(app, w.warehouse, 'r-in4', '2026-03-13', w.retailItem, 5, 50);
  await expect(post(app, w.warehouse, 'r-o5', '2026-03-14', w.retailItem, -1)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_RETAIL_PRICE_MISSING',
  });
});

test('a month cannot close while the one before is open', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  await post(app, w.warehouse, 'apr', '2026-04-02', w.maItem, 1, 5);
  const service = app.container.resolve(stockPeriodServiceToken);
  await expect(service.request('2026-04', null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN',
  });
});

test('routes: signed in with the permission, signed out, and without it', async ({ app, testApp }) => {
  const w = await world(testApp, app);
  const url = '/stock/valuation/periods';
  const ok = await call(w.admin, url);
  expect(ok.status).toBe(200);
  const preview = await call(w.admin, '/stock/valuation/periods/2026-02/preview');
  expect(preview.status).toBe(200);
  const margins = await call(w.admin, '/stock/valuation/retail-margins');
  expect(margins.status).toBe(200);
  const bad = await call(w.admin, '/stock/valuation/periods/2026-13');
  expect(bad.status).toBe(400);
  const anonymous = await testApp.fetch(new Request(`http://localhost${testApp.publicBasePath}/api${url}`));
  expect(anonymous.status).toBe(401);
  const created = await w.admin.fetch(
    '/users',
    send({ name: 'Không quyền', username: 'khongquyen', email: 'kq@example.test', password: 'Member-test-123!' }),
  );
  expect(created.status).toBe(201);
  const member = await signIn(testApp, { username: 'khongquyen', password: 'Member-test-123!' });
  for (const path of [url, '/stock/valuation/retail-margins', '/stock/valuation/standard-costs', '/stock/valuation/method-lock']) {
    expect((await call(member, path)).status).toBe(403);
  }
  expect((await call(member, '/stock/valuation/periods/2026-04/close', send({}))).status).toBe(403);
});
