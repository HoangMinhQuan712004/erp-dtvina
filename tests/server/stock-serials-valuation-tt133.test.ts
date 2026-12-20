// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { enableLegacyMethods } from './accounting-fx-world.js';
import { defineSerialValuationTests } from './stock-serials-valuation-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

defineSerialValuationTests(test, 'vn_tt133_2016');
