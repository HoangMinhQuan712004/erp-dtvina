// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { entryWithCost, glOf } from './manufacturing-operating-cost-cases.js';
import {
  approvePaper,
  reasonOf,
  worldFor,
} from './manufacturing-material-world.js';

/**
 * The operating cost of an entry of finished goods (docs/design/san-xuat.md 3, 5.1, 5.2; `server/manufacturing/operating-cost.ts`).
 * ERPNext adds the operating cost of the work order to the entry as an additional cost whose expense account is the company's default
 * operating cost account (`bom/services/operations_cost.py:16`): the value of the stock and the books carry the same figure. The test
 * compares them: what the ledger puts into the finished good equals the sum of the credits the entry writes, line by line.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const world = worldFor('vn_tt99_2025');

test('TT99: the operating cost and the typed cost go to the detail account of 627 and the stock value equals what the entry credits', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { id } = await entryWithCost(app, w);
  await approvePaper(app, 'entry', id);
  const { lines, net, finishedValue } = await glOf(app, id);
  // 5,000 of materials + half of the order's 4,000 + the 500 typed: 7,500 into the finished goods.
  expect(finishedValue).toBe(7500);
  expect(net.get('155')).toBe(7500);
  // The 154 credit is what the materials came to; the 2,500 of cost is credited to the detail account of 627 (6278), never left on 154.
  expect(net.get('154')).toBe(-5000);
  expect(net.get('6278')).toBe(-2500);
  expect(net.get('621')).toBe(5000);
  expect(net.get('152')).toBe(-5000);
  // The lines of the entry balance and the value of the stock is the value of the lines that enter it.
  const debit = lines.reduce((all, line) => all + line.debit, 0);
  const credit = lines.reduce((all, line) => all + line.credit, 0);
  expect(debit).toBe(credit);
  expect(lines.filter((line) => line.debit && line.account).length).toBeGreaterThan(0);
  expect(net.get('155')).toBe(finishedValue);
});

test('TT99: with no account for the cost anywhere (the setting empty, 627 without a detail account) the entry is not confirmed and nothing moves', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { s, id } = await entryWithCost(app, w);
  const knex = await connectionOf(app).client<Knex>();
  // The chart loses its detail accounts of 627.
  await knex('accounts')
    .where('account_number', 'like', '627%')
    .update({ is_group: true });
  const reason = await reasonOf(() => approvePaper(app, 'entry', id));
  expect(reason).toBe('ACCOUNTING_MFG_ENTRY_OPERATING_ACCOUNT');
  const bin = await knex('stock_bins')
    .where({ item_code: s.item, warehouse: s.fg })
    .first('actual_qty');
  expect(Number(bin?.actual_qty ?? 0)).toBe(0);
});

