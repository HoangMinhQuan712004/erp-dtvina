// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { databaseManagerToken } from '@nocobase/db';
import { expect, vi } from 'vitest';

import { describeSources } from '../../server/assignment/describe.js';
import { assignmentServiceToken } from '../../server/assignment/service.js';
import { supplyOf } from '../../server/assignment/supply.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../server/documents/service.js';
import { liesAt } from '../../server/manufacturing/lies-at.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import { plant } from './manufacturing-job-card-world.js';
import {
  ID,
  switchOn,
  today,
  worldFor,
} from './manufacturing-material-world.js';
import { newItem } from './purchasing-cases.js';

/**
 * The work of an order with operations (assignment.md): it waits for the materials of the first operation, then opens
 * the first unfinished job card. The store it is issued from is found without ever taking a special warehouse.
 */
vi.setConfig({ testTimeout: 600_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const worldOf = worldFor('vn_tt99_2025');

test('the workshop gets the work once the materials are out, and it opens the first job card', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  await connection.query
    .insertInto('workReceivers')
    .values({
      docType: 'manufactureEntry',
      roleKey: 'tho',
      mode: 'pool',
      assigneeId: null,
      version: 1,
      updatedById: 'test',
      updatedAt: new Date(),
    })
    .execute();
  const { order } = await plant(app, w, {}, true);
  const work = () =>
    connection.query
      .selectFrom('workItems')
      .selectAll()
      .where('sourceId', '=', order)
      .where('stepId', '=', 'workOrder.produced')
      .executeTakeFirst<Row>();
  expect(await work()).toBeUndefined();

  const [material] = await connection.query
    .selectFrom('workOrderItems')
    .select(['itemId', 'requiredStockQty'])
    .where('documentId', '=', order)
    .execute<Row>();
  const itemId = String(material.itemId);
  const main = await create(w.admin, 'warehouse', { name: `Kho chinh ${ID()}` });
  const defects = await create(w.admin, 'warehouse', {
    name: `Kho loi ${ID()}`,
  });
  await connection.query
    .updateTable('warehouses')
    .set({ warehouseType: 'Hàng lỗi' })
    .where('id', '=', defects)
    .execute();
  // The defect warehouse holds more, and is even the item's own: neither makes it a place to take from.
  await connection.query
    .updateTable('items')
    .set({ defaultWarehouse: defects })
    .where('id', '=', itemId)
    .execute();
  // Goods on the road hold the most: neither a warehouse typed transit nor one named as another's transit counts.
  const road = await create(w.admin, 'warehouse', { name: `Di duong ${ID()}` });
  await connection.query
    .updateTable('warehouses')
    .set({ warehouseType: 'transit' })
    .where('id', '=', road)
    .execute();
  const named = await create(w.admin, 'warehouse', { name: `Kho trung ${ID()}` });
  await connection.query
    .updateTable('warehouses')
    .set({ defaultInTransitWarehouse: named })
    .where('id', '=', main)
    .execute();
  const stock = app.container.resolve(stockLedgerServiceToken);
  for (const [warehouse, actualQty] of [
    [main, 100],
    [defects, 500],
    [road, 900],
    [named, 800],
  ] as const)
    await connection.transaction((tx) =>
      stock.post(tx, {
        voucherType: 'stockTest',
        voucherId: ID(),
        postingDate: today,
        postingTime: '00:00:01',
        entries: [{ itemCode: itemId, warehouse, actualQty, incomingRate: 1000 }],
      }),
    );

  const made = await call(
    w.admin,
    '/documents/manufactureTransfer/records',
    send({
      sources: [{ type: 'workOrder', id: order }],
      values: { workOrderId: order },
      lines: {
        items: [
          { values: { itemId, qty: Number(material.requiredStockQty) } },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const paper = made.body.data!.id;
  const [line] = await connection.query
    .selectFrom('manufactureTransferItems')
    .select(['sourceWarehouseId'])
    .where('documentId', '=', paper)
    .execute<Row>();
  expect(line.sourceWarehouseId).toBe(main);
  // Run out everywhere, the store that held it is still the answer: buying starts exactly then.
  const gone = await newItem(w);
  for (const actualQty of [10, -10])
    await connection.transaction((tx) =>
      stock.post(tx, {
        voucherType: 'stockTest',
        voucherId: ID(),
        postingDate: today,
        postingTime: '00:00:02',
        entries: [
          { itemCode: gone, warehouse: main, actualQty, incomingRate: 1000 },
        ],
      }),
    );
  expect(
    (await connection.transaction((tx) => liesAt(tx, [gone]))).get(gone),
  ).toBe(main);
  const sent = await step(w.admin, 'manufactureTransfer', paper, 'submit');
  expect(sent.status).toBe(200);
  const item = await work();
  expect(item?.status).toBe('queued');

  const user = await connection.query
    .selectFrom('user')
    .select(['id'])
    .executeTakeFirstOrThrow<Row>();
  const caller: DocumentCaller = {
    userId: String(user.id),
    authz: {
      authorize: () => Promise.resolve({ effect: 'permit' }),
    } as unknown as DocumentCaller['authz'],
  };
  const summary = async () =>
    (
      await describeSources(
        {
          database: app.container.resolve(databaseManagerToken),
          registry: app.container.resolve(documentRegistryToken),
          documents: app.container.resolve(documentServiceToken),
          work: app.container.resolve(assignmentServiceToken),
        },
        caller,
        [item as never],
      )
    ).get(String(item!.id));
  const cards = await connection.query
    .selectFrom('jobCards')
    .select(['id'])
    .where('workOrderId', '=', order)
    .orderBy('sequence')
    .execute<Row>();
  expect((await summary())?.card?.id).toBe(cards[0].id);
  // The first card confirmed: the next one; all confirmed: the goods are what is left to bring in.
  for (const [index, card] of cards.entries()) {
    await connection.query
      .updateTable('jobCards')
      .set({ status: 'approved' })
      .where('id', '=', String(card.id))
      .execute();
    expect((await summary())?.card?.id ?? null).toBe(
      cards[index + 1]?.id ?? null,
    );
  }
});

test('a delivery waits for goods, and whoever can take it is told once when they arrive', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  await switchOn(w);
  const connection = connectionOf(app);
  await connection.query
    .insertInto('workReceivers')
    .values({
      docType: 'deliveryNote',
      roleKey: 'lai',
      mode: 'dispatch',
      assigneeId: null,
      version: 1,
      updatedById: 'test',
      updatedAt: new Date(),
    })
    .execute();
  const item = await newItem(w);
  const store = await create(w.admin, 'warehouse', { name: `TP ${ID()}` });
  const customer = await create(w.admin, 'customer', { name: `Khach ${ID()}` });
  const order = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 150,
              rate: 1000,
              warehouse: store,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  expect((await step(w.admin, 'salesOrder', order, 'submit')).status).toBe(200);
  const state = async () =>
    (await supplyOf(connection, 'salesOrder.deliver', [order])).get(order);
  expect(await state()).toMatchObject({ can: 0, left: 150, ready: false });

  // The notices handed over, read at the service: a test app has no channel to send them through.
  const told: string[] = [];
  const service = app.container.resolve(assignmentServiceToken) as unknown as {
    notice: (...args: unknown[]) => Promise<void>;
  };
  const notice = service.notice.bind(service);
  const spy = vi
    .spyOn(service, 'notice')
    .mockImplementation(async (...args) => {
      const [, , kind, people] = args as [unknown, unknown, string, string[]];
      if (kind === 'supplied') told.push(...people);
      await notice(...args);
    });
  // Somebody holds the delivery: the one to tell.
  const holder = await connection.query
    .selectFrom('user')
    .select(['id'])
    .executeTakeFirstOrThrow<Row>();
  await connection.query
    .updateTable('workItems')
    .set({ status: 'assigned', assigneeId: String(holder.id), queueKind: null })
    .where('sourceId', '=', order)
    .where('stepId', '=', 'salesOrder.deliver')
    .execute();
  const receive = async (qty: number) => {
    const paper = await create(
      w.admin,
      'stockEntry',
      { postingDate: today, stockEntryType: 'stock-entry-type-receipt' },
      {
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty,
                tWarehouse: store,
                basicRate: 100,
              },
            },
          ],
        },
      },
    );
    expect((await step(w.admin, 'stockEntry', paper, 'submit')).status).toBe(
      200,
    );
  };
  await receive(100);
  expect(await state()).toMatchObject({ can: 100, left: 150, ready: true });
  expect(told.length).toBeGreaterThan(0);
  const first = told.length;
  // More of the same: it was ready already, so nobody hears it again.
  await receive(100);
  expect(await state()).toMatchObject({ can: 150, ready: true });
  expect(told).toHaveLength(first);
  spy.mockRestore();
});
