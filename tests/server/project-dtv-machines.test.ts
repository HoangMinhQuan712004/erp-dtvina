// @vitest-environment node
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { installProjectMasters } from '../../server/project/masters.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  TODAY,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  named,
  newItem,
  ok,
  personWith,
  received,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * "Báo hỏng" (`server/project/dtvina/machines/`): a repair not finished warns the orders that still need the machine, and no other;
 * the parts it used leave the warehouse.
 */
vi.setConfig({ testTimeout: 300_000 });

// The parts of a repair are a switch the core starts off; DT Vina starts it on (`PROJECT_SWITCHED_ON`), the tests do not.
const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

async function partsOn(app: Application): Promise<void> {
  const query = connectionOf(app).query;
  const row = await query
    .selectFrom('featureToggles')
    .select(['enabled'])
    .where('id', '=', 'main')
    .executeTakeFirst<Row>();
  const held =
    typeof row?.enabled === 'string'
      ? (JSON.parse(row.enabled) as string[])
      : ((row?.enabled as string[] | undefined) ?? []);
  const values = {
    enabled: JSON.stringify([...new Set([...held, 'assetStock'])]),
    version: Date.now() % 1_000_000_000,
    updatedAt: new Date(),
  };
  if (row)
    await query
      .updateTable('featureToggles')
      .set(values)
      .where('id', '=', 'main')
      .execute();
  else
    await query
      .insertInto('featureToggles')
      .values({ id: 'main', disabled: '[]', ...values })
      .execute();
}

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<DtvWorld> =>
  (built ??= (async () => {
    const w = await dtvWorld(app, testApp, ['fixedAssets', 'manufacturing']);
    await installProjectMasters(connectionOf(app).query);
    await partsOn(app);
    return w;
  })());

interface Machine {
  readonly asset: string;
  readonly name: string;
  readonly station: string;
  readonly operation: string;
  readonly operationName: string;
}

/** A machine in use, the station it stands at and the operation done there. */
async function machine(app: Application, w: DtvWorld): Promise<Machine> {
  const place = await connectionOf(app)
    .query.selectFrom('locations')
    .select(['id'])
    .where('name', '=', 'Xưởng')
    .executeTakeFirstOrThrow<Row>();
  const name = named('Máy phay');
  const asset = await create(w.admin, 'asset', {
    assetName: name,
    location: place.id,
    availableForUseDate: '2026-01-01',
    maintenanceRequired: true,
  });
  ok(await step(w.admin, 'asset', asset, 'submit'), 200);
  const station = await create(w.admin, 'workstation', {
    name: named('Trạm'),
    hourRate: 60_000,
  });
  const tied = await call(
    w.admin,
    `/manufacturing/machines/${station}/asset`,
    send({ assetId: asset }, 'PUT'),
  );
  expect([tied.status, tied.body.error]).toEqual([200, undefined]);
  const operationName = named('Phay');
  const operation = await create(w.admin, 'operation', {
    name: operationName,
    defaultWorkstationId: station,
  });
  return { asset, name, station, operation, operationName };
}

/** A confirmed order for 10 pieces, one operation at each machine. */
async function orderOn(
  w: DtvWorld,
  machines: readonly Machine[],
  confirmed = true,
): Promise<string> {
  const item = await newItem(w);
  const material = await newItem(w);
  const bomId = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: {
          itemId: item,
          quantity: 10,
          withOperations: true,
          isActive: true,
          isDefault: true,
        },
        lines: {
          items: [
            {
              values: {
                itemId: material,
                qty: 20,
                sourceWarehouseId: w.warehouse,
              },
            },
          ],
          operations: machines.map((one, index) => ({
            values: {
              sequence: index + 1,
              operationId: one.operation,
              workstationId: one.station,
              timeInMins: 30,
            },
          })),
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'bom', bomId, 'submit'), 200);
  const order = ok(
    await call(
      w.admin,
      '/documents/workOrder/records',
      send({
        values: {
          itemId: item,
          bomId,
          qty: 10,
          sourceWarehouseId: w.warehouse,
          fgWarehouseId: w.warehouse,
        },
      }),
    ),
    201,
  );
  if (confirmed) ok(await step(w.admin, 'workOrder', order, 'submit'), 200);
  return order;
}

/** A task of maintenance of a machine, due on a day. */
async function maintained(
  app: Application,
  w: DtvWorld,
  asset: string,
  nextDueDate: string,
): Promise<string> {
  const me = (await rowOf(app, 'assets', asset)).ownerId;
  const team = await create(
    w.admin,
    'maintenanceTeam',
    { name: named('Tổ bảo trì') },
    {
      lines: {
        members: [{ values: { teamMember: me, maintenanceRole: 'Thợ' } }],
      },
    },
  );
  return create(
    w.admin,
    'assetMaintenance',
    { referenceDoctype: 'asset', asset, maintenanceTeam: team },
    {
      lines: {
        tasks: [
          {
            values: {
              maintenanceTask: 'Thay dầu trục chính',
              maintenanceType: 'preventiveMaintenance',
              maintenanceStatus: 'planned',
              startDate: '2026-01-01',
              periodicity: 'monthly',
              assignTo: me,
              nextDueDate,
            },
          },
        ],
      },
    },
  );
}

/**
 * After 07:00 in Vietnam, so that it is one day on any clock: the core dates the parts by the clock of the server, which is the
 * company's where we install (`TZ` in `deploy/compose.yml`) and UTC in the CI.
 */
const BROKE = `${TODAY}T07:30:00+07:00`;
const MENDED = `${TODAY}T08:00:00+07:00`;

/** What "Báo hỏng" sends. */
const broken = async (
  session: Session,
  { asset }: Machine,
  description = 'Trục chính kêu to',
): Promise<string> =>
  ok(
    await call(
      session,
      '/documents/assetRepair/records',
      send({
        values: {
          asset,
          repairStatus: 'pending',
          failureDate: BROKE,
          description,
        },
      }),
    ),
    201,
  );

/** The repair is done: its state and time, with the parts it used. */
const finish = (
  session: Session,
  id: string,
  parts: readonly Row[] = [],
): ReturnType<typeof call> =>
  call(
    session,
    `/documents/assetRepair/records/${id}`,
    send(
      {
        values: {
          repairStatus: 'completed',
          completionDate: MENDED,
        },
        ...(parts.length
          ? { lines: { stockItems: parts.map((values) => ({ values })) } }
          : {}),
      },
      'PATCH',
    ),
  );

interface Warning {
  readonly machine: string;
  readonly operations: readonly string[];
  readonly repair: Row;
}
async function warnings(session: Session, order: string): Promise<Warning[]> {
  const reply = await call(session, `/dtv/workOrders/${order}/machineRepairs`);
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return reply.body.data as unknown as Warning[];
}
interface State {
  readonly repairs: readonly Row[];
  readonly orders: readonly {
    readonly id: string;
    readonly operations: readonly string[];
  }[];
  readonly due: string | null;
  readonly maintenanceId: string | null;
}
async function stateOf(session: Session, asset: string): Promise<State> {
  const reply = await call(session, `/dtv/machines/${asset}/state`);
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return reply.body.data as unknown as State;
}

test('báo hỏng thì đúng lệnh cần máy đó bị cảnh báo, sửa xong thì cảnh báo hết', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mill = await machine(app, w);
  const lathe = await machine(app, w);
  const both = await orderOn(w, [mill, lathe]);
  const other = await orderOn(w, [lathe]);
  const draft = await orderOn(w, [mill], false);
  expect(await warnings(w.admin, both)).toEqual([]);

  const repair = await broken(w.admin, mill);
  const { number } = await rowOf(app, 'assetRepairs', repair);
  expect(await warnings(w.admin, both)).toMatchObject([
    {
      machine: mill.name,
      operations: [mill.operationName],
      repair: { id: repair, number, what: 'Trục chính kêu to' },
    },
  ]);
  expect(await warnings(w.admin, other)).toEqual([]);
  expect((await rowOf(app, 'assets', mill.asset)).assetStatus).toBe(
    'outOfOrder',
  );
  const state = await stateOf(w.admin, mill.asset);
  expect(state.repairs.map(({ id }) => id)).toEqual([repair]);
  // The draft is no order yet.
  expect(state.orders.map(({ id }) => id)).toEqual([both]);
  expect(state.orders.map(({ id }) => id)).not.toContain(draft);
  expect((await stateOf(w.admin, lathe.asset)).orders).toEqual([]);
  // Only a warning: the order goes on.
  expect((await rowOf(app, 'workOrders', both)).status).toBe('approved');

  ok(await finish(w.admin, repair), 200);
  expect(await warnings(w.admin, both)).toEqual([]);
  expect(await stateOf(w.admin, mill.asset)).toMatchObject({
    repairs: [],
    orders: [],
  });
  ok(await step(w.admin, 'assetRepair', repair, 'submit'), 200);
  expect((await rowOf(app, 'assets', mill.asset)).assetStatus).toBe(
    'submitted',
  );
});

test('công đoạn đã làm xong thì không còn chờ máy', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mill = await machine(app, w);
  const order = await orderOn(w, [mill]);
  await broken(w.admin, mill);
  expect(await warnings(w.admin, order)).toHaveLength(1);
  await connectionOf(app)
    .query.updateTable('workOrderOperations')
    .set({ status: 'completed' })
    .where('documentId', '=', order)
    .execute();
  expect(await warnings(w.admin, order)).toEqual([]);
});

test('linh kiện của phiếu sửa trừ kho đúng số khi xác nhận, hủy phiếu thì trả lại', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mill = await machine(app, w);
  const bearing = await newItem(w);
  await received(w, [{ itemId: bearing, qty: 10, rate: 50_000 }]);
  const stock = async (): Promise<number> =>
    (await figuresOf(app, w, { item: bearing })).stock;
  expect(await stock()).toBe(10);

  const repair = await broken(w.admin, mill);
  ok(
    await finish(w.admin, repair, [
      { itemCode: bearing, warehouse: w.warehouse, consumedQuantity: 3 },
    ]),
    200,
  );
  // A draft takes nothing yet.
  expect(await stock()).toBe(10);
  ok(await step(w.admin, 'assetRepair', repair, 'submit'), 200);
  expect(await stock()).toBe(7);
  const saved = await rowOf(app, 'assetRepairs', repair);
  expect(Number(saved.consumedItemsCost)).toBe(150_000);
  expect(Number(saved.totalRepairCost)).toBe(150_000);

  ok(await step(w.admin, 'assetRepair', repair, 'cancel'), 200);
  expect(await stock()).toBe(10);
});

test('máy tới hạn bảo trì được kể ra, máy khác thì không', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const late = await machine(app, w);
  const fine = await machine(app, w);
  const kept = await maintained(app, w, late.asset, TODAY);
  await maintained(app, w, fine.asset, '2099-01-01');
  const due = (await call(w.admin, '/dtv/machines/due')).body
    .data as unknown as Row;
  expect(due[late.asset]).toBe(TODAY);
  expect(due).not.toHaveProperty(fine.asset);
  expect(await stateOf(w.admin, late.asset)).toMatchObject({
    due: TODAY,
    maintenanceId: kept,
  });
});

test('tự xếp lịch né ngày bảo trì của máy; máy khác vẫn làm ngày đó', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mill = await machine(app, w);
  const lathe = await machine(app, w);
  // A Monday.
  await maintained(app, w, mill.asset, '2083-03-01');
  const laid = async (one: Machine): Promise<unknown> => {
    const order = await orderOn(w, [one], false);
    ok(
      await call(
        w.admin,
        `/dtv/plan/orders/${order}`,
        send({ start: '2083-03-01' }, 'PATCH'),
      ),
      200,
    );
    const reply = await call(
      w.admin,
      `/dtv/plan/orders/${order}/schedule`,
      send({}),
    );
    ok(reply, 200);
    return (reply.body.data as unknown as { operations: Row[] }).operations[0]
      .startsAt;
  };
  expect(await laid(mill)).toBe('2083-03-02T00:30:00.000Z');
  expect(await laid(lathe)).toBe('2083-03-01T00:30:00.000Z');
});

test('không có quyền thì không đọc được; chỉ xem lệnh thì thấy cảnh báo mà không thấy phiếu; không xem giá thì không thấy tiền', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mill = await machine(app, w);
  const order = await orderOn(w, [mill]);
  const repair = await broken(w.admin, mill);

  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  for (const path of [
    `/dtv/workOrders/${order}/machineRepairs`,
    `/dtv/machines/${mill.asset}/state`,
  ])
    expect([403, 404]).toContain((await call(stranger, path)).status);
  expect((await call(stranger, '/dtv/machines/due')).body.data).toEqual({});

  const maker = await personWith(app, testApp, w, { workOrder: ['view'] });
  expect(await warnings(maker, order)).toMatchObject([
    {
      machine: mill.name,
      operations: [mill.operationName],
      repair: { id: null, number: null, what: null },
    },
  ]);

  // Who mends machines and sees no price: the parts leave the warehouse, and no amount is read.
  const mender = await personWith(app, testApp, w, {
    asset: ['view'],
    assetRepair: ['view', 'create', 'update', 'submit'],
    item: ['view'],
    warehouse: ['view'],
  });
  const part = await newItem(w);
  await received(w, [{ itemId: part, qty: 5, rate: 70_000 }]);
  ok(
    await finish(mender, repair, [
      { itemCode: part, warehouse: w.warehouse, consumedQuantity: 2 },
    ]),
    200,
  );
  ok(await step(mender, 'assetRepair', repair, 'submit'), 200);
  expect((await figuresOf(app, w, { item: part })).stock).toBe(3);
  const read = JSON.stringify(
    (await call(mender, `/documents/assetRepair/records/${repair}`)).body.data,
  );
  expect(read).not.toMatch(
    /repairCost|totalRepairCost|consumedItemsCost|valuationRate|totalValue|140000/iu,
  );
  // Seeing the machine alone tells of no order the person may not open.
  const keeper = await personWith(app, testApp, w, { asset: ['view'] });
  const second = await broken(w.admin, mill, 'Hỏng lại');
  expect(await stateOf(keeper, mill.asset)).toMatchObject({
    repairs: [{ id: null }],
    orders: [],
  });
  expect(
    (await stateOf(w.admin, mill.asset)).repairs.map(({ id }) => id),
  ).toEqual([second]);
});
