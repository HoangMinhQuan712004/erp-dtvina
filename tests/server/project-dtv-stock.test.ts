// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import type { OnHandRow } from '../../server/project/dtvina/stock/on-hand.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, type Session } from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  newCustomer,
  newItem,
  newSupplier,
  ok,
  ordered,
  personAtLevel,
  personWith,
  received,
  sold,
} from './project-dtv-world.js';

/** Tồn kho: what a warehouse holds now, what of it is owed, what is coming, and what has run low. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

test('tồn kho nói đủ tồn, giữ cho đơn, đang về, mức tối thiểu; giá trị chỉ cho người được xem giá', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const item = await newItem(w, {
    lines: {
      itemReorders: [
        {
          values: {
            warehouse: w.warehouse,
            reorderLevel: 20,
            reorderQty: 20,
            purpose: 'purchase',
          },
        },
      ],
    },
  });
  const never = await newItem(w);
  const supplier = await newSupplier(w);
  const bought = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  await received(w, [{ itemId: item, qty: '10' }], bought);
  await ordered(app, w, supplier, [{ itemCode: item, qty: 5, rate: 1000 }]);
  await sold(app, w, await newCustomer(w), [
    { itemCode: item, qty: 4, rate: 2000 },
  ]);

  const list = async (who: Session): Promise<OnHandRow[]> => {
    const reply = await call(who, '/dtv/stock/onHand');
    ok(reply, 200);
    return reply.body.data as unknown as OnHandRow[];
  };
  const all = await list(w.admin);
  expect(all.filter((row) => row.item === item)).toEqual([
    expect.objectContaining({
      warehouse: w.warehouse,
      qty: 10,
      held: 4,
      coming: 5,
      making: 0,
      min: 20,
      low: true,
      value: 10_000,
    }),
  ]);
  // Nothing held, owed or coming, and no least: not a row of nought.
  expect(all.some((row) => row.item === never)).toBe(false);

  // The six roles of the demo hold Kho at one of these: Kinh doanh, Mua hàng, Quản đốc and Kế toán see, Thủ kho works, Giám đốc runs.
  for (const level of ['view', 'work', 'manage'] as const) {
    const person = await personAtLevel(app, testApp, w, 'stock', level);
    const own = (await list(person)).find((row) => row.item === item);
    expect([level, own?.qty]).toEqual([level, 10]);
    expect(own).not.toHaveProperty('value');
  }
  const none = await personWith(app, testApp, w, { item: ['view'] });
  expect((await call(none, '/dtv/stock/onHand')).status).toBe(403);
});
