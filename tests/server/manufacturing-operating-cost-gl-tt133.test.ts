// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { entryWithCost, glOf } from './manufacturing-operating-cost-cases.js';
import { approvePaper, worldFor } from './manufacturing-material-world.js';

/** TT133 (chart vn_tt133_2016): see `manufacturing-operating-cost-gl.test.ts`. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('TT133: the cost goes to 154 with the materials, so the entry credits 154 for the whole value of the finished goods', async ({
  app,
  testApp,
}) => {
  const w = await worldFor('vn_tt133_2016')(app, testApp);
  const { id } = await entryWithCost(app, w);
  await approvePaper(app, 'entry', id);
  const { net, finishedValue } = await glOf(app, id);
  expect(finishedValue).toBe(7500);
  expect(net.get('155')).toBe(7500);
  // TT133 has no 622 or 627: labour and overhead are collected on 154 (tt133full.txt:7757).
  expect(net.get('154')).toBe(-2500);
  expect(net.get('627')).toBeUndefined();
});
