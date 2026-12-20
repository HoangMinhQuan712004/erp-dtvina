// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';
import type { Knex } from 'knex';

import { createStandaloneServer } from '../../server/standalone.js';
import { stockPeriodServiceToken } from '../../server/stock/services.js';
import { call, connectionOf, send,
  enableLegacyMethods,
} from './accounting-fx-world.js';
import { b9Figures, close, kindWorld, postB9 } from './stock-period-kind-world.js';

/**
 * Loại công ty, đợt 3: the period of the average price (month, quarter, year) is chosen once and locks with the first close (owner decision
 * 18/12/2026): it saves until a period is closed, then 400 `ACCOUNTING_STOCK_PERIOD_KIND_LOCKED`; there is no command to change it. The month
 * of the example B9 of k7 (the price of the month, T1 10.666,67 and T2 11.600) is closed on the way.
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

const reason = (reply: { body: unknown }): unknown =>
  (reply.body as { error?: { reason?: string } }).error?.reason;

test('the period of the price saves before the first close, and the first close locks it', async ({ app, testApp }) => {
  const w = await kindWorld(testApp, app);
  const knex = await connectionOf(app).client<Knex>();
  const setKind = (valuationPeriodKind: string) =>
    call(w.admin, '/accounting/company', send({ valuationPeriodKind }, 'PUT'));
  const stored = async () =>
    (await knex('companies').where('id', 'main').first('valuation_period_kind')).valuation_period_kind as string;

  // The default is the month; the company screen reads it.
  expect(await stored()).toBe('month');
  expect((await call(w.admin, '/accounting/company')).body.data).toMatchObject({ valuationPeriodKind: 'month' });
  // Before the first close it is a choice that can be corrected, whether or not stock has moved.
  expect((await setKind('quarter')).status).toBe(200);
  expect(await stored()).toBe('quarter');
  expect((await setKind('year')).status).toBe(200);
  expect((await setKind('half')).status).toBe(400);
  await postB9(app, w);
  expect((await setKind('month')).status).toBe(200);
  expect(await stored()).toBe('month');

  // A period of another kind than the company closes by is refused; the list is the months of the ledger.
  const service = app.container.resolve(stockPeriodServiceToken);
  await expect(service.request('2026-Q2', null)).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_PERIOD_INVALID' });
  await expect(service.preview('2026')).rejects.toMatchObject({ reason: 'ACCOUNTING_STOCK_PERIOD_INVALID' });
  expect((await service.list()).every((view) => view.periodKind === 'month')).toBe(true);

  // B9 by month: T1 = 3.200.000 / 300 = 10.666,67, T2 = (1.600.000 + 1.300.000) / 250 = 11.600.
  await close(app, '2026-04');
  await close(app, '2026-05');
  expect(await b9Figures(app, w)).toEqual({ issued: 2_992_000, stock: 1_508_000, qty: 130 });
  expect(2_992_000 + 1_508_000).toBe(4_500_000);

  // The first close locks the choice: the same value saves (no change), any other is refused with 400.
  expect((await setKind('month')).status).toBe(200);
  for (const kind of ['quarter', 'year']) {
    const refused = await setKind(kind);
    expect(refused.status).toBe(400);
    expect(reason(refused)).toBe('ACCOUNTING_STOCK_PERIOD_KIND_LOCKED');
  }
  expect(await stored()).toBe('month');

  // Opening every month again does not unlock it: the price has been closed once.
  await service.reopen('2026-05', null);
  await service.reopen('2026-04', null);
  expect(reason(await setKind('quarter'))).toBe('ACCOUNTING_STOCK_PERIOD_KIND_LOCKED');
  expect(await stored()).toBe('month');
});
