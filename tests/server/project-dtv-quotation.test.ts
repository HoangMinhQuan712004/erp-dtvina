// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { create, rowOf, step, TODAY } from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  newCustomer,
  newItem,
  ok,
} from './project-dtv-world.js';

/**
 * Approving a paper sets its figures to nought, and `isSuperseded` of a quotation is a yes or no: PostgreSQL refuses a 0 there,
 * SQLite takes it, so only PostgreSQL answers this one.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

test('duyệt một báo giá: có hiệu lực và chưa bị báo giá nào thay', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const id = await create(
    w.admin,
    'quotation',
    {
      customer: await newCustomer(w),
      transactionDate: TODAY,
      validTill: TODAY,
    },
    {
      lines: {
        items: [{ values: { itemCode: await newItem(w), qty: 2, rate: 1000 } }],
      },
    },
  );
  ok(await step(w.admin, 'quotation', id, 'submit'), 200);
  const row = await rowOf(app, 'quotations', id);
  expect(row.status).toBe('approved');
  expect(Boolean(row.isSuperseded)).toBe(false);
});
