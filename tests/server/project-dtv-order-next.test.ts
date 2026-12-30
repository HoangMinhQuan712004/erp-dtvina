// @vitest-environment node
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import type { OrderLines } from '../../server/project/dtvina/order/next.js';
import type { OrderMaterials } from '../../server/project/dtvina/order/requests.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  ISSUE,
  issued,
  newCustomer,
  newItem,
  newSupplier,
  ok,
  ordered,
  personWith,
  received,
  sold,
  type DtvWorld,
} from './project-dtv-world.js';

/** "Việc tiếp theo" of a sales order and the requests to buy made from it (`server/project/dtvina/order/`). */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});
let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp, ['manufacturing']));

type Next = Omit<OrderLines, 'open' | 'number'> & {
  readonly step: string;
  readonly owed?: number;
};
async function next(session: Session, orderId: string): Promise<Next> {
  const reply = await call(session, `/dtv/orders/${orderId}/next`);
  ok(reply, 200);
  return reply.body.data as unknown as Next;
}
const only = async (session: Session, orderId: string) => {
  const { lines } = await next(session, orderId);
  expect(lines).toHaveLength(1);
  return lines[0];
};
interface Answer {
  readonly id: string | null;
  readonly number: string | null;
  readonly made: boolean;
}
async function ask(
  session: Session,
  orderId: string,
  body: unknown,
): Promise<Answer> {
  const reply = await call(
    session,
    `/dtv/orders/${orderId}/request`,
    send(body),
  );
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return reply.body.data as unknown as Answer;
}
async function materials(
  session: Session,
  orderId: string,
): Promise<OrderMaterials> {
  const reply = await call(session, `/dtv/orders/${orderId}/materials`);
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return reply.body.data as unknown as OrderMaterials;
}
const linesOf = (app: Application, requestId: string): Promise<Row[]> =>
  connectionOf(app)
    .query.selectFrom('materialRequestItems')
    .select(['itemCode', 'qty', 'warehouse'])
    .where('documentId', '=', requestId)
    .execute<Row>();

/** An approved default BOM: `each` of the material for one piece. */
async function bomOf(
  w: DtvWorld,
  item: string,
  material: string,
  each: number,
): Promise<string> {
  const id = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: { itemId: item, quantity: 1, isActive: true, isDefault: true },
        lines: {
          items: [
            {
              values: {
                itemId: material,
                qty: each,
                sourceWarehouseId: w.warehouse,
              },
            },
          ],
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'bom', id, 'submit'), 200);
  return id;
}
async function workOrder(
  w: DtvWorld,
  values: Row,
  confirm = true,
): Promise<string> {
  const id = ok(
    await call(
      w.admin,
      '/documents/workOrder/records',
      send({
        values: {
          sourceWarehouseId: w.warehouse,
          fgWarehouseId: w.warehouse,
          ...values,
        },
      }),
    ),
    201,
  );
  if (confirm) ok(await step(w.admin, 'workOrder', id, 'submit'), 200);
  return id;
}

test('hàng mua về bán: thiếu thì đề xuất mua đúng phần thiếu, bấm lại không tạo phiếu thứ hai', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const steel = await newItem(w);
  await received(w, [{ itemId: steel, qty: 807, rate: 1000 }]);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: steel, qty: 3636, rate: 2000 },
  ]);
  expect(await next(w.admin, order.id)).toMatchObject({
    step: 'lines',
    makes: false,
  });
  expect(await only(w.admin, order.id)).toMatchObject({
    step: 'buy',
    left: 3636,
    onHand: 807,
    held: 0,
    missing: 2829,
    uncovered: 2829,
    ready: 807,
    take: 807,
    paper: null,
  });

  const [first, second] = [
    await ask(w.admin, order.id, { kind: 'goods' }),
    await ask(w.admin, order.id, { kind: 'goods' }),
  ];
  expect(first.made).toBe(true);
  expect(second).toEqual({ ...first, made: false });
  expect(
    (await linesOf(app, String(first.id))).map((row) => ({
      ...row,
      qty: Number(row.qty),
    })),
  ).toEqual([{ itemCode: steel, qty: 2829, warehouse: w.warehouse }]);
  // Still a draft, and already the answer to the shortage.
  expect(await only(w.admin, order.id)).toMatchObject({
    step: 'buying',
    covered: 2829,
    uncovered: 0,
    paper: { type: 'materialRequest', id: first.id, number: first.number },
  });
});

test('PO chưa về được tính là đang mua, kèm số và ngày cần hàng', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const steel = await newItem(w);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: steel, qty: 50, rate: 2000 },
  ]);
  const buying = await ordered(app, w, await newSupplier(w), [
    { itemCode: steel, qty: 30, rate: 1000 },
  ]);
  expect(await only(w.admin, order.id)).toMatchObject({
    step: 'buy',
    missing: 50,
    covered: 30,
    uncovered: 20,
    paper: { type: 'purchaseOrder', id: buying.id },
  });
  // Who may not open the purchase reads that it is coming, not which paper it is.
  const seller = await personWith(app, testApp, w, { salesOrder: ['view'] });
  const { paper } = await only(seller, order.id);
  expect(paper).toMatchObject({
    type: 'purchaseOrder',
    id: null,
    number: null,
  });
  expect(paper?.date).toBeTruthy();
});

test('hai đơn chờ một món: tồn thuộc đơn tới hạn trước', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const steel = await newItem(w);
  await received(w, [{ itemId: steel, qty: 10, rate: 1000 }]);
  const customer = await newCustomer(w);
  const row = { itemCode: steel, qty: 10, rate: 2000 };
  const late = await sold(app, w, customer, [row], {
    deliveryDate: '2099-02-01',
  });
  const soon = await sold(app, w, customer, [row], {
    deliveryDate: '2099-01-01',
  });
  expect(await only(w.admin, soon.id)).toMatchObject({
    step: 'ship',
    left: 10,
    missing: 0,
  });
  expect(await only(w.admin, late.id)).toMatchObject({
    step: 'buy',
    onHand: 10,
    held: 10,
    missing: 10,
    ready: 0,
  });
});

test('hàng có định mức: lập lệnh, rồi lệnh đang làm và số công đoạn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [plate, metal] = [await newItem(w), await newItem(w)];
  const bomId = await bomOf(w, plate, metal, 2);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: plate, qty: 5, rate: 9000 },
  ]);
  expect(await next(w.admin, order.id)).toMatchObject({ makes: true });
  expect(await only(w.admin, order.id)).toMatchObject({
    step: 'make',
    missing: 5,
    uncovered: 5,
  });
  const work = await workOrder(
    w,
    {
      itemId: plate,
      bomId,
      qty: 5,
      salesOrderId: order.id,
      salesOrderLineId: order.lines[0],
    },
    false,
  );
  expect(await only(w.admin, order.id)).toMatchObject({
    step: 'making',
    covered: 5,
    paper: { type: 'workOrder', id: work },
    work: { confirmed: false, done: 0, operations: 0 },
  });
  ok(await step(w.admin, 'workOrder', work, 'submit'), 200);
  expect((await only(w.admin, order.id)).work?.confirmed).toBe(true);
});

test('đề xuất mua nguyên liệu nói vì sao mua: tồn và hàng về đã bị lệnh khác giữ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [flange, metal] = [await newItem(w), await newItem(w)];
  const bomId = await bomOf(w, flange, metal, 7.7);
  await received(w, [{ itemId: metal, qty: 100, rate: 1000 }]);
  await ordered(app, w, await newSupplier(w), [
    { itemCode: metal, qty: 300, rate: 1000 },
  ]);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: flange, qty: 100, rate: 9000 },
  ]);
  expect((await materials(w.admin, order.id)).materials).toMatchObject([
    {
      itemId: metal,
      need: 770,
      onHand: 100,
      held: 0,
      coming: 300,
      missing: 370,
    },
  ]);
  const other = await workOrder(w, { itemId: flange, bomId, qty: 60 });
  const [held] = (await materials(w.admin, order.id)).materials;
  expect(held).toMatchObject({
    need: 770,
    onHand: 100,
    held: 462,
    coming: 300,
    // The other work order wants more than there is: its own shortage is not this order's.
    missing: 770,
  });
  expect(held.holders).toMatchObject([
    { type: 'workOrder', id: other, qty: 462 },
  ]);

  const body = { kind: 'materials', lines: [order.lines[0]] };
  const first = await ask(w.admin, order.id, body);
  expect(first.made).toBe(true);
  expect(
    (await linesOf(app, String(first.id))).map((row) => Number(row.qty)),
  ).toEqual([770]);
  // The shortage of the other work order is not filled from what was asked for this one.
  expect(await ask(w.admin, order.id, body)).toMatchObject({
    id: first.id,
    made: false,
  });
  expect(await materials(w.admin, order.id)).toMatchObject({
    requests: [{ id: first.id, number: first.number }],
    materials: [{ asked: 770, coming: 1070, missing: 0 }],
  });
});

test('giao đủ thì còn nợ hay xong; ai không được thấy giá thì không nhận số tiền', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const steel = await newItem(w);
  await received(w, [{ itemId: steel, qty: 5, rate: 1000 }]);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: steel, qty: 5, rate: 2000 },
  ]);
  expect((await only(w.admin, order.id)).step).toBe('ship');
  await issued(w, [{ itemId: steel, qty: 5 }], order);
  expect(await next(w.admin, order.id)).toEqual({
    step: 'collect',
    makes: false,
    lines: [],
    owed: 10_000,
  });
  const blind = await personWith(app, testApp, w, {
    salesOrder: ['view'],
    [ISSUE]: ['view'],
  });
  expect(await next(blind, order.id)).toEqual({
    step: 'collect',
    makes: false,
    lines: [],
  });
});

test('chỉ ai được lập đề xuất mua hàng mới hỏi và tạo được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const steel = await newItem(w);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: steel, qty: 5, rate: 2000 },
  ]);
  const reader = await personWith(app, testApp, w, { salesOrder: ['view'] });
  for (const reply of [
    await call(
      reader,
      `/dtv/orders/${order.id}/request`,
      send({ kind: 'goods' }),
    ),
    await call(reader, `/dtv/orders/${order.id}/materials`),
  ])
    expect([reply.status, reply.body.error?.reason]).toEqual([
      403,
      'ACTION_DENIED',
    ]);
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  expect(
    (await call(stranger, `/dtv/orders/${order.id}/next`)).status,
  ).toBeGreaterThanOrEqual(403);
});
