// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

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
  shop,
  today,
  worldFor,
  type Shop,
  type World,
} from './manufacturing-material-world.js';

/** The work of Sản xuất (assignment.md): an order to make, materials to issue, finished goods to receive. */
vi.setConfig({ testTimeout: 600_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const worldOf = worldFor('vn_tt99_2025');

test('order to make, issue the materials in two parts, receive the goods, cancel reopens', async ({
  app,
  testApp,
}) => {
  const w: World = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const me = await connection.query
    .selectFrom('user')
    .select(['id'])
    .executeTakeFirstOrThrow<Row>();
  await w.admin.fetch(
    '/org/units',
    send({ id: 'xuong', title: 'Xưởng', headId: String(me.id) }),
  );
  for (const id of [
    'salesOrder.produce',
    'workOrder.issue',
    'workOrder.produced',
  ]) {
    const saved = await call(
      w.admin,
      `/work/steps/${id}`,
      send(
        {
          enabled: true,
          targetRule: 'fixed',
          targetUnitId: 'xuong',
          expectedVersion: 0,
        },
        'PUT',
      ),
    );
    expect(saved.status).toBe(200);
  }
  // Work is made only for a module a role receives.
  for (const docType of ['workOrder', 'manufactureTransfer', 'manufactureEntry'])
    await connection.query
      .insertInto('workReceivers')
      .values({
        docType,
        roleKey: 'xuong',
        mode: 'dispatch',
        assigneeId: null,
        version: 1,
        updatedById: 'test',
        updatedAt: new Date(),
      })
      .execute();
  const statusOf = async (sourceId: string, stepId: string) =>
    (
      await connection.query
        .selectFrom('workItems')
        .select(['status'])
        .where('sourceId', '=', sourceId)
        .where('stepId', '=', stepId)
        .executeTakeFirst<Row>()
    )?.status;
  const s: Shop = await shop(app, w);
  expect(await statusOf(s.order, 'workOrder.issue')).toBe('queued');
  expect(await statusOf(s.order, 'workOrder.produced')).toBe('queued');

  const approve = async (type: string, id: string) => {
    const done = await step(w.admin, type, id, 'submit');
    expect({ type, status: done.status, error: done.body.error }).toEqual({
      type,
      status: 200,
      error: undefined,
    });
  };
  const paper = async (type: string, values: Row, items: Row[]) => {
    const made = await call(
      w.admin,
      `/documents/${type}/records`,
      send({
        sources: [{ type: 'workOrder', id: s.order }],
        values,
        lines: { items: items.map((row) => ({ values: row })) },
      }),
    );
    expect({ type, status: made.status, error: made.body.error }).toEqual({
      type,
      status: 201,
      error: undefined,
    });
    await approve(type, made.body.data!.id);
    return made.body.data!.id;
  };
  const issue = (qtys: readonly number[]) =>
    paper(
      'manufactureTransfer',
      { workOrderId: s.order },
      s.materials.map((itemId, index) => ({
        itemId,
        qty: qtys[index],
        sourceWarehouseId: s.source,
        targetWarehouseId: s.wip,
      })),
    );
  await issue([2, 3]);
  expect(await statusOf(s.order, 'workOrder.issue')).not.toBe('done');
  const second = await issue([2, 3]);
  expect(await statusOf(s.order, 'workOrder.issue')).toBe('done');

  const receive = () =>
    paper(
      'manufactureEntry',
      {
        workOrderId: s.order,
        itemId: s.item,
        fromWarehouseId: s.wip,
        toWarehouseId: s.fg,
        fgCompletedQty: 10,
      },
      s.materials.map((itemId, index) => ({
        itemId,
        qty: 2 + index,
        sourceWarehouseId: s.wip,
      })),
    );
  await receive();
  expect(await statusOf(s.order, 'workOrder.produced')).not.toBe('done');
  const last = await receive();
  expect(await statusOf(s.order, 'workOrder.produced')).toBe('done');
  const cancelled = await call(
    w.admin,
    `/documents/manufactureEntry/records/${last}/transitions/cancel`,
    send({ reason: 'sai' }),
  );
  expect(cancelled.status).toBe(200);
  expect(await statusOf(s.order, 'workOrder.produced')).not.toBe('done');
  expect(second).toBeDefined();

  // An order whose item has a BOM: making the work order is the work, confirming it finishes it.
  const customer = await create(w.admin, 'customer', { name: 'Khách SX' });
  const order = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: s.item,
              qty: 20,
              rate: 1000,
              warehouse: s.fg,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  await approve('salesOrder', order);
  expect(await statusOf(order, 'salesOrder.produce')).toBe('queued');
  const listed = await call(
    w.admin,
    `/manufacturing/salesOrders/${order}/workItems?for=workOrder`,
  );
  const lineId = String((listed.body.data as unknown as Row[])[0]!.lineId);
  const made = await call(
    w.admin,
    `/manufacturing/salesOrders/${order}/workOrders`,
    send({ lines: [{ lineId, qty: 20 }] }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const workOrder = String((made.body.data as unknown as Row[])[0]!.id);
  expect(await statusOf(order, 'salesOrder.produce')).toBe('assigned');
  await approve('workOrder', workOrder);
  expect(await statusOf(order, 'salesOrder.produce')).toBe('done');
  const related = await call(
    w.admin,
    `/documents/salesOrder/records/${order}/page`,
  );
  expect(JSON.stringify(related.body.data)).toContain(workOrder);
});
