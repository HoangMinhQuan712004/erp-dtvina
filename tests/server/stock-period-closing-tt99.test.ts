// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, step,
  enableLegacyMethods,
} from './accounting-fx-world.js';
import { buildScenario, entriesOf, runClosing, type Scenario } from './stock-period-closing-cases.js';

/**
 * K1c on a TT99 chart, a company that counts at the end of the period (k1-phuong-phap.md 4.5, Q9; TT99 khoản 13b): the purchase is entered as always (Nợ 156), the issue
 * and the count make no entry in the period, and the closing writes the issue entries of the daily way once, for the amount of the formula, without 611 or 631.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

let built: Promise<Scenario> | undefined;
const world = (app: Parameters<typeof buildScenario>[0], testApp: Parameters<typeof signIn>[0]) => (built ??= buildScenario(app, testApp, 'vn_tt99_2025'));

test('the purchase is entered at 156 and the issue and the count make no entry in the period', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  expect(await entriesOf(app, w.receipt)).toEqual(['156 D 2400', '3388 C 2400']);
  expect(await entriesOf(app, w.issue)).toEqual([]);
  expect(await entriesOf(app, w.count)).toEqual([]);
});

test('the closing enters the issue once, by the formula, and never touches 611 or 631', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await runClosing(app, w.closing);
  { const done = await step(w.admin, 'stockPeriodClosing', w.closing, 'submit'); expect(done.body.error ?? done.status).toBe(200); }
  expect(await entriesOf(app, w.closing)).toEqual(['156 C 225', '156 C 2815', '632 D 225', `${w.use} D 2815`].sort());
  const knex = await connectionOf(app).client<Knex>();
  const used = await knex('gl_entries')
    .join('accounts', 'accounts.id', 'gl_entries.account')
    .where('gl_entries.is_cancelled', false)
    .whereIn('accounts.account_number', ['611', '631'])
    .first('gl_entries.id');
  expect(used).toBeUndefined();
  expect((await step(w.admin, 'stockPeriodClosing', w.closing, 'cancel')).status).toBe(200);
  expect(await entriesOf(app, w.closing)).toEqual([]);
});
