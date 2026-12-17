// @vitest-environment node
import { expect } from 'vitest';

import { changeThenClose } from './stock-value-periodic-cases.js';
import { test } from './stock-value-world.js';

test('a value change under periodic stock (TT133) goes to 611 and the closing shares it', async ({
  app,
  testApp,
}) => {
  const entries = await changeThenClose(app, testApp, 'vn_tt133_2016', '611');
  expect(entries).toEqual([
    '156 C 1000',
    '156 D 540',
    '611 C 234',
    '611 C 2926',
    '611 C 540',
    '611 D 1000',
    '632 D 234',
    '6421 D 2926',
  ]);
});
