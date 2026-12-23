// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  makeOrder,
  today,
  type World,
} from './purchasing-cases.js';
import {
  autoReorderOn,
  draft,
  machineLines,
  made,
  makeRequest,
  orderFrom,
  reorderItem,
  reorderRun,
  stockUp,
  viewOf,
  type Level,
} from './purchasing-requests-cases.js';

type TestApp = Parameters<typeof buildWorld>[1];

/** Đặt lại khi sắp hết (dot-3, mục 2), its settings, and how far an order may go past a request. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** A warehouse of its own for a case: one request a warehouse a day, so cases must not share one. */
const place = (w: World, name: string, values: Row = {}) =>
  create(w.admin, 'warehouse', { name: `${name} ${Math.random()}`, ...values });

/** Changes settings of one group, as the settings page does: only the fields sent. */
const save = (w: World, group: string, values: Row) =>
  call(w.admin, `/settings/${group}`, send(values, 'PUT'));

async function reorder(app: Application, testApp: TestApp) {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  await books(app, true, w.admin);
  const item = async (
    name: string,
    level: Partial<Level>,
    values: Row = {},
    uoms: Row[] = [],
  ) => {
    const warehouse = level.warehouse ?? (await place(w, name));
    const id = await reorderItem(
      w,
      [{ reorderLevel: 80, reorderQty: 275, ...level, warehouse }],
      values,
      uoms,
    );
    return { id, warehouse };
  };

  // Mục 2.4: on hand 25, level 80, nothing on order, 275 each time.
  const steel = await item('D16', {}, { leadTimeDays: 5 });
  await stockUp(app, w, steel.id, 25, steel.warehouse);
  // The quantity each time does not pass the level: the shortfall is added to it (reorder_item.py).
  const small = await item('nhỏ', { reorderLevel: 100, reorderQty: 10 });
  // A purchase unit counted whole: 275 pieces is 5.5 coils, so 6.
  const coil = await create(w.admin, 'uom', {
    name: `Cuộn ${Math.random()}`,
    wholeNumber: true,
  });
  const wire = await item('cuộn', {}, { purchaseUom: coil }, [
    { uom: coil, conversionFactor: 50 },
  ]);
  // A warehouse group adds up what its warehouses hold.
  const group = await place(w, 'Cụm', { isGroup: true });
  const first = await place(w, 'Cụm A', { parentWarehouse: group });
  const second = await place(w, 'Cụm B', { parentWarehouse: group });
  const grouped = await item('cụm', {
    warehouse: first,
    warehouseGroup: group,
  });
  await stockUp(app, w, grouped.id, 100, second);
  // A request that waits for approval already asks; a draft a person wrote does not.
  const waiting = await item('chờ duyệt', {});
  const asked = await makeRequest(w, [
    { itemCode: waiting.id, qty: 100, warehouse: waiting.warehouse },
  ]);
  const knex = await connectionOf(app).client<Knex>();
  await knex('material_requests').where({ id: asked }).update({
    status: 'review',
  });
  const written = await item('nháp', {});
  await makeRequest(w, [
    { itemCode: written.id, qty: 100, warehouse: written.warehouse },
  ]);
  // Billed and not arrived, with no order.
  const billed = await item('đang về', {});
  const invoice = await made(
    call(
      w.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: {
          supplier: w.supplier,
          postingDate: today,
          updateStock: false,
        },
        lines: {
          items: [
            {
              values: {
                itemCode: billed.id,
                qty: 100,
                rate: 1000,
                warehouse: billed.warehouse,
              },
            },
          ],
        },
      }),
    ),
  );
  await approve(w, 'purchaseInvoice', invoice);
  // Orders: an open one counts, a closed or cancelled one does not.
  const ordered = async (name: string) => {
    const one = await item(name, {});
    const order = await makeOrder(
      w,
      [{ itemCode: one.id, qty: 100, rate: 1000, warehouse: one.warehouse }],
      { setWarehouse: one.warehouse },
    );
    await approve(w, 'purchaseOrder', order);
    return { ...one, order };
  };
  const open = await ordered('đơn mở');
  const closed = await ordered('đơn đóng');
  const cancelled = await ordered('đơn huỷ');
  for (const [id, action] of [
    [closed.order, 'close'],
    [cancelled.order, 'cancel'],
  ]) {
    const done = await call(
      w.admin,
      `/documents/purchaseOrder/records/${id}/transitions/${action}`,
      send({ reason: 'thử' }),
    );
    expect({ status: done.status, error: done.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  }

  // Not yet asked for, so nothing happens until the settings say so.
  expect((await reorderRun(app)).ran).toBe(false);
  await autoReorderOn(app);
  const night = await reorderRun(app);
  expect([night.ran, night.failures]).toEqual([true, []]);

  const [line] = await machineLines(app, steel.id);
  expect(line).toMatchObject({ uom: w.uom, warehouse: steel.warehouse });
  expect(Number(line.qty)).toBe(275);
  expect(Number(line.onHandQty)).toBe(25);
  expect(Number(line.projectedQty)).toBe(25);
  expect(String(line.scheduleDate).length).toBeGreaterThan(0);
  const view = await viewOf(w, String(line.request));
  expect(view.status).not.toBe('draft');
  const stored = await knex('material_request_items')
    .where({ document_id: line.request })
    .select(knex.raw('cast(schedule_date as text) as day'));
  expect(String((stored[0] as Row).day).slice(0, 10)).toBe(addDays(today, 5));

  const quantities = async (id: string) =>
    (await machineLines(app, id)).map((row) => [
      Number(row.qty),
      String(row.uom),
    ]);
  expect(await quantities(small.id)).toEqual([[110, w.uom]]);
  expect(await quantities(wire.id)).toEqual([[6, coil]]);
  expect(await quantities(grouped.id)).toEqual([]);
  expect(await quantities(waiting.id)).toEqual([]);
  expect(await quantities(written.id)).toEqual([[275, w.uom]]);
  expect(await quantities(billed.id)).toEqual([]);
  expect(await quantities(open.id)).toEqual([]);
  expect(await quantities(closed.id)).toEqual([[275, w.uom]]);
  expect(await quantities(cancelled.id)).toEqual([[275, w.uom]]);

  // The same night again, and again as if the day had not been noted: nothing twice.
  expect((await reorderRun(app)).ran).toBe(false);
  expect((await reorderRun(app, true)).created).toEqual([]);
  expect(await quantities(steel.id)).toHaveLength(1);

  // The job tells whoever approves requests, once.
  const told = async () =>
    (
      (await call(w.admin, '/notificationInApp/messages?pageSize=50')).body
        .data as unknown as {
        title: string;
        body: string;
        target?: { type: string; path: string };
      }[]
    ).filter((message) => message.body.includes(String(line.number)));
  await vi.waitFor(async () => expect(await told()).toHaveLength(1), {
    timeout: 90_000,
    interval: 2_000,
  });
  const [message] = await told();
  // Words, not the keys: the server's own locale files hold them.
  expect(message.title).toMatch(/^(Máy vừa lập|.*request)/);
  // It leads to the list of material requests.
  expect(message.target?.path).toBe('/purchasing/material-requests');

  await diedHalfWay(app, w);
  await movingStock(app, w);
  await refusals(w);
  await maximum(app, w);
  await allowance(w);
}

/** A run that died after its first request is finished the same day, each item asked once. */
async function diedHalfWay(app: Application, w: World) {
  const yard = await place(w, 'Đứt giữa chừng');
  const items: string[] = [];
  for (let at = 0; at < 3; at += 1)
    items.push(
      await reorderItem(w, [
        { warehouse: yard, reorderLevel: 5, reorderQty: 8 },
      ]),
    );
  const documents = app.container.resolve(documentServiceToken);
  let created = 0;
  const dying = new Proxy(documents, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name);
      if (name === 'create')
        return (...args: Parameters<typeof documents.create>) => {
          created += 1;
          if (created > 1) throw new Error('gone');
          return documents.create(...args);
        };
      return typeof value === 'function'
        ? (value.bind(target) as unknown)
        : value;
    },
  });
  await expect(
    reorderRun(app, true, {
      documents: () => dying,
      linesPerRequest: 1,
      logger: {
        warn: () => {
          throw new Error('the process died');
        },
      },
    }),
  ).rejects.toThrow('the process died');
  const asked = async () =>
    (await Promise.all(items.map((id) => machineLines(app, id)))).map(
      (lines) => lines.length,
    );
  expect((await asked()).filter(Boolean)).toHaveLength(1);
  const rest = await reorderRun(app, false, { linesPerRequest: 1 });
  expect([rest.ran, rest.failures]).toEqual([true, []]);
  expect(await asked()).toEqual([1, 1, 1]);
  // Approved at once: a new company has no approval flow for material requests.
  for (const id of items)
    expect((await machineLines(app, id))[0].status).toBe('approved');
}

/** Goods on their way between two warehouses are expected where they are going. */
async function movingStock(app: Application, w: World) {
  const from = await place(w, 'Nguồn');
  const to = await place(w, 'Đích');
  const road = await place(w, 'Đường', {
    warehouseType: 'Kho đang đi đường',
  });
  const moved = await reorderItem(w, [
    { warehouse: to, reorderLevel: 10, reorderQty: 5 },
  ]);
  await stockUp(app, w, moved, 20, from);
  const knex = await connectionOf(app).client<Knex>();
  const type = await knex('stock_entry_types')
    .where({ purpose: 'materialTransfer', add_to_transit: true })
    .first('id');
  const sent = await made(
    draft(
      w,
      'stockEntry',
      {
        stockEntryType: String((type as Row).id),
        postingDate: today,
        toWarehouse: to,
      },
      [{ itemCode: moved, qty: 20, sWarehouse: from, tWarehouse: road }],
    ),
  );
  await approve(w, 'stockEntry', sent);
  expect((await reorderRun(app, true)).failures).toEqual([]);
  expect(await machineLines(app, moved)).toEqual([]);

  // A transfer level asks to move from the other warehouse; the accounting switch does not matter.
  const shop = await place(w, 'Cửa hàng');
  const shelf = await reorderItem(w, [
    {
      warehouse: shop,
      reorderLevel: 5,
      reorderQty: 8,
      purpose: 'transfer',
      fromWarehouse: from,
    },
  ]);
  await books(app, false, w.admin);
  expect((await reorderRun(app, true)).failures).toEqual([]);
  const [line] = await machineLines(app, shelf);
  expect(Number(line.qty)).toBe(8);
  expect((await viewOf(w, String(line.request))).actions).toMatchObject({
    createEntry: { shown: true, enabled: true },
    createOrders: { shown: false },
  });
}

/** Tối đa: the run tops up to it, and the line keeps what was asked for. */
async function maximum(app: Application, w: World) {
  const store = await place(w, 'Sơn');
  const paint = await reorderItem(w, [
    { warehouse: store, reorderLevel: 800, maxLevel: 2000 },
  ]);
  await stockUp(app, w, paint, 620, store);
  expect((await reorderRun(app, true)).failures).toEqual([]);
  const [line] = await machineLines(app, paint);
  expect(Number(line.qty)).toBe(1380);
  const knex = await connectionOf(app).client<Knex>();
  const kept = await knex('material_request_items')
    .where({ document_id: line.request, item_code: paint })
    .first('reorder_qty', 'reorder_level');
  expect([
    Number((kept as Row).reorder_qty),
    Number((kept as Row).reorder_level),
  ]).toEqual([1380, 800]);
  expect((await reorderRun(app, true)).failures).toEqual([]);
  expect(await machineLines(app, paint)).toHaveLength(1);
}

/** What the reorder rows of an item and the settings refuse. */
async function refusals(w: World) {
  const warehouse = await place(w, 'Một');
  const group = await place(w, 'Nhóm khác', { isGroup: true });
  const refused = async (levels: Partial<Level>[], reason: string) => {
    const made = await call(
      w.admin,
      '/documents/item/records',
      send({
        code: `S-${Math.random()}`,
        values: {
          name: `Sai ${Math.random()}`,
          uom: w.uom,
          itemGroup: w.itemGroup,
        },
        lines: {
          itemReorders: levels.map((level) => ({
            values: {
              warehouse,
              purpose: 'purchase',
              reorderLevel: 1,
              reorderQty: 1,
              ...level,
            },
          })),
        },
      }),
    );
    expect(made.body.error?.reason).toBe(reason);
  };
  await refused([{ warehouse: group }], 'PURCHASING_REORDER_WAREHOUSE');
  await refused([{}, {}], 'PURCHASING_REORDER_DUPLICATE');
  await refused([{ reorderQty: 0 }], 'PURCHASING_REORDER_QTY_REQUIRED');
  await refused(
    [{ reorderLevel: 10, maxLevel: 10 }],
    'PURCHASING_REORDER_MAX',
  );
  await refused([{ warehouseGroup: group }], 'PURCHASING_REORDER_GROUP');
  await refused([{ purpose: 'transfer' }], 'PURCHASING_REORDER_FROM');

  const late = await save(w, 'stock', { reorderTime: '25:00' });
  expect(late.body.error?.reason).toMatch(/^ACCOUNTING_ERP_SETTINGS_/);
  const over = await save(w, 'buying', { overOrderAllowance: 101 });
  expect(over.status).toBe(400);
  expect((await save(w, 'stock', { reorderTime: '00:00' })).status).toBe(200);
}

/** An order may go past its request by the allowance, and no more. */
async function allowance(w: World) {
  const saved = await save(w, 'buying', { overOrderAllowance: 10 });
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const item = await create(w.admin, 'item', {
    name: `Dư ${Math.random()}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  const id = await makeRequest(w, [
    { itemCode: item, qty: 100, supplier: w.supplier },
  ]);
  await approve(w, 'materialRequest', id);
  const [asked] = (await viewOf(w, id)).lines;
  const ordered = await orderFrom(w, id, [{ lineId: asked.id }]);
  const orderId = (ordered.body.data as unknown as { id: string }[])[0].id;
  const change = async (qty: number) => {
    const record = await call(
      w.admin,
      `/documents/purchaseOrder/records/${orderId}`,
    );
    const changed = await call(
      w.admin,
      `/documents/purchaseOrder/records/${orderId}`,
      send(
        {
          version: (record.body.data as unknown as { version: number }).version,
          lines: {
            items: [
              {
                values: {
                  itemCode: item,
                  qty,
                  rate: 1000,
                  warehouse: w.warehouse,
                  materialRequest: id,
                  materialRequestItem: asked.id,
                },
              },
            ],
          },
        },
        'PATCH',
      ),
    );
    expect({ status: changed.status, error: changed.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  };
  await change(111);
  const tooMuch = await step(w.admin, 'purchaseOrder', orderId, 'submit');
  expect(tooMuch.body.error?.reason).toBe('PURCHASING_PO_OVER_REQUEST');
  await change(110);
  await approve(w, 'purchaseOrder', orderId);
  expect((await viewOf(w, id)).progressOrdered).toBe(100);
}

test('reordering what runs low', async ({ app, testApp }) => {
  await reorder(app, testApp);
}, 600_000);
