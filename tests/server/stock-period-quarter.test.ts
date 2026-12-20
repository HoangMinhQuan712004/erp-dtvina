// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';
import type { Knex } from 'knex';

import { createStandaloneServer } from '../../server/standalone.js';
import { stockPeriodServiceToken } from '../../server/stock/services.js';
import { connectionOf,
  enableLegacyMethods,
} from './accounting-fx-world.js';
import {
  b9Figures,
  close,
  kindWorld,
  post,
  postB9,
  rowsOf,
  settle,
} from './stock-period-kind-world.js';

/**
 * Loại công ty, đợt 3: the price closed by the quarter. A fiscal year that starts on 01/04/2026 makes April to June the first quarter `2026-Q1`.
 * The example B9 of k7: by the quarter the issues are worth 3.037.500 and the stock 1.462.500 (price 4.500.000 / 400 = 11.250), 4.500.000 in all;
 * the whole quarter is opened and shut as one.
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

test('B9 by the quarter of a fiscal year from 01/04, the whole quarter shut and opened again', async ({
  app,
  testApp,
}) => {
  const w = await kindWorld(testApp, app, [
    { name: '2026', start: '2026-04-01', end: '2027-03-31' },
  ]);
  const knex = await connectionOf(app).client<Knex>();
  await knex('companies')
    .where('id', 'main')
    .update({ valuation_period_kind: 'quarter' });
  await postB9(app, w);
  const service = app.container.resolve(stockPeriodServiceToken);

  // The quarters of the ledger: the first holds April and May, in the fiscal year that starts on 01/04.
  const list = await service.list();
  expect(list.at(-1)).toMatchObject({
    period: '2026-Q1',
    periodKind: 'quarter',
    startDate: '2026-04-01',
    endDate: '2026-06-30',
    status: 'Open',
  });
  // A month, or a quarter by the calendar year, is not a period of this company.
  await expect(service.request('2026-04', null)).rejects.toMatchObject({
    reason: 'ACCOUNTING_STOCK_PERIOD_INVALID',
  });
  // The quarter is not over before its last day, and a quarter after it waits for it.
  expect((await service.blockers('2026-Q2')).map((b) => b.reason)).toContain(
    'ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN',
  );

  // What closing would change, by month: the entries are written on the day of each issue, so April and May both change (T1 +87.500, T2 −42.000).
  const preview = await service.preview('2026-Q1');
  expect(preview).toMatchObject({ periodKind: 'quarter', subKind: 'month' });
  expect(
    preview.subPeriods.map((part) => [
      part.period,
      part.rows,
      Math.round(part.provisionalValue),
      Math.round(part.finalValue),
      Math.round(part.delta),
    ]),
  ).toEqual([
    ['2026-04', 1, 1_600_000, 1_687_500, 87_500],
    ['2026-05', 1, 1_392_000, 1_350_000, -42_000],
  ]);
  // The open quarter says where its provisional rows are, and the facts under the three choices are the company's own.
  expect(list.at(-1)!.subRows).toEqual([
    { period: '2026-04', rows: 1 },
    { period: '2026-05', rows: 1 },
  ]);
  const facts = await service.kindFacts();
  expect(facts).toMatchObject({
    items: 1,
    provisionalRows: 2,
    provisionalSince: '2026-04-10',
  });
  expect(facts.kinds.quarter.ended[0]).toBe('2026-Q1');
  expect(facts.kinds.month.ended.slice(0, 2)).toEqual(['2026-04', '2026-05']);
  expect(facts.kinds.year.current.period).toBe('2026');

  // A stock being valued again blocks the close and says which voucher and day.
  const now = new Date();
  await knex('repost_item_valuations').insert({
    id: 'repost-wait-1',
    based_on: 'Item and Warehouse',
    item_code: w.item,
    warehouse: 'wh-test',
    posting_date: '2026-05-20',
    posting_time: '10:00:00',
    status: 'Queued',
    allow_negative_stock: true,
    dedupe_key: 'repost-wait-1',
    reason: 'test',
    voucher_no: 'PNK-2026-00093',
    created_at: now,
    updated_at: now,
  });
  const blocker = (await service.blockers('2026-Q1')).find(
    (b) => b.reason === 'ACCOUNTING_STOCK_REPOST_PENDING',
  );
  expect(blocker?.metadata).toEqual({
    orders: 1,
    voucherNo: 'PNK-2026-00093',
    postingDate: '2026-05-20',
  });
  await knex('repost_item_valuations').where({ id: 'repost-wait-1' }).delete();

  const view = await close(app, '2026-Q1');
  expect(view).toMatchObject({
    status: 'Closed',
    periodKind: 'quarter',
    startDate: '2026-04-01',
    endDate: '2026-06-30',
  });
  expect(await b9Figures(app, w)).toEqual({
    issued: 3_037_500,
    stock: 1_462_500,
    qty: 130,
  });
  expect(3_037_500 + 1_462_500).toBe(4_500_000);
  const done = await knex('stock_valuation_period_items')
    .where({ period: '2026-Q1', item_code: w.item })
    .first();
  expect(Number(done.period_rate)).toBe(11_250);
  expect(
    await knex('stock_valuation_periods')
      .where({ period: '2026-Q1' })
      .first('period_kind'),
  ).toMatchObject({ period_kind: 'quarter' });
  // The issues of both months carry the price of the quarter.
  const issues = (await rowsOf(app, w.item)).filter(
    (row) => Number(row.actual_qty) < 0,
  );
  expect(issues.map((row) => Number(row.period_rate))).toEqual([
    11_250, 11_250,
  ]);

  // The whole quarter is shut: a write on any of its days, in June as in April, is refused.
  for (const day of ['2026-04-02', '2026-06-20', '2026-06-30'])
    await expect(post(app, w, `late-${day}`, day, 1, 5)).rejects.toMatchObject({
      reason: 'ACCOUNTING_STOCK_CLOSED',
    });
  // The first day of the next quarter is open.
  await post(app, w, 'next-quarter', '2026-07-01', 1, 5);
  await settle(app);

  // The next quarter needs this one closed, and this one cannot open while the next is closed (it is not: only a later one can stop it).
  expect(
    (await service.blockers('2026-Q2')).map((b) => b.reason),
  ).not.toContain('ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN');

  // Opening it again opens the whole quarter: the issues are provisional again and a day of June can be written.
  const opened = await service.reopen('2026-Q1', null);
  expect(opened.status).toBe('Open');
  await settle(app);
  const again = (await rowsOf(app, w.item)).filter(
    (row) => Number(row.actual_qty) < 0 && row.voucher_no.startsWith('b9-'),
  );
  expect(
    again.every(
      (row) =>
        row.period_rate === null &&
        (row.is_provisional_rate === true || row.is_provisional_rate === 1),
    ),
  ).toBe(true);
  expect(
    Number(
      (await knex('stock_valuation_period_items')
        .where({ period: '2026-Q1' })
        .count({ n: 'id' })
        .first())!.n,
    ),
  ).toBe(0);
  await post(app, w, 'june-again', '2026-06-20', 1, 5);

  // Closed once more, the numbers of the example are the same (the extra receipt of June is a receipt of the quarter: the price moves with it).
  await close(app, '2026-Q1');
  expect((await service.get('2026-Q1')).status).toBe('Closed');
});
