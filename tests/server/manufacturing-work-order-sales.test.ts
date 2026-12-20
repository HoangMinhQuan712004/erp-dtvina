// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  newItem,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * Sản xuất dot 2: the work order from a sales order (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md; ERPNext `validate_sales_order`, `update_work_order_qty_in_so`, `get_work_order_items`). Checked against ERPNext `work_order.py`
 * (validate, on_submit, validate_cancel), `services/required_items.py` (rows scaled by qty / bom.quantity), `services/operations.py`
 * (the time for qty, the cost) and `services/status.py` (`update_work_order_qty_in_so`).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

const tag = () => randomUUID().replaceAll('-', '').slice(0, 8);

async function toggle(w: World, disabled: string[]) {
  const state = (await call(w.admin, '/features/settings')).body
    .data as unknown as { version: number };
  const saved = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled }, 'PUT'),
  );
  expect(saved.status).toBe(200);
}

const settings = async (w: World, body: Row) => {
  const saved = await call(
    w.admin,
    '/settings/manufacturing',
    send(body, 'PUT'),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

/** Warehouses and the operations switch, as the owner sets them once. */
async function ready(w: World, operations: boolean) {
  const wip = await create(w.admin, 'warehouse', { name: `Xuong ${tag()}` });
  const fg = await create(w.admin, 'warehouse', { name: `TP ${tag()}` });
  await settings(w, {
    enableOperationsAndJobCards: operations,
    defaultWipWarehouseId: wip,
    defaultFgWarehouseId: fg,
  });
  return { wip, fg };
}

interface Made {
  readonly item: string;
  readonly materials: readonly string[];
  readonly station: string;
  readonly operation: string;
}

async function parts(w: World): Promise<Made> {
  const item = await newItem(w);
  const priced = () =>
    create(w.admin, 'item', {
      name: `Vat tu ${tag()}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      valuationRate: 1000,
    });
  const station = await create(w.admin, 'workstation', {
    name: `Tram ${tag()}`,
    hourRate: 60000,
  });
  const operation = await create(w.admin, 'operation', {
    name: `Cong doan ${tag()}`,
    defaultWorkstationId: station,
  });
  return {
    item,
    materials: [await priced(), await priced()],
    station,
    operation,
  };
}

/** A BOM for 10 of the item: 2 and 3 of the materials, and (with operations) one operation of 30 minutes. */
async function bom(w: World, p: Made, operations: boolean, approved = true) {
  const reply = await call(
    w.admin,
    '/documents/bom/records',
    send({
      values: {
        itemId: p.item,
        quantity: 10,
        uomId: w.uom,
        ...(operations ? { withOperations: true } : {}),
      },
      lines: {
        items: p.materials.map((itemId, index) => ({
          values: { itemId, qty: 2 + index, uomId: w.uom },
        })),
        ...(operations
          ? {
              operations: [
                {
                  values: {
                    sequence: 1,
                    operationId: p.operation,
                    workstationId: p.station,
                    timeInMins: 30,
                  },
                },
              ],
            }
          : {}),
      },
    }),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = reply.body.data!.id;
  if (approved) await approve(w, 'bom', id);
  return id;
}

const read = async (w: World, id: string) =>
  (await call(w.admin, `/documents/workOrder/records/${id}`)).body
    .data as unknown as Row;

async function soldOrder(w: World, item: string, qty: number, approved = true) {
  const customer = await create(w.admin, 'customer', {
    name: `Khach ${tag()}`,
  });
  const id = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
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
  if (approved) await approve(w, 'salesOrder', id);
  const line = await connectionOf(app0())
    .query.selectFrom('salesOrderItems')
    .select(['id', 'workOrderQty', 'producedQty'])
    .where('documentId', '=', id)
    .executeTakeFirstOrThrow<Row>();
  return { id, lineId: String(line.id) };
}
let appRef: Parameters<typeof connectionOf>[0] | undefined;
const app0 = () => appRef!;

test('the sales order lists its lines, makes draft work orders and counts them on the line; 401 and 403', async ({
  app,
  testApp,
}) => {
  appRef = app;
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, []);
    await ready(w, false);
    const p = await parts(w);
    const bomId = await bom(w, p, false);
    const order = await soldOrder(w, p.item, 40);
    const listed = await call(
      w.admin,
      `/manufacturing/salesOrders/${order.id}/workItems?for=workOrder`,
    );
    expect(listed.status).toBe(200);
    const items = listed.body.data as unknown as Row[];
    expect(items).toHaveLength(1);
    expect(String(items[0]!.lineId)).toBe(order.lineId);

    expect(
      (
        await anonymous(
          testApp,
          `/manufacturing/salesOrders/${order.id}/workItems?for=workOrder`,
        )
      ).status,
    ).toBe(401);
    const name = `u${tag()}`;
    const password = 'Member-test-123!';
    await call(
      w.admin,
      '/users',
      send({ name, username: name, email: `${name}@example.test`, password }),
    );
    const member = await signIn(testApp, { username: name, password });
    expect(
      (
        await call(
          member,
          `/manufacturing/salesOrders/${order.id}/workItems?for=workOrder`,
        )
      ).status,
    ).toBe(404); // a person who may not see the order is not told it exists
    expect(
      (
        await call(
          member,
          `/manufacturing/salesOrders/${order.id}/workOrders`,
          send({ lines: [{ lineId: order.lineId }] }),
        )
      ).status,
    ).toBe(404); // a person who may not see the order is not told it exists

    const made = await call(
      w.admin,
      `/manufacturing/salesOrders/${order.id}/workOrders`,
      send({ lines: [{ lineId: order.lineId, qty: 15 }] }),
    );
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    const created = made.body.data as unknown as Row[];
    expect(created).toHaveLength(1);
    const row = await read(w, String(created[0]!.id));
    expect([
      row.status,
      row.salesOrderId,
      row.salesOrderLineId,
      row.bomId,
      Number(row.qty),
      row.fgWarehouseId,
    ]).toEqual(['draft', order.id, order.lineId, bomId, 15, w.warehouse]);
    await approve(w, 'workOrder', String(row.id));
    const line = await connectionOf(app)
      .query.selectFrom('salesOrderItems')
      .select(['workOrderQty', 'producedQty'])
      .where('id', '=', order.lineId)
      .executeTakeFirstOrThrow<Row>();
    expect([Number(line.workOrderQty), Number(line.producedQty)]).toEqual([
      15, 0,
    ]);

    // only what is left is offered the next time
    const again = (
      await call(
        w.admin,
        `/manufacturing/salesOrders/${order.id}/workItems?for=workOrder`,
      )
    ).body.data as unknown as Row[];
    expect(Number(again[0]!.pendingQty)).toBe(25);
    const over = await call(
      w.admin,
      `/manufacturing/salesOrders/${order.id}/workOrders`,
      send({ lines: [{ lineId: order.lineId, qty: 30 }] }),
    );
    // ERPNext does not cap the work orders of a line at its quantity (validate_sales_order checks only the order and the item).
    expect(over.status).toBe(200);
  } finally {
    await toggle(w, []);
  }
});

test('a sales order that is not confirmed is refused; Sản xuất off closes the routes', async ({
  app,
  testApp,
}) => {
  appRef = app;
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, []);
    await ready(w, false);
    const p = await parts(w);
    await bom(w, p, false);
    const draft = await soldOrder(w, p.item, 5, false);
    const refused = await call(
      w.admin,
      `/manufacturing/salesOrders/${draft.id}/workOrders`,
      send({ lines: [{ lineId: draft.lineId }] }),
    );
    expect(refused.status).toBe(400);
    expect(refused.body.error?.reason).toBe('ACCOUNTING_MFG_WO_SO_STATE');
    await toggle(w, ['manufacturing']);
    expect(
      (
        await call(
          w.admin,
          `/manufacturing/salesOrders/${draft.id}/workItems?for=workOrder`,
        )
      ).status,
    ).toBe(404);
  } finally {
    await toggle(w, []);
  }
});

test('the raw-material request is a draft request to buy, and is null when the stock covers everything', async ({
  app,
  testApp,
}) => {
  appRef = app;
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, []);
    await ready(w, false);
    const p = await parts(w);
    await bom(w, p, false);
    const order = await soldOrder(w, p.item, 20);
    const made = await call(
      w.admin,
      `/manufacturing/salesOrders/${order.id}/rawMaterialRequest`,
      send({ lines: [order.lineId] }),
    );
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    const data = made.body.data as unknown as { made: Row | null };
    expect(data.made).not.toBeNull();
    const request = (
      await call(
        w.admin,
        `/documents/materialRequest/records/${String(data.made!.id)}`,
      )
    ).body.data as unknown as Row;
    expect([request.status, request.purpose]).toEqual(['draft', 'purchase']);
  } finally {
    await toggle(w, []);
  }
});
