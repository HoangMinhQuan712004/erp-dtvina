// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  approve,
  books,
  buildWorld,
  entries,
  makeOrder,
  makeReceipt,
  newItem,
  order,
  periodic,
  stockRows,
  type World,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;

const cases = [
  { name: 'books on, perpetual', off: false, periodic: false, goods: '156' },
  { name: 'books off', off: true, periodic: false, goods: '156' },
  { name: 'books on, periodic', off: false, periodic: true, goods: '611' },
];

for (const mode of cases)
  test(`6.1 under TT133, ${mode.name}`, async ({ app, testApp }) => {
    const w = await (built ??= buildWorld(app, testApp, 'vn_tt133_2016'));
    await books(app, mode.off, w.admin);
    await periodic(app, mode.periodic);
    try {
      const cement = await newItem(w);
      const steel = await newItem(w);
      const id = await makeOrder(w, [
        { itemCode: cement, qty: 100, rate: 100_000 },
        { itemCode: steel, qty: 50, rate: 200_000 },
      ]);
      await approve(w, 'purchaseOrder', id);
      const first = await makeReceipt(app, w, id, [{ qty: 60 }]);
      await approve(w, 'purchaseReceipt', first);
      expect(await entries(app, first)).toEqual(
        ['331 C 6000000', `${mode.goods} D 6000000`].sort(),
      );
      const second = await makeReceipt(app, w, id, [
        { qty: 35, documentQty: 40, rejectedQty: 5, rejectedReason: 'Rách' },
        { from: 1, qty: 50 },
      ]);
      await approve(w, 'purchaseReceipt', second);
      expect(await stockRows(app, second)).toEqual(
        ['35 x 100000', '50 x 200000'].sort(),
      );
      expect(await entries(app, second)).toEqual(
        ['331 C 13500000', `${mode.goods} D 13500000`].sort(),
      );
      expect((await order(app, id)).status).toBe('active');
    } finally {
      await periodic(app, false);
      await books(app, false, w.admin);
    }
  });
