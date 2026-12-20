// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { buildWorld, type World } from './purchasing-cases.js';
import { transitArrivalCases } from './purchasing-transit-cases.js';

/** Goods billed before they come, entered on 151, then received from the order: TT133 (vn_tt133_2016). */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
transitArrivalCases(
  test,
  (app, testApp) => (built ??= buildWorld(app, testApp, 'vn_tt133_2016')),
);
