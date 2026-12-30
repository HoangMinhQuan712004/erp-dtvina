// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, send } from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  newItem,
  ok,
  personWith,
} from './project-dtv-world.js';

/** The technical data of a product: read by who may view the item, written by who may change it. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

test('ai sửa được sản phẩm thì ghi được thông số, ai chỉ xem thì đọc, người khác không thấy', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const path = `/dtv/itemSpecs/${await newItem(w)}`;
  const specs = {
    drawing: 'BV-01',
    revision: 'B',
    material: 'A6061',
    tolerance: '±0,02',
    roughness: 'Ra 1,6',
    hardness: null,
    surface: 'Anod trắng',
    measure: 2.2,
  };
  ok(await call(w.admin, path, send(specs, 'PUT')), 200);
  // Written twice: the second changes the row of the first.
  ok(await call(w.admin, path, send({ ...specs, revision: 'C' }, 'PUT')), 200);

  const reader = await personWith(app, testApp, w, { item: ['view'] });
  expect((await call(reader, path)).body.data).toEqual({
    ...specs,
    revision: 'C',
    editable: false,
  });
  const refused = await call(reader, path, send(specs, 'PUT'));
  expect([refused.status, refused.body.error?.reason]).toEqual([
    403,
    'ACTION_DENIED',
  ]);
  const stranger = await personWith(app, testApp, w, { customer: ['view'] });
  expect([403, 404]).toContain((await call(stranger, path)).status);
});
