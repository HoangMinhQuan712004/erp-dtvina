// @vitest-environment node
import { writeFileSync } from 'node:fs';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { costOneOrder } from './manufacturing-costing-balances-cases.js';
import { worldFor } from './manufacturing-material-world.js';

/**
 * The books of one order after the period costing, TT133 (chart vn_tt133_2016, no 621 622 627): everything is collected on 154, so after the
 * costing 155 is the order's real cost (materials 10,000, real overhead 1,000, real labour 800; the estimate of the entry corrected to it),
 * 154 holds nothing but the work in progress (none here), and the books balance.
 * Basis: TT133 TK 154 collects the direct materials, labour and overhead and is credited for the finished goods (`storage/legal-sources/tt133/tt133full.txt:7757`
 * the chart, Điều 26 `:1151-1186`).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const world = worldFor('vn_tt133_2016');

test('TT133, one order: 155 is its real cost, 154 holds no work in progress, the books balance', async ({
  app,
  testApp,
}) => {
  const result = await costOneOrder({
    app,
    world: await world(app, testApp),
    framework: 'tt133',
  });
  // A path in PRINT_BALANCES gets the table of balances (the figures of the report); the test itself prints nothing.
  if (process.env.PRINT_BALANCES)
    writeFileSync(process.env.PRINT_BALANCES, JSON.stringify(result, null, 1));
  const at = (number: string) => result.after[number] ?? 0;
  const sum = (prefix: string) =>
    Object.entries(result.after)
      .filter(([number]) => number.startsWith(prefix))
      .reduce((all, [, value]) => all + value, 0);
  expect(at('155')).toBe(11800);
  expect(sum('154')).toBe(0);
  expect(sum('111')).toBe(-1000);
  expect(sum('334')).toBe(-800);
});
