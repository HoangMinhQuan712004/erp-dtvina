// @vitest-environment node
import { expect } from 'vitest';

import { changeThenClose } from './stock-value-periodic-cases.js';
import { test } from './stock-value-world.js';

test('a value change under periodic stock (TT99) goes to 156 and the closing shares it', async ({
  app,
  testApp,
}) => {
  const entries = await changeThenClose(app, testApp, 'vn_tt99_2025', '156');
  expect(entries).toEqual([
    '156 C 234',
    '156 C 2926',
    '632 D 234',
    '6421 D 2926',
  ]);
});
