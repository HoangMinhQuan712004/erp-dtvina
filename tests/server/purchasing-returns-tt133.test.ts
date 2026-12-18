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
  periodic,
  stockRows,
  type World,
} from './purchasing-cases.js';
import {
  invoiceReturn,
  returnOf,
  stocked,
} from './purchasing-returns-cases.js';

/** Returns under TT133: the same entries, and account 611 when the company counts periodically (mục 1.3, 1.8 A). */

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
  test(`example A under TT133, ${mode.name}`, async ({ app, testApp }) => {
    const w = await (built ??= buildWorld(app, testApp, 'vn_tt133_2016'));
    await periodic(app, mode.periodic);
    // Written while the books are on: with them off nobody sends an account, and the return copies the invoice's rows.
    const bill = await stocked(app, w, 10, 1000);
    await books(app, mode.off, w.admin);
    try {
      const cement = await newItem(w);
      const brick = await newItem(w);
      const order = await makeOrder(w, [
        { itemCode: cement, qty: 600, rate: 80_000 },
        { itemCode: brick, qty: 1000, rate: 1250 },
      ]);
      await approve(w, 'purchaseOrder', order);
      const receipt = await makeReceipt(app, w, order, [
        { qty: 600 },
        { from: 1, qty: 1000 },
      ]);
      await approve(w, 'purchaseReceipt', receipt);
      const back = await returnOf(app, w, receipt, cement, 40);
      expect(await entries(app, back)).toEqual(
        ['331 D 3200000', `${mode.goods} C 3200000`].sort(),
      );
      expect(await stockRows(app, back)).toEqual(['-40 x 0']);

      const given = await invoiceReturn(app, w, bill.id, 4, {
        billNo: `133-${bill.id}`,
      });
      expect(await entries(app, given)).toEqual(
        ['1331 C 400', `${mode.goods} C 4000`, '331 D 4400'].sort(),
      );
    } finally {
      await periodic(app, false);
      await books(app, false, w.admin);
    }
  });
