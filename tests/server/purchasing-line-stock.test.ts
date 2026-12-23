// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, send } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  newItem,
  strangerOf,
  today,
} from './purchasing-cases.js';
import {
  draft,
  made,
  requestValues,
  stockUp,
} from './purchasing-requests-cases.js';

/** The stock beside each line of a material request, each in its own warehouse (chủ dự án 2026-12-22). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('line stock, and a draft line left without its needed day', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const other = await create(w.admin, 'warehouse', { name: 'Kho xưởng thử' });
  const item = await newItem(w);
  await stockUp(app, w, item, 7);
  await stockUp(app, w, item, 30, other);

  const stock = async (pairs: string, itemDefault = false) => {
    const reply = await call(
      w.admin,
      `/purchasing/lineStock?${new URLSearchParams({
        pairs,
        ...(itemDefault ? { itemDefault: 'true' } : {}),
      }).toString()}`,
    );
    expect(reply.status).toBe(200);
    return (
      reply.body.data as unknown as { warehouse: string; stockQty: number }[]
    ).map((row) => [row.warehouse, row.stockQty]);
  };
  // One request for the table: a line's own warehouse, the head's, and a line with none (all warehouses).
  expect(
    await stock(`${item}@${other},${item}@${w.warehouse},${item}@`),
  ).toEqual([
    [other, 30],
    [w.warehouse, 7],
    ['', 37],
  ]);
  // With no default warehouse on the item, asking for it changes nothing.
  expect(await stock(`${item}@`, true)).toEqual([['', 37]]);
  // Goods on an approved order are "đang về" for the warehouse they are ordered into, and no other.
  const coming = await makeOrder(w, [{ itemCode: item, qty: 5, rate: 1000 }]);
  await approve(w, 'purchaseOrder', coming);
  const incoming = await call(
    w.admin,
    `/purchasing/lineStock?${new URLSearchParams({ pairs: `${item}@${w.warehouse},${item}@${other}` }).toString()}`,
  );
  expect(
    (incoming.body.data as unknown as { incomingQty: number }[]).map(
      (row) => row.incomingQty,
    ),
  ).toEqual([5, 0]);

  const stranger = await strangerOf(testApp, w);
  expect(
    (await call(stranger, `/purchasing/lineStock?pairs=${item}%40`)).status,
  ).toBe(403);

  const id = await made(
    draft(w, 'materialRequest', requestValues(w), [{ itemCode: item, qty: 1 }]),
  );
  // An edited draft: the head's day is not sent again, and the line left empty takes it, as its box shows.
  const changed = await call(
    w.admin,
    `/documents/materialRequest/records/${id}`,
    send(
      {
        lines: {
          items: [{ values: { itemCode: item, qty: 2, scheduleDate: null } }],
        },
      },
      'PATCH',
    ),
  );
  expect({ status: changed.status, error: changed.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const stored = await call(
    w.admin,
    `/documents/materialRequest/records/${id}`,
  );
  const [line] = (stored.body.data as unknown as { lines: { items: object[] } })
    .lines.items;
  expect(JSON.stringify(line)).toContain(`"scheduleDate":"${today}`);
}, 600_000);
