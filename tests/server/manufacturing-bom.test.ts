// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import {
  defaultBomOf,
  explodeBom,
  qtyBeforeProcessLoss,
} from '../../server/manufacturing/bom-explode.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import { buildWorld, newItem, type World } from './purchasing-cases.js';

/**
 * Sản xuất dot 1: the BOM (docs/design/san-xuat-fields/dot-1-bom.md). Cost is checked against ERPNext `bom/services/costing.py`:
 * line amount = rate x qty, operation cost = hour rate x minutes / 60, total = operating + raw.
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

/** Thiết lập sản xuất, "Cho dùng công đoạn" (ERPNext default: off). */
const operationsSwitch = async (w: World, on: boolean) => {
  const saved = await call(
    w.admin,
    '/settings/manufacturing',
    send({ enableOperationsAndJobCards: on }, 'PUT'),
  );
  expect(saved.status).toBe(200);
};

const patch = (w: World, id: string, body: Row) =>
  call(w.admin, `/documents/bom/records/${id}`, send({ values: body }, 'PATCH'));
const read = async (w: World, id: string) =>
  (await call(w.admin, `/documents/bom/records/${id}`)).body
    .data as unknown as Row;

interface Made {
  readonly item: string;
  readonly materials: readonly string[];
  readonly station: string;
  readonly operation: string;
}

async function parts(w: World, rates = true): Promise<Made> {
  const item = await newItem(w);
  // ERPNext takes a line's rate from the item's valuation (bom.py get_valuation_rate), never from what is typed.
  const priced = () =>
    create(w.admin, 'item', {
      name: `Vat tu ${tag()}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      valuationRate: 1000,
    });
  const materials = [await priced(), await priced()];
  const station = await create(
    w.admin,
    'workstation',
    rates
      ? { name: `Tram ${tag()}`, hourRateLabour: 60000 }
      : { name: `Tram ${tag()}`, hourRate: 60000 },
  );
  const operation = await create(w.admin, 'operation', {
    name: `Cong doan ${tag()}`,
    defaultWorkstationId: station,
  });
  return { item, materials, station, operation };
}

const bomBody = (w: World, p: Made, values: Row = {}, ops = false) => ({
  values: {
    itemId: p.item,
    quantity: 10,
    uomId: w.uom,
    ...(ops ? { withOperations: true } : {}),
    ...values,
  },
  lines: {
    items: p.materials.map((itemId, index) => ({
      values: { itemId, qty: 2 + index, uomId: w.uom },
    })),
    ...(ops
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
});

const make = async (w: World, p: Made, values: Row = {}, ops = false) => {
  const reply = await call(
    w.admin,
    '/documents/bom/records',
    send(bomBody(w, p, values, ops)),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return reply.body.data!.id;
};

const approve = async (w: World, id: string) => {
  const done = await step(w.admin, 'bom', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

test('the switch closes the BOM; the routes ask for a session (401) and the right (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  try {
    await toggle(w, ['manufacturing']);
    const off = await call(w.admin, '/documents/bom/records');
    expect([off.status, off.body.error?.reason]).toEqual([404, 'FEATURE_OFF']);
    await toggle(w, []);
    expect((await call(w.admin, '/documents/bom/records')).status).toBe(200);
    expect((await anonymous(testApp, '/documents/bom/records')).status).toBe(
      401,
    );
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
    const p = await parts(w);
    const refused = await call(
      member,
      '/documents/bom/records',
      send(bomBody(w, p)),
    );
    expect(refused.status).toBe(403);
  } finally {
    await toggle(w, []);
  }
});

test('cost as costing.py: rate x qty per line, hour rate x minutes / 60 per operation, total = operating + raw', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await operationsSwitch(w, true);
  await toggle(w, []);
  const p = await parts(w);
  const id = await make(w, p, {}, true);
  const row = await read(w, id);
  // Lines: 2 x 1000 and 3 x 1000; operation: 60000 x 30 / 60.
  expect(Number(row.rawMaterialCost)).toBe(5000);
  expect(Number(row.operatingCost)).toBe(30000);
  expect(Number(row.totalCost)).toBe(35000);
  expect(Number(row.operationCount)).toBe(1);
  const lines = await connectionOf(app)
    .query.selectFrom('bomItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  expect(Number(lines[0]!.amount)).toBe(2000);
  expect(Number(lines[0]!.stockQty)).toBe(2);
});

test('without operations the operating cost is zero; operations ticked but empty are refused only at approval', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await operationsSwitch(w, true);
  await toggle(w, []);
  const p = await parts(w);
  const plain = await read(w, await make(w, p));
  expect(Number(plain.operatingCost)).toBe(0);
  expect(Number(plain.totalCost)).toBe(Number(plain.rawMaterialCost));

  const empty = await make(w, p, { withOperations: true });
  const refused = await step(w.admin, 'bom', empty, 'submit');
  expect(refused.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(refused.body.error)).toContain('MFG_BOM_NO_OPERATIONS');
});

test('process loss: quantity x percentage, refused above 100 %', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const p = await parts(w);
  const id = await make(w, p, { processLossPercentage: 12.5 });
  expect(Number((await read(w, id)).processLossQty)).toBe(1.25);
  const over = await call(
    w.admin,
    '/documents/bom/records',
    send(bomBody(w, p, { processLossPercentage: 101 })),
  );
  expect(over.status).toBe(400);
});

test('default BOM: the first approved becomes default, a new default replaces it, cancelling promotes another', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const p = await parts(w);
  const first = await make(w, p);
  await approve(w, first);
  expect((await read(w, first)).isDefault).toBe(true);
  const second = await make(w, p, { isDefault: true });
  await approve(w, second);
  expect((await read(w, second)).isDefault).toBe(true);
  expect((await read(w, first)).isDefault).toBe(false);
  expect((await step(w.admin, 'bom', second, 'cancel')).status).toBe(200);
  expect((await read(w, first)).isDefault).toBe(true);
  expect(await defaultBomOf(connectionOf(app), p.item)).toBe(first);
});

test('after approval only the active flag, the default flag and the description change; explode scales by quantity', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await operationsSwitch(w, true);
  await toggle(w, []);
  const p = await parts(w);
  const id = await make(w, p, { processLossPercentage: 10 }, true);
  await approve(w, id);
  expect((await patch(w, id, { quantity: 20 })).status).toBeGreaterThanOrEqual(
    400,
  );
  const ok = await patch(w, id, { description: 'ghi chu' });
  expect({ status: ok.status, error: ok.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const out = await explodeBom(connectionOf(app), id, 20);
  expect(out.scale).toBe(2);
  expect(out.materials.map((m) => m.qty)).toEqual([4, 6]);
  expect(out.operations[0]!.timeInMins).toBe(60);
  expect(out.usable).toBe(true);
  expect(qtyBeforeProcessLoss(90, 10, false)).toBeCloseTo(100, 6);
  expect(qtyBeforeProcessLoss(9, 10, true)).toBe(10);
  expect((await patch(w, id, { isActive: false })).status).toBe(200);
  expect((await explodeBom(connectionOf(app), id, 10)).usable).toBe(false);
});

test('Kế toán off hides and refuses money; on shows the cost', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await operationsSwitch(w, true);
  try {
    await toggle(w, ['accounting']);
    const p = await parts(w, false);
    const refused = await call(
      w.admin,
      '/documents/bom/records',
      send(bomBody(w, p, { totalCost: 5 })),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'FIELD_NOT_ALLOWED',
    ]);
    const id = await make(w, p, {}, true);
    const row = await read(w, id);
    for (const field of ['totalCost', 'rawMaterialCost', 'operatingCost'])
      expect(row).not.toHaveProperty(field);
    await approve(w, id);
    await toggle(w, []);
    expect(Number((await read(w, id)).totalCost)).toBeGreaterThan(0);
  } finally {
    await toggle(w, []);
  }
});

test('a cost that does not divide evenly is kept to nine decimals, as the database column of ERPNext', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  await operationsSwitch(w, true);
  try {
    const p = await parts(w);
    const station = await create(w.admin, 'workstation', {
      name: `Tram ${tag()}`,
      hourRateLabour: 220000,
    });
    const body = bomBody(w, p, {}, true);
    body.lines.operations![0]!.values.workstationId = station;
    body.lines.operations![0]!.values.timeInMins = 50;
    const made = await call(w.admin, '/documents/bom/records', send(body));
    expect(made.status).toBe(201);
    const row = await read(w, made.body.data!.id);
    expect(Number(row.operatingCost)).toBeCloseTo(183333.333333333, 6);
  } finally {
    await operationsSwitch(w, false);
  }
});

test('"Cập nhật giá": an approved BOM takes today\'s averages and hour rates; who approved it is kept; a cancelled BOM refuses', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await operationsSwitch(w, true);
  await toggle(w, []);
  const p = await parts(w);
  const id = await make(w, p, {}, true);
  await approve(w, id);
  const approved = await read(w, id);
  expect(typeof approved.approvedById).toBe('string');
  expect(approved.approvedAt).toBeTruthy();
  expect(Number(approved.totalCost)).toBe(35000);
  // Prices move after the approval: the stored figures stay until someone updates them.
  const connection = connectionOf(app);
  for (const itemId of p.materials)
    await connection.query
      .updateTable('items')
      .set({ valuationRate: 2000 })
      .where('id', '=', itemId)
      .execute();
  await connection.query
    .updateTable('workstations')
    .set({ hourRate: 120000 })
    .where('id', '=', p.station)
    .execute();
  expect(Number((await read(w, id)).totalCost)).toBe(35000);
  const updated = await patch(w, id, { costUpdatedAt: new Date().toISOString() });
  expect(updated.status).toBe(200);
  const after = await read(w, id);
  expect(Number(after.rawMaterialCost)).toBe(10000);
  expect(Number(after.operatingCost)).toBe(60000);
  expect(Number(after.totalCost)).toBe(70000);
  expect(after.costUpdatedAt).toBeTruthy();
  const rows = await connection.query
    .selectFrom('bomItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  expect(Number(rows[0]!.rate)).toBe(2000);
  expect(Number(rows[0]!.amount)).toBe(4000);
  // A cancelled BOM is not updated.
  expect((await step(w.admin, 'bom', id, 'cancel')).status).toBe(200);
  const refused = await patch(w, id, { costUpdatedAt: new Date().toISOString() });
  expect(refused.status).toBeGreaterThanOrEqual(400);
});

test('the operations switch: off blocks "with operations", on allows it, a BOM that already has them keeps them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await toggle(w, []);
  const p = await parts(w);
  try {
    // Off (the default): the BOM is refused at its field, bom.py:829-839.
    await operationsSwitch(w, false);
    const refused = await call(
      w.admin,
      '/documents/bom/records',
      send(bomBody(w, p, {}, true)),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'ACCOUNTING_MFG_BOM_OPERATIONS_OFF',
    ]);
    // A BOM without operations saves, and cannot be turned into one while the switch is off.
    const plain = await make(w, p);
    const turnedOn = await patch(w, plain, { withOperations: true });
    expect(turnedOn.body.error?.reason).toBe('ACCOUNTING_MFG_BOM_OPERATIONS_OFF');

    // On: allowed.
    await operationsSwitch(w, true);
    const id = await make(w, p, {}, true);
    expect(Number((await read(w, id)).operationCount)).toBe(1);
    expect((await patch(w, plain, { withOperations: true })).status).toBe(200);

    // Off again: the BOM that already has operations is kept and can still be saved.
    await operationsSwitch(w, false);
    const kept = await patch(w, id, { quantity: 12 });
    expect({ status: kept.status, error: kept.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    const row = await read(w, id);
    expect(row.withOperations).toBe(true);
    expect(Number(row.operationCount)).toBe(1);
  } finally {
    await operationsSwitch(w, false);
  }
});
