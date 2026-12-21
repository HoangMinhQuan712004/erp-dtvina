// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { buildWorld } from './purchasing-cases.js';
import { collectCase } from './sales-receipts-cases.js';

/** Collecting from customers and paying them back on the tt133 chart. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('tt133: receipts, ahead, offsets and refunds', async ({ app, testApp }) => {
  const w = await buildWorld(app, testApp, 'vn_tt133_2016');
  await collectCase(app, w, 'tt133');
});
