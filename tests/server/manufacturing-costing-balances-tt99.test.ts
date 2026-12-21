// @vitest-environment node
import { writeFileSync } from 'node:fs';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { costOneOrder } from './manufacturing-costing-balances-cases.js';
import { worldFor } from './manufacturing-material-world.js';

/**
 * The books of one order after the period costing, TT99 (chart vn_tt99_2025): the order's real cost (materials 10,000, real overhead 1,000, real labour 800)
 * is the value of the finished goods on 155; 621, 622 and 627 are back to nothing (what the entry took at the estimate is given back and the
 * real cost carried), 154 holds nothing but the work in progress (none here), and the books balance.
 * Basis (`storage/legal-sources/tt99/congbao/59637-1-20251567-156899.txt`): TK 154 mục 6.a to 6.d, `:625-651`, carry 621, 622 and 627 to 154;
 * `:671-673`, Nợ 155 Có 154 for the goods finished; TK 155 mục 1.e, `:892-898`, goods booked at a provisional price are corrected to the
 * real cost at the end of the period (what the entry's estimate and this costing do). TK 622 and 627 have no balance at the end of the period,
 * `59646-1-20251573-157499.txt:1405-1444`, `:1607-1661`.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const world = worldFor('vn_tt99_2025');

test('TT99, one order: 155 is its real cost, 621 622 627 end at nothing, 154 holds no work in progress, the books balance', async ({
  app,
  testApp,
}) => {
  const result = await costOneOrder({
    app,
    world: await world(app, testApp),
    framework: 'tt99',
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
  expect(sum('621')).toBe(0);
  expect(sum('622')).toBe(0);
  expect(sum('627')).toBe(0);
  expect(sum('154')).toBe(0);
  expect(sum('111')).toBe(-1000);
});
