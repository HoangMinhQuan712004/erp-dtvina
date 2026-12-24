// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect, vi } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  shop,
  worldFor,
  type Shop,
  type World,
} from './manufacturing-material-world.js';
import { strangerOf } from './purchasing-cases.js';

vi.setConfig({ testTimeout: 600_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const worldOf = worldFor('vn_tt99_2025');

test('a return is not the issue work: after the order is closed by hand, anyone allowed the paper makes it', async ({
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
  const saved = await call(
    w.admin,
    '/work/steps/workOrder.issue',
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
  await connection.query
    .insertInto('workReceivers')
    .values({
      docType: 'manufactureTransfer',
      roleKey: 'xuong',
      mode: 'dispatch',
      assigneeId: null,
      version: 1,
      updatedById: 'test',
      updatedAt: new Date(),
    })
    .execute();

  // A stock keeper: the papers of the workshop by their role, no part in the work of this order.
  const keeper = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `kho${randomUUID().slice(0, 8)}`;
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  const grant = (type: string, actions: readonly string[]) => ({
    resource: { type: 'composite', id: registry.get(type)!.compositeId },
    actions: actions.map((action) => ({
      action,
      policy: action === 'create' ? { type: 'composite', scopes: {} } : all,
    })),
  });
  await authz.permissionSets.create({
    key,
    grants: [
      grant('manufactureTransfer', ['view', 'create', 'update', 'submit']),
      grant('workOrder', ['view']),
      grant('warehouse', ['view']),
      grant('item', ['view']),
      grant('uom', ['view']),
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: keeper.userId },
  });
  const outsider = await strangerOf(testApp, w);

  const s: Shop = await shop(app, w);
  const bin = async (itemCode: string, warehouse: string) =>
    Number(
      (
        await connection.query
          .selectFrom('stockBins')
          .select(['actualQty'])
          .where('itemCode', '=', itemCode)
          .where('warehouse', '=', warehouse)
          .executeTakeFirst<Row>()
      )?.actualQty ?? 0,
    );
  const make = (who: typeof w.admin, values: Row, items: Row[]) =>
    call(
      who,
      '/documents/manufactureTransfer/records',
      send({
        sources: [{ type: 'workOrder', id: s.order }],
        values: { workOrderId: s.order, ...values },
        lines: { items: items.map((row) => ({ values: row })) },
      }),
    );
  const issueRows = s.materials.map((itemId) => ({
    itemId,
    qty: 2,
    sourceWarehouseId: s.source,
    targetWarehouseId: s.wip,
  }));

  // The issue stays with whoever holds the work.
  const refused = await make(keeper, {}, issueRows);
  expect([refused.status, refused.body.error?.reason]).toEqual([
    403,
    'WORK_NOT_ASSIGNED',
  ]);
  const issued = await make(w.admin, {}, issueRows);
  expect(issued.status).toBe(201);
  const submit = async (who: typeof w.admin, id: string) => {
    const done = await step(who, 'manufactureTransfer', id, 'submit');
    expect([done.status, done.body.error]).toEqual([200, undefined]);
  };
  await submit(w.admin, issued.body.data!.id);

  const process = await call(
    w.admin,
    `/documents/workOrder/records/${s.order}/process`,
  );
  const closed = await call(
    w.admin,
    `/documents/workOrder/records/${s.order}/transitions/close`,
    send({
      expectVersion: (process.body.data as unknown as { version: number })
        .version,
      reason: 'dừng lệnh',
    }),
  );
  expect([closed.status, closed.body.error]).toEqual([200, undefined]);
  const work = () =>
    connection.query
      .selectFrom('workItems')
      .select(['status', 'downstreamId'])
      .where('sourceId', '=', s.order)
      .where('stepId', '=', 'workOrder.issue')
      .execute<Row>();
  const before = await work();

  // No target sent: each line goes back to where it was taken from.
  const back = s.materials.map((itemId) => ({
    itemId,
    qty: 1,
    targetWarehouseId: '',
  }));
  const denied = await make(outsider, { isReturn: true }, back);
  expect(denied.status).toBe(403);
  expect(denied.body.error?.reason).not.toBe('WORK_NOT_ASSIGNED');

  const [first] = s.materials as [string, string];
  const was = [await bin(first, s.wip), await bin(first, s.source)];
  const made = await make(keeper, { isReturn: true }, back);
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  await submit(keeper, made.body.data!.id);
  expect(await bin(first, s.wip)).toBeCloseTo(was[0]! - 1, 6);
  expect(await bin(first, s.source)).toBeCloseTo(was[1]! + 1, 6);
  const rows = await connection.query
    .selectFrom('workOrderItems')
    .select(['transferredQty', 'returnedQty'])
    .where('documentId', '=', s.order)
    .execute<Row>();
  expect(rows.map((row) => Number(row.transferredQty))).toEqual([2, 2]);
  expect(rows.map((row) => Number(row.returnedQty))).toEqual([1, 1]);

  const byAdmin = await make(w.admin, { isReturn: true }, back);
  expect([byAdmin.status, byAdmin.body.error]).toEqual([201, undefined]);
  // The issue work is left as closing left it.
  expect(await work()).toEqual(before);
});
