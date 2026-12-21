// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { periodicScenarios } from './manufacturing-costing-scenarios.js';
import { worldFor } from './manufacturing-material-world.js';

/**
 * Sản xuất đợt 6, the period costing of a company on TT133 that counts stock at the end of the period (kiểm kê định kỳ): the figures of each
 * scenario are in `manufacturing-costing-scenarios.ts`, the basis in docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const world = worldFor('vn_tt133_2016');

for (const scenario of periodicScenarios)
  test(`TT133, ${scenario.name}`, async ({ app, testApp }) => {
    await scenario.run({
      app,
      world: await world(app, testApp),
      framework: 'tt133',
    });
  });
