// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { StockPeriodClosingService } from '../../server/stock/period-closing.js';
import { call, connectionOf, send, step,
  enableLegacyMethods,
} from './accounting-fx-world.js';
import {
  buildScenario,
  entriesOf,
  runClosing,
  type Scenario,
} from './stock-period-closing-cases.js';

/**
 * K1c on a TT133 chart, a company that counts at the end of the period (k1-phuong-phap.md 4.4, 4.7; TT133 Điều 22 khoản 12b, Điều 60): the purchase goes to 611, the
 * issue and the count make no entry in the period, the closing writes the opening, the closing and the issue through 611 for the figures worked out by hand in
 * `stock-period-closing-cases.ts`, 611 is left with no balance, a period closed after this one keeps it shut, and two processes run a closing once.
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

let built: Promise<Scenario> | undefined;
const world = (
  app: Parameters<typeof buildScenario>[0],
  testApp: Parameters<typeof signIn>[0],
) => (built ??= buildScenario(app, testApp, 'vn_tt133_2016'));

test('the purchase goes to 611 and the issue and the count make no entry in the period', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(await entriesOf(app, w.receipt)).toEqual([
    '3388 C 2400',
    '611 D 2400',
  ]);
  expect(await entriesOf(app, w.issue)).toEqual([]);
  expect(await entriesOf(app, w.count)).toEqual([]);
});

test('the preview and the run work the figures out by hand, once, with two processes', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const preview = await call(
    w.admin,
    '/stock/period-closings/preview',
    send({ periodKind: 'month', startDate: w.first, endDate: w.last }),
  );
  expect(preview.status).toBe(200);
  const data = preview.body.data as unknown as {
    totals: Record<string, number>;
    missingCount: number;
    splits: { amount: number }[];
  };
  expect(data.missingCount).toBe(0);
  // What the card says of the count: one warehouse, counted on the last day by one voucher, one pair of item and warehouse.
  expect(data).toMatchObject({
    pairCount: 1,
    countVouchers: 1,
    warehouses: { total: 1, counted: 1 },
  });
  expect(data.totals).toMatchObject({
    openingValue: 1000,
    receiptValue: 2400,
    closingValue: 360,
    issueValue: 3040,
  });
  // Two processes ask for the run at once; the claim is one UPDATE, so one of them works it out. (A service without the hook that runs the
  // queue after the commit, so the test decides who runs.)
  const service = new StockPeriodClosingService({
    database: () => connectionOf(app),
  });
  await service.request(w.closing, null);
  const ran = await Promise.all([service.runPending(), service.runPending()]);
  expect(ran[0] + ran[1]).toBe(1);
  await runClosing(app, w.closing);
  const knex = await connectionOf(app).client<Knex>();
  const lines = await knex('stock_period_closing_items').where({
    document_id: w.closing,
  });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({ item_code: w.item });
  expect(Number(lines[0].opening_value)).toBe(1000);
  expect(Number(lines[0].closing_qty)).toBe(3);
  expect(Number(lines[0].closing_value)).toBe(360);
  expect(Number(lines[0].issue_qty)).toBe(27);
  expect(Number(lines[0].issue_value)).toBe(3040);
  const splits = await knex('stock_period_closing_splits').where({
    document_id: w.closing,
  });
  const byUse = new Map<string, number>();
  for (const row of splits) {
    const number = (await knex('accounts')
      .where({ id: row.use_account })
      .first('account_number'))!.account_number as string;
    byUse.set(number, Number(row.amount));
  }
  expect(Object.fromEntries(byUse)).toEqual({ [w.use]: 2815, 632: 225 });
});

test('the closing writes the entries of Điều 60 to 62 through 611 and leaves it with no balance, and cancelling reverses them', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await runClosing(app, w.closing);
  const approved = await step(
    w.admin,
    'stockPeriodClosing',
    w.closing,
    'submit',
  );
  expect(approved.body.error ?? approved.status).toBe(200);
  const lines = await entriesOf(app, w.closing);
  expect(lines).toEqual(
    [
      '156 C 1000',
      '156 D 360',
      '611 C 225',
      '611 C 2815',
      '611 C 360',
      '611 D 1000',
      '632 D 225',
      `${w.use} D 2815`,
    ].sort(),
  );
  // 611: the purchase (D 2400) and the closing (D 1000, C 3400) leave nothing.
  const knex = await connectionOf(app).client<Knex>();
  const buying = await knex('accounts')
    .where({ account_number: '611', is_group: false })
    .first('id');
  const sums = await knex('gl_entries')
    .where({ account: buying!.id, is_cancelled: false })
    .sum({ debit: 'debit', credit: 'credit' })
    .first();
  expect(Number(sums!.debit)).toBe(Number(sums!.credit));
  // A later period closed keeps this one shut ("mở lại kỳ chỉ khi kỳ sau chưa kết chuyển").
  const april = await call(
    w.admin,
    '/documents/stockPeriodClosing/records',
    send({
      values: {
        periodKind: 'month',
        startDate: `${w.year}-04-01`,
        endDate: `${w.year}-04-30`,
      },
    }),
  );
  expect(april.status).toBe(201);
  await knex('stock_period_closings')
    .where({ id: april.body.data!.id })
    .update({ status: 'approved' });
  expect(
    (await step(w.admin, 'stockPeriodClosing', w.closing, 'cancel')).status,
  ).not.toBe(200);
  await knex('stock_period_closings')
    .where({ id: april.body.data!.id })
    .update({ status: 'draft' });
  expect(
    (await step(w.admin, 'stockPeriodClosing', w.closing, 'cancel')).status,
  ).toBe(200);
  expect(await entriesOf(app, w.closing)).toEqual([]);
});

test('a day of a closed period is shut to stock vouchers', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await call(
    w.admin,
    '/documents/stockPeriodClosing/records',
    send({
      values: { periodKind: 'month', startDate: w.first, endDate: w.last },
    }),
  );
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  await runClosing(app, id);
  const done = await step(w.admin, 'stockPeriodClosing', id, 'submit');
  expect(done.body.error ?? done.status).toBe(200);
  const shut = await call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-receipt',
        postingDate: w.first,
        postingTime: '09:00:00',
        setPostingTime: true,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: w.item,
              qty: 1,
              tWarehouse: w.warehouse,
              basicRate: 5,
            },
          },
        ],
      },
    }),
  );
  expect(shut.status).toBe(201);
  expect(
    (await step(w.admin, 'stockEntry', shut.body.data!.id, 'submit')).status,
  ).not.toBe(200);
});

test('the coverage of a period: warehouses counted, the counts and who carried it over', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const march = {
    startDate: `${Number(w.year) - 2}-03-01`,
    endDate: `${Number(w.year) - 2}-03-31`,
  };
  const asked = await call(
    w.admin,
    '/stock/period-closings/coverage',
    send({
      periodKind: 'month',
      periods: [{ startDate: w.first, endDate: w.last }, march],
    }),
  );
  expect(asked.status).toBe(200);
  const rows = asked.body.data as unknown as {
    startDate: string;
    warehouses: { total: number; counted: number };
    countVouchers: number;
    closedByName: string | null;
    closedAt: string | null;
  }[];
  // The period the closing of the scenario was approved for: counted, and its closer is known.
  expect(rows[0]).toMatchObject({
    startDate: w.first,
    warehouses: { total: 1, counted: 1 },
    countVouchers: 1,
  });
  expect(rows[0].closedAt).toBeTruthy();
  // A period with no stock rows and no closing: nothing held, nothing counted, nobody.
  expect(rows[1]).toMatchObject({
    warehouses: { total: 0, counted: 0 },
    countVouchers: 0,
    closedByName: null,
    closedAt: null,
  });
});

test('routes: signed in with the permission, signed out, and without it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const body = {
    periodKind: 'month',
    startDate: `${w.year}-03-01`,
    endDate: `${w.year}-03-31`,
  };
  expect(
    (await call(w.admin, '/stock/period-closings/preview', send(body))).status,
  ).toBe(200);
  expect(
    (await call(w.admin, `/stock/batches?itemCode=${w.item}`)).status,
  ).toBe(200);
  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/stock/batches?itemCode=${w.item}`,
    ),
  );
  expect(anonymous.status).toBe(401);
  const created = await w.admin.fetch(
    '/users',
    send({
      name: 'Không quyền',
      username: 'khongquyenkc',
      email: 'kqkc@example.test',
      password: 'Member-test-123!',
    }),
  );
  expect(created.status).toBe(201);
  const member = await signIn(testApp, {
    username: 'khongquyenkc',
    password: 'Member-test-123!',
  });
  expect(
    (await call(member, '/stock/period-closings/preview', send(body))).status,
  ).toBe(403);
  expect(
    (
      await call(
        w.admin,
        '/stock/period-closings/coverage',
        send({
          periodKind: 'month',
          periods: [{ startDate: body.startDate, endDate: body.endDate }],
        }),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await call(
        member,
        '/stock/period-closings/coverage',
        send({
          periodKind: 'month',
          periods: [{ startDate: body.startDate, endDate: body.endDate }],
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (await call(member, `/stock/period-closings/${w.closing}/run`, send({})))
      .status,
  ).toBe(403);
  expect((await call(member, `/stock/batches?itemCode=${w.item}`)).status).toBe(
    403,
  );
});
