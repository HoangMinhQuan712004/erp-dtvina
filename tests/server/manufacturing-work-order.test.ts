// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { paper } from './manufacturing-material-world.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  newItem,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * Sản xuất dot 2: the work order (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md). Checked against ERPNext `work_order.py`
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

const orderBody = (values: Row) => send({ values });
const makeOrder = (w: World, values: Row) =>
  call(w.admin, '/documents/workOrder/records', orderBody(values));
const read = async (w: World, id: string) =>
  (await call(w.admin, `/documents/workOrder/records/${id}`)).body
    .data as unknown as Row;
const rowsOf = (
  app: Parameters<typeof connectionOf>[0],
  table: string,
  id: string,
) =>
  connectionOf(app)
    .query.selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

test('the switch closes the work order; the routes ask for a session (401) and the right (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, ['manufacturing']);
    const off = await call(w.admin, '/documents/workOrder/records');
    expect([off.status, off.body.error?.reason]).toEqual([404, 'FEATURE_OFF']);
    const offRoute = await call(
      w.admin,
      '/manufacturing/workOrders/preview?qty=1&itemId=x',
    );
    expect(offRoute.status).toBe(404);
    await toggle(w, []);
    expect((await call(w.admin, '/documents/workOrder/records')).status).toBe(
      200,
    );
    expect(
      (await anonymous(testApp, '/documents/workOrder/records')).status,
    ).toBe(401);
    expect(
      (
        await anonymous(
          testApp,
          '/manufacturing/workOrders/preview?qty=1&itemId=x',
        )
      ).status,
    ).toBe(401);
    const name = `u${tag()}`;
    const password = 'Member-test-123!';
    expect(
      (
        await call(
          w.admin,
          '/users',
          send({
            name,
            username: name,
            email: `${name}@example.test`,
            password,
          }),
        )
      ).status,
    ).toBe(201);
    const member = await signIn(testApp, { username: name, password });
    const { fg } = await ready(w, false);
    const p = await parts(w);
    const id = await bom(w, p, false);
    expect(
      (
        await call(
          member,
          '/documents/workOrder/records',
          orderBody({ itemId: p.item, bomId: id, qty: 5, fgWarehouseId: fg }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await call(
          member,
          '/manufacturing/workOrders/preview?qty=1&bomId=' + id,
        )
      ).status,
    ).toBe(403);
    expect((await call(member, `/manufacturing/boms/${id}/usage`)).status).toBe(
      403,
    );
    // The names the lists of the papers show, in one call; and the product picker lists what has a BOM first.
    const order = await makeOrder(w, { itemId: p.item, qty: 1 });
    const orderId = order.body.data!.id;
    const labels = `/manufacturing/workOrders/labels?ids=${orderId},none`;
    expect((await anonymous(testApp, labels)).status).toBe(401);
    expect((await call(member, labels)).status).toBe(403);
    const named = (await call(w.admin, labels)).body.data as unknown as Row[];
    expect(named).toEqual([
      expect.objectContaining({ id: orderId, number: expect.any(String) }),
    ]);
    expect(named[0]!.itemName).toBeTruthy();
    const options = (await call(w.admin, '/documents/workOrder/options/itemId'))
      .body.data as unknown as { id: string }[];
    const made = new Set(
      (
        await connectionOf(app)
          .query.selectFrom('boms')
          .select(['itemId'])
          .where('status', '=', 'approved')
          .where('isDefault', '=', true)
          .execute<Row>()
      ).map((row) => row.itemId),
    );
    expect(made.has(options[0]!.id)).toBe(true);
  } finally {
    await toggle(w, []);
  }
});

test('a work order takes its rows from the default BOM, scaled by qty / bom.quantity, and its defaults from the settings', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const { wip, fg } = await ready(w, true);
  const p = await parts(w);
  const bomId = await bom(w, p, true);
  const made = await makeOrder(w, { itemId: p.item, qty: 25 });
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  const row = await read(w, id);
  expect(String(row.number)).toMatch(/^LSX-\d{4}-\d{5}$/);
  expect([
    row.status,
    row.bomId,
    row.uomId,
    row.wipWarehouseId,
    row.fgWarehouseId,
  ]).toEqual(['draft', bomId, w.uom, wip, fg]);
  const items = await rowsOf(app, 'workOrderItems', id);
  // 2 and 3 for 10; for 25 that is 5 and 7.5 (required_items.py:92).
  expect(items.map((r) => Number(r.requiredQty))).toEqual([5, 7.5]);
  expect(items.map((r) => String(r.itemId))).toEqual([...p.materials]);
  // The single operation is the row's operation (required_items.py:102).
  expect(items.every((r) => String(r.operationId) === p.operation)).toBe(true);
  const operations = await rowsOf(app, 'workOrderOperations', id);
  // 30 minutes for 10 is 75 for 25 (operations.py:544); the cost is the hour rate x minutes / 60 (:90).
  expect(
    operations.map((r) => [
      Number(r.timeInMins),
      Number(r.plannedOperatingCost),
      r.status,
    ]),
  ).toEqual([[75, 75000, 'pending']]);
  expect([
    Number(row.plannedOperatingCost),
    Number(row.totalOperatingCost),
  ]).toEqual([75000, 75000]);
  // Editing the quantity of a draft scales the rows again.
  const edited = await call(
    w.admin,
    `/documents/workOrder/records/${id}`,
    send({ values: { qty: 50, additionalOperatingCost: 1000 } }, 'PATCH'),
  );
  expect(edited.status).toBe(200);
  expect(
    (await rowsOf(app, 'workOrderItems', id)).map((r) => Number(r.requiredQty)),
  ).toEqual([10, 15]);
  expect(Number((await read(w, id)).totalOperatingCost)).toBe(150000 + 1000);
});

test('operations are copied only when the switch is on and the BOM has them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  await ready(w, true);
  const withOps = await parts(w);
  await bom(w, withOps, true);
  await settings(w, { enableOperationsAndJobCards: false });
  const off = (await makeOrder(w, { itemId: withOps.item, qty: 10 })).body.data!
    .id;
  expect(await rowsOf(app, 'workOrderOperations', off)).toEqual([]);
  expect((await read(w, off)).withOperations).toBe(false);
  await settings(w, { enableOperationsAndJobCards: true });
  const on = (await makeOrder(w, { itemId: withOps.item, qty: 10 })).body.data!
    .id;
  expect((await rowsOf(app, 'workOrderOperations', on)).length).toBe(1);
  const plain = await parts(w);
  await bom(w, plain, false);
  const none = (await makeOrder(w, { itemId: plain.item, qty: 10 })).body.data!
    .id;
  expect(await rowsOf(app, 'workOrderOperations', none)).toEqual([]);
  expect(Number((await read(w, none)).totalOperatingCost)).toBe(0);
});

test('refusals: qty, BOM, unit, warehouses and the draft BOM', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const { fg } = await ready(w, false);
  const p = await parts(w);
  const good = await bom(w, p, false);
  const fail = async (values: Row) => {
    const reply = await makeOrder(w, values);
    return [
      reply.status,
      (reply.body.error as { reason?: string } | undefined)?.reason,
    ];
  };
  expect(await fail({ itemId: p.item, bomId: good, qty: 0 })).toEqual([
    400,
    'ACCOUNTING_MFG_WO_QTY',
  ]);
  const other = await parts(w);
  const otherBom = await bom(w, other, false);
  expect(await fail({ itemId: p.item, bomId: otherBom, qty: 1 })).toEqual([
    400,
    'ACCOUNTING_MFG_WO_BOM_ITEM',
  ]);
  const drafted = await parts(w);
  const draft = await bom(w, drafted, false, false);
  expect((await fail({ itemId: drafted.item, bomId: draft, qty: 1 }))[1]).toBe(
    'ACCOUNTING_MFG_WO_BOM_NOT_USABLE',
  );
  const nobom = await newItem(w);
  expect((await fail({ itemId: nobom, qty: 1 }))[1]).toBe(
    'ACCOUNTING_MFG_WO_BOM',
  );
  // The warehouses: with none in the settings and none typed, the finished goods warehouse is asked for.
  await settings(w, {
    defaultWipWarehouseId: null,
    defaultFgWarehouseId: null,
  });
  expect((await fail({ itemId: p.item, qty: 1 }))[1]).toBe(
    'ACCOUNTING_MFG_WO_WAREHOUSE',
  );
  // A workshop is not asked for when the materials go straight from the source (skip transfer).
  const ok = await makeOrder(w, {
    itemId: p.item,
    qty: 1,
    skipTransfer: true,
    fgWarehouseId: fg,
  });
  expect(ok.status).toBe(201);
});

test('approve, pause, resume, close, cancel; a stale step answers 409; cancelling is refused once something was issued', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  await ready(w, false);
  const p = await parts(w);
  await bom(w, p, false);
  const id = (await makeOrder(w, { itemId: p.item, qty: 10 })).body.data!.id;
  // Only the dates, the extra cost and the note change after approval.
  const stale = await call(
    w.admin,
    `/documents/workOrder/records/${id}/transitions/submit`,
    send({ expectVersion: 9999 }),
  );
  expect([stale.status]).toEqual([409]);
  await approve(w, 'workOrder', id);
  expect((await read(w, id)).status).toBe('approved');
  expect(
    (
      await call(
        w.admin,
        `/documents/workOrder/records/${id}`,
        send({ values: { qty: 20 } }, 'PATCH'),
      )
    ).status,
  ).toBeGreaterThanOrEqual(400);
  const after = await call(
    w.admin,
    `/documents/workOrder/records/${id}`,
    send(
      { values: { additionalOperatingCost: 500, expectedEndDate: today } },
      'PATCH',
    ),
  );
  expect({ status: after.status, error: after.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(Number((await read(w, id)).totalOperatingCost)).toBe(500);
  const paused = await call(
    w.admin,
    `/documents/workOrder/records/${id}/transitions/pause`,
    send({ reason: 'doi nguyen lieu' }),
  );
  expect({ status: paused.status, error: paused.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await read(w, id)).status).toBe('paused');
  expect((await step(w.admin, 'workOrder', id, 'resume')).status).toBe(200);
  expect((await read(w, id)).status).toBe('approved');
  // validate_cancel (work_order.py:1055): something issued, so the order is not cancelled.
  await connectionOf(app)
    .query.updateTable('workOrderItems')
    .set({ transferredQty: 1 })
    .where('documentId', '=', id)
    .execute();
  const refused = await step(w.admin, 'workOrder', id, 'cancel');
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'ACCOUNTING_MFG_WO_HAS_ENTRIES',
  ]);
  await connectionOf(app)
    .query.updateTable('workOrderItems')
    .set({ transferredQty: 0 })
    .where('documentId', '=', id)
    .execute();
  const closed = await call(
    w.admin,
    `/documents/workOrder/records/${id}/transitions/close`,
    send({ reason: 'xong' }),
  );
  expect({ status: closed.status, error: closed.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await read(w, id)).status).toBe('closed');
  const other = (await makeOrder(w, { itemId: p.item, qty: 4 })).body.data!.id;
  await approve(w, 'workOrder', other);
  // A draft paper below: the record page offers no Huỷ then, and the route refuses for the same reason.
  const draft = await paper(app, 'transfer', { workOrderId: other }, []);
  const below = await step(w.admin, 'workOrder', other, 'cancel');
  expect([below.status, below.body.error?.reason]).toEqual([
    400,
    'HAS_EFFECTIVE_DESCENDANTS',
  ]);
  expect((await read(w, other)).status).toBe('approved');
  // Once nothing stands below, the same order is cancelled.
  await connectionOf(app)
    .query.updateTable('docRegistry')
    .set({ status: 'cancelled' })
    .where('key', '=', `manufactureTransfer:${draft}`)
    .execute();
  expect((await step(w.admin, 'workOrder', other, 'cancel')).status).toBe(200);
  expect((await read(w, other)).status).toBe('cancelled');
});

test('Kế toán off hides the costs of a work order; on shows them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  await ready(w, true);
  const p = await parts(w);
  await bom(w, p, true);
  const id = (await makeOrder(w, { itemId: p.item, qty: 10 })).body.data!.id;
  const on = await read(w, id);
  expect(Number(on.plannedOperatingCost)).toBe(30000);
  await toggle(w, ['accounting']);
  try {
    const off = await read(w, id);
    expect('plannedOperatingCost' in off).toBe(false);
    expect('totalOperatingCost' in off).toBe(false);
    expect(Number(off.qty)).toBe(10);
  } finally {
    await toggle(w, []);
  }
});

/** A person with the grants named on the types named, and the actions of the price group when `price` is given. */
async function person(
  app: Parameters<typeof connectionOf>[0],
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  grants: Record<string, readonly string[]>,
  price?: 'view' | 'edit',
) {
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `mfg${randomUUID().slice(0, 8)}`;
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  await authz.permissionSets.create({
    key,
    grants: Object.entries(grants).map(([type, actions]) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: [
        ...actions,
        ...(price &&
        type !== 'item' &&
        type !== 'uom' &&
        type !== 'warehouse' &&
        type !== 'operation'
          ? [price === 'edit' ? 'group.cost.edit' : 'group.cost.view']
          : []),
      ].map((action) => ({
        action,
        policy: action === 'create' ? { type: 'composite', scopes: {} } : all,
      })),
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  return who;
}

const MONEY_HEAD = [
  'plannedOperatingCost',
  'actualOperatingCost',
  'additionalOperatingCost',
  'totalOperatingCost',
];
const BOM_MONEY_HEAD = [
  'currency',
  'rawMaterialCost',
  'operatingCost',
  'totalCost',
  'costUpdatedAt',
];

test('the price group "Giá và chi phí": a person without it sees no money in the BOM, the work order and the station, and cannot write it', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  await ready(w, true);
  const p = await parts(w);
  const bomId = await bom(w, p, true);
  const orderId = (await makeOrder(w, { itemId: p.item, qty: 10 })).body.data!
    .id;
  const catalogs = {
    item: ['view'],
    uom: ['view'],
    warehouse: ['view'],
    operation: ['view'],
  };
  const worker = await person(app, testApp, w, {
    ...catalogs,
    workstation: ['view', 'update'],
    bom: ['view'],
    workOrder: ['view', 'create', 'update'],
  });
  const reader = await person(
    app,
    testApp,
    w,
    {
      ...catalogs,
      workstation: ['view'],
      bom: ['view'],
      workOrder: ['view'],
    },
    'view',
  );
  const editor = await person(
    app,
    testApp,
    w,
    {
      ...catalogs,
      workstation: ['view', 'update'],
      bom: ['view'],
      workOrder: ['view', 'create', 'update'],
    },
    'edit',
  );
  const get = async (who: typeof worker, type: string, id: string) => {
    const reply = await call(who, `/documents/${type}/records/${id}`);
    expect({ type, status: reply.status, error: reply.body.error }).toEqual({
      type,
      status: 200,
      error: undefined,
    });
    return reply.body.data as unknown as Row & { lines: Record<string, Row[]> };
  };
  // The BOM: none of its money, in the record, its lines and the list; the quantities, times, operations and stations stay.
  const bomSeen = await get(worker, 'bom', bomId);
  for (const name of BOM_MONEY_HEAD) expect(name in bomSeen).toBe(false);
  expect(Number(bomSeen.quantity)).toBe(10);
  expect(
    bomSeen.lines.items.every((row) => !('rate' in row) && !('amount' in row)),
  ).toBe(true);
  expect(bomSeen.lines.items.map((row) => Number(row.qty))).toEqual([2, 3]);
  expect(
    bomSeen.lines.operations.every(
      (row) => !('hourRate' in row) && !('operatingCost' in row),
    ),
  ).toBe(true);
  expect(
    bomSeen.lines.operations.map((row) => [
      Number(row.timeInMins),
      row.workstationId,
    ]),
  ).toEqual([[30, p.station]]);
  const listed = (await call(worker, '/documents/bom/records?limit=50')).body
    .data as unknown as { items: Row[] };
  expect(listed.items.length).toBeGreaterThan(0);
  expect(
    listed.items.some((row) => 'totalCost' in row || 'rawMaterialCost' in row),
  ).toBe(false);
  const described = (await call(worker, '/documents/bom')).body
    .data as unknown as { fields: { name: string }[] };
  expect(
    described.fields.some((field) => BOM_MONEY_HEAD.includes(field.name)),
  ).toBe(false);
  // "Cập nhật giá" is a write of `costUpdatedAt`: dropped for the worker, so nothing is renewed.
  const before = await rowOf(app, 'boms', bomId);
  await call(
    worker,
    `/documents/bom/records/${bomId}`,
    send({ values: { costUpdatedAt: new Date().toISOString() } }, 'PATCH'),
  );
  expect((await rowOf(app, 'boms', bomId)).costUpdatedAt ?? null).toEqual(
    before.costUpdatedAt ?? null,
  );

  // The work order.
  const orderSeen = await get(worker, 'workOrder', orderId);
  for (const name of MONEY_HEAD) expect(name in orderSeen).toBe(false);
  expect(orderSeen.lines.items.every((row) => !('rate' in row))).toBe(true);
  expect(
    orderSeen.lines.operations.every(
      (row) => !('hourRate' in row) && !('plannedOperatingCost' in row),
    ),
  ).toBe(true);
  expect(
    orderSeen.lines.operations.map((row) => Number(row.timeInMins)),
  ).toEqual([30]);
  // A price sent without the right to edit the group is refused (the framework is stricter than "ignored"): nothing is written.
  const refused = await call(
    worker,
    '/documents/workOrder/records',
    send({ values: { itemId: p.item, qty: 10, additionalOperatingCost: 777 } }),
  );
  expect({
    status: refused.status,
    reason: refused.body.error?.reason,
  }).toEqual({ status: 403, reason: 'GROUP_NOT_EDITABLE' });
  const made = await call(
    worker,
    '/documents/workOrder/records',
    send({ values: { itemId: p.item, qty: 10 } }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(
    Number(
      (await rowOf(app, 'workOrders', made.body.data!.id))
        .additionalOperatingCost,
    ),
  ).toBe(0);

  // The station: the hour rate is gone for the worker, and a rate sent with a rename is refused.
  const stationSeen = await get(worker, 'workstation', p.station);
  expect('hourRate' in stationSeen).toBe(false);
  const renamed = await call(
    worker,
    `/documents/workstation/records/${p.station}`,
    send({ values: { hourRate: 1 } }, 'PATCH'),
  );
  expect({
    status: renamed.status,
    reason: renamed.body.error?.reason,
  }).toEqual({ status: 403, reason: 'GROUP_NOT_EDITABLE' });
  expect(Number((await rowOf(app, 'workstations', p.station)).hourRate)).toBe(
    60000,
  );

  // Who holds the group sees all of it; who only views it has what it sends dropped; who edits it writes it.
  const readerBom = await get(reader, 'bom', bomId);
  expect(Number(readerBom.totalCost)).toBeGreaterThan(0);
  expect(readerBom.lines.items.every((row) => 'rate' in row)).toBe(true);
  const readerOrder = await get(reader, 'workOrder', orderId);
  expect(Number(readerOrder.plannedOperatingCost)).toBe(30000);
  expect(Number((await get(reader, 'workstation', p.station)).hourRate)).toBe(
    60000,
  );
  const editorOrder = await call(
    editor,
    '/documents/workOrder/records',
    send({ values: { itemId: p.item, qty: 10, additionalOperatingCost: 400 } }),
  );
  expect(editorOrder.status).toBe(201);
  expect(
    Number(
      (await rowOf(app, 'workOrders', editorOrder.body.data!.id))
        .additionalOperatingCost,
    ),
  ).toBe(400);
  await call(
    editor,
    `/documents/workstation/records/${p.station}`,
    send({ values: { hourRate: 70000 } }, 'PATCH'),
  );
  expect(Number((await rowOf(app, 'workstations', p.station)).hourRate)).toBe(
    70000,
  );

  // The two layers add: with Kế toán off even the person who holds the group sees none of it.
  await toggle(w, ['accounting']);
  try {
    const off = await get(editor, 'workOrder', orderId);
    for (const name of MONEY_HEAD) expect(name in off).toBe(false);
  } finally {
    await toggle(w, []);
  }
});
