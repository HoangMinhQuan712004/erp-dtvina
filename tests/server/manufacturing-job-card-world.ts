import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import {
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { settings, switchOn, tag } from './manufacturing-material-world.js';
import { approve, newItem, type World } from './purchasing-cases.js';

/** The plant of the job card tests (a work order with two operations), shared by the service tests and the API tests. */
export interface Plant {
  readonly world: World;
  readonly order: string;
  readonly rows: readonly string[];
}

/**
 * A work order for 20 of a finished good with two operations in a row (sequence 1 and 2), made from a BOM of 10 (30 and 20 minutes for
 * 10, so 60 and 40 for 20) on a workstation of 60,000 an hour.
 */
export async function plant(
  app: Application,
  w: World,
  extra: Row = {},
  /** The cards the order's approval made stay (the API tests use them); the service tests make their own and put those away. */
  keepCards = false,
): Promise<Plant> {
  await switchOn(w);
  const wip = await create(w.admin, 'warehouse', { name: `Xuong ${tag()}` });
  const fg = await create(w.admin, 'warehouse', { name: `TP ${tag()}` });
  await settings(w, {
    enableOperationsAndJobCards: true,
    defaultWipWarehouseId: wip,
    defaultFgWarehouseId: fg,
    overproductionPercentageForWorkOrder: 0,
    ...extra,
  });
  const item = await newItem(w);
  const material = await create(w.admin, 'item', {
    name: `Vat tu ${tag()}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationRate: 1000,
  });
  const station = await create(w.admin, 'workstation', {
    name: `Tram ${tag()}`,
    hourRate: 60000,
  });
  const operations = [
    await create(w.admin, 'operation', {
      name: `Cat ${tag()}`,
      defaultWorkstationId: station,
    }),
    await create(w.admin, 'operation', {
      name: `Dan ${tag()}`,
      defaultWorkstationId: station,
    }),
  ];
  const bom = await call(
    w.admin,
    '/documents/bom/records',
    send({
      values: {
        itemId: item,
        quantity: 10,
        uomId: w.uom,
        withOperations: true,
      },
      lines: {
        items: [{ values: { itemId: material, qty: 2, uomId: w.uom } }],
        operations: operations.map((operationId, index) => ({
          values: {
            sequence: index + 1,
            operationId,
            workstationId: station,
            timeInMins: index ? 20 : 30,
          },
        })),
      },
    }),
  );
  expect(bom.status).toBe(201);
  await approve(w, 'bom', bom.body.data!.id);
  const made = await call(
    w.admin,
    '/documents/workOrder/records',
    send({
      values: { itemId: item, bomId: bom.body.data!.id, qty: 20 },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const order = made.body.data!.id;
  await approve(w, 'workOrder', order);
  const rows = (
    await connectionOf(app)
      .query.selectFrom('workOrderOperations')
      .select(['id'])
      .where('documentId', '=', order)
      .orderBy('sort')
      .execute<Row>()
  ).map((row) => String(row.id));
  // The order's approval already made a draft card for each operation (`orderStepCards`); these tests make the cards themselves, so
  // those are put away (the API path is in manufacturing-job-cards-api.test.ts).
  if (!keepCards)
    await connectionOf(app)
      .query.updateTable('jobCards')
      .set({ status: 'cancelled' })
      .where('workOrderId', '=', order)
      .execute();
  return { world: w, order, rows };
}
