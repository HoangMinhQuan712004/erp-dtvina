// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { checkStockItem } from '../../server/stock/item-rules.js';
import { fetchForCount } from '../../server/stock/voucher-figures.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { RepostService } from '../../server/stock/repost.js';
import { call, connectionOf, create, send, type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * K1c, Specific Identification by batch (k1-phuong-phap.md 3.1; TT99 khoản 9a, TT133 Điều 22 khoản 8a): an issue leaves at the cost of the batch it
 * names, one batch has one price, no batch goes below zero, a valuation again keeps the price of each batch, and a cancellation gives the
 * batch back.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

interface World {
  admin: Session;
  item: string;
  warehouse: string;
  other: string;
}

let built: Promise<World> | undefined;
function world(testApp: Parameters<typeof signIn>[0]): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect((await call(admin, '/accounting/charts/load', send({ template: 'vn_tt99_2025' }))).status).toBe(200);
    await create(admin, 'fiscalYear', { name: '2026', yearStartDate: '2026-01-01', yearEndDate: '2026-12-31' });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
    const item = await create(admin, 'item', {
      name: `Đích danh ${mark}`,
      uom,
      itemGroup,
      valuationMethod: 'Specific Identification',
      hasBatchNo: true,
    });
    const warehouse = await create(admin, 'warehouse', { name: `Kho ${mark}` });
    const other = await create(admin, 'warehouse', { name: `Kho hai ${mark}` });
    return { admin, item, warehouse, other };
  })();
  return built;
}

const day = (n: number) => `2026-04-${String(n).padStart(2, '0')}`;

async function post(
  app: Application,
  w: World,
  id: string,
  date: string,
  qty: number,
  batchNo: string | null,
  rate = 0,
  extra: { negative?: boolean; time?: string } = {},
) {
  const service = app.container.resolve(stockLedgerServiceToken);
  return connectionOf(app).transaction((tx) =>
    service.post(tx, {
      voucherType: 'stockTest',
      voucherId: id,
      postingDate: date,
      postingTime: extra.time ?? '10:00:00',
      allowNegativeStock: extra.negative,
      entries: [{ itemCode: w.item, warehouse: w.warehouse, actualQty: qty, incomingRate: rate, batchNo }],
    }),
  );
}

async function bin(app: Application, w: World, batchNo: string) {
  const knex = await connectionOf(app).client<Knex>();
  return knex('stock_batch_bins').where({ item_code: w.item, warehouse: w.warehouse, batch_no: batchNo }).first();
}

async function settle(app: Application) {
  const repost = new RepostService({ database: () => connectionOf(app) });
  const knex = await connectionOf(app).client<Knex>();
  for (let turn = 0; turn < 200; turn += 1) {
    await repost.runPending();
    if (!(await knex('repost_item_valuations').whereIn('status', ['Queued', 'In Progress']).first('id'))) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The repost orders did not finish.');
}

test('an issue leaves at the cost of its batch, and the bins follow the ledger', async ({ app, testApp }) => {
  const w = await world(testApp);
  await post(app, w, 'b1', day(1), 10, 'A', 5);
  await post(app, w, 'b2', day(2), 10, 'B', 7);
  const outB = await post(app, w, 'b3', day(3), -4, 'B');
  expect(outB[0].stockValueDifference).toBeCloseTo(-28, 2);
  const outA = await post(app, w, 'b4', day(4), -4, 'A');
  expect(outA[0].stockValueDifference).toBeCloseTo(-20, 2);
  expect(Number((await bin(app, w, 'A')).actual_qty)).toBe(6);
  expect(Number((await bin(app, w, 'A')).stock_value)).toBeCloseTo(30, 2);
  expect(Number((await bin(app, w, 'B')).valuation_rate)).toBeCloseTo(7, 6);
  const knex = await connectionOf(app).client<Knex>();
  const pair = await knex('stock_bins').where({ item_code: w.item, warehouse: w.warehouse }).first();
  expect(Number(pair.stock_value)).toBeCloseTo(72, 2);
  // The whole of a batch leaves at exactly its value: no dust stays.
  const rest = await post(app, w, 'b5', day(5), -6, 'A');
  expect(rest[0].stockValueDifference).toBeCloseTo(-30, 2);
  expect(Number((await bin(app, w, 'A')).stock_value)).toBe(0);
});

test('refuses a row with no batch, an unknown batch, a batch with too little and a second price for a batch', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp);
  await post(app, w, 'r1', day(10), 5, 'R', 9);
  await expect(post(app, w, 'r2', day(11), -1, null)).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_BATCH_REQUIRED' });
  await expect(post(app, w, 'r3', day(11), -1, 'nope')).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_BATCH_UNKNOWN' });
  // Not even the "allow negative stock" of the voucher lets a batch go below zero.
  await expect(post(app, w, 'r4', day(11), -6, 'R', 0, { negative: true })).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_BATCH_SHORTAGE',
  });
  await expect(post(app, w, 'r5', day(11), 5, 'R', 10)).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_BATCH_RATE' });
  // The same price goes into the batch.
  await post(app, w, 'r6', day(11), 5, 'R', 9);
  expect(Number((await bin(app, w, 'R')).actual_qty)).toBe(10);
});

test('a back-dated receipt and a cancellation keep the price of each batch', async ({ app, testApp }) => {
  const w = await world(testApp);
  await post(app, w, 'p1', day(15), 10, 'P', 7);
  await post(app, w, 'p2', day(17), -8, 'P');
  await post(app, w, 'p0', day(15), 5, 'P', 7, { time: '08:00:00' });
  await settle(app);
  const knex = await connectionOf(app).client<Knex>();
  const out = await knex('stock_ledger_entries').where({ voucher_no: 'p2', is_cancelled: false }).first();
  expect(Number(out.stock_value_difference)).toBeCloseTo(-56, 2);
  expect(Number(out.outgoing_rate)).toBeCloseTo(7, 6);
  expect(Number((await bin(app, w, 'P')).actual_qty)).toBe(7);
  const service = app.container.resolve(stockLedgerServiceToken);
  await connectionOf(app).transaction((tx) => service.cancel(tx, { voucherType: 'stockTest', voucherId: 'p2' }));
  await settle(app);
  expect(Number((await bin(app, w, 'P')).actual_qty)).toBe(15);
  expect(Number((await bin(app, w, 'P')).stock_value)).toBeCloseTo(105, 2);
});

test('a transfer carries the batch and the cost of its issue to the other warehouse', async ({ app, testApp }) => {
  const w = await world(testApp);
  await post(app, w, 't1', day(20), 10, 'T', 3);
  const service = app.container.resolve(stockLedgerServiceToken);
  await connectionOf(app).transaction((tx) =>
    service.post(tx, {
      voucherType: 'stockTest',
      voucherId: 't2',
      postingDate: day(21),
      postingTime: '10:00:00',
      entries: [
        { itemCode: w.item, warehouse: w.warehouse, actualQty: -4, batchNo: 'T', voucherDetailNo: 'd1' },
        { itemCode: w.item, warehouse: w.other, actualQty: 4, batchNo: 'T', incomingRateFromIndex: 0, voucherDetailNo: 'd1' },
      ],
    }),
  );
  const knex = await connectionOf(app).client<Knex>();
  const there = await knex('stock_batch_bins').where({ item_code: w.item, warehouse: w.other, batch_no: 'T' }).first();
  expect(Number(there.actual_qty)).toBe(4);
  expect(Number(there.valuation_rate)).toBeCloseTo(3, 6);
});

test('Specific Identification is refused for an item that is not kept by batch (an older item that holds it), and no new item takes a method', async ({ app, testApp }) => {
  await world(testApp);
  const older = { valuationMethod: 'Specific Identification', hasBatchNo: false };
  await expect(
    connectionOf(app).transaction((tx) => checkStockItem(tx, undefined, older, older)),
  ).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_BATCH_NOT_TRACKED' });
  await expect(
    connectionOf(app).transaction((tx) => checkStockItem(tx, undefined, { valuationMethod: 'Specific Identification', hasBatchNo: true })),
  ).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_METHOD_PER_COMPANY' });
});

test('"Lấy hàng từ kho" brings an item kept by batch one row per batch, with the batch quantity and cost (ERPNext get_items)', async ({ app, testApp }) => {
  const w = await world(testApp);
  const service = app.container.resolve(stockLedgerServiceToken);
  await connectionOf(app).transaction((tx) =>
    service.post(tx, {
      voucherType: 'stockTest',
      voucherId: 'f1',
      postingDate: day(25),
      postingTime: '10:00:00',
      entries: [
        { itemCode: w.item, warehouse: w.other, actualQty: 6, incomingRate: 4, batchNo: 'F1' },
        { itemCode: w.item, warehouse: w.other, actualQty: 3, incomingRate: 9, batchNo: 'F2' },
      ],
    }),
  );
  const fetched = await fetchForCount(connectionOf(app), { warehouse: w.other });
  const mine = fetched.rows.filter((row) => row.itemCode === w.item && row.batchNo?.startsWith('F'));
  expect(mine.map((row) => [row.batchNo, row.bookQty, row.valuationRate])).toEqual([
    ['F1', 6, 4],
    ['F2', 3, 9],
  ]);
});

test('a count holds one row per batch of the same item and warehouse, and refuses the same batch twice', async ({ app, testApp }) => {
  const w = await world(testApp);
  await post(app, w, 'c1', day(26), 5, 'C1', 2);
  await post(app, w, 'c2', day(26), 5, 'C2', 3, { time: '11:00:00' });
  const line = (batchNo: string) => ({ values: { itemCode: w.item, warehouse: w.warehouse, batchNo, qty: 5 } });
  const head = { purpose: 'stockReconciliation', postingDate: day(27), postingTime: '09:00:00', setPostingTime: true };
  const two = await call(w.admin, '/documents/stockReconciliation/records', send({ values: head, lines: { items: [line('C1'), line('C2')] } }));
  expect(two.status).toBe(201);
  const twice = await call(w.admin, '/documents/stockReconciliation/records', send({ values: head, lines: { items: [line('C1'), line('C1')] } }));
  expect(twice.status).toBe(400);
  expect(JSON.stringify(twice.body)).toContain('ACCOUNTING_STOCK_COUNT_DUPLICATE');
});

test('the book figure of a count line of a batch is the batch, not the pair', async ({ app, testApp }) => {
  const w = await world(testApp);
  await post(app, w, 'd1', day(28), 5, 'D1', 2);
  await post(app, w, 'd2', day(28), 5, 'D2', 8, { time: '11:00:00' });
  const made = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: { purpose: 'stockReconciliation', postingDate: day(29), postingTime: '09:00:00', setPostingTime: true },
      lines: { items: [{ values: { itemCode: w.item, warehouse: w.warehouse, batchNo: 'D2', qty: 4 } }] },
    }),
  );
  expect(made.status).toBe(201);
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('stock_reconciliation_items').where({ document_id: made.body.data!.id }).first();
  expect(Number(row.current_qty)).toBe(5);
  expect(Number(row.current_valuation_rate)).toBeCloseTo(8, 6);
  expect(Number(row.amount_difference)).toBeCloseTo(-8, 2);
  // After the approval the figures stay the batch's, not the pair's running totals (D1 holds 5 at 2 too).
  const submitted = await call(w.admin, `/documents/stockReconciliation/records/${made.body.data!.id}/transitions/submit`, send({}));
  expect(submitted.status).toBe(200);
  const after = await knex('stock_reconciliation_items').where({ document_id: made.body.data!.id }).first();
  expect(Number(after.current_qty)).toBe(5);
  expect(Number(after.current_valuation_rate)).toBeCloseTo(8, 6);
  expect(Number(after.amount_difference)).toBeCloseTo(-8, 2);
});

test('a receipt line that names no batch gets the next number of the lot pattern in Đánh số chứng từ (LO and five digits), kept on the line', async ({ testApp, app }) => {
  const w = await world(testApp);
  const made = await call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: { stockEntryType: 'stock-entry-type-receipt', postingDate: day(30) },
      lines: { items: [{ values: { itemCode: w.item, qty: 4, tWarehouse: w.warehouse, basicRate: 7 } }] },
    }),
  );
  expect(made.status).toBe(201);
  const submitted = await call(w.admin, `/documents/stockEntry/records/${made.body.data!.id}/transitions/submit`, send({}));
  expect(submitted.status).toBe(200);
  const knex = await connectionOf(app).client<Knex>();
  const line = await knex('stock_entry_items').where({ document_id: made.body.data!.id }).first();
  // Since K57b the lot number comes from the numbering page (type `batch`, prefix LO), not from ERPNext's random seven characters.
  expect(String(line.batch_no)).toMatch(/^LO\d{5}$/u);
  const lot = await knex('batches').where({ item_code: w.item, name: line.batch_no }).first();
  expect(Number(lot.unit_cost)).toBeCloseTo(7, 6);
  // The batch keeps the number people read on the receipt, not the id of its row.
  expect(String(lot.receipt_voucher_no)).toMatch(/^PNK-/u);
});
