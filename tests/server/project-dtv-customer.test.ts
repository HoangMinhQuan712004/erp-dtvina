// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, send } from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  newCustomer,
  ok,
  personWith,
} from './project-dtv-world.js';

/** Short name, grade and standing of a customer: who sees the customer reads them, who may change it writes them. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

test('hạng từ 1 đến 5; người chỉ xem không ghi được, người không thấy khách thì không đọc được', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const customer = await newCustomer(w);
  const path = `/dtv/customers/${customer}`;
  const values = { shortName: 'Cơ khí A', grade: 4, standing: 'prospect' };
  const reader = await personWith(app, testApp, w, { customer: ['view'] });
  const none = await personWith(app, testApp, w, { item: ['view'] });

  expect((await call(w.admin, path)).body.data).toEqual({
    shortName: null,
    grade: null,
    standing: null,
    canEdit: true,
  });
  expect(
    (await call(w.admin, path, send({ ...values, grade: 6 }, 'PUT'))).status,
  ).toBe(400);
  ok(await call(w.admin, path, send(values, 'PUT')), 200);
  ok(await call(w.admin, path, send({ ...values, grade: 5 }, 'PUT')), 200);
  expect((await call(reader, path)).body.data).toEqual({
    ...values,
    grade: 5,
    canEdit: false,
  });
  expect((await call(reader, path, send(values, 'PUT'))).status).toBe(403);
  expect((await call(none, path)).status).toBe(404);
});
