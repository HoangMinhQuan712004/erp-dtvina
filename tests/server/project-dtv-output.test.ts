// @vitest-environment node
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import type { WorkNext } from '../../server/project/dtvina/order/next.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  issueMaterial,
  named,
  newItem,
  ok,
  personWith,
  received,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * "Ghi sản lượng" of a work order (`server/project/dtvina/output/`): the job cards nobody sees are written behind it, so that the
 * finished goods can come in.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});
let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp, ['manufacturing']));

interface Plant {
  readonly item: string;
  readonly material: string;
  readonly order: string;
  /** The rows of its two operations, in their order. */
  readonly rows: readonly string[];
}

/** A confirmed order for 10 pieces through two operations, all its material out in the workshop, or none. */
async function plant(
  app: Application,
  w: DtvWorld,
  issuedAll = true,
): Promise<Plant> {
  const item = await newItem(w);
  const material = await newItem(w);
  await received(w, [{ itemId: material, qty: 100, rate: 1000 }]);
  const workstationId = await create(w.admin, 'workstation', {
    name: named('Trạm'),
    hourRate: 60_000,
  });
  const operations = [];
  for (const word of ['Cưa', 'Phay'])
    operations.push(
      await create(w.admin, 'operation', {
        name: named(word),
        defaultWorkstationId: workstationId,
      }),
    );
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
          operations: operations.map((operationId, index) => ({
            values: {
              sequence: index + 1,
              operationId,
              workstationId,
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
  ok(await step(w.admin, 'workOrder', order, 'submit'), 200);
  const rows = await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .select(['id'])
    .where('documentId', '=', order)
    .orderBy('sort')
    .execute<Row>();
  expect(rows).toHaveLength(2);
  const made = {
    item,
    material,
    order,
    rows: rows.map(({ id }) => String(id)),
  };
  if (issuedAll) ok(await paper(w, 'manufactureTransfer', made, 10), 200);
  return made;
}

const HOUR = 3_600_000;
const BASE = Math.floor(Date.now() / HOUR) * HOUR - 24 * HOUR;
/** An hour of yesterday or today, counted from `BASE`. */
const at = (hours: number): string =>
  new Date(BASE + hours * HOUR).toISOString();

/** One run of an hour for each quantity, one after the other from `hour`. */
const write = (
  session: Session,
  { order, rows }: Plant,
  quantities: readonly number[],
  hour: number,
  employeeName: string | null = null,
): Promise<Reply> =>
  call(
    session,
    `/dtv/workOrders/${order}/output`,
    send({
      rows: quantities.map((qty, index) => ({
        operationRowId: rows[index],
        qty,
        employeeName,
        fromTime: at(hour + index),
        toTime: at(hour + index + 1),
      })),
    }),
  );
const refusal = (reply: Reply) => ({
  status: reply.status,
  reason: reply.body.error?.reason,
  field: reply.body.error?.fieldViolations?.[0]?.field,
});

async function done(app: Application, { order }: Plant): Promise<number[]> {
  const rows = await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .select(['completedQty'])
    .where('documentId', '=', order)
    .orderBy('sort')
    .execute<Row>();
  return rows.map((row) => Number(row.completedQty ?? 0));
}
async function cards(app: Application, { order }: Plant): Promise<unknown[]> {
  const rows = await connectionOf(app)
    .query.selectFrom('jobCards')
    .select(['status'])
    .where('workOrderId', '=', order)
    .execute<Row>();
  return rows.map((row) => row.status).sort();
}

/** A paper of the order made and confirmed; the first refusal, when there is one. */
async function paper(
  w: DtvWorld,
  type: string,
  { order }: Plant,
  fgCompletedQty: number,
): Promise<Reply> {
  const made = await call(
    w.admin,
    `/documents/${type}/records`,
    send({
      sources: [{ type: 'workOrder', id: order }],
      values: { workOrderId: order, fgCompletedQty },
    }),
  );
  return made.status === 201
    ? step(w.admin, type, String(made.body.data?.id), 'submit')
    : made;
}

test('ghi một phần, ghi hết, rồi nhập thành phẩm xong lệnh; chỉ cần quyền sửa lệnh', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(app, w);
  // The right on the order is enough: nobody at DT Vina is given job cards.
  const maker = await personWith(app, testApp, w, {
    workOrder: ['view', 'update'],
  });
  ok(await write(maker, p, [4, 3], 0, 'Tổ phay'), 200);
  expect(await done(app, p)).toEqual([4, 3]);
  expect(await cards(app, p)).toEqual(['approved', 'approved']);

  expect((await paper(w, 'manufactureEntry', p, 10)).body.error?.reason).toBe(
    'ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE',
  );

  ok(await write(maker, p, [6, 7], 2, 'Tổ phay'), 200);
  expect(await done(app, p)).toEqual([10, 10]);
  ok(await paper(w, 'manufactureEntry', p, 10), 200);
  expect((await rowOf(app, 'workOrders', p.order)).status).toBe('completed');
  expect((await figuresOf(app, w, { item: p.item })).stock).toBe(10);
  expect(refusal(await write(maker, p, [1], 8))).toMatchObject({
    status: 400,
    reason: 'ACCOUNTING_DTV_OUTPUT_CLOSED',
  });
});

test('vượt số cần làm hay vượt công đoạn trước thì bị chặn và không ghi gì', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(app, w);
  const before = await cards(app, p);
  expect(refusal(await write(w.admin, p, [11], 0))).toEqual({
    status: 400,
    reason: 'ACCOUNTING_DTV_OUTPUT_LEFT',
    field: 'rows.0.qty',
  });
  // A run begins before it ends: one of no minutes is no work.
  const none = await call(
    w.admin,
    `/dtv/workOrders/${p.order}/output`,
    send({
      rows: [
        {
          operationRowId: p.rows[0],
          qty: 1,
          employeeName: null,
          fromTime: at(0),
          toTime: at(0),
        },
      ],
    }),
  );
  expect(none.status).toBe(400);
  // The first row alone would do: it goes with the second.
  expect(refusal(await write(w.admin, p, [4, 5], 0))).toEqual({
    status: 400,
    reason: 'ACCOUNTING_DTV_OUTPUT_BEFORE',
    field: 'rows.1.qty',
  });
  expect(await done(app, p)).toEqual([0, 0]);
  expect(await cards(app, p)).toEqual(before);
  ok(await write(w.admin, p, [4, 4], 0), 200);
  expect(refusal(await write(w.admin, p, [7], 4)).reason).toBe(
    'ACCOUNTING_DTV_OUTPUT_LEFT',
  );
  expect(await done(app, p)).toEqual([4, 4]);
});

test('một tổ trùng giờ ở lệnh khác: nói tổ nào, lệnh nào; giờ điền sẵn biết lần ghi gần nhất', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const first = await plant(app, w);
  const second = await plant(app, w);
  const team = named('Tổ, nguội');
  ok(await write(w.admin, first, [10, 10], 0, team), 200);
  const refused = await write(w.admin, second, [10], 1, team);
  expect(refusal(refused)).toEqual({
    status: 400,
    reason: 'ACCOUNTING_DTV_OUTPUT_OVERLAP',
    field: 'rows.0.qty',
  });
  expect(
    (refused.body.error as unknown as { metadata: Row }).metadata,
  ).toMatchObject({
    who: team,
    order: (await rowOf(app, 'workOrders', first.order)).number,
  });
  expect(await done(app, second)).toEqual([0, 0]);

  const last = await call(
    w.admin,
    `/dtv/workOrders/${second.order}/lastEnds?${new URLSearchParams({
      names: JSON.stringify([team, 'Chưa ai']),
    }).toString()}`,
  );
  expect([last.status, last.body.data]).toEqual([200, { [team]: at(2) }]);
  ok(await write(w.admin, second, [10], 2, team), 200);
});

test('người chỉ được xem lệnh, hoặc không thấy lệnh, thì không ghi được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(app, w);
  const reader = await personWith(app, testApp, w, { workOrder: ['view'] });
  expect(refusal(await write(reader, p, [4], 0))).toMatchObject({
    status: 403,
    reason: 'ACTION_DENIED',
  });
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  expect([403, 404]).toContain((await write(stranger, p, [4], 0)).status);
  expect(await done(app, p)).toEqual([0, 0]);
});

const waits = async (w: DtvWorld, { order }: Plant): Promise<WorkNext> => {
  const reply = await call(w.admin, `/dtv/workOrders/${order}/next`);
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return reply.body.data as unknown as WorkNext;
};

test('chưa xuất nguyên liệu thì chỉ ghi được công đoạn đầu; xuất tới đâu ghi tới đó', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(app, w, false);
  expect((await waits(w, p)).issued).toEqual({
    none: true,
    goods: [{ productId: null, enough: 0, total: 10 }],
  });
  const second = (qty: number, hour: number) =>
    write(w.admin, { ...p, rows: [p.rows[1]] }, [qty], hour);
  // The first operation, the programming of the machine, needs no material.
  ok(await write(w.admin, p, [10], 0), 200);
  expect(refusal(await second(4, 2))).toMatchObject({
    status: 400,
    reason: 'ACCOUNTING_DTV_OUTPUT_NO_MATERIAL',
  });
  expect(await done(app, p)).toEqual([10, 0]);

  // Two of the material make one piece.
  ok(await issueMaterial(app, w, p.order, p.material, 8), 200);
  expect((await waits(w, p)).issued).toEqual({
    none: false,
    goods: [{ productId: null, enough: 4, total: 10 }],
  });
  const refused = await second(5, 2);
  expect(refusal(refused)).toEqual({
    status: 400,
    reason: 'ACCOUNTING_DTV_OUTPUT_MATERIAL',
    field: 'rows.0.qty',
  });
  expect(
    (refused.body.error as unknown as { metadata: Row }).metadata,
  ).toMatchObject({ enough: 4, total: 10 });
  ok(await second(4, 2), 200);

  ok(await issueMaterial(app, w, p.order, p.material, 12), 200);
  ok(await second(6, 4), 200);
  expect(await done(app, p)).toEqual([10, 10]);
  // All of it is made and the workshop has the material: nothing holds the finished goods.
  expect((await waits(w, p)).held).toBeNull();
});

test('làm xong mà xưởng thiếu nguyên liệu: lệnh nói thiếu gì, phiếu nhập thành phẩm bị chặn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(app, w, false);
  // Written before this rule was here: both operations are done and nothing was issued.
  await connectionOf(app)
    .query.updateTable('workOrderOperations')
    .set({ completedQty: 10, status: 'completed' })
    .where('documentId', '=', p.order)
    .execute();
  expect((await waits(w, p)).held).toMatchObject({
    qty: 10,
    lacking: [{ itemId: p.material, need: 20, inShop: 0, missing: 20 }],
  });
  // A unit counted whole: nobody issues a third of a cutter.
  const { query } = connectionOf(app);
  const uom = await create(w.admin, 'uom', {
    name: named('Chiếc'),
    wholeNumber: true,
  });
  const needing = async (uomId: string, qty: number): Promise<void> => {
    await query
      .updateTable('items')
      .set({ uom: uomId })
      .where('id', '=', p.material)
      .execute();
    await query
      .updateTable('workOrderItems')
      .set({ requiredStockQty: qty })
      .where('documentId', '=', p.order)
      .execute();
  };
  await needing(uom, 19.32);
  expect((await waits(w, p)).held?.lacking).toMatchObject([
    { need: 20, inShop: 0, missing: 20 },
  ]);
  await needing(w.uom, 20);
  const refused = await paper(w, 'manufactureEntry', p, 10);
  expect(refusal(refused)).toMatchObject({
    status: 400,
    reason: 'ACCOUNTING_DTV_ENTRY_NO_MATERIAL',
  });
  expect((await figuresOf(app, w, { item: p.item })).stock).toBe(0);
  ok(await paper(w, 'manufactureTransfer', p, 10), 200);
  expect((await waits(w, p)).held).toBeNull();
  ok(await paper(w, 'manufactureEntry', p, 10), 200);
  expect((await figuresOf(app, w, { item: p.item })).stock).toBe(10);
});
