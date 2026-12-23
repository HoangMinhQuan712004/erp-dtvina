// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, create, send, type Row } from './accounting-fx-world.js';
import { orderOf, shop, tag, today, worldFor, type World } from './manufacturing-material-world.js';
import { approve, strangerOf } from './purchasing-cases.js';

/**
 * A change of a confirmed sales order and its work orders (de-bai-noi-phan-he.md part C2, mocks `noi-7`, `noi-10`;
 * `server/sales/order-work.ts`).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const world = worldFor('vn_tt99_2025');

const post = async <T>(w: World, path: string, body: unknown): Promise<T> => {
  const reply = await call(w.admin, path, send(body));
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as T;
};

const rowsOf = (app: Application, table: string, column: string, value: string) =>
  connectionOf(app).query.selectFrom(table).selectAll().where(column, '=', value).execute<Row>();

interface Impact {
  lines: {
    lineId: string;
    from: number;
    to: number;
    workOrders: { id: string; qty: number; floor: number; allowed: boolean }[];
  }[];
  requests: { id: string; draft: boolean; rows: { from: number; to: number }[] }[];
}

test('fewer lowers the work order and the request, more makes a new one, cancelling stops them', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const s = await shop(app, w);
  const customer = await create(w.admin, 'customer', { name: `Khach ${tag()}` });
  const sold = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: s.item,
              qty: 1000,
              rate: 1000,
              warehouse: w.warehouse,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesOrder', sold);
  const lineId = String((await rowsOf(app, 'salesOrderItems', 'documentId', sold))[0]!.id);
  const made = await post<Row[]>(w, `/manufacturing/salesOrders/${sold}/workOrders`, {
    lines: [{ lineId }],
  });
  const work = String(made[0]!.id);
  await approve(w, 'workOrder', work);
  const required = async () =>
    (await rowsOf(app, 'workOrderItems', 'documentId', work))
      .map((row) => Number(row.requiredStockQty))
      .sort((a, b) => a - b);
  expect(await required()).toEqual([200, 300]);
  const asked = await post<{ made: Row }>(
    w,
    `/manufacturing/salesOrders/${sold}/rawMaterialRequest`,
    { lines: [lineId] },
  );
  const request = String(asked.made.id);
  const requested = async () =>
    (await rowsOf(app, 'materialRequestItems', 'documentId', request))
      .map((row) => Number(row.qty))
      .sort((a, b) => a - b);
  const before = await requested();

  const path = `/sales/orders/${sold}/workImpact`;
  const fewer = { lines: [{ id: lineId, qty: 800 }] };
  const unsigned = await testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api${path}`, send(fewer)),
  );
  expect(unsigned.status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, path, send(fewer))).status).toBe(403);
  const impact = await post<Impact>(w, path, fewer);
  expect(impact.lines).toMatchObject([
    { lineId, from: 1000, to: 800, workOrders: [{ id: work, qty: 1000, floor: 0, allowed: true }] },
  ]);
  expect(impact.requests).toMatchObject([{ id: request, draft: true }]);
  // Nothing to ask when the quantity stays.
  expect((await post<Impact>(w, path, { lines: [{ id: lineId, qty: 1000 }] })).lines).toEqual([]);

  await post(w, `/sales/orders/${sold}/updateItems`, {
    ...fewer,
    work: { lines: [{ lineId, action: 'reduce' }], requests: [request] },
  });
  expect(Number((await orderOf(app, work)).qty)).toBe(800);
  expect(await required()).toEqual([160, 240]);
  // 200 pieces fewer take 40 and 60 less.
  expect(await requested()).toEqual([before[0]! - 40, before[1]! - 60].sort((a, b) => a - b));
  const line = async () => (await rowsOf(app, 'salesOrderItems', 'documentId', sold))[0]!;
  expect(Number((await line()).workOrderQty)).toBe(800);

  await post(w, `/sales/orders/${sold}/updateItems`, {
    lines: [{ id: lineId, qty: 1200 }],
    work: { lines: [{ lineId, action: 'add' }] },
  });
  const orders = await rowsOf(app, 'workOrders', 'salesOrderId', sold);
  expect(orders.map((row) => Number(row.qty)).sort((a, b) => a - b)).toEqual([400, 800]);

  await post(w, `/sales/orders/${sold}/endWithWork`, {
    step: 'cancel',
    reason: 'khach huy',
    work: 'stop',
    requests: [request],
  });
  const order = (await rowsOf(app, 'salesOrders', 'id', sold))[0]!;
  expect(order.status).toBe('cancelled');
  // The confirmed one is cancelled, the draft one deleted; the draft request goes too.
  expect(
    (await rowsOf(app, 'workOrders', 'salesOrderId', sold)).map((row) => row.status),
  ).toEqual(['cancelled']);
  expect(await rowsOf(app, 'materialRequests', 'id', request)).toEqual([]);
});
