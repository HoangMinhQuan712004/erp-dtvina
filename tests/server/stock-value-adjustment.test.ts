// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { Knex } from 'knex';
import { expect } from 'vitest';

import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { spreadValueChange } from '../../server/stock/spread.js';
import { ledgerReport } from '../../server/stock/reports.js';
import { connectionOf } from './accounting-fx-world.js';
import {
  agree,
  cancelChange,
  change,
  closeMonth,
  day,
  held,
  live,
  move,
  newItem,
  post,
  repostAll,
  settle,
  test,
  transfer,
  world,
} from './stock-value-world.js';

/**
 * A value that changes after the goods were received (mua hàng đợt 2, 4.2): every valuation method, with the goods still there, half
 * gone, all gone or moved, a price that rises, falls, or falls by more than what is left; an issue back-dated afterwards; cancel and
 * repost. After every step the ledger and the stock account say the same.
 */

const METHODS = [
  'Moving Average',
  'FIFO',
  'Specific Identification',
  'Retail',
  'Weighted Average (Period)',
  'Standard Cost',
  'Book Rate',
] as const;
const PERIOD = new Set<string>([
  'Weighted Average (Period)',
  'Standard Cost',
  'Book Rate',
]);

/** How much of the 10 received is still there, by state: what the split must follow. */
const STATES = { whole: 10, half: 5, all: 0, moved: 8 } as const;

for (const method of METHODS)
  test(`${method}: the change is shared by what is left, in every state`, async ({
    app,
    testApp,
  }) => {
    const w = await world(testApp, app);
    for (const [state, remaining] of Object.entries(STATES))
      for (const amount of [1000, -1000]) {
        const mark = `${randomUUID().slice(0, 8)}`;
        const item = await newItem(app, w, method);
        const batchNo = method === 'Specific Identification' ? 'L1' : undefined;
        const rc = `${mark}-rc`;
        await post(app, w, rc, day(2), [
          move(item, w.a, 10, rc, { incomingRate: 1000, batchNo }),
        ]);
        if (state === 'half' || state === 'all')
          await post(app, w, `${mark}-x`, day(3), [
            move(item, w.a, state === 'half' ? -5 : -10, `${mark}-x`, {
              batchNo,
            }),
          ]);
        if (state === 'moved') {
          await transfer(app, w, `${mark}-t`, day(3), item, 4, batchNo);
          await post(app, w, `${mark}-x`, day(4), [
            move(item, w.b, -2, `${mark}-x`, { batchNo }),
          ]);
        }
        await settle(app);
        const before = await agree(app, w, item, mark);

        const { result } = await change(app, w, `${mark}-c`, day(10), [
          { receipt: rc, amount },
        ]);
        await settle(app);
        const share =
          (PERIOD.has(method) && remaining > 0
            ? amount
            : (amount * remaining) / 10) + 0;
        expect([state, result.lines[0].toStock]).toEqual([state, share]);
        expect([state, await agree(app, w, item, mark)]).toEqual([
          state,
          before + share,
        ]);

        // An issue written later but dated before the change: valued at the old price, the rest keeps the change.
        const free = state === 'all' ? 0 : 1;
        if (free) {
          await post(app, w, `${mark}-bd`, day(5), [
            move(item, w.a, -1, `${mark}-bd`, { batchNo }),
          ]);
          await settle(app);
        }
        const after = await agree(app, w, item, mark);
        const bins = () =>
          live(app, item).then((rows) =>
            rows.map((row) => [
              Number(row.stock_value),
              Number(row.stock_value_difference),
              Number(row.valuation_rate),
            ]),
          );
        const figures = await bins();
        await repostAll(app, w, item);
        await repostAll(app, w, item);
        expect(await bins()).toEqual(figures);
        expect(await agree(app, w, item, mark)).toBe(after);

        await cancelChange(app, `${mark}-c`);
        await settle(app);
        await agree(app, w, item, mark);
        expect(
          (await live(app, item)).filter(
            (row) => row.value_adjustment !== null,
          ),
        ).toHaveLength(0);
      }
  });

test('a reduction larger than the value left takes all of it, the rest goes to what is gone', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  for (const method of METHODS) {
    const mark = randomUUID().slice(0, 8);
    const item = await newItem(app, w, method);
    const batchNo = method === 'Specific Identification' ? 'L1' : undefined;
    await post(app, w, `${mark}-rc`, day(2), [
      move(item, w.a, 10, `${mark}-rc`, { incomingRate: 1000, batchNo }),
    ]);
    await post(app, w, `${mark}-x`, day(3), [
      move(item, w.a, -9, `${mark}-x`, { batchNo }),
    ]);
    await settle(app);
    const left = await held(app, item);
    const { result } = await change(app, w, `${mark}-c`, day(10), [
      { receipt: `${mark}-rc`, amount: -20000 },
    ]);
    await settle(app);
    // Retail issues at the selling price, so what is left may already be worth nothing or less: nothing more is taken.
    expect([method, result.lines[0].toStock]).toEqual([
      method,
      0 - Math.max(left, 0),
    ]);
    expect([method, await agree(app, w, item, mark)]).toEqual([
      method,
      Math.min(left, 0),
    ]);
    await repostAll(app, w, item);
    expect(await agree(app, w, item, mark)).toBe(Math.min(left, 0));
  }
});

test('the issued part goes to the account of the voucher that took the layer; uneven amounts add up to the unit', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  for (const method of ['FIFO', 'Specific Identification']) {
    const mark = randomUUID().slice(0, 8);
    const item = await newItem(app, w, method);
    const batchNo = method === 'Specific Identification' ? 'L1' : undefined;
    await post(app, w, `${mark}-rc`, day(2), [
      move(item, w.a, 9, `${mark}-rc`, { incomingRate: 1000, batchNo }),
    ]);
    await transfer(app, w, `${mark}-t`, day(3), item, 3, batchNo);
    await post(
      app,
      w,
      `${mark}-x`,
      day(4),
      [move(item, w.b, -2, `${mark}-x`, { batchNo })],
      w.other,
    );
    await post(app, w, `${mark}-y`, day(5), [
      move(item, w.a, -1, `${mark}-y`, { batchNo }),
    ]);
    const { result } = await change(app, w, `${mark}-c`, day(10), [
      { receipt: `${mark}-rc`, amount: 1000 },
    ]);
    expect(result.lines[0].toStock).toBe(667);
    expect(
      Object.fromEntries(
        result.issued.map((part) => [part.account, part.amount]),
      ),
    ).toEqual({ [w.other]: 222, [w.expense]: 111 });
    // Stock is in both warehouses; each takes what it holds.
    expect(
      Object.fromEntries(
        result.adjustments.map((part) => [part.warehouse, part.amount]),
      ),
    ).toEqual({ [w.a]: 556, [w.b]: 111 });
    await settle(app);
    await agree(app, w, item, mark);
  }
});

test('many receipt lines in one call; two receipts of one item do not count the same stock twice', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const mark = randomUUID().slice(0, 8);
  const item = await newItem(app, w, 'Moving Average');
  await post(app, w, `${mark}-r1`, day(2), [
    move(item, w.a, 10, `${mark}-r1`, { incomingRate: 1000 }),
  ]);
  await post(app, w, `${mark}-r2`, day(3), [
    move(item, w.a, 10, `${mark}-r2`, { incomingRate: 1000 }),
  ]);
  await post(app, w, `${mark}-x`, day(4), [move(item, w.a, -10, `${mark}-x`)]);
  const { result } = await change(app, w, `${mark}-c`, day(10), [
    { receipt: `${mark}-r1`, amount: 500 },
    { receipt: `${mark}-r1`, amount: 100 },
    { receipt: `${mark}-r2`, amount: 1000 },
  ]);
  // 10 on hand: the first receipt takes all of it, the second finds none.
  expect(result.lines.map((line) => line.toStock)).toEqual([500, 100, 0]);
  await settle(app);
  await agree(app, w, item, mark);
});

test('rows written before the layers carried their receipt are traced once', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const mark = randomUUID().slice(0, 8);
  const item = await newItem(app, w, 'FIFO');
  await post(app, w, `${mark}-r0`, day(1), [
    move(item, w.a, 4, `${mark}-r0`, { incomingRate: 900 }),
  ]);
  await post(app, w, `${mark}-rc`, day(2), [
    move(item, w.a, 10, `${mark}-rc`, { incomingRate: 1000 }),
  ]);
  await transfer(app, w, `${mark}-t`, day(3), item, 6);
  await post(app, w, `${mark}-x`, day(4), [move(item, w.b, -5, `${mark}-x`)]);
  const knex = await connectionOf(app).client<Knex>();
  // What the ledger looked like before this migration.
  for (const row of await live(app, item))
    await knex('stock_ledger_entries')
      .where('id', row.id)
      .update({
        consumed_layers: null,
        stock_queue: row.stock_queue
          ? JSON.stringify(
              (JSON.parse(String(row.stock_queue)) as number[][]).map((layer) =>
                layer.slice(0, 2),
              ),
            )
          : null,
      });
  const value = await held(app, item);
  const { result } = await change(app, w, `${mark}-c`, day(10), [
    { receipt: `${mark}-rc`, amount: 1000 },
  ]);
  // Of the 10 received: 2 went by the transfer of the first 4 and 6 (4 old, 2 of these) and then left from B with the old ones.
  expect(result.lines[0].remainingQty).toBe(9);
  expect(result.lines[0].toStock).toBe(900);
  expect(await held(app, item)).toBe(value + 900);
  await settle(app);
  await agree(app, w, item, mark);
});

test('a change dated before rows already there: later issues are valued again', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  for (const method of METHODS) {
    const mark = randomUUID().slice(0, 8);
    const item = await newItem(app, w, method);
    const batchNo = method === 'Specific Identification' ? 'L1' : undefined;
    await post(app, w, `${mark}-rc`, day(2), [
      move(item, w.a, 10, `${mark}-rc`, { incomingRate: 1000, batchNo }),
    ]);
    await post(app, w, `${mark}-x`, day(15), [
      move(item, w.a, -5, `${mark}-x`, { batchNo }),
    ]);
    await settle(app);
    const before = await agree(app, w, item, mark);
    const { result } = await change(app, w, `${mark}-c`, day(10), [
      { receipt: `${mark}-rc`, amount: 1000 },
    ]);
    await settle(app);
    expect([method, result.lines[0].toStock]).toEqual([method, 1000]);
    const after = await agree(app, w, item, mark);
    // Layers, the running average and the batch price hand half of it to the issue that follows.
    if (['Moving Average', 'FIFO', 'Specific Identification'].includes(method))
      expect([method, after]).toEqual([method, before + 500]);
    await repostAll(app, w, item);
    await repostAll(app, w, item);
    expect([method, await agree(app, w, item, mark)]).toEqual([method, after]);
    await cancelChange(app, `${mark}-c`);
    await settle(app);
    expect([method, await agree(app, w, item, mark)]).toEqual([method, before]);
  }
});

test('an issue back-dated to before the change takes all that was left: the change moves to the cost of goods sold', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  for (const method of METHODS) {
    const mark = randomUUID().slice(0, 8);
    const item = await newItem(app, w, method);
    const batchNo = method === 'Specific Identification' ? 'L1' : undefined;
    await post(app, w, `${mark}-rc`, day(2), [
      move(item, w.a, 10, `${mark}-rc`, { incomingRate: 1000, batchNo }),
    ]);
    await post(app, w, `${mark}-x`, day(3), [
      move(item, w.a, -5, `${mark}-x`, { batchNo }),
    ]);
    await change(app, w, `${mark}-c`, day(10), [
      { receipt: `${mark}-rc`, amount: 1000 },
    ]);
    await settle(app);
    const before = await agree(app, w, item, mark);
    await post(app, w, `${mark}-bd`, day(5), [
      move(item, w.a, -5, `${mark}-bd`, { batchNo }),
    ]);
    await settle(app);
    const after = await agree(app, w, item, mark);
    if (!PERIOD.has(method)) expect([method, after]).toEqual([method, 0]);
    await repostAll(app, w, item);
    await repostAll(app, w, item);
    expect([method, await agree(app, w, item, mark)]).toEqual([method, after]);

    const service = app.container.resolve(stockLedgerServiceToken);
    const connection = connectionOf(app);
    await connection.transaction((tx) =>
      service.cancel(tx, { voucherType: 'stockTest', voucherId: `${mark}-bd` }),
    );
    await (
      await connection.client<Knex>()
    )('gl_entries')
      .where({ voucher_type: 'stockTest', voucher_no: `${mark}-bd` })
      .update({ is_cancelled: true });
    await settle(app);
    expect([method, await agree(app, w, item, mark)]).toEqual([method, before]);
    await cancelChange(app, `${mark}-c`);
    await settle(app);
    await agree(app, w, item, mark);
  }
});

test('the card shows a value row as money only, and the price of the batch follows it', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const mark = randomUUID().slice(0, 8);
  const item = await newItem(app, w, 'Specific Identification');
  await post(app, w, `${mark}-rc`, day(2), [
    move(item, w.a, 10, `${mark}-rc`, { incomingRate: 1000, batchNo: 'L1' }),
  ]);
  await post(app, w, `${mark}-x`, day(3), [
    move(item, w.a, -5, `${mark}-x`, { batchNo: 'L1' }),
  ]);
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();
  const price = async () =>
    Number(
      (await knex('batches').where({ item_code: item }).first('unit_cost'))
        .unit_cost,
    );
  await change(app, w, `${mark}-c`, day(10), [
    { receipt: `${mark}-rc`, amount: 1000 },
  ]);
  expect(await price()).toBe(1100);
  const card = () =>
    ledgerReport(connection, {
      item,
      warehouse: w.a,
      from: day(1),
      to: day(20),
      offset: 0,
      limit: 50,
      reach: { items: null, warehouses: null },
    });
  const report = await card();
  const row = report.rows.find((found) => found.voucherNo === `${mark}-c`)!;
  expect([row.inQty, row.outQty, row.valueChange, row.valueAfter]).toEqual([
    0, 0, 500, 5500,
  ]);
  expect(row.valuationRate).toBe(1100);
  expect([report.card!.closingQty, report.card!.closingValue]).toEqual([
    5, 5500,
  ]);
  expect(report.card).toMatchObject({ inValue: 10500, outValue: 5000 });
  await cancelChange(app, `${mark}-c`);
  expect(await price()).toBe(1000);
  expect((await card()).card!.closingValue).toBe(5000);
});

test('a change needs a receipt line that is in the ledger', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  await expect(
    change(app, w, randomUUID().slice(0, 8), day(10), [
      { receipt: 'no-such-voucher', amount: 100 },
    ]),
  ).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_VALUE_SOURCE' });
});

test('the statements of one call do not grow with its receipt lines', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  for (const method of ['Moving Average', 'FIFO', 'Specific Identification']) {
    const statements: number[] = [];
    for (const count of [2, 10]) {
      const mark = randomUUID().slice(0, 8);
      const item = await newItem(app, w, method);
      const batchNo = method === 'Specific Identification' ? 'L1' : undefined;
      const receipts = Array.from(
        { length: count },
        (_, at) => `${mark}-r${at}`,
      );
      for (const receipt of receipts)
        await post(app, w, receipt, day(2), [
          move(item, w.a, 10, receipt, { incomingRate: 1000, batchNo }),
        ]);
      await post(app, w, `${mark}-x`, day(3), [
        move(item, w.a, -15, `${mark}-x`, { batchNo }),
      ]);
      await settle(app);
      let seen = 0;
      const tally = (): void => {
        seen += 1;
      };
      const service = app.container.resolve(stockLedgerServiceToken);
      await connectionOf(app).transaction(async (tx) => {
        const client = await tx.client<Knex>();
        client.on('query', tally);
        await spreadValueChange(tx, service, {
          voucher: { voucherType: 'changeTest', voucherId: `${mark}-c` },
          postingDate: day(10),
          lines: receipts.map((receipt) => ({
            receipt: {
              voucherType: 'stockTest',
              voucherId: receipt,
              detailNo: `${receipt}-l`,
            },
            amount: 100,
          })),
        });
        client.removeListener('query', tally);
      });
      expect(seen).toBeGreaterThan(0);
      statements.push(seen);
    }
    expect([method, statements[1]]).toEqual([method, statements[0]]);
  }
});

test('the price of the period takes the change in, and the close gives it to the issues', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const mark = randomUUID().slice(0, 8);
  const item = await newItem(app, w, 'Weighted Average (Period)');
  await post(app, w, `${mark}-rc`, day(2), [
    move(item, w.a, 10, `${mark}-rc`, { incomingRate: 1000 }),
  ]);
  await post(app, w, `${mark}-x`, day(3), [move(item, w.a, -5, `${mark}-x`)]);
  await change(app, w, `${mark}-c`, day(10), [
    { receipt: `${mark}-rc`, amount: 1000 },
  ]);
  // All gone before the change: what the close gives the issues is not entered a second time.
  const gone = await newItem(app, w, 'Weighted Average (Period)');
  const other = randomUUID().slice(0, 8);
  await post(app, w, `${other}-rc`, day(2), [
    move(gone, w.a, 10, `${other}-rc`, { incomingRate: 1000 }),
  ]);
  await change(app, w, `${other}-c`, day(10), [
    { receipt: `${other}-rc`, amount: 1000 },
  ]);
  await post(app, w, `${other}-x`, day(5), [
    move(gone, w.a, -10, `${other}-x`),
  ]);
  await settle(app);
  await closeMonth(app, '2026-03');
  expect(await agree(app, w, gone, other)).toBe(0);
  const issue = (await live(app, item)).find(
    (row) => Number(row.actual_qty) < 0,
  )!;
  expect(Number(issue.stock_value_difference)).toBe(-5500);
  expect(await agree(app, w, item, mark)).toBe(5500);
  // The month is closed now: nothing more is written into it.
  await expect(
    change(app, w, `${mark}-d`, day(11), [
      { receipt: `${mark}-rc`, amount: 100 },
    ]),
  ).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_CLOSED' });
});
