// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import type {
  ItemBom,
  Material,
} from '../../server/project/dtvina/item-specs/boms.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, create } from './accounting-fx-world.js';
import {
  bomOf,
  DTV_CONFIG,
  dtvWorld,
  named,
  newItem,
  newSupplier,
  ok,
  ordered,
  personWith,
} from './project-dtv-world.js';

/** The BOM of a product, in the list of products and on the product (`server/project/dtvina/item-specs/boms.ts`). */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

test('sản phẩm nói BOM nào và lượng cho một đơn vị; hàng mua về và dịch vụ không có phần này', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp, ['manufacturing']);
  const [metal, plate, bracket] = [
    await newItem(w),
    await newItem(w),
    await newItem(w),
  ];
  await ordered(app, w, await newSupplier(w), [
    { itemCode: metal, qty: 10, rate: 1000 },
  ]);
  const service = await create(w.admin, 'item', {
    name: named('Mài thuê'),
    itemType: 'service',
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  const bom = await bomOf(w, plate, { [metal]: 50 });

  const list = await call(w.admin, '/dtv/itemBoms');
  ok(list, 200);
  const all = list.body.data as unknown as Record<string, ItemBom | null>;
  expect(all[plate]).toMatchObject({ id: bom, standard: true });
  expect(all[plate]?.number).toBeTruthy();
  expect(all[bracket]).toBeNull();
  expect(Object.keys(all)).not.toContain(metal);
  expect(Object.keys(all)).not.toContain(service);

  const of = async (item: string) => {
    const reply = await call(w.admin, `/dtv/itemBoms/${item}`);
    ok(reply, 200);
    return reply.body.data as unknown as {
      product: boolean;
      hidden: boolean;
      bom: ItemBom | null;
      materials: Material[];
    };
  };
  // The BOM is for 100 pieces.
  expect((await of(plate)).materials).toEqual([
    expect.objectContaining({ itemId: metal, qty: 0.5 }),
  ]);
  expect(await of(bracket)).toEqual({
    product: true,
    hidden: false,
    bom: null,
    materials: [],
  });
  expect((await of(metal)).product).toBe(false);

  const reader = await personWith(app, testApp, w, { item: ['view'] });
  expect((await call(reader, '/dtv/itemBoms')).status).toBe(403);
  expect((await call(reader, `/dtv/itemBoms/${plate}`)).status).toBe(403);

  // Only BOMs of their own: that of the plate is not theirs, and it is not said to be missing either.
  const own = await personWith(app, testApp, w, {
    item: ['view'],
    'bom@personal': ['view'],
  });
  const theirs = await call(own, '/dtv/itemBoms');
  ok(theirs, 200);
  expect(theirs.body.data).not.toHaveProperty(plate);
  expect(theirs.body.data).toHaveProperty(bracket, null);
  const hidden = await call(own, `/dtv/itemBoms/${plate}`);
  ok(hidden, 200);
  expect(hidden.body.data).toEqual({
    product: true,
    hidden: true,
    bom: null,
    materials: [],
  });
});
