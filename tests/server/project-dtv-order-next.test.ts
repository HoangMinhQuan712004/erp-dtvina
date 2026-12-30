// @vitest-environment node
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import {
  workDays,
  type OrderNext,
  type Shortage,
  type WorkNext,
} from '../../server/project/dtvina/order/next.js';
import type { OpenQuotation } from '../../server/project/dtvina/order/quotations.js';
import type { OrderMaterials } from '../../server/project/dtvina/order/requests.js';
import {
  shareOut,
  type Demand,
  type Supply,
} from '../../server/project/dtvina/order/share.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  TODAY,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  ISSUE,
  issued,
  issueMaterial,
  named,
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

type Next = OrderNext & {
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
async function workNext(session: Session, id: string): Promise<WorkNext> {
  const reply = await call(session, `/dtv/workOrders/${id}/next`);
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return reply.body.data as unknown as WorkNext;
}
async function shortage(
  session: Session,
  itemId: string,
): Promise<Shortage | undefined> {
  const reply = await call(session, '/dtv/shortages');
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return (reply.body.data as unknown as Shortage[]).find(
    (row) => row.itemId === itemId,
  );
}
const linesOf = (app: Application, requestId: string): Promise<Row[]> =>
  connectionOf(app)
    .query.selectFrom('materialRequestItems')
    .select(['itemCode', 'qty', 'warehouse'])
    .where('documentId', '=', requestId)
    .execute<Row>();

/** An approved default BOM: for 100 pieces, so much of each material. */
async function bomOf(
  w: DtvWorld,
  item: string,
  materials: Readonly<Record<string, number>>,
): Promise<string> {
  const id = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: {
          itemId: item,
          quantity: 100,
          isActive: true,
          isDefault: true,
        },
        lines: {
          items: Object.entries(materials).map(([itemId, qty]) => ({
            values: { itemId, qty, sourceWarehouseId: w.warehouse },
          })),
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

test('hai đơn chờ một món, không đơn nào mua riêng: cả hai xuất được, đơn sau nói đơn trước cũng cần và mời mua thêm', async ({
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
    uncovered: 0,
    rivals: [],
  });
  // The slip would pass, so nothing is said to be missing; what both need together is.
  expect(await only(w.admin, late.id)).toMatchObject({
    step: 'ship',
    onHand: 10,
    missing: 0,
    ready: 10,
    uncovered: 10,
    bought: true,
    rivals: [{ type: 'salesOrder', id: soon.id, need: 10, earlier: true }],
  });
  expect(await shortage(w.admin, steel)).toMatchObject({
    short: 10,
    missing: 10,
    wanted: [{ id: late.id, qty: 10 }],
  });
  const asked = await ask(w.admin, late.id, { kind: 'goods' });
  expect(
    (await linesOf(app, String(asked.id))).map(({ qty }) => Number(qty)),
  ).toEqual([10]);
});

test('hàng có định mức: lập lệnh, rồi lệnh đang làm và số công đoạn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [plate, metal] = [await newItem(w), await newItem(w)];
  const bomId = await bomOf(w, plate, { [metal]: 200 });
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
    work: { confirmed: false, done: 0, operations: 0, late: null },
  });
  ok(await step(w.admin, 'workOrder', work, 'submit'), 200);
  expect((await only(w.admin, order.id)).work?.confirmed).toBe(true);
});

test('thiếu nguyên liệu gì, bao nhiêu, hiện ngay trên đơn, và phiếu ra đúng số đó', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const pieces = await create(w.admin, 'uom', {
    name: named('Con'),
    wholeNumber: true,
  });
  const box = await newItem(w);
  const [metal, cutter, tap] = [
    await newItem(w),
    await create(w.admin, 'item', {
      name: named('Dao phay'),
      uom: pieces,
      itemGroup: w.itemGroup,
    }),
    await newItem(w),
  ];
  // The order the owner stumbled on: DBH-2026-00028.
  await bomOf(w, box, { [metal]: 250, [cutter]: 2, [tap]: 1 });
  await received(w, [
    { itemId: metal, qty: 160, rate: 1000 },
    { itemId: cutter, qty: 60, rate: 1000 },
    { itemId: tap, qty: 90, rate: 1000 },
  ]);
  await ordered(app, w, await newSupplier(w), [
    { itemCode: cutter, qty: 40, rate: 1000 },
  ]);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: box, qty: 6666, rate: 9000 },
  ]);
  const short = (rows: readonly { itemId: string }[], itemId: string) =>
    rows.find((row) => row.itemId === itemId);
  const said = await next(w.admin, order.id);
  expect(said.lines[0]).toMatchObject({ step: 'make', uncovered: 6666 });
  expect(short(said.materials, metal)).toMatchObject({
    need: 16_665,
    onHand: 160,
    coming: 0,
    missing: 16_505,
  });
  expect(short(said.materials, cutter)).toMatchObject({
    need: 134,
    onHand: 60,
    coming: 40,
    missing: 34,
  });
  expect(short(said.materials, tap)).toMatchObject({ short: 0, missing: 0 });
  // The box of "Đề xuất mua nguyên liệu" and the list of what is missing read the same figures.
  expect((await materials(w.admin, order.id)).materials).toEqual(
    said.materials,
  );
  expect(await shortage(w.admin, metal)).toMatchObject({
    short: 16_505,
    coming: 0,
    missing: 16_505,
    wanted: [{ type: 'salesOrder', id: order.id, qty: 16_505 }],
  });

  const body = { kind: 'materials', lines: [order.lines[0]] };
  const [first, second] = [
    await ask(w.admin, order.id, body),
    await ask(w.admin, order.id, body),
  ];
  expect(first.made).toBe(true);
  expect(second).toEqual({ ...first, made: false });
  expect(
    new Map(
      (await linesOf(app, String(first.id))).map((row) => [
        row.itemCode,
        Number(row.qty),
      ]),
    ),
  ).toEqual(
    new Map([
      [metal, 16_505],
      [cutter, 34],
    ]),
  );
  // A draft is asked for: nothing is missing twice, and the paper is named.
  const after = await materials(w.admin, order.id);
  expect(after.requests).toMatchObject([{ id: first.id, status: 'draft' }]);
  expect(short(after.materials, metal)).toMatchObject({
    short: 16_505,
    missing: 0,
    papers: [{ type: 'materialRequest', id: first.id, status: 'draft' }],
  });
  expect(await shortage(w.admin, metal)).toMatchObject({
    short: 16_505,
    coming: 16_505,
    missing: 0,
  });
});

test('lệnh sản xuất thiếu nguyên liệu: nói thiếu, đề xuất đúng số, và lệnh khác giữ bao nhiêu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [flange, metal] = [await newItem(w), await newItem(w)];
  const bomId = await bomOf(w, flange, { [metal]: 770 });
  await received(w, [{ itemId: metal, qty: 100, rate: 1000 }]);
  await ordered(app, w, await newSupplier(w), [
    { itemCode: metal, qty: 300, rate: 1000 },
  ]);
  const early = await workOrder(w, {
    itemId: flange,
    bomId,
    qty: 60,
    expectedEndDate: '2098-02-01',
  });
  const [need] = (await workNext(w.admin, early)).materials;
  expect(need).toMatchObject({
    need: 462,
    onHand: 100,
    coming: 300,
    held: 0,
    short: 362,
    missing: 62,
  });
  // An order due later finds all of it spoken for. Of its 100 the work order makes 60: it needs the material of 40.
  const order = await sold(
    app,
    w,
    await newCustomer(w),
    [{ itemCode: flange, qty: 100, rate: 9000 }],
    { deliveryDate: '2099-01-01' },
  );
  const [left] = (await next(w.admin, order.id)).materials;
  expect(left).toMatchObject({
    need: 308,
    held: 400,
    missing: 308,
    holders: [{ type: 'workOrder', id: early, qty: 400 }],
  });
  expect(await shortage(w.admin, metal)).toMatchObject({
    short: 670,
    coming: 300,
    missing: 370,
  });

  const reply = await call(
    w.admin,
    `/dtv/workOrders/${early}/request`,
    send({}),
  );
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  const made = reply.body.data as unknown as Answer;
  expect(
    (await linesOf(app, String(made.id))).map((row) => Number(row.qty)),
  ).toEqual([62]);
  expect((await workNext(w.admin, early)).materials[0]).toMatchObject({
    missing: 0,
    short: 362,
  });
  // What was asked for the work order is its own: the order misses as much as before.
  expect((await next(w.admin, order.id)).materials[0].missing).toBe(308);
});

test('một lệnh cho nhiều dòng đơn, đã nhập một phần: số đã làm chỉ trừ một lần, cho dòng giao trước', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [flange, metal] = [await newItem(w), await newItem(w)];
  await bomOf(w, flange, { [metal]: 100 });
  const customer = await newCustomer(w);
  const orderOf = (qty: number, deliveryDate: string) =>
    sold(app, w, customer, [{ itemCode: flange, qty, rate: 9000 }], {
      deliveryDate,
    });
  const soon = await orderOf(60, '2097-01-01');
  const late = await orderOf(40, '2098-01-01');
  const made = await call(
    w.admin,
    '/manufacturing/workOrders/make',
    send({
      lines: [
        { lineId: late.lines[0], qty: 40, seen: 0 },
        { lineId: soon.lines[0], qty: 60, seen: 0 },
      ],
      mode: 'together',
      send: true,
    }),
  );
  expect([made.status, made.body.error]).toEqual([200, undefined]);
  // One finished good of 100 for the two lines; 30 have come out of it.
  const { query } = connectionOf(app);
  const goods = await query
    .selectFrom('workOrderProducts')
    .select(['id', 'qty'])
    .where('itemId', '=', flange)
    .execute<Row>();
  expect(goods.map(({ qty }) => Number(qty))).toEqual([100]);
  await query
    .updateTable('workOrderProducts')
    .set({ producedQty: 30 })
    .where('id', '=', String(goods[0].id))
    .execute();
  await received(w, [{ itemId: flange, qty: 30, rate: 9000 }]);
  // 30 of the 60 are there and 30 are being made; the 40 are being made in full.
  expect(await only(w.admin, soon.id)).toMatchObject({
    step: 'making',
    ready: 30,
    covered: 30,
    uncovered: 0,
  });
  // The 30 could go out for it as well, but the other was to have them.
  expect(await only(w.admin, late.id)).toMatchObject({
    step: 'making',
    ready: 30,
    missing: 10,
    covered: 40,
    uncovered: 0,
    rivals: [{ type: 'salesOrder', id: soon.id, need: 60, earlier: true }],
  });
  expect((await next(w.admin, late.id)).materials).toEqual([]);
});

test('đề xuất điều chuyển kho không phải là hàng đang mua', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const steel = await newItem(w);
  const from = await create(w.admin, 'warehouse', { name: named('Kho') });
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: steel, qty: 100, rate: 2000 },
  ]);
  const transfer = await create(
    w.admin,
    'materialRequest',
    { purpose: 'transfer', scheduleDate: TODAY },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: steel,
              qty: 100,
              fromWarehouse: from,
              warehouse: w.warehouse,
              scheduleDate: TODAY,
            },
          },
        ],
      },
    },
  );
  ok(await step(w.admin, 'materialRequest', transfer, 'submit'), 200);
  expect(await only(w.admin, order.id)).toMatchObject({
    step: 'buy',
    missing: 100,
    uncovered: 100,
    paper: null,
  });
  expect(await shortage(w.admin, steel)).toMatchObject({
    missing: 100,
    papers: [],
  });
});

test('hàng mua riêng cho một đơn, nhập từng phần rồi đủ: lệnh của đơn đó đủ, đơn hẹn trước mới là đơn thiếu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [flange, metal] = [await newItem(w), await newItem(w)];
  await bomOf(w, flange, { [metal]: 100 });
  await received(w, [{ itemId: metal, qty: 50, rate: 1000 }]);
  const customer = await newCustomer(w);
  const orderOf = (qty: number, deliveryDate: string) =>
    sold(app, w, customer, [{ itemCode: flange, qty, rate: 9000 }], {
      deliveryDate,
    });
  const soon = await orderOf(300, '2098-01-01');
  const mine = await orderOf(184, '2099-01-01');
  // Asked for on the page of the order, before there is a work order.
  const asked = await ask(w.admin, mine.id, {
    kind: 'materials',
    lines: [mine.lines[0]],
  });
  const [line] = await connectionOf(app)
    .query.selectFrom('materialRequestItems')
    .select(['id', 'qty'])
    .where('documentId', '=', String(asked.id))
    .execute<Row>();
  expect(Number(line.qty)).toBe(184);
  ok(await step(w.admin, 'materialRequest', String(asked.id), 'submit'), 200);
  const purchase = await create(
    w.admin,
    'purchaseOrder',
    {
      supplier: await newSupplier(w),
      transactionDate: TODAY,
      scheduleDate: TODAY,
      setWarehouse: w.warehouse,
      taxesAndCharges: w.vat10,
    },
    {
      sources: [{ type: 'materialRequest', id: asked.id }],
      lines: {
        items: [
          {
            values: {
              itemCode: metal,
              qty: 184,
              rate: 1000,
              materialRequest: asked.id,
              materialRequestItem: line.id,
            },
          },
        ],
      },
    },
  );
  ok(await step(w.admin, 'purchaseOrder', purchase, 'submit'), 200);
  const rows = await connectionOf(app)
    .query.selectFrom('purchaseOrderItems')
    .select(['id'])
    .where('documentId', '=', purchase)
    .execute<Row>();
  const from = { id: purchase, lines: rows.map(({ id }) => String(id)) };
  const made = await call(
    w.admin,
    '/manufacturing/workOrders/make',
    send({
      lines: [{ lineId: mine.lines[0], qty: 184, seen: 0 }],
      mode: 'each',
      send: true,
    }),
  );
  expect([made.status, made.body.error]).toEqual([200, undefined]);
  const [{ id: work }] = made.body.data as unknown as { id: string }[];
  const need = async () => (await workNext(w.admin, work)).materials[0];

  // 84 of its 184 came in: those are its own, and the 50 that were there are for the order due earlier.
  await received(w, [{ itemId: metal, qty: 84 }], from);
  expect(await need()).toMatchObject({
    need: 184,
    onHand: 134,
    short: 50,
    unserved: 100,
    missing: 0,
    rivals: [{ type: 'salesOrder', id: soon.id, need: 300, earlier: true }],
    papers: [{ type: 'purchaseOrder', id: purchase, qty: 100 }],
  });

  await received(w, [{ itemId: metal, qty: 100 }], from);
  expect(await need()).toMatchObject({
    need: 184,
    onHand: 234,
    short: 0,
    unserved: 0,
    missing: 0,
    rivals: [],
  });
  expect(await shortage(w.admin, metal)).toMatchObject({
    short: 250,
    missing: 250,
    wanted: [{ type: 'salesOrder', id: soon.id, qty: 250 }],
  });

  // A part issued, what is left of its own stays its own.
  ok(await issueMaterial(app, w, work, metal, 100), 200);
  expect(await need()).toMatchObject({ need: 84, unserved: 0, rivals: [] });
  ok(await issueMaterial(app, w, work, metal, 84), 200);
  expect((await next(w.admin, soon.id)).materials[0]).toMatchObject({
    need: 300,
    onHand: 50,
    missing: 250,
  });
});

test('nhập kho xong: lệnh nào chờ hàng này, còn thiếu gì, hay đã đủ để xuất cho xưởng', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [flange, cutter] = [await newItem(w), await newItem(w)];
  const bomId = await bomOf(w, flange, { [cutter]: 134 });
  const id = await workOrder(w, { itemId: flange, bomId, qty: 100 });
  const waiting = async (slip: string): Promise<unknown> => {
    const reply = await call(w.admin, `/dtv/goodsReceipts/${slip}/waiting`);
    expect([reply.status, reply.body.error]).toEqual([200, undefined]);
    return reply.body.data;
  };
  const first = await received(w, [{ itemId: cutter, qty: 128, rate: 1000 }]);
  const row = { type: 'workOrder', id, what: 'materials', confirmed: true };
  expect(await waiting(first)).toMatchObject([{ ...row, lacks: [{ qty: 6 }] }]);
  const second = await received(w, [{ itemId: cutter, qty: 6, rate: 1000 }]);
  expect(await waiting(second)).toMatchObject([{ ...row, lacks: [] }]);
  // Issued in full, it waits for nothing.
  ok(await issueMaterial(app, w, id, cutter, 134), 200);
  expect(await waiting(second)).toEqual([]);
});

const dayFrom = (days: number): string =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

test('hàng còn đang về không phải là đủ: nói đơn mua, ngày hẹn, trễ mấy ngày, và cho xuất trước phần đang có', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [flange, cutter] = [await newItem(w), await newItem(w)];
  const bomId = await bomOf(w, flange, { [cutter]: 134 });
  await received(w, [{ itemId: cutter, qty: 128, rate: 1000 }]);
  const purchase = await ordered(
    app,
    w,
    await newSupplier(w),
    [{ itemCode: cutter, qty: 40, rate: 1000 }],
    { transactionDate: dayFrom(-3), scheduleDate: dayFrom(-2) },
  );
  const id = await workOrder(w, { itemId: flange, bomId, qty: 100 });
  const [need] = (await workNext(w.admin, id)).materials;
  expect(need).toMatchObject({
    need: 134,
    onHand: 128,
    short: 6,
    missing: 0,
    papers: [
      {
        type: 'purchaseOrder',
        id: purchase.id,
        date: dayFrom(-2),
        qty: 40,
        late: 2,
      },
    ],
  });
  expect(await shortage(w.admin, cutter)).toMatchObject({
    short: 6,
    missing: 0,
    papers: [{ id: purchase.id, late: 2 }],
  });

  const issue = (qty: number) => issueMaterial(app, w, id, cutter, qty);
  const refused = await issue(134);
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'ACCOUNTING_DTV_ISSUE_LATE',
  ]);
  const { metadata } = refused.body.error as unknown as { metadata: Row };
  expect(metadata.days).toBe(2);
  expect(metadata.items).toContain('128 / 134');
  // What is there goes ahead.
  ok(await issue(128), 200);
  expect((await workNext(w.admin, id)).materials[0]).toMatchObject({
    need: 6,
    onHand: 0,
    short: 6,
    missing: 0,
  });
});

test('lệnh không kịp ngày giao thì nói ngày và số ngày làm còn lại', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [plate, metal] = [await newItem(w), await newItem(w)];
  await received(w, [{ itemId: metal, qty: 100, rate: 1000 }]);
  const workstationId = await create(w.admin, 'workstation', {
    name: named('Trạm'),
    hourRate: 60_000,
  });
  const operationId = await create(w.admin, 'operation', {
    name: named('Phay'),
    defaultWorkstationId: workstationId,
  });
  const bomId = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: {
          itemId: plate,
          quantity: 1,
          withOperations: true,
          isActive: true,
          isDefault: true,
        },
        lines: {
          items: [
            {
              values: {
                itemId: metal,
                qty: 1,
                sourceWarehouseId: w.warehouse,
              },
            },
          ],
          // A day of eight hours for each piece.
          operations: [
            {
              values: {
                sequence: 1,
                operationId,
                workstationId,
                timeInMins: 480,
              },
            },
          ],
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'bom', bomId, 'submit'), 200);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: plate, qty: 20, rate: 9000 },
  ]);
  const work = await workOrder(w, {
    itemId: plate,
    bomId,
    qty: 20,
    salesOrderId: order.id,
    salesOrderLineId: order.lines[0],
  });
  const late = { due: TODAY, days: 20, delivery: true };
  expect(await workNext(w.admin, work)).toMatchObject({
    late,
    materials: [{ itemId: metal, short: 0, missing: 0 }],
  });
  expect(await only(w.admin, order.id)).toMatchObject({
    step: 'making',
    work: { confirmed: true, done: 0, operations: 1, late },
  });
});

test('ngày làm tính cả hôm nay và ngày hẹn, trừ Chủ nhật', () => {
  // 2026-12-30 is a Wednesday.
  expect(workDays('2026-12-30', '2026-12-30')).toBe(1);
  expect(workDays('2026-12-30', '2027-01-04')).toBe(5);
  expect(workDays('2026-12-30', '2026-12-29')).toBe(0);
});

test('chia một món: tồn cho ai cần trước, hàng đã đề xuất cho ai thì của người đó', () => {
  const supply = (more: Partial<Supply>): Supply => ({
    kind: 'stock',
    warehouse: 'A',
    qty: 10,
    date: null,
    paper: null,
    tags: new Set(),
    ...more,
  });
  const demand = (key: string, more: Partial<Demand>): Demand => ({
    key,
    type: 'salesOrder',
    id: key,
    number: key,
    lineId: null,
    warehouse: null,
    need: 10,
    due: null,
    tags: new Set([key]),
    ...more,
  });
  const shares = shareOut(
    [
      supply({}),
      supply({ kind: 'buying', qty: 6, tags: new Set(['late']) }),
      supply({ warehouse: 'B', qty: 3 }),
    ],
    [
      demand('late', { due: '2027-02-01' }),
      demand('soon', { due: '2027-01-01', warehouse: 'A', need: 12 }),
    ],
  );
  expect(
    shares.map(({ demand: { key }, fromStock, missing, held }) => ({
      key,
      fromStock,
      missing,
      held,
    })),
  ).toEqual([
    // The purchase of 6 was made for the other, so it holds them although it is needed later.
    { key: 'soon', fromStock: 10, missing: 2, held: 6 },
    { key: 'late', fromStock: 3, missing: 1, held: 10 },
  ]);
});

test('hàng mua riêng đã nhập là của người đã đề xuất, tới khi xuất đủ; phần còn lại theo ngày hẹn', () => {
  const demand = (key: string, due: string, need: number): Demand => ({
    key,
    type: 'workOrder',
    id: key,
    number: key,
    lineId: null,
    warehouse: null,
    need,
    due,
    tags: new Set([key]),
  });
  const supply = (kind: Supply['kind'], qty: number, tag = ''): Supply => ({
    kind,
    warehouse: 'A',
    qty,
    date: null,
    paper: null,
    tags: new Set(tag ? [tag] : []),
  });
  const got = (stock: number, need: number, coming = 0) =>
    shareOut(
      [
        supply('stock', stock),
        ...(coming ? [supply('buying', coming, 'late')] : []),
      ],
      [demand('soon', '2027-01-01', 300), demand('late', '2027-02-01', need)],
      [{ tags: new Set(['late']), qty: 185 }],
    ).map(({ fromStock, missing, rivals }) => [
      fromStock,
      missing,
      rivals.map(({ number, earlier }) => [number, earlier]),
    ]);
  expect(got(285, 185)).toEqual([
    [100, 200, [['late', false]]],
    [185, 0, []],
  ]);
  // 100 of its 185 were issued: the 85 left are still its own.
  expect(got(185, 85)).toEqual([
    [100, 200, [['late', false]]],
    [85, 0, []],
  ]);
  // It needs 285 and 100 of them are still to come for it: 185 of what is there is its own, no more.
  expect(got(285, 285, 100)).toEqual([
    [100, 200, [['late', false]]],
    [185, 0, [['soon', true]]],
  ]);
  // Its own was issued already and the rest is on its way: what lies there goes by the day.
  expect(got(100, 100, 100)).toEqual([
    [100, 200, []],
    [0, 0, [['soon', true]]],
  ]);
});

test('hàng đang về kho khác vẫn là đang về: không mời mua lần hai', () => {
  const [one] = shareOut(
    [
      {
        kind: 'buying',
        warehouse: 'B',
        qty: 5,
        date: null,
        paper: null,
        tags: new Set<string>(),
      },
      {
        kind: 'stock',
        warehouse: 'B',
        qty: 5,
        date: null,
        paper: null,
        tags: new Set<string>(),
      },
    ],
    [
      {
        key: 'a',
        type: 'salesOrder',
        id: 'a',
        number: 'a',
        lineId: 'l',
        warehouse: 'A',
        need: 8,
        due: null,
        tags: new Set<string>(),
      },
    ],
  );
  expect(one).toMatchObject({ onHand: 0, coming: 5, missing: 3 });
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
    materials: [],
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
    materials: [],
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
    await call(reader, '/dtv/shortages'),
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

test('báo giá để lấy hàng: còn dòng nào, đơn nào đã lấy, đơn đang viết không tính', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await newCustomer(w);
  const items = [await newItem(w), await newItem(w)];
  const rows = items.map((itemCode) => ({ itemCode, qty: 2, rate: 1000 }));
  const quotation = await create(
    w.admin,
    'quotation',
    { customer, transactionDate: TODAY, validTill: '2099-01-01' },
    { lines: { items: rows.map((values) => ({ values })) } },
  );
  const open = async (except = '') => {
    const query = new URLSearchParams({ customer, ...(except && { except }) });
    const reply = await call(
      w.admin,
      `/dtv/orders/quotations?${query.toString()}`,
    );
    expect([reply.status, reply.body.error]).toEqual([200, undefined]);
    return reply.body.data as unknown as OpenQuotation[];
  };
  // Not confirmed yet: nothing to take from.
  expect(await open()).toEqual([]);
  ok(await step(w.admin, 'quotation', quotation, 'submit'), 200);
  const lines = (
    await connectionOf(app)
      .query.selectFrom('quotationItems')
      .select(['id'])
      .where('documentId', '=', quotation)
      .orderBy('sort')
      .execute<Row>()
  ).map(({ id }) => String(id));
  expect(await open()).toMatchObject([
    { id: quotation, total: 4000, left: lines, orders: [] },
  ]);

  const source = { type: 'quotation', id: quotation };
  const order = await create(
    w.admin,
    'salesOrder',
    {
      customer,
      transactionDate: TODAY,
      deliveryDate: TODAY,
      setWarehouse: w.warehouse,
    },
    {
      sources: [source],
      lines: {
        items: [{ values: rows[0], source: { ...source, lineId: lines[0] } }],
      },
    },
  );
  // A draft counts as well, but not for itself.
  expect(await open()).toMatchObject([
    { left: [lines[1]], orders: [{ type: 'salesOrder', id: order }] },
  ]);
  expect(await open(order)).toMatchObject([{ left: lines, orders: [] }]);
});
