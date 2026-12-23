// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  settings,
  switchOn,
  tag,
  worldFor,
} from './manufacturing-material-world.js';
import { approve, newItem } from './purchasing-cases.js';

/** Operations joined in branches (`operation-graph.ts`): the BOM, the routing it takes them from and the work order. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const worldOf = worldFor('vn_tt99_2025');

test('branches go from the routing to the BOM and the work order, numbered in order; a loop is refused by name', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await switchOn(w);
  const wip = await create(w.admin, 'warehouse', { name: `Xuong ${tag()}` });
  const fg = await create(w.admin, 'warehouse', { name: `TP ${tag()}` });
  await settings(w, {
    enableOperationsAndJobCards: true,
    defaultWipWarehouseId: wip,
    defaultFgWarehouseId: fg,
  });
  const station = await create(w.admin, 'workstation', {
    name: `May ${tag()}`,
    hourRate: 60000,
  });
  const ops: string[] = [];
  const names: string[] = [];
  for (const name of ['Thiet ke', 'Phay long', 'Phay loi', 'Lap']) {
    names.push(`${name} ${tag()}`);
    ops.push(
      await create(w.admin, 'operation', {
        name: names.at(-1),
        defaultWorkstationId: station,
      }),
    );
  }
  // Given out of order: the assembly first, after the two mills, which come after the design.
  const rows = (previous: readonly string[]) =>
    [3, 1, 2, 0].map((op, index) => ({
      values: {
        sequence: index + 1,
        previousSteps: previous[index],
        operationId: ops[op],
        workstationId: station,
        timeInMins: 60,
      },
    }));
  const routing = await call(
    w.admin,
    '/documents/routing/records',
    send({
      values: { name: `Khuon ${tag()}` },
      lines: { operations: rows(['2,3', '4', '4', '0']) },
    }),
  );
  expect({ status: routing.status, error: routing.body.error }).toEqual({
    status: 201,
    error: undefined,
  });

  const material = await create(w.admin, 'item', {
    name: `Thep ${tag()}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationRate: 1000,
  });
  const item = await newItem(w);
  const values = {
    itemId: item,
    quantity: 1,
    uomId: w.uom,
    withOperations: true,
  };
  const items = [{ values: { itemId: material, qty: 1, uomId: w.uom } }];

  const loop = await call(
    w.admin,
    '/documents/bom/records',
    send({
      values,
      lines: { items, operations: rows(['2', '1', '0', '0']) },
    }),
  );
  expect(loop.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(loop.body.error)).toContain(
    'ACCOUNTING_MFG_OPERATION_CYCLE',
  );
  expect(JSON.stringify(loop.body.error)).toContain(names[3]);

  const bom = await call(
    w.admin,
    '/documents/bom/records',
    send({
      values: { ...values, routingId: routing.body.data!.id },
      lines: { items },
    }),
  );
  expect({ status: bom.status, error: bom.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const read = (table: string, id: string) =>
    connectionOf(app)
      .query.selectFrom(table)
      .select(['sequence', 'previousSteps', 'operationId'])
      .where('documentId', '=', id)
      .orderBy('sequence')
      .execute<Row>();
  const shape = (list: readonly Row[]) =>
    list.map((row) => [
      Number(row.sequence),
      row.previousSteps,
      ops.indexOf(String(row.operationId)),
    ]);
  const expected = [
    [1, '0', 0],
    [2, '1', 1],
    [3, '1', 2],
    [4, '2,3', 3],
  ];
  expect(shape(await read('bomOperations', bom.body.data!.id))).toEqual(
    expected,
  );

  await approve(w, 'bom', bom.body.data!.id);
  const order = await call(
    w.admin,
    '/documents/workOrder/records',
    send({ values: { itemId: item, bomId: bom.body.data!.id, qty: 2 } }),
  );
  expect({ status: order.status, error: order.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(shape(await read('workOrderOperations', order.body.data!.id))).toEqual(
    expected,
  );
});
