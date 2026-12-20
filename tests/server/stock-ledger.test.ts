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

import { createStandaloneServer } from '../../server/standalone.js';
import { buildStockGl } from '../../server/stock/gl.js';
import { StockClosingService } from '../../server/stock/closing.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { RepostService } from '../../server/stock/repost.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * The stock ledger (K1a): quantities and values by Moving Average and FIFO, a back-dated voucher valued again by the job, a
 * cancellation that reverses, the refusals (negative stock, closing voucher) and several writers on one pair.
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
  item: string;
  fifoItem: string;
  warehouse: string;
  uom: string;
  itemGroup: string;
}

let built: Promise<World> | undefined;
function world(testApp: Parameters<typeof signIn>[0]): Promise<World> {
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
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const item = await create(admin, 'item', {
      name: `Bình quân ${mark}`,
      uom,
      itemGroup,
      valuationMethod: 'Moving Average',
    });
    const fifoItem = await create(admin, 'item', {
      name: `Nhập trước ${mark}`,
      uom,
      itemGroup,
      valuationMethod: 'FIFO',
    });
    const warehouse = await create(admin, 'warehouse', {
      name: `Kho ${mark}`,
    });
    return { admin, item, fifoItem, warehouse, uom, itemGroup };
  })();
  return built;
}

const day = (n: number) => `2026-03-${String(n).padStart(2, '0')}`;

async function post(
  app: Application,
  w: World,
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
      entries: [
        {
          itemCode: item,
          warehouse: w.warehouse,
          actualQty: qty,
          incomingRate: rate,
        },
      ],
    }),
  );
}

/** Runs the waiting orders (the commit hook may already be running one) until none waits or runs. */
async function settle(app: Application, repost: RepostService) {
  const knex = await connectionOf(app).client<Knex>();
  for (let turn = 0; turn < 200; turn += 1) {
    await repost.runPending();
    const open = await knex('repost_item_valuations')
      .whereIn('status', ['Queued', 'In Progress'])
      .first('id');
    if (!open) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The repost orders did not finish.');
}

async function live(app: Application, w: World, item: string) {
  const knex = await connectionOf(app).client<Knex>();
  return knex('stock_ledger_entries')
    .where({ item_code: item, warehouse: w.warehouse, is_cancelled: false })
    .orderBy('posting_datetime')
    .orderBy('seq');
}

test('Moving Average: the chain, a back-dated receipt valued again, and a cancellation that reverses', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  await post(app, w, 'a1', day(1), w.item, 10, 5);
  await post(app, w, 'a2', day(2), w.item, 10, 7);
  await post(app, w, 'a3', day(3), w.item, -12);
  let rows = await live(app, w, w.item);
  expect(rows.map((row) => Number(row.qty_after_transaction))).toEqual([
    10, 20, 8,
  ]);
  expect(Number(rows[2].stock_value)).toBeCloseTo(48, 2);
  // A receipt dated between the first two: the rows after it are valued again by the job.
  await post(app, w, 'a0', day(1), w.item, 5, 20, '09:00:00');
  const repost = new RepostService({ database: () => connectionOf(app) });
  await settle(app, repost);
  rows = await live(app, w, w.item);
  expect(rows.map((row) => Number(row.qty_after_transaction))).toEqual([
    5, 15, 25, 13,
  ]);
  const bin = await (await connectionOf(app).client<Knex>())('stock_bins')
    .where({ item_code: w.item, warehouse: w.warehouse })
    .first();
  expect(Number(bin.actual_qty)).toBe(13);
  const service = app.container.resolve(stockLedgerServiceToken);
  await connectionOf(app).transaction((tx) =>
    service.cancel(tx, { voucherType: 'stockTest', voucherId: 'a0' }),
  );
  await settle(app, repost);
  rows = await live(app, w, w.item);
  expect(rows.map((row) => Number(row.qty_after_transaction))).toEqual([
    10, 20, 8,
  ]);
});

test('FIFO: the issue takes the oldest layer first', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  await post(app, w, 'f1', day(10), w.fifoItem, 10, 5);
  await post(app, w, 'f2', day(11), w.fifoItem, 10, 7);
  await post(app, w, 'f3', day(12), w.fifoItem, -12);
  const rows = await live(app, w, w.fifoItem);
  expect(Number(rows[2].stock_value)).toBeCloseTo(56, 2);
  expect(Number(rows[2].stock_value_difference)).toBeCloseTo(-64, 2);
});

test('refuses stock going below zero and a voucher on a closed day', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  await expect(
    post(app, w, 'n1', day(20), w.fifoItem, -1000),
  ).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_NEGATIVE' });
  const closing = new StockClosingService();
  const connection = connectionOf(app);
  const made = await connection.transaction((tx) =>
    closing.create(tx, { toDate: '2026-03-25' }),
  );
  await connection.transaction((tx) => closing.complete(tx, made.id));
  await expect(
    post(app, w, 'c1', day(24), w.fifoItem, 1, 5),
  ).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_CLOSED' });
  await connection.transaction((tx) => closing.cancel(tx, made.id));
  await post(app, w, 'c2', day(24), w.fifoItem, 1, 5);
});

test('several writers on one pair keep the quantity and give distinct sequence numbers', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await create(w.admin, 'item', {
    name: `Song song ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: 'Moving Average',
  });
  await Promise.all(
    Array.from({ length: 6 }, (_, index) =>
      post(app, w, `p${index}`, day(15), item, 2, 3),
    ),
  );
  const rows = await live(app, w, item);
  expect(rows.map((row) => Number(row.seq))).toEqual([1, 2, 3, 4, 5, 6]);
  expect(Number(rows[5].qty_after_transaction)).toBe(12);
});

test('the entries of a receipt debit the stock account and credit the adjustment account; a periodic company has none', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const item = await create(w.admin, 'item', {
    name: `Bút toán ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: 'FIFO',
  });
  await post(app, w, 'g1', day(5), item, 4, 25);
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();
  const number = async (id: string) =>
    (await knex('accounts').where({ id }).first('account_number')).account_number;
  const lines = await connection.transaction((tx) =>
    buildStockGl(tx, { type: 'stockTest', id: 'g1' }),
  );
  expect(lines).toHaveLength(2);
  expect(await number(lines[0].account)).toBe('156');
  expect(lines[0].debit).toBe(100);
  expect(await number(lines[1].account)).toBe('632');
  expect(lines[1].credit).toBe(100);
  await knex('companies').where({ id: 'main' }).update({ inventory_accounting_method: 'periodic' });
  expect(
    await connection.transaction((tx) => buildStockGl(tx, { type: 'stockTest', id: 'g1' })),
  ).toEqual([]);
  await knex('companies').where({ id: 'main' }).update({ inventory_accounting_method: 'perpetual' });
});

test('an item takes no valuation method of its own: the API refuses it, an older item with stock rows keeps its own', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const attempt = (valuationMethod: string) =>
    call(
      w.admin,
      `/documents/item/records`,
      send({
        values: {
          name: `Thử ${randomUUID().slice(0, 6)}`,
          uom: w.uom,
          itemGroup: w.itemGroup,
          valuationMethod,
        },
        code: `T-${randomUUID().slice(0, 12)}`,
      }),
    );
  // Owner order 20/12/2026: an item takes no method of its own, whatever the method named.
  for (const named of ['LIFO', 'FIFO', 'Specific Identification']) {
    const refused = await attempt(named);
    expect([named, refused.status]).toEqual([named, 400]);
    expect(JSON.stringify(refused.body)).toContain('ACCOUNTING_STOCK_METHOD_PER_COMPANY');
  }
  // An item made without one follows the company's method.
  const plain = await create(w.admin, 'item', {
    name: `Theo công ty ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  const knex = await connectionOf(app).client<Knex>();
  expect((await knex('items').where('id', plain).first('valuation_method')).valuation_method).toBeNull();
  // An older item that has rows in the ledger keeps its method, and nothing changes it.
  await post(app, w, 'm1', day(6), w.item, 1, 5);
  const change = await call(
    w.admin,
    `/documents/item/records/${w.item}`,
    send({ values: { valuationMethod: 'FIFO' } }, 'PATCH'),
  );
  expect(change.status).toBe(400);
  expect(JSON.stringify(change.body)).toContain('ACCOUNTING_STOCK_METHOD_PER_COMPANY');
  // Saved unchanged, the item is still accepted.
  const same = await call(
    w.admin,
    `/documents/item/records/${w.item}`,
    send({ values: { valuationMethod: 'Moving Average', description: 'ghi chú' } }, 'PATCH'),
  );
  expect(same.status).toBe(200);
});

test('Stock Settings: a frozen day is closed to a person without the role', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  const knex = await connectionOf(app).client<Knex>();
  await knex('stock_settings').where({ id: 'main' }).update({ stock_frozen_upto: '2026-03-31' });
  try {
    await expect(post(app, w, 'z1', day(28), w.fifoItem, 1, 5)).rejects.toMatchObject({
      reason: 'ACCOUNTING_STOCK_FROZEN',
    });
  } finally {
    await knex('stock_settings').where({ id: 'main' }).update({ stock_frozen_upto: null });
  }
});
