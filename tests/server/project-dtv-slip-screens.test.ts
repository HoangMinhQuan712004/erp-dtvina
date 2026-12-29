// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
  send,
  step,
  TODAY,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  draft,
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  ISSUE,
  issued,
  named,
  newCustomer,
  newItem,
  newSupplier,
  ok,
  ordered,
  personWith,
  RECEIPT,
  received,
  sold,
  type DtvWorld,
} from './project-dtv-world.js';

/** What the screens of the two slips read and write (task 6b): the server's side of `client/project/dtvina/goods/`. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

const post = async (
  session: Session,
  path: string,
  body: unknown,
): Promise<{ status: number; data: unknown }> => {
  const reply = await call(session, path, send(body));
  return { status: reply.status, data: reply.body.data };
};
const prefilled = (session: Session, type: string, order: string, id: string) =>
  post(session, `/documents/${type}/draft`, {
    sources: [{ type: order, id }],
  }) as Promise<{
    status: number;
    data: { lines: { items: { values: Row; source: Row }[] } };
  }>;
const facts = (session: Session, type: string, lines: readonly Row[]) =>
  post(session, '/dtv/goods/lineFacts', { type, lines });

test('phiếu mở từ đơn chứa đúng số còn lại, và mang giá của đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const order = await ordered(app, w, await newSupplier(w), [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  await received(w, [{ itemId: item, qty: 4 }], order);
  const first = await prefilled(w.admin, RECEIPT, 'purchaseOrder', order.id);
  expect(first.data.lines.items).toMatchObject([
    { values: { itemId: item }, source: { lineId: order.lines[0] } },
  ]);
  expect(Number(first.data.lines.items[0].values.qty)).toBe(6);
  expect(Number(first.data.lines.items[0].values.rate)).toBe(1000);

  // With the rest in, nothing is waiting.
  await received(w, [{ itemId: item, qty: 6 }], order);
  const after = await prefilled(w.admin, RECEIPT, 'purchaseOrder', order.id);
  expect(after.status === 200 ? after.data.lines.items : []).toEqual([]);

  const customer = await newCustomer(w);
  const sale = await sold(app, w, customer, [
    { itemCode: item, qty: 5, rate: 3000 },
  ]);
  await issued(w, [{ itemId: item, qty: 2 }], sale);
  const out = await prefilled(w.admin, ISSUE, 'salesOrder', sale.id);
  expect(Number(out.data.lines.items[0].values.qty)).toBe(3);
});

test('mỗi dòng nói đơn vị, số còn chờ và tồn trong kho đã chọn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  await received(w, [{ itemId: item, qty: 7, rate: 1000 }]);
  const sale = await sold(app, w, await newCustomer(w), [
    { itemCode: item, qty: 5, rate: 3000 },
  ]);
  await issued(w, [{ itemId: item, qty: 2 }], sale);
  const answer = await facts(w.admin, ISSUE, [
    { itemId: item, orderItemId: sale.lines[0], warehouseId: w.warehouse },
    { itemId: item, orderItemId: null, warehouseId: null },
  ]);
  expect(answer.data).toEqual([
    { uom: expect.stringMatching(/^Cái /u), left: 3, onHand: 5 },
    { uom: expect.stringMatching(/^Cái /u), left: null, onHand: null },
  ]);
  // No money in it, and nothing for who neither views nor makes slips.
  const keeper = await personWith(app, testApp, w, { [ISSUE]: ['create'] });
  expect((await facts(keeper, ISSUE, [{ itemId: item }])).status).toBe(200);
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  expect((await facts(stranger, ISSUE, [{ itemId: item }])).status).toBe(403);
  // What an order still waits for is said only of an order the person may open.
  const line = { itemId: item, orderItemId: sale.lines[0] };
  expect((await facts(keeper, ISSUE, [line])).data).toMatchObject([
    { left: null },
  ]);
  const seller = await personWith(app, testApp, w, {
    [ISSUE]: ['create'],
    salesOrder: ['view'],
  });
  expect((await facts(seller, ISSUE, [line])).data).toMatchObject([
    { left: 3 },
  ]);
  const own = await personWith(app, testApp, w, {
    [ISSUE]: ['create'],
    'salesOrder@personal': ['view'],
  });
  expect((await facts(own, ISSUE, [line])).data).toMatchObject([
    { left: null },
  ]);
});

test('phiếu nháp không giữ hàng: phiếu thứ hai vẫn mở đủ số còn chờ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const order = await ordered(app, w, await newSupplier(w), [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  ok(await draft(w.admin, w, [{ itemId: item, qty: 10 }], order), 201);
  const second = await prefilled(w.admin, RECEIPT, 'purchaseOrder', order.id);
  expect(Number(second.data.lines.items[0].values.qty)).toBe(10);
  expect(
    (
      await facts(w.admin, RECEIPT, [
        { itemId: item, orderItemId: order.lines[0] },
      ])
    ).data,
  ).toMatchObject([{ left: 10 }]);
});

test('đơn đặt theo cây, kho tính theo kg: số còn chờ và tồn nói theo cây', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const bar = await create(w.admin, 'uom', { name: named('Cây') });
  const item = await newItem(w, {
    lines: { uoms: [{ values: { uom: bar, conversionFactor: 6 } }] },
  });
  const order = await ordered(app, w, await newSupplier(w), [
    { itemCode: item, qty: 5, rate: 6000, uom: bar },
  ]);
  await received(w, [{ itemId: item, qty: 2 }], order);
  expect(
    (
      await facts(w.admin, RECEIPT, [
        {
          itemId: item,
          orderItemId: order.lines[0],
          warehouseId: w.warehouse,
        },
      ])
    ).data,
  ).toEqual([{ uom: expect.stringMatching(/^Cây /u), left: 3, onHand: 2 }]);

  // Who may see the slip and not its order counts in the same bars, and is not told what the order waits for.
  const slip = await received(w, [{ itemId: item, qty: 1 }], order);
  const looker = await personWith(app, testApp, w, { [RECEIPT]: ['view'] });
  const page = (await call(looker, `/documents/${RECEIPT}/records/${slip}`))
    .body.data as unknown as { lines: { items: Row[] } };
  const [line] = page.lines.items;
  expect(Number(line.qty)).toBe(1);
  expect(
    (
      await facts(looker, RECEIPT, [
        {
          itemId: String(line.itemId),
          orderItemId: line.purchaseOrderItemId,
          warehouseId: w.warehouse,
        },
      ])
    ).data,
  ).toEqual([{ uom: expect.stringMatching(/^Cây /u), left: null, onHand: 3 }]);
});

test('sửa nháp như màn gửi: dòng vẫn là của đơn, và giá vẫn theo đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 10 }], order),
    201,
  );
  const path = `/documents/${RECEIPT}/records/${id}`;
  const record = (await call(w.admin, path)).body.data as unknown as {
    lines: { items: Row[] };
  };
  const [line] = record.lines.items;
  // The form sends every cell of the table back, and no source (`changesOf`).
  ok(
    await call(
      w.admin,
      path,
      send(
        {
          lines: {
            items: [
              {
                values: {
                  itemId: line.itemId,
                  qty: '3',
                  rate: String(line.rate),
                  vatPercent: String(line.vatPercent),
                  warehouseId: line.warehouseId,
                  purchaseOrderId: line.purchaseOrderId,
                  purchaseOrderItemId: line.purchaseOrderItemId,
                },
              },
            ],
          },
        },
        'PATCH',
      ),
    ),
    200,
  );
  ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
  expect(
    await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
  ).toMatchObject({ stock: 3, received: 3, payable: 3300 });
});

test('người không được xem giá mở và lưu phiếu của đơn mà không thấy giá', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const keeper = await personWith(app, testApp, w, {
    [RECEIPT]: ['view', 'create', 'update', 'submit'],
    purchaseOrder: ['view'],
  });
  const described = JSON.stringify(
    (await call(keeper, `/documents/${RECEIPT}`)).body.data,
  );
  expect(described).not.toMatch(/"(?:rate|vatPercent|totalAmount)"/u);
  const start = await prefilled(keeper, RECEIPT, 'purchaseOrder', order.id);
  expect(start.status).toBe(200);
  const [line] = start.data.lines.items;
  expect(line.values).not.toHaveProperty('rate');
  expect(line.values).not.toHaveProperty('vatPercent');
  const id = ok(
    await call(
      keeper,
      `/documents/${RECEIPT}/records`,
      send({
        values: { postingDate: TODAY, warehouseId: w.warehouse },
        sources: [{ type: 'purchaseOrder', id: order.id }],
        lines: {
          items: [
            {
              values: { itemId: item, qty: '10' },
              source: {
                type: 'purchaseOrder',
                id: order.id,
                lineId: order.lines[0],
              },
            },
          ],
        },
      }),
    ),
    201,
  );
  ok(await step(keeper, RECEIPT, id, 'submit'), 200);
  // They see no money; the order's price made the debt all the same.
  const seen = (await call(keeper, `/documents/${RECEIPT}/records/${id}`)).body
    .data as Row;
  expect(JSON.stringify(seen)).not.toMatch(/"(?:rate|totalAmount)"/u);
  expect(
    await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
  ).toMatchObject({ stock: 10, payable: 11000 });
});
