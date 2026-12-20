// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { enableLegacyMethods } from './accounting-fx-world.js';
import { runStockPrints } from './stock-print-cases.js';

/** The stock forms printed from real vouchers of a company on the Circular 133 chart (K2p). */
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

test(
  "Circular 133: a receipt, an issue, a transfer and a count print on 01 - VT, 02 - VT and 05 - VT with the voucher's own figures",
  { timeout: 300_000 },
  async ({ app, testApp }) => {
    await runStockPrints(app, testApp, 'vn_tt133_2016', 'tt133');
  },
);
