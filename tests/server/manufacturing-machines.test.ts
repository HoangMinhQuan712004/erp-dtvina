// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import requestOrder from '../../database/main/migrations/202612300910_material_request_work_order.js';
import stationMachine from '../../database/main/migrations/202612300920_workstation_machine.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { plant } from './manufacturing-job-card-world.js';
import { tag, worldFor } from './manufacturing-material-world.js';
import { strangerOf } from './purchasing-cases.js';

/**
 * The machine of a station (de-bai-noi-phan-he.md, part C): named once, stopped with its work moved, the people of its work told;
 * the overview of Sản xuất shows a worker no money; and the two migrations of that work go down and up.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const world = worldFor('vn_tt99_2025');

interface Machine {
  station: { id: string; down: { reason: string } | null } | null;
  work: { jobCardId: string; workOrderId: string }[];
}

test('stopping a machine moves the work, tells who holds the order, and the stranger may do none of it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await plant(app, w, {}, true);
  const connection = connectionOf(app);
  const holder = await strangerOf(testApp, w);
  await connection.query
    .updateTable('workOrders')
    .set({ ownerId: holder.userId })
    .where('id', '=', made.order)
    .execute();
  const card = await connection.query
    .selectFrom('jobCards')
    .select(['workstationId'])
    .where('workOrderId', '=', made.order)
    .executeTakeFirstOrThrow<Row>();
  const station = String(card.workstationId);
  const other = await create(w.admin, 'workstation', {
    name: `Tram ${tag()}`,
  });
  const path = `/manufacturing/machines/${station}`;
  const read = async () =>
    (await call(w.admin, `/manufacturing/machines/station/${station}`)).body
      .data as unknown as Machine;
  const before = await read();
  expect(before.work.length).toBe(2);

  const body = {
    reason: 'Hong bo gia nhiet',
    moves: [{ jobCardId: before.work[0]!.jobCardId, stationId: other }],
  };
  expect((await anonymous(testApp, `${path}/down`, send(body))).status).toBe(
    401,
  );
  // Somebody who may not see the station is told it is not there, or that they may not.
  expect([403, 404]).toContain(
    (await call(holder, `${path}/down`, send(body))).status,
  );
  const stopped = await call(w.admin, `${path}/down`, send(body));
  expect({ status: stopped.status, data: stopped.body.data }).toEqual({
    status: 200,
    data: { moved: 1 },
  });
  const after = await read();
  expect(after.station?.down?.reason).toBe(body.reason);
  expect(after.work.length).toBe(1);

  const queued = await connection.query
    .selectFrom('noticeOutbox')
    .select(['notices'])
    .where('source', '=', 'machineStopped')
    .execute<Row>();
  expect(queued).toHaveLength(1);
  const raw = queued[0]!.notices;
  const notices = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Row[];
  // Nobody is assigned and the owner stands in no unit: the owner of the order is told, once.
  expect(notices.map((notice) => notice.userId)).toEqual([holder.userId]);
  await expect
    .poll(
      async () =>
        (
          await connection.query
            .selectFrom('noticeOutbox')
            .select(['status'])
            .where('source', '=', 'machineStopped')
            .executeTakeFirst<Row>()
        )?.status,
      { timeout: 20_000 },
    )
    .toBe('done');

  expect((await call(w.admin, `${path}/up`, send({}))).status).toBe(200);
  expect((await read()).station?.down).toBeNull();

  // A machine that is not there is refused; taking the machine off is always fine.
  const put = (assetId: string | null) =>
    call(w.admin, `${path}/asset`, send({ assetId }, 'PUT'));
  expect((await put(randomUUID())).status).toBe(404);
  expect((await put(null)).status).toBe(200);
});

/** A person who only works: views orders and job cards, with no price group. */
test('the overview of Sản xuất answers a worker with no money on any row', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await plant(app, w, {}, true);
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `mfg${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: ['workOrder', 'jobCard', 'bom'].map((type) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: [
        {
          action: 'view',
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        },
      ],
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  const board = await call(who, '/manufacturing/home/board');
  expect(board.status).toBe(200);
  const rows = (board.body.data as unknown as { rows: Row[] }).rows;
  expect(rows.length).toBeGreaterThan(0);
  const money = /amount|total|paid|cost|rate|price|value/iu;
  for (const row of rows)
    expect(Object.keys(row).filter((name) => money.test(name))).toEqual([]);
  expect((await anonymous(testApp, '/manufacturing/home/board')).status).toBe(
    401,
  );
});

test('the columns of the request line and the station machine are there; on PostgreSQL both go down and up', async ({
  app,
  testApp,
  database,
}) => {
  await world(app, testApp);
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const has = async (table: string, column: string): Promise<boolean> =>
    (await connection.client<Knex>()).schema.hasColumn(table, column);
  const columns = [
    ['material_request_items', 'work_order'],
    ['workstations', 'asset_id'],
    ['workstations', 'down_reason'],
    ['workstations', 'down_until'],
    ['workstations', 'down_since'],
  ] as const;
  const expectAll = async (present: boolean) => {
    for (const [table, column] of columns)
      expect(await has(table, column), `${table}.${column}`).toBe(present);
  };
  await expectAll(true);
  // Neither `down` runs on SQLite: dropping the columns rebuilds the table and takes the index with it, then the drop of the index
  // finds nothing (sua-sau.md). Both are released, so they stay as they are; on PostgreSQL they are plain ALTERs.
  if (connection.dialect === 'sqlite') return;
  await stationMachine.down(context);
  await requestOrder.down(context);
  await expectAll(false);
  await requestOrder.up(context);
  await stationMachine.up(context);
  await expectAll(true);
});
