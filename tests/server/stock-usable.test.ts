// @vitest-environment node
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { projectedQuantities } from '../../server/purchasing/projected.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approvePaper,
  ID,
  orderOf,
  paper,
  shop,
  tag,
  today,
  transferRows,
  worldFor,
  type Shop,
  type World,
} from './manufacturing-material-world.js';
import {
  approve,
  makeOrder,
  strangerOf,
} from './purchasing-cases.js';

/**
 * "Còn dùng được", the dates along the chain and the reason of a late order (de-bai-noi-phan-he.md part C, round C-1;
 * `server/stock/usable.ts`, `delay.ts`; the formulas of ERPNext `bin.py` and `get_reserved_qty_for_production`).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const world = worldFor('vn_tt99_2025');

const later = (days: number): string => {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const read = async <T>(w: World, path: string): Promise<T> => {
  const reply = await call(w.admin, path);
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as T;
};

interface Figures {
  onHand: number;
  incoming: number;
  making: number;
  promised: number;
  reserved: number;
  usable: number;
  late: number;
  lateDate: string | null;
}
interface Part {
  kind: string;
  qty: number;
  late: boolean;
  document: {
    type: string;
    id: string | null;
    number: string | null;
    partner: string | null;
    subject: string | null;
  } | null;
}
interface Usable {
  figures: Figures;
  parts: Part[];
}
interface Material {
  itemId: string;
  onHand: number;
  usable: number;
  late: number;
  lateDate: string | null;
  short: number;
}
interface Delay {
  kind: string;
  days: number;
  item: string | null;
  promisedDate: string | null;
  document: Part['document'];
  workOrder: Part['document'];
}

const usable = async (w: World, item: string, query = ''): Promise<Usable> =>
  (
    await read<Record<string, Usable>>(w, `/stock/usable?items=${item}${query}`)
  )[item]!;

const materialsOf = async (w: World, order: string): Promise<Material[]> =>
  (
    await read<{ materials: Material[] }>(
      w,
      `/manufacturing/workOrders/${order}/overview`,
    )
  ).materials;

const delayOf = async (
  w: World,
  kind: 'salesOrders' | 'workOrders',
  id: string,
) =>
  (await read<{ delay: Delay | null }>(w, `/stock/delays/${kind}/${id}`)).delay;

/** Another work order of the shop's product (2 and 3 of the materials for 10). */
async function workOrder(s: Shop, app: Application, values: Row) {
  const head = await orderOf(app, s.order);
  const id = await create(s.world.admin, 'workOrder', {
    itemId: s.item,
    bomId: head.bomId,
    sourceWarehouseId: s.source,
    ...values,
  });
  return id;
}

const bought = (
  s: Shop,
  item: string,
  qty: number,
  day: string,
  extra: Row = {},
) =>
  makeOrder(
    s.world,
    [
      {
        itemCode: item,
        qty,
        rate: 1000,
        warehouse: s.source,
        scheduleDate: day,
        ...extra,
      },
    ],
    { scheduleDate: day, setWarehouse: s.source },
  );

const salesOrder = async (
  w: World,
  item: string,
  qty: number,
  warehouse: string,
  day: string,
  extra: Row = {},
) => {
  const customer = await create(w.admin, 'customer', {
    name: `Khach ${tag()}`,
  });
  return create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: day },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate: 1000,
              warehouse,
              deliveryDate: day,
              ...extra,
            },
          },
        ],
        taxes: [],
      },
    },
  );
};

const lineOf = async (app: Application, order: string) =>
  String(
    (
      await connectionOf(app)
        .query.selectFrom('salesOrderItems')
        .select(['id'])
        .where('documentId', '=', order)
        .executeTakeFirstOrThrow<Row>()
    ).id,
  );

const stockIn = (
  app: Application,
  item: string,
  warehouse: string,
  qty: number,
) =>
  connectionOf(app).transaction((tx) =>
    app.container.resolve(stockLedgerServiceToken).post(tx, {
      voucherType: 'stockTest',
      voucherId: ID(),
      postingDate: today,
      postingTime: '00:00:02',
      entries: [
        { itemCode: item, warehouse, actualQty: qty, incomingRate: 1000 },
      ],
    }),
  );

test('two work orders take the same material; what one already took is not counted twice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const s = await shop(app, w);
  const [m0, m1] = s.materials as [string, string];
  // The shop's order (20) takes 4 and 6; this one (400) takes 80 and 120 of 100 each.
  const big = await workOrder(s, app, { qty: 400 });
  // A draft holds nothing yet.
  expect((await materialsOf(w, s.order))[0]!.usable).toBe(100);
  await approve(w, 'workOrder', big);
  const [first, second] = await materialsOf(w, s.order);
  expect([first!.onHand, first!.usable, first!.short]).toEqual([100, 20, 0]);
  expect([second!.usable, second!.short]).toEqual([-20, 6]);
  // Its own claim is left out: only the other order's is taken off.
  expect((await materialsOf(w, big)).map((row) => row.usable)).toEqual([
    96, 94,
  ]);
  expect((await materialsOf(w, big))[1]!.short).toBe(26);

  // A new order not saved yet sees both claims: 100 - 4 - 80 = 16 of the 20 it needs.
  const head = await orderOf(app, s.order);
  const preview = await read<{ materials: Material[] }>(
    w,
    `/manufacturing/workOrders/preview?bomId=${String(head.bomId)}&qty=100&sourceWarehouseId=${s.source}`,
  );
  expect([preview.materials[0]!.usable, preview.materials[0]!.short]).toEqual([
    16, 4,
  ]);

  // 30 of the first material is taken to the workshop: the claim shrinks by what left the warehouse.
  const issue = await paper(
    app,
    'transfer',
    { workOrderId: big },
    transferRows(s, [30, 0]).slice(0, 1),
  );
  await approvePaper(app, 'transfer', issue);
  const after = await usable(w, m0, `&warehouse=${s.source}`);
  expect([after.figures.onHand, after.figures.reserved]).toEqual([70, 54]);
  expect((await materialsOf(w, s.order))[0]!.usable).toBe(20);

  // An order on hold holds nothing (ERPNext: Stopped).
  await approve(w, 'workOrder', await workOrder(s, app, { qty: 50 }));
  expect((await usable(w, m1, `&warehouse=${s.source}`)).figures.reserved).toBe(
    141,
  );
  const held = await workOrder(s, app, { qty: 100 });
  await approve(w, 'workOrder', held);
  expect((await step(w.admin, 'workOrder', held, 'pause')).status).toBe(200);
  expect((await usable(w, m1, `&warehouse=${s.source}`)).figures.reserved).toBe(
    141,
  );
});

test('warehouses apart, units of the line, paused sales orders, goods coming late', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const s = await shop(app, w);
  const box = await create(w.admin, 'uom', { name: `Thung ${tag()}` });
  const item = await create(
    w.admin,
    'item',
    { name: `Hat ${tag()}`, uom: w.uom, itemGroup: w.itemGroup },
    { lines: { uoms: [{ values: { uom: box, conversionFactor: 12 } }] } },
  );
  const other = await create(w.admin, 'warehouse', { name: `Phu ${tag()}` });
  await stockIn(app, item, s.source, 30);
  await stockIn(app, item, other, 7);

  // Sold 2 boxes from the source warehouse: 24 in stock units. Bought 3 boxes, due in ten days.
  const sold = await salesOrder(w, item, 2, s.source, later(3), { uom: box });
  await approve(w, 'salesOrder', sold);
  const order = await bought(s, item, 3, later(10), {
    uom: box,
    conversionFactor: 12,
  });
  await approve(w, 'purchaseOrder', order);

  // The overview of Bán hàng says what the store has in the order's own unit: 37 pieces are 3.083 boxes.
  const home = await call(w.admin, '/sales/home/board?step=orders');
  expect(
    (home.body.data as unknown as { rows: Row[] }).rows.find(
      (row) => row.id === sold,
    ),
  ).toMatchObject({ qty: 2, have: 3.083 });

  const here = await usable(w, item, `&warehouse=${s.source}`);
  expect(here.figures).toMatchObject({
    onHand: 30,
    promised: 24,
    incoming: 36,
    usable: 42,
    late: 0,
  });
  expect((await usable(w, item)).figures).toMatchObject({
    onHand: 37,
    usable: 49,
  });
  expect((await usable(w, item, `&warehouse=${other}`)).figures.usable).toBe(7);

  // Wanted before the goods arrive: they do not count, and their day is said.
  const short = await usable(
    w,
    item,
    `&warehouse=${s.source}&needBy=${later(3)}`,
  );
  expect(short.figures).toMatchObject({
    incoming: 0,
    usable: 6,
    late: 36,
    lateDate: later(10),
  });
  expect(short.parts.find((part) => part.kind === 'purchase')!.late).toBe(true);

  // The order's own claim is left out, and its delivery date is the day wanted.
  const sellable = await read<Record<string, number>>(
    w,
    `/sales/availability?items=${item}&warehouse=${s.source}&exclude=${sold}`,
  );
  expect(sellable[item]).toBe(30);

  // A sales order on hold is owed nothing (ERPNext: On Hold).
  expect((await step(w.admin, 'salesOrder', sold, 'pause')).status).toBe(200);
  expect(
    (await usable(w, item, `&warehouse=${s.source}`)).figures.promised,
  ).toBe(0);
  expect((await step(w.admin, 'salesOrder', sold, 'resume')).status).toBe(200);

  // A second order for more than the warehouse holds is held up by the purchase: 10 - 3 = 7 days.
  const big = await salesOrder(w, item, 4, s.source, later(3), { uom: box });
  await approve(w, 'salesOrder', big);
  const delay = await delayOf(w, 'salesOrders', big);
  expect(delay).toMatchObject({
    kind: 'material',
    days: 7,
    item,
    promisedDate: later(10),
    workOrder: null,
  });
  expect(delay!.document).toMatchObject({ type: 'purchaseOrder', id: order });
});

test('the delivery day goes down to the work order and the request; a late material and a late order are told', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const s = await shop(app, w);
  const [m0, m1] = s.materials as [string, string];
  const head = await orderOf(app, s.order);
  const sold = await salesOrder(w, s.item, 500, w.warehouse, later(8));
  await approve(w, 'salesOrder', sold);
  const lineId = await lineOf(app, sold);

  const made = await call(
    w.admin,
    `/manufacturing/salesOrders/${sold}/workOrders`,
    send({ lines: [{ lineId }] }),
  );
  expect(made.status).toBe(200);
  const order = String((made.body.data as unknown as Row[])[0]!.id);
  const end = async (id: string) =>
    String((await orderOf(app, id)).expectedEndDate).slice(0, 10);
  expect(await end(order)).toBe(later(8));
  // Made by hand with the order named: the same day. A day of its own is kept.
  const byHand = await workOrder(s, app, {
    qty: 1,
    salesOrderId: sold,
    salesOrderLineId: lineId,
  });
  expect(await end(byHand)).toBe(later(8));
  const typed = await workOrder(s, app, {
    qty: 1,
    salesOrderId: sold,
    salesOrderLineId: lineId,
    expectedEndDate: later(20),
  });
  expect(await end(typed)).toBe(later(20));
  await connectionOf(app)
    .query.deleteFrom('workOrderItems')
    .where('documentId', 'in', [byHand, typed])
    .execute();

  // 100 and 150 needed; 100 of each held, the shop's order takes 4 and 6 of them.
  await connectionOf(app)
    .query.updateTable('workOrders')
    .set({ sourceWarehouseId: s.source })
    .where('id', '=', order)
    .execute();
  await connectionOf(app)
    .query.updateTable('workOrderItems')
    .set({ sourceWarehouseId: s.source })
    .where('documentId', '=', order)
    .execute();

  // The request is dated by the start of the work order, and asks for what is missing of the usable.
  await connectionOf(app)
    .query.updateTable('workOrders')
    .set({ plannedStartDate: later(2) })
    .where('id', '=', order)
    .execute();
  await approve(w, 'workOrder', order);
  const asked = await call(
    w.admin,
    `/manufacturing/salesOrders/${sold}/rawMaterialRequest`,
    send({ lines: [lineId] }),
  );
  expect({ status: asked.status, error: asked.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const request = String(
    (asked.body.data as unknown as { made: Row }).made.id,
  );
  const rows = await connectionOf(app)
    .query.selectFrom('materialRequestItems')
    .select(['itemCode', 'qty', 'scheduleDate'])
    .where('documentId', '=', request)
    .execute<Row>();
  // Its own order's claim is the same need: 100 - 96 and 150 - 94.
  expect(
    Object.fromEntries(
      rows.map((row) => [
        String(row.itemCode),
        [Number(row.qty), String(row.scheduleDate).slice(0, 10)],
      ]),
    ),
  ).toEqual({ [m0]: [4, later(2)], [m1]: [56, later(2)] });

  expect(await delayOf(w, 'workOrders', order)).toBeNull();
  const purchase = await bought(s, m1, 80, later(5));
  await approve(w, 'purchaseOrder', purchase);
  const delay = await delayOf(w, 'workOrders', order);
  expect(delay).toMatchObject({
    kind: 'material',
    days: 3,
    item: m1,
    promisedDate: later(5),
  });
  expect(delay!.document!.id).toBe(purchase);
  expect(delay!.workOrder!.id).toBe(order);
  expect((await delayOf(w, 'salesOrders', sold))!.days).toBe(3);
  const material = (await materialsOf(w, order)).find(
    (row) => row.itemId === m1,
  )!;
  expect([material.late, material.lateDate, material.short]).toEqual([
    80,
    later(5),
    56,
  ]);

  // Past its end day by more than the material is late: that is the one reason.
  await connectionOf(app)
    .query.updateTable('workOrders')
    .set({ expectedEndDate: later(-4) })
    .where('id', '=', order)
    .execute();
  expect(await delayOf(w, 'workOrders', order)).toMatchObject({
    kind: 'overdue',
    days: 4,
  });

  // The finished goods of the order count as being made, what its order is owed as promised.
  const goods = await usable(w, s.item);
  expect(goods.figures.making).toBe(520);
  expect(goods.figures.promised).toBe(500);
  expect(head.bomId).toBeTruthy();

  // The reorder's projected figure takes off what is owed and reserved and adds what is made (ERPNext projected_qty).
  await connectionOf(app)
    .query.insertInto('itemReorders')
    .values({
      id: ID(),
      documentId: m0,
      sort: 1,
      warehouse: s.source,
      reorderLevel: 1,
      reorderQty: 1,
      purpose: 'purchase',
    })
    .execute();
  const projected = await connectionOf(app).transaction((tx) =>
    projectedQuantities(tx),
  );
  // 100 held, less 4 of the shop's order and 100 of this one; the request is still a draft.
  expect(projected.get(`${m0}|${s.source}`)).toBe(-4);
});

test('a person who may not open the papers gets the figures without their numbers or names', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const s = await shop(app, w);
  const [m0] = s.materials as [string];
  const sold = await salesOrder(w, m0, 5, s.source, later(1));
  await approve(w, 'salesOrder', sold);
  await approve(
    w,
    'purchaseOrder',
    await bought(s, m0, 10, later(9)),
  );
  const big = await workOrder(s, app, {
    qty: 500,
    plannedStartDate: later(2),
  });
  await approve(w, 'workOrder', big);

  const path = `/stock/usable?items=${m0}&warehouse=${s.source}`;
  expect((await anonymous(testApp, path)).status).toBe(401);
  const who = await strangerOf(testApp, w);
  expect((await call(who, path)).status).toBe(403);
  expect((await call(who, `/stock/delays/workOrders/${big}`)).status).toBe(403);

  const key = `floor${tag()}`;
  const authz = app.container.resolve(authorizationToken);
  const type = app.container.resolve(documentRegistryToken).get('workOrder')!;
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: { type: 'composite', id: type.compositeId },
        actions: ['view', 'create'].map((action) => ({
          action,
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        })),
      },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });

  const reply = await call(who, path);
  expect(reply.status).toBe(200);
  const seen = (reply.body.data as unknown as Record<string, Usable>)[m0]!;
  const full = await usable(w, m0, `&warehouse=${s.source}`);
  expect(seen.figures).toEqual(full.figures);
  for (const part of seen.parts) {
    if (!part.document) continue;
    if (part.document.type === 'workOrder') {
      expect(part.document.number).toBeTruthy();
      continue;
    }
    expect(part.document).toEqual({
      type: part.document.type,
      id: null,
      number: null,
      partner: null,
      subject: null,
    });
  }
  expect(full.parts.some((part) => part.document?.partner)).toBe(true);
  expect(JSON.stringify(seen)).not.toMatch(/rate|amount|price|cost/i);

  const delayed = await call(who, `/stock/delays/workOrders/${big}`);
  expect(delayed.status).toBe(200);
  const { delay } = delayed.body.data as unknown as { delay: Delay };
  expect(delay.document).toMatchObject({
    type: 'purchaseOrder',
    id: null,
    number: null,
    partner: null,
  });
  expect(delay.workOrder!.id).toBe(big);
  // Nothing of a sales order they may not open.
  expect((await call(who, `/stock/delays/salesOrders/${sold}`)).status).toBe(
    403,
  );
});
