// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { buildWorld } from './purchasing-cases.js';
import { posCase } from './sales-invoice-pos-cases.js';

/** Bán hàng đợt 3, "Thu tiền luôn" under TT133: the same entries as under TT99 (the cases are in sales-invoice-pos-cases.ts). */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('TT133: taking the money at once enters Nợ 111 / Có 131, a partial payment leaves the rest owed, a cancel reverses', async ({ app, testApp }) => {
  await posCase(await buildWorld(app, testApp, 'vn_tt133_2016'), app);
});
