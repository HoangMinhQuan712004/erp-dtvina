// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';

import {
  agree,
  change,
  day,
  move,
  newItem,
  post,
  settle,
  test,
  world,
} from './stock-value-world.js';

/**
 * Two vouchers changing the value of one item at once (run it on PostgreSQL: accounting.md, "The ledger suite on PostgreSQL"; SQLite
 * lets one transaction write at a time). The bins of the item are the lock: both changes are kept, neither counts the other's stock.
 */
test('two changes of one item at once are both kept', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  for (const method of ['Moving Average', 'FIFO', 'Specific Identification']) {
    const mark = randomUUID().slice(0, 8);
    const item = await newItem(app, w, method);
    const batchNo = method === 'Specific Identification' ? 'L1' : undefined;
    await post(app, w, `${mark}-rc`, day(2), [
      move(item, w.a, 10, `${mark}-rc`, { incomingRate: 1000, batchNo }),
    ]);
    await post(app, w, `${mark}-x`, day(3), [
      move(item, w.a, -5, `${mark}-x`, { batchNo }),
    ]);
    await settle(app);
    const before = await agree(app, w, item, mark);
    const results = await Promise.all(
      [1000, 3000].map((amount, at) =>
        change(app, w, `${mark}-c${at}`, day(10), [
          { receipt: `${mark}-rc`, amount },
        ]),
      ),
    );
    await settle(app);
    expect(results.map(({ result }) => result.lines[0].toStock)).toEqual([
      500, 1500,
    ]);
    expect([method, await agree(app, w, item, mark)]).toEqual([
      method,
      before + 2000,
    ]);
  }
});
