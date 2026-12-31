// @vitest-environment node
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  applyLevels,
  LEVEL_TABLE,
  type Level,
} from '../../server/permissions/levels.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  TODAY,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  named,
  newCustomer,
  newItem,
  ok,
  personWith,
  received,
  sold,
  traces,
  type DtvWorld,
} from './project-dtv-world.js';

/** Phiếu KCS (`server/project/dtvina/quality/`): its figures, the finished goods a failed one holds back, and who lets them in. */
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

const INSPECTION = 'dtvInspection';

interface Plant {
  readonly item: string;
  readonly order: string;
  readonly operations: readonly string[];
}

/** A confirmed order for 10 pieces with these operations, or none, its material out in the workshop. */
async function plant(
  w: DtvWorld,
  words: readonly string[] = [],
): Promise<Plant> {
  const operations: string[] = [];
  for (const word of words)
    operations.push(await create(w.admin, 'operation', { name: named(word) }));
  const workstationId = words.length
    ? await create(w.admin, 'workstation', {
        name: named('Trạm'),
        hourRate: 60_000,
      })
    : null;
  const item = await newItem(w);
  const material = await newItem(w);
  await received(w, [{ itemId: material, qty: 100, rate: 1000 }]);
  const bomId = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: {
          itemId: item,
          quantity: 10,
          withOperations: words.length > 0,
          isActive: true,
          isDefault: true,
        },
        lines: {
          operations: operations.map((operationId, index) => ({
            values: {
              sequence: index + 1,
              operationId,
              workstationId,
              timeInMins: 30,
            },
          })),
          items: [
            {
              values: {
                itemId: material,
                qty: 20,
                sourceWarehouseId: w.warehouse,
              },
            },
          ],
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
  ok(await paper(w, 'manufactureTransfer', order, 10), 200);
  return { item, order, operations };
}

/** A paper of the order made and confirmed; the first refusal, when there is one. */
async function paper(
  w: DtvWorld,
  type: string,
  order: string,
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

/** The output of all 10 pieces at every operation, which the core asks for before finished goods come in. */
async function outputOf(
  app: Application,
  w: DtvWorld,
  order: string,
): Promise<void> {
  const rows = await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .select(['id'])
    .where('documentId', '=', order)
    .orderBy('sort')
    .execute<Row>();
  const started = Date.now() - 24 * 3_600_000;
  const at = (hours: number): string =>
    new Date(started + hours * 3_600_000).toISOString();
  ok(
    await call(
      w.admin,
      `/dtv/workOrders/${order}/output`,
      send({
        rows: rows.map((row, index) => ({
          operationRowId: row.id,
          qty: 10,
          employeeName: null,
          fromTime: at(index),
          toTime: at(index + 1),
        })),
      }),
    ),
    200,
  );
}

const draft = (
  session: Session,
  order: string,
  values: Row = {},
  defects: readonly Row[] = [],
): Promise<Reply> =>
  call(
    session,
    `/documents/${INSPECTION}/records`,
    send({
      values: {
        workOrderId: order,
        inspectedOn: TODAY,
        inspector: 'Tổ KCS',
        checkedQty: 10,
        failedQty: 0,
        result: 'pass',
        ...values,
      },
      lines: { defects: defects.map((row) => ({ values: row })) },
    }),
  );
const FAILED: Row = { failedQty: 3, result: 'fail' };
const DEFECT: Row = { kind: 'spec', qty: 3, note: 'Lỗ khoan lệch 0,3 mm' };

/** An inspection written and confirmed. */
async function inspected(
  w: DtvWorld,
  order: string,
  values: Row = {},
  defects: readonly Row[] = [],
): Promise<string> {
  const id = ok(await draft(w.admin, order, values, defects), 201);
  ok(await step(w.admin, INSPECTION, id, 'submit'), 200);
  return id;
}
const waive = (session: Session, id: string, reason: string): Promise<Reply> =>
  call(session, `/dtv/inspections/${id}/waive`, send({ reason }));
const reasonOf = (reply: Reply) => [reply.status, reply.body.error?.reason];
const stockOf = async (app: Application, w: DtvWorld, { item }: Plant) =>
  (await figuresOf(app, w, { item })).stock;

test('lệnh chưa kiểm thì không chặn', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const p = await plant(w);
  ok(await paper(w, 'manufactureEntry', p.order, 10), 200);
  expect(await stockOf(app, w, p)).toBe(10);
});

test('không đạt thì nhập thành phẩm bị từ chối và kho không đổi; kiểm lại đạt thì nhập được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(w);
  // A draft decides nothing.
  ok(await draft(w.admin, p.order, FAILED, [DEFECT]), 201);
  ok(await paper(w, 'manufactureEntry', p.order, 2), 200);
  expect(await stockOf(app, w, p)).toBe(2);

  const failed = await inspected(w, p.order, FAILED, [DEFECT]);
  const { number } = await rowOf(app, 'dtvInspections', failed);
  expect(String(number)).toMatch(/^KCS-\d{4}-\d{5}$/u);
  const before = await traces(app);
  const refused = await paper(w, 'manufactureEntry', p.order, 8);
  expect(reasonOf(refused)).toEqual([400, 'ACCOUNTING_DTV_KCS_FAILED']);
  expect(
    (refused.body.error as unknown as { metadata: Row }).metadata,
  ).toMatchObject({ number });
  expect(await traces(app)).toEqual(before);
  expect(await stockOf(app, w, p)).toBe(2);

  await inspected(w, p.order);
  ok(await paper(w, 'manufactureEntry', p.order, 8), 200);
  expect(await stockOf(app, w, p)).toBe(10);
});

test('hủy phiếu không đạt thì phiếu trước đó quyết định', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(w);
  await inspected(w, p.order);
  const failed = await inspected(w, p.order, FAILED, [DEFECT]);
  expect(reasonOf(await paper(w, 'manufactureEntry', p.order, 10))).toEqual([
    400,
    'ACCOUNTING_DTV_KCS_FAILED',
  ]);
  ok(await step(w.admin, INSPECTION, failed, 'cancel'), 200);
  ok(await paper(w, 'manufactureEntry', p.order, 10), 200);
});

test('mỗi công đoạn một kết quả: công đoạn khác đạt không gỡ được công đoạn không đạt', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(w, ['Phay', 'Mài']);
  await outputOf(app, w, p.order);
  const [first, second] = p.operations;
  const facts = async () =>
    (await call(w.admin, `/dtv/inspections/orders/${p.order}`)).body
      .data as unknown as Row;
  const held = async () =>
    expect(reasonOf(await paper(w, 'manufactureEntry', p.order, 2))).toEqual([
      400,
      'ACCOUNTING_DTV_KCS_FAILED',
    ]);

  const failed = await inspected(
    w,
    p.order,
    { ...FAILED, operationId: first },
    [DEFECT],
  );
  await inspected(w, p.order, { operationId: second });
  await inspected(w, p.order);
  await held();
  expect(await facts()).toMatchObject({
    latest: { id: failed, operationId: first, result: 'fail' },
    holding: [failed],
  });

  // Two hold: letting one pass leaves the other.
  const other = await inspected(
    w,
    p.order,
    { ...FAILED, operationId: second },
    [DEFECT],
  );
  expect([...((await facts()).holding as string[])].sort()).toEqual(
    [failed, other].sort(),
  );
  ok(await waive(w.admin, other, 'Khách đồng ý nhận'), 200);
  await held();
  expect((await facts()).holding).toEqual([failed]);

  await inspected(w, p.order, { operationId: first });
  expect((await facts()).holding).toEqual([]);
  ok(await paper(w, 'manufactureEntry', p.order, 2), 200);
  expect(await stockOf(app, w, p)).toBe(2);
});

test('cùng ngày thì phiếu xác nhận sau quyết định, dù viết trước', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(w);
  const early = ok(await draft(w.admin, p.order, FAILED, [DEFECT]), 201);
  await inspected(w, p.order);
  ok(await step(w.admin, INSPECTION, early, 'submit'), 200);
  expect(reasonOf(await paper(w, 'manufactureEntry', p.order, 10))).toEqual([
    400,
    'ACCOUNTING_DTV_KCS_FAILED',
  ]);
});

test('cho qua cần quyền Quản lý ở Sản xuất và lý do; phiếu không đạt sau đó lại chặn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(w);
  const failed = await inspected(w, p.order, FAILED, [DEFECT]);
  // What the level "Làm" holds, then "Quản lý".
  const worker = await personWith(app, testApp, w, {
    workOrder: ['view', 'create', 'update', 'submit'],
    [INSPECTION]: ['view', 'create', 'update', 'submit'],
  });
  const manager = await personWith(app, testApp, w, {
    workOrder: ['view', 'cancel'],
    [INSPECTION]: ['view'],
  });
  const facts = async (session: Session) =>
    (await call(session, `/dtv/inspections/orders/${p.order}`)).body
      .data as unknown as Row;
  expect((await facts(worker)).mayWaive).toBe(false);
  expect((await facts(manager)).mayWaive).toBe(true);
  expect(reasonOf(await waive(worker, failed, 'gấp'))).toEqual([
    403,
    'ACTION_DENIED',
  ]);
  expect((await waive(manager, failed, '   ')).status).toBe(400);
  expect((await rowOf(app, 'dtvInspections', failed)).waivedAt).toBeNull();
  expect(reasonOf(await paper(w, 'manufactureEntry', p.order, 4))).toEqual([
    400,
    'ACCOUNTING_DTV_KCS_FAILED',
  ]);

  ok(await waive(manager, failed, 'Khách đồng ý nhận'), 200);
  expect(await rowOf(app, 'dtvInspections', failed)).toMatchObject({
    waiveReason: 'Khách đồng ý nhận',
  });
  expect((await facts(worker)).latest).toMatchObject({
    id: failed,
    result: 'fail',
    waived: true,
  });
  ok(await paper(w, 'manufactureEntry', p.order, 4), 200);
  expect(reasonOf(await waive(manager, failed, 'lần nữa'))).toEqual([
    400,
    'ACCOUNTING_DTV_KCS_NOT_HOLDING',
  ]);

  await inspected(w, p.order, FAILED, [DEFECT]);
  expect(reasonOf(await paper(w, 'manufactureEntry', p.order, 6))).toEqual([
    400,
    'ACCOUNTING_DTV_KCS_FAILED',
  ]);
  expect(await stockOf(app, w, p)).toBe(4);
});

test('số đạt do máy chủ tính; phiếu sai bị từ chối; người dùng không tự ghi được phần cho qua', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(w);
  const id = await inspected(
    w,
    p.order,
    { ...FAILED, passedQty: 99, waiveReason: 'tự cho', waivedByName: 'Tôi' },
    [DEFECT],
  );
  const row = await rowOf(app, 'dtvInspections', id);
  expect([
    Number(row.passedQty),
    row.itemId,
    row.waiveReason,
    row.waivedByName,
  ]).toEqual([7, p.item, null, null]);

  for (const [values, field] of [
    [{ failedQty: 11, result: 'fail' }, 'failedQty'],
    [{ checkedQty: 0 }, 'checkedQty'],
    [{ inspectedOn: '2999-01-01' }, 'inspectedOn'],
  ] as const) {
    const refused = await draft(w.admin, p.order, values, [DEFECT]);
    expect([
      refused.status,
      refused.body.error?.fieldViolations?.[0]?.field,
    ]).toEqual([400, field]);
  }
  expect(reasonOf(await draft(w.admin, p.order, { result: 'fail' }))).toEqual([
    400,
    'ACCOUNTING_DTV_KCS_NO_DEFECT',
  ]);
});

test('danh sách lỗi có phiếu và lệnh; không có quyền thì không đọc được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(w);
  const id = await inspected(w, p.order, FAILED, [
    DEFECT,
    { kind: 'overdue', qty: 2 },
  ]);
  const listed = await call(w.admin, '/dtv/inspections/defects');
  ok(listed, 200);
  expect(
    (listed.body.data as unknown as Row[])
      .filter((row) => row.inspectionId === id)
      .map((row) => [row.kind, row.qty, row.note, row.workOrderId]),
  ).toEqual([
    ['spec', 3, DEFECT.note, p.order],
    ['overdue', 2, '', p.order],
  ]);
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  expect((await call(stranger, '/dtv/inspections/defects')).status).toBe(403);
  expect([403, 404]).toContain(
    (await call(stranger, `/dtv/inspections/orders/${p.order}`)).status,
  );
  expect([403, 404]).toContain((await waive(stranger, id, 'thử')).status);
  // The order has to be one the person may open.
  const blind = await personWith(app, testApp, w, {
    [INSPECTION]: ['view', 'create'],
  });
  expect((await draft(blind, p.order)).status).not.toBe(201);
});

test('báo cáo lỗi: lỗi theo kỳ, vụ chưa xong, lệnh bị chặn, tổng làm ra; mỗi người chỉ thấy phần mình xem được', async ({
  app,
  testApp,
}) => {
  interface Report {
    readonly defects: readonly Row[];
    readonly withCustomers: boolean;
    readonly more: boolean;
    readonly made: number | null;
    readonly blocked: readonly { readonly id: string }[];
  }
  const w = await world(app, testApp);
  const p = await plant(w, ['Phay']);
  const customer = await newCustomer(w);
  const sale = await sold(app, w, customer, [
    { itemCode: p.item, qty: 1, rate: 1000 },
  ]);
  await connectionOf(app)
    .query.updateTable('workOrders')
    .set({ salesOrderId: sale.id })
    .where('id', '=', p.order)
    .execute();
  const report = async (
    session: Session,
    from = TODAY,
    to = TODAY,
  ): Promise<Report> => {
    const reply = await call(
      session,
      `/dtv/inspections/report?from=${from}&to=${to}`,
    );
    expect(reply.status).toBe(200);
    return reply.body.data as unknown as Report;
  };
  const own = ({ defects }: Report): readonly Row[] =>
    defects.filter((row) => row.workOrderId === p.order);
  const isBlocked = ({ blocked }: Report): boolean =>
    blocked.some((order) => order.id === p.order);

  const before = await report(w.admin);
  expect([own(before).length, isBlocked(before)]).toEqual([0, false]);
  const operationId = p.operations[0];
  await inspected(w, p.order, { ...FAILED, operationId }, [
    DEFECT,
    { kind: 'overdue', qty: 2 },
  ]);
  const failed = await report(w.admin);
  expect(own(failed)).toMatchObject([
    {
      kind: 'spec',
      qty: 3,
      waiting: true,
      itemId: p.item,
      operationId,
      customers: [{ id: customer }],
    },
    { kind: 'overdue', qty: 2, waiting: true },
  ]);
  expect(isBlocked(failed)).toBe(true);
  expect(failed.made).toBe(before.made);

  // A work order that is cancelled waits for nobody.
  const { status } = await rowOf(app, 'workOrders', p.order);
  const become = async (next: unknown): Promise<void> => {
    await connectionOf(app)
      .query.updateTable('workOrders')
      .set({ status: next })
      .where('id', '=', p.order)
      .execute();
  };
  await become('cancelled');
  const dropped = await report(w.admin);
  expect(own(dropped).map((row) => row.waiting)).toEqual([false, false]);
  expect(isBlocked(dropped)).toBe(false);
  await become(status);

  // Inspected again with success: the case is over, and it stays in the figures.
  await inspected(w, p.order, { operationId });
  await outputOf(app, w, p.order);
  ok(await paper(w, 'manufactureEntry', p.order, 10), 200);
  const passed = await report(w.admin);
  expect(own(passed).map((row) => row.waiting)).toEqual([false, false]);
  expect(isBlocked(passed)).toBe(false);
  expect(passed.made).toBe(Number(before.made) + 10);

  expect(await report(w.admin, '2000-01-01', '2000-01-31')).toMatchObject({
    defects: [],
    made: 0,
    more: false,
  });

  const inspector = await personWith(app, testApp, w, {
    [INSPECTION]: ['view'],
  });
  const read = await report(inspector);
  expect(own(read).map((row) => row.customers)).toEqual([[], []]);
  expect(read).toMatchObject({
    withCustomers: false,
    made: null,
    blocked: [],
  });
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  expect(
    (await call(stranger, `/dtv/inspections/report?from=${TODAY}&to=${TODAY}`))
      .status,
  ).toBe(403);
});

test('mức Xem, Làm, Quản lý của Sản xuất gồm phiếu KCS, và chỉ Quản lý được cho qua', ({
  app,
}) => {
  expect(LEVEL_TABLE.manufacturing.work).toContain(INSPECTION);
  const types = app.container.resolve(documentRegistryToken).list();
  const given = (level: Level, type: string): string[] =>
    applyLevels(
      types,
      [],
      { subsystems: { manufacturing: { level, scope: 'erp.all' } } },
      'thu',
    )
      .filter(({ resource }) => resource.id === `doc.${type}`)
      .flatMap(({ actions }) => actions.map(({ action }) => action));
  expect(given('view', INSPECTION)).toEqual(['view']);
  expect(given('work', INSPECTION)).toEqual(
    expect.arrayContaining(['view', 'create', 'submit']),
  );
  expect(given('work', 'workOrder')).not.toContain('cancel');
  expect(given('manage', 'workOrder')).toContain('cancel');
});
