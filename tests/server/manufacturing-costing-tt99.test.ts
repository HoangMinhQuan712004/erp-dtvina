// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { worldFor } from './manufacturing-material-world.js';
import { scenarios } from './manufacturing-costing-scenarios.js';

/**
 * Sản xuất đợt 6, the period costing of a company on TT 99/2025 (chart vn_tt99_2025): the carry of 621, 622, 627 to 154, the excess loss to 632,
 * the figures of each scenario in `manufacturing-costing-scenarios.ts`. The basis is in docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const world = worldFor('vn_tt99_2025');

for (const scenario of scenarios)
  test(`TT99, ${scenario.name}`, async ({ app, testApp }) => {
    await scenario.run({
      app,
      world: await world(app, testApp),
      framework: 'tt99',
    });
  });
