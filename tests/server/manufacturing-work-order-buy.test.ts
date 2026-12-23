// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { shop, worldFor, orderOf } from './manufacturing-material-world.js';
import { strangerOf } from './purchasing-cases.js';

/** Buying what a work order is short of (de-bai-noi-phan-he.md, part A): once, and only what is still missing. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const world = worldFor('vn_tt99_2025');

interface ToBuy {
  itemId: string;
  qty: number;
  asked: number;
}

test('one request names the order and a second press buys nothing twice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const s = await shop(app, w);
  const [m0, m1] = s.materials as [string, string];
  const head = await orderOf(app, s.order);
  const id = await create(w.admin, 'workOrder', {
    itemId: s.item,
    bomId: head.bomId,
    sourceWarehouseId: s.source,
    qty: 1000,
  });
  const path = `/manufacturing/workOrders/${id}`;
  const toBuy = async () =>
    (await call(w.admin, `${path}/toBuy`)).body.data as unknown as ToBuy[];
  const before = await toBuy();
  const need = new Map(before.map((row) => [row.itemId, row.qty]));
  expect(need.get(m0)!).toBeGreaterThan(0);
  expect(need.get(m1)!).toBeGreaterThan(0);

  const buy = (items?: string[]) =>
    call(w.admin, `${path}/materialRequest`, send(items ? { items } : {}));
  const first = await buy([m0]);
  expect(first.status).toBe(200);
  expect((first.body.data as Row).rows).toBe(1);
  const rest = await buy();
  expect((rest.body.data as Row).rows).toBe(1);
  const again = await buy();
  expect(again.body.data).toMatchObject({ made: null, rows: 0 });
  expect((await toBuy()).map((row) => [row.qty, row.asked])).toEqual(
    before.map((row) => [0, row.qty]),
  );

  const requestId = String((first.body.data as { made: Row }).made.id);
  const request = (
    await call(w.admin, `/documents/materialRequest/records/${requestId}`)
  ).body.data as unknown as { lines: { items: Row[] }; status: string };
  expect(request.status).toBe('draft');
  expect(request.lines.items).toHaveLength(1);
  expect(request.lines.items[0]).toMatchObject({
    itemCode: m0,
    workOrder: id,
    warehouse: s.source,
  });

  expect((await anonymous(testApp, `${path}/toBuy`)).status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  // The order itself is not there for someone who may not see it.
  expect([403, 404]).toContain((await call(stranger, `${path}/toBuy`)).status);
});
