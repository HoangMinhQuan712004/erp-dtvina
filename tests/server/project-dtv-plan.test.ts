// @vitest-environment node
import type { signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import type { OrderNext } from '../../server/project/dtvina/order/next.js';
import type { Board } from '../../server/project/dtvina/plan/board.js';
import type { Chain } from '../../server/project/dtvina/plan/chain.js';
import type {
  PlanMaterial,
  PlanOrder,
  WaitingLine,
} from '../../server/project/dtvina/plan/read.js';
import type {
  Road,
  StepKey,
  WorkStep,
} from '../../server/project/dtvina/plan/steps.js';
import type { PlanOperation } from '../../server/project/dtvina/plan/store.js';
import type { OnHandRow } from '../../server/project/dtvina/stock/on-hand.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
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
  issued,
  issueMaterial,
  named,
  newCustomer,
  newItem,
  newSupplier,
  ok,
  ordered,
  personWith,
  received,
  sold,
  type DtvWorld,
  type Order,
} from './project-dtv-world.js';

/** Kế hoạch sản xuất and the six steps of a work order (`server/project/dtvina/plan/`). */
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

/** A Monday far enough away that nothing else is laid out there. */
const MONDAY = '2083-03-01';
const reasonOf = (reply: Reply) => [reply.status, reply.body.error?.reason];

async function read<T>(session: Session, path: string): Promise<T> {
  const reply = await call(session, path);
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
  return reply.body.data as unknown as T;
}
interface Detail {
  readonly operations: readonly (PlanOperation & {
    readonly clashes: readonly { readonly id: string | null }[];
  })[];
  readonly people: readonly string[];
}
const detail = (session: Session, id: string): Promise<Detail> =>
  read(session, `/dtv/plan/orders/${id}`);
async function planned(
  session: Session,
  id: string,
): Promise<PlanOrder & { readonly canEdit: boolean }> {
  const found = (
    await read<(PlanOrder & { canEdit: boolean })[]>(
      session,
      '/dtv/plan/orders',
    )
  ).find((order) => order.id === id);
  expect(found).toBeDefined();
  return found as PlanOrder & { canEdit: boolean };
}
/** The hours of the plan on the clock of the company. */
const clock = (moment: string | null): string =>
  moment
    ? new Date(Date.parse(moment) + 7 * 3_600_000).toISOString().slice(0, 16)
    : '';
const hours = (operations: readonly PlanOperation[]): string[] =>
  operations.map(
    ({ startsAt, endsAt }) => `${clock(startsAt)} ${clock(endsAt)}`,
  );

/** An approved default BOM for 100 pieces: so much of each material, and these operations with their minutes at one machine each. */
async function bomOf(
  w: DtvWorld,
  item: string,
  materials: Readonly<Record<string, number>>,
  operations: readonly {
    readonly id: string;
    readonly station: string;
    readonly minutes: number;
  }[] = [],
): Promise<void> {
  const id = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: {
          itemId: item,
          quantity: 100,
          withOperations: operations.length > 0,
          isActive: true,
          isDefault: true,
        },
        lines: {
          operations: operations.map(({ id, station, minutes }, index) => ({
            values: {
              sequence: index + 1,
              operationId: id,
              workstationId: station,
              timeInMins: minutes,
            },
          })),
          items: Object.entries(materials).map(([itemId, qty]) => ({
            values: { itemId, qty, sourceWarehouseId: w.warehouse },
          })),
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'bom', id, 'submit'), 200);
}
async function workOrder(
  w: DtvWorld,
  values: Row,
  confirm = false,
): Promise<string> {
  const id = ok(
    await call(
      w.admin,
      '/documents/workOrder/records',
      send({
        values: {
          sourceWarehouseId: w.warehouse,
          fgWarehouseId: w.warehouse,
          ...values,
        },
      }),
    ),
    201,
  );
  if (confirm) ok(await step(w.admin, 'workOrder', id, 'submit'), 200);
  return id;
}
const forLine = (order: Order): Row => ({
  salesOrderId: order.id,
  salesOrderLineId: order.lines[0],
});
const station = (w: DtvWorld, word: string): Promise<string> =>
  create(w.admin, 'workstation', { name: named(word), hourRate: 60_000 });
const operation = (w: DtvWorld, word: string): Promise<string> =>
  create(w.admin, 'operation', { name: named(word) });
const lineOf = async (
  session: Session,
  lineId: string,
): Promise<WaitingLine | undefined> =>
  (await read<WaitingLine[]>(session, '/dtv/plan/lines')).find(
    (line) => line.lineId === lineId,
  );

test('còn phải làm: trừ phần đã giao, phần trong kho và phần đã có lệnh, lệnh nháp cũng tính', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  await received(w, [{ itemId: part, qty: 30, rate: 1000 }]);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: part, qty: 100, rate: 2000 },
  ]);
  await issued(w, [{ itemId: part, qty: 20, rate: 2000, from: 0 }], order);
  const draft = await workOrder(w, {
    itemId: part,
    qty: 30,
    ...forLine(order),
  });

  expect(await lineOf(w.admin, order.lines[0])).toMatchObject({
    order: { id: order.id, due: TODAY },
    ordered: 100,
    delivered: 20,
    stock: 10,
    working: 30,
    buying: 0,
    toMake: 40,
    bom: { state: 'ready', id: null },
    works: [{ type: 'workOrder', id: draft }],
  });

  // With the rest on an order too there is nothing left to say.
  await workOrder(w, { itemId: part, qty: 40, ...forLine(order) });
  expect(await lineOf(w.admin, order.lines[0])).toBeUndefined();
});

/** Material issued, finished goods taken in: so many pieces come out of the work order. */
async function produce(
  app: Application,
  w: DtvWorld,
  work: string,
  steel: string,
  qty: number,
): Promise<void> {
  ok(await issueMaterial(app, w, work, steel, qty), 200);
  const entry = ok(
    await call(
      w.admin,
      '/documents/manufactureEntry/records',
      send({
        sources: [{ type: 'workOrder', id: work }],
        values: { workOrderId: work, fgCompletedQty: qty },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'manufactureEntry', entry, 'submit'), 200);
}
const nextLine = async (
  session: Session,
  { id }: Order,
): Promise<OrderNext['lines'][number]> =>
  (await read<OrderNext>(session, `/dtv/orders/${id}/next`)).lines[0];
const makeFor = (w: DtvWorld, lineId: string, qty: number, seen: number) =>
  call(
    w.admin,
    '/manufacturing/workOrders/make',
    send({ lines: [{ lineId, qty, seen }], mode: 'each', send: false }),
  );

test('hàng làm ra từ lệnh của đơn nào để dành cho đơn đó: đơn giao trước mà chưa có lệnh mới là đơn còn phải làm', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  await received(w, [{ itemId: steel, qty: 100, rate: 1000 }]);
  const customer = await newCustomer(w);
  const orderOf = (deliveryDate: string) =>
    sold(app, w, customer, [{ itemCode: part, qty: 100, rate: 2000 }], {
      deliveryDate,
    });
  const soon = await orderOf('2083-01-04');
  const late = await orderOf('2083-02-01');
  const work = await workOrder(
    w,
    { itemId: part, qty: 100, ...forLine(late) },
    true,
  );
  await produce(app, w, work, steel, 100);

  expect(await lineOf(w.admin, late.lines[0])).toBeUndefined();
  expect(await lineOf(w.admin, soon.lines[0])).toMatchObject({
    ordered: 100,
    stock: 0,
    working: 0,
    toMake: 100,
    beyond: null,
  });
  // The page of the order says the same of both, and whose the goods that lie there are.
  expect(await nextLine(w.admin, late)).toMatchObject({
    step: 'ship',
    uncovered: 0,
    rivals: [],
  });
  expect(await nextLine(w.admin, soon)).toMatchObject({
    step: 'make',
    onHand: 100,
    ready: 0,
    take: 0,
    held: 100,
    uncovered: 100,
    beyond: null,
    rivals: [{ id: late.id, earlier: false }],
  });
  // Tồn kho keeps them for the same order, and no more than there are.
  const stock = await read<OnHandRow[]>(w.admin, '/dtv/stock/onHand');
  expect(stock.filter(({ item }) => item === part)).toMatchObject([
    {
      qty: 100,
      held: 100,
      holders: [{ type: 'salesOrder', id: late.id, qty: 100 }],
    },
  ]);
  // So "Lên lệnh" of the line the plan shows is taken.
  const made = await makeFor(w, soon.lines[0], 100, 0);
  ok(made, 200);
  expect(await lineOf(w.admin, soon.lines[0])).toBeUndefined();

  // Confirmed, the work order of the earlier one is not offered the goods of the other: delivery has not begun.
  const [{ id: early }] = made.body.data as unknown as { id: string }[];
  ok(await step(w.admin, 'workOrder', early, 'submit'), 200);
  const road = (id: string): Promise<Road> =>
    read(w.admin, `/dtv/workOrders/${id}/road`);
  expect(await road(early)).toMatchObject({ ready: [], finishedOn: null });
  expect((await road(early)).steps.at(-1)).toMatchObject({
    key: 'ship',
    state: 'waiting',
    done: 0,
    total: 100,
    why: {
      code: 'held',
      count: 100,
      paper: { type: 'salesOrder', id: late.id },
    },
  });
  expect(await road(work)).toMatchObject({
    status: 'completed',
    finishedOn: TODAY,
    ready: [{ orderId: late.id, lineId: late.lines[0], take: 100 }],
  });
  expect((await road(work)).steps.at(-1)).toMatchObject({
    state: 'doing',
    why: null,
  });
});

test('làm và giao từng phần: phần đơn này đã nhận không giữ hàng làm riêng cho đơn khác', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  await received(w, [{ itemId: steel, qty: 100, rate: 1000 }]);
  const customer = await newCustomer(w);
  const halfMade = async (deliveryDate: string): Promise<Order> => {
    const order = await sold(
      app,
      w,
      customer,
      [{ itemCode: part, qty: 10, rate: 2000 }],
      { deliveryDate },
    );
    const work = await workOrder(
      w,
      { itemId: part, qty: 5, ...forLine(order) },
      true,
    );
    await produce(app, w, work, steel, 5);
    return order;
  };
  const soon = await halfMade('2083-01-04');
  await issued(w, [{ itemId: part, qty: 5, rate: 2000, from: 0 }], soon);
  const late = await halfMade('2083-02-01');
  // The five that lie there were made for the later one; both still have five to make.
  expect(await lineOf(w.admin, soon.lines[0])).toMatchObject({
    delivered: 5,
    stock: 0,
    toMake: 5,
    beyond: null,
  });
  expect(await lineOf(w.admin, late.lines[0])).toMatchObject({
    delivered: 0,
    stock: 5,
    toMake: 5,
    beyond: null,
  });
});

test('hàng làm riêng đã xuất cho đơn khác: lõi không nhận thêm lệnh, nên nói rõ và lệnh không gắn đơn thì bù được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  await received(w, [{ itemId: steel, qty: 100, rate: 1000 }]);
  const customer = await newCustomer(w);
  const orderOf = (qty: number, deliveryDate: string) =>
    sold(app, w, customer, [{ itemCode: part, qty, rate: 2000 }], {
      deliveryDate,
    });
  const other = await orderOf(60, '2083-01-04');
  const own = await orderOf(100, '2083-02-01');
  const work = await workOrder(
    w,
    { itemId: part, qty: 100, ...forLine(own) },
    true,
  );
  await produce(app, w, work, steel, 100);
  await issued(w, [{ itemId: part, qty: 60, rate: 2000, from: 0 }], other);

  const beyond = { qty: 60, works: [{ type: 'workOrder', id: work }] };
  expect(await lineOf(w.admin, own.lines[0])).toMatchObject({
    stock: 40,
    toMake: 60,
    beyond,
  });
  expect(await nextLine(w.admin, own)).toMatchObject({
    step: 'make',
    uncovered: 60,
    beyond,
  });
  // What the note says is true: the core refuses one more for the line.
  expect((await makeFor(w, own.lines[0], 60, 100)).body.error?.reason).toBe(
    'ACCOUNTING_MFG_WO_PICK_TAKEN',
  );
  // A person who may not open the work order is not told its number.
  const seller = await personWith(app, testApp, w, { salesOrder: ['view'] });
  expect((await nextLine(seller, own)).beyond).toMatchObject({
    qty: 60,
    works: [{ id: null, number: null }],
  });
  // The way out it names: an order for no sales order makes up for them.
  await workOrder(w, { itemId: part, qty: 60 }, true);
  expect(await lineOf(w.admin, own.lines[0])).toBeUndefined();
});

test('hàng xưởng làm mà chưa có BOM vẫn hiện, nói rõ là chưa có hay còn nháp; hàng mua về bán thì không', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [bare, drafted, steel, bought] = [
    await newItem(w),
    await newItem(w),
    await newItem(w),
    await newItem(w),
  ];
  const bom = ok(
    await call(
      w.admin,
      '/documents/bom/records',
      send({
        values: { itemId: drafted, quantity: 1 },
        lines: { items: [{ values: { itemId: steel, qty: 1 } }] },
      }),
    ),
    201,
  );
  await ordered(app, w, await newSupplier(w), [
    { itemCode: bought, qty: 1, rate: 1000 },
  ]);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: bare, qty: 5, rate: 1000 },
    { itemCode: drafted, qty: 6, rate: 1000 },
    { itemCode: bought, qty: 7, rate: 1000 },
  ]);
  expect(await lineOf(w.admin, order.lines[2])).toBeUndefined();
  expect(await lineOf(w.admin, order.lines[0])).toMatchObject({
    toMake: 5,
    bom: { state: 'none', id: null },
  });
  expect(await lineOf(w.admin, order.lines[1])).toMatchObject({
    toMake: 6,
    bom: { state: 'draft', id: bom },
  });
});

test('kế hoạch nguyên liệu gộp hai lệnh dùng chung một loại, và chỉ tạo một đề xuất mua', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  await received(w, [{ itemId: steel, qty: 100, rate: 1000 }]);
  // This one starts first, so its 30 are not for the two planned together.
  const other = await workOrder(w, {
    itemId: part,
    qty: 30,
    plannedStartDate: TODAY,
  });
  const chosen = [
    await workOrder(w, { itemId: part, qty: 80, plannedStartDate: MONDAY }),
    await workOrder(w, { itemId: part, qty: 60, plannedStartDate: MONDAY }),
  ];
  const plan = async (): Promise<PlanMaterial> => {
    const rows = await read<PlanMaterial[]>(
      w.admin,
      `/dtv/plan/materials?orders=${chosen.join(',')}`,
    );
    expect(rows).toHaveLength(1);
    return rows[0];
  };
  expect(await plan()).toMatchObject({
    itemId: steel,
    need: 140,
    onHand: 100,
    held: 30,
    holders: [{ type: 'workOrder', id: other, qty: 30 }],
    coming: 0,
    missing: 70,
  });

  const ask = async () => {
    const reply = await call(
      w.admin,
      '/dtv/plan/request',
      send({ orders: chosen }),
    );
    expect([reply.status, reply.body.error]).toEqual([200, undefined]);
    return reply.body.data as unknown as { id: string; made: boolean };
  };
  const first = await ask();
  expect(first.made).toBe(true);
  expect(await ask()).toEqual({ ...first, made: false });
  const lines = await connectionOf(app)
    .query.selectFrom('materialRequestItems')
    .select(['itemCode', 'qty', 'workOrder'])
    .where('documentId', '=', first.id)
    .execute<Row>();
  expect(lines.reduce((sum, line) => sum + Number(line.qty), 0)).toBe(70);
  expect(lines.every((line) => line.itemCode === steel)).toBe(true);
  expect(lines.every((line) => chosen.includes(String(line.workOrder)))).toBe(
    true,
  );
  expect(await plan()).toMatchObject({
    coming: 70,
    missing: 0,
    papers: [{ type: 'materialRequest', id: first.id }],
  });
  // The one the stock covers has all; the other waits for what was asked for.
  const states = [];
  for (const id of chosen)
    states.push((await planned(w.admin, id)).material?.state);
  expect(states).not.toContain('missing');
});

test('tự xếp lịch: qua cuối ngày, máy bận thì lùi, giờ gõ tay được giữ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  const [mill, grinder] = [await station(w, 'Phay'), await station(w, 'Mài')];
  const operations = [
    { id: await operation(w, 'Phay'), station: mill, minutes: 600 },
    { id: await operation(w, 'Mài'), station: grinder, minutes: 60 },
  ];
  await bomOf(w, part, { [steel]: 100 }, operations);
  const values = { itemId: part, qty: 100, plannedStartDate: MONDAY };
  const first = await workOrder(w, values);
  const second = await workOrder(w, values);
  const lay = async (id: string): Promise<string[]> => {
    const reply = await call(
      w.admin,
      `/dtv/plan/orders/${id}/schedule`,
      send({}),
    );
    ok(reply, 200);
    return hours((reply.body.data as unknown as Detail).operations);
  };
  expect(await lay(first)).toEqual([
    '2083-03-01T07:30 2083-03-02T08:00',
    '2083-03-02T08:15 2083-03-02T09:15',
  ]);
  // The mill is taken until 08:00 on Tuesday, and has a quarter of an hour to change over.
  expect(await lay(second)).toEqual([
    '2083-03-02T08:15 2083-03-03T08:45',
    '2083-03-03T09:00 2083-03-03T10:00',
  ]);
  expect(await planned(w.admin, first)).toMatchObject({
    minutes: 660,
    machines: { named: 2, total: 2 },
    released: false,
    status: 'draft',
  });

  // Typed: from 13:00 on Thursday, an hour by the standard time, by a person.
  const typed = await call(
    w.admin,
    `/dtv/plan/orders/${second}/steps/1`,
    send({ startsAt: '2083-03-04T13:00:00+07:00', person: 'Tổ mài' }, 'PATCH'),
  );
  ok(typed, 200);
  const after = await lay(second);
  expect(after[1]).toBe('2083-03-04T13:00 2083-03-04T14:00');
  const own = await detail(w.admin, second);
  expect(own.operations[1]).toMatchObject({ typed: true, person: 'Tổ mài' });
  expect(own.people).toContain('Tổ mài');

  // Two works on one machine at one hour are said, not refused.
  ok(
    await call(
      w.admin,
      `/dtv/plan/orders/${second}/steps/0`,
      send({ startsAt: '2083-03-01T08:00:00+07:00' }, 'PATCH'),
    ),
    200,
  );
  expect((await detail(w.admin, second)).operations[0].clashes).toMatchObject([
    { id: first },
  ]);
  // Another machine than the routing's is the plan's alone, and the routing's is still named.
  ok(
    await call(
      w.admin,
      `/dtv/plan/orders/${first}/steps/1`,
      send({ stationId: mill }, 'PATCH'),
    ),
    200,
  );
  const [cut, moved] = (await detail(w.admin, first)).operations;
  expect(cut.routedName).toBeNull();
  expect(moved.stationId).toBe(mill);
  expect(moved.routedName).toMatch(/^Mài /u);
  ok(
    await call(
      w.admin,
      `/dtv/plan/orders/${first}/steps/1`,
      send({ stationId: null }, 'PATCH'),
    ),
    200,
  );
  expect((await detail(w.admin, first)).operations[1]).toMatchObject({
    stationId: grinder,
    routedName: null,
  });

  // Taken away, the hours are the plan's again.
  ok(
    await call(
      w.admin,
      `/dtv/plan/orders/${second}/steps/0`,
      send({ startsAt: null }, 'PATCH'),
    ),
    200,
  );
  expect((await lay(second))[0]).toBe('2083-03-02T08:15 2083-03-03T08:45');
  expect(
    (
      await call(
        w.admin,
        `/dtv/plan/orders/${second}/steps/0`,
        send(
          {
            startsAt: '2083-03-01T10:00:00+07:00',
            endsAt: '2083-03-01T09:00:00+07:00',
          },
          'PATCH',
        ),
      )
    ).body.error?.fieldViolations?.[0]?.field,
  ).toBe('endsAt');
});

test('ngày bắt đầu đã qua thì xếp từ bây giờ, không xếp vào quá khứ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 }, [
    {
      id: await operation(w, 'Phay'),
      station: await station(w, 'Phay'),
      minutes: 60,
    },
  ]);
  const work = await workOrder(w, {
    itemId: part,
    qty: 100,
    plannedStartDate: TODAY,
  });
  await connectionOf(app)
    .query.updateTable('workOrders')
    .set({ plannedStartDate: '2020-01-06' })
    .where('id', '=', work)
    .execute();
  // Kept in whole minutes.
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  ok(await call(w.admin, `/dtv/plan/orders/${work}/schedule`, send({})), 200);
  const [only] = (await detail(w.admin, work)).operations;
  expect(Date.parse(only.startsAt ?? '')).toBeGreaterThanOrEqual(now);
});

test('đổi ngày bắt đầu thì xếp lại giờ máy đã xếp, giữ giờ gõ tay; lệnh chưa xếp thì để nguyên', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 }, [
    {
      id: await operation(w, 'Phay'),
      station: await station(w, 'Phay'),
      minutes: 60,
    },
    {
      id: await operation(w, 'Mài'),
      station: await station(w, 'Mài'),
      minutes: 60,
    },
  ]);
  const values = { itemId: part, qty: 100, plannedStartDate: MONDAY };
  const [laid, bare] = [await workOrder(w, values), await workOrder(w, values)];
  const change = async (id: string, body: Row, place = ''): Promise<void> => {
    ok(
      await call(
        w.admin,
        `/dtv/plan/orders/${id}${place}`,
        send(body, 'PATCH'),
      ),
      200,
    );
  };
  ok(await call(w.admin, `/dtv/plan/orders/${laid}/schedule`, send({})), 200);
  await change(laid, { startsAt: '2083-03-12T13:00:00+07:00' }, '/steps/1');
  await change(laid, { priority: 'high', start: MONDAY });
  expect(hours((await detail(w.admin, laid)).operations)).toEqual([
    '2083-03-01T07:30 2083-03-01T08:30',
    '2083-03-12T13:00 2083-03-12T14:00',
  ]);
  for (const id of [laid, bare]) await change(id, { start: '2083-03-08' });
  expect(hours((await detail(w.admin, laid)).operations)).toEqual([
    '2083-03-08T07:30 2083-03-08T08:30',
    '2083-03-12T13:00 2083-03-12T14:00',
  ]);
  expect(hours((await detail(w.admin, bare)).operations)).toEqual([' ', ' ']);
});

test('lịch sản xuất: thanh công đoạn, lệnh xong sau hạn, trùng máy và lệnh chưa xếp giờ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  const mill = await station(w, 'Phay');
  await bomOf(w, part, { [steel]: 100 }, [
    { id: await operation(w, 'Phay'), station: mill, minutes: 600 },
  ]);
  // Another month, so the other tests leave this machine and these days alone.
  const values = { itemId: part, qty: 100, plannedStartDate: '2083-05-03' };
  const late = await workOrder(w, { ...values, expectedEndDate: '2083-05-03' });
  const clashing = await workOrder(w, values);
  const bare = await workOrder(w, values);
  ok(await call(w.admin, `/dtv/plan/orders/${late}/schedule`, send({})), 200);
  ok(
    await call(
      w.admin,
      `/dtv/plan/orders/${clashing}/steps/0`,
      send({ startsAt: '2083-05-04T07:30:00+07:00' }, 'PATCH'),
    ),
    200,
  );
  const board = await read<Board>(
    w.admin,
    '/dtv/plan/board?from=2083-05-03&to=2083-05-09',
  );
  const own = board.works.filter(({ stationId }) => stationId === mill);
  expect(own.map(({ orderId }) => orderId).sort()).toEqual(
    [late, clashing].sort(),
  );
  // 600 minutes from Monday end on Tuesday, the day after it is due, while the other begins.
  expect(own.find(({ orderId }) => orderId === late)).toMatchObject({
    late: true,
    clash: true,
    status: 'pending',
  });
  expect(own.find(({ orderId }) => orderId === clashing)).toMatchObject({
    late: false,
    clash: true,
  });
  expect(board.unplanned.map(({ id }) => id)).toContain(bare);
  expect(board.stations.map(({ id }) => id)).toContain(mill);
  // The week after holds neither.
  expect(
    (
      await read<Board>(
        w.admin,
        '/dtv/plan/board?from=2083-05-10&to=2083-05-16',
      )
    ).works.filter(({ stationId }) => stationId === mill),
  ).toEqual([]);
  expect(
    (await call(w.admin, '/dtv/plan/board?from=2083-05-10&to=2083-07-16'))
      .status,
  ).toBe(400);
});

test('ưu tiên, người phụ trách và ngày: ngày ghi vào chính lệnh, lệnh gấp đứng trước', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  const plain = await workOrder(w, {
    itemId: part,
    qty: 1,
    expectedEndDate: MONDAY,
  });
  const urgent = await workOrder(w, { itemId: part, qty: 1 });
  ok(
    await call(
      w.admin,
      `/dtv/plan/orders/${urgent}`,
      send(
        {
          priority: 'urgent',
          assignee: 'Anh Tuấn',
          note: 'Khách giục',
          start: '2083-03-02',
          end: '2083-03-05',
        },
        'PATCH',
      ),
    ),
    200,
  );
  expect(await planned(w.admin, urgent)).toMatchObject({
    priority: 'urgent',
    assignee: 'Anh Tuấn',
    note: 'Khách giục',
    start: '2083-03-02',
    end: '2083-03-05',
    late: null,
  });
  const record = await call(w.admin, `/documents/workOrder/records/${urgent}`);
  expect(record.body.data).toMatchObject({
    plannedStartDate: '2083-03-02',
    expectedEndDate: '2083-03-05',
  });
  const order = (await read<PlanOrder[]>(w.admin, '/dtv/plan/orders')).map(
    ({ id }) => id,
  );
  expect(order.indexOf(urgent)).toBeLessThan(order.indexOf(plain));
});

test('sáu bước của lệnh ở từng chặng, từ nháp tới giao khách', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel, tool] = [
    await newItem(w),
    await newItem(w),
    await newItem(w),
  ];
  const mill = await station(w, 'Phay');
  const [cut, polish] = [await operation(w, 'Phay'), await operation(w, 'Mài')];
  await bomOf(w, part, { [steel]: 100, [tool]: 100 }, [
    { id: cut, station: mill, minutes: 30 },
    { id: polish, station: mill, minutes: 30 },
  ]);
  await received(w, [{ itemId: steel, qty: 100, rate: 1000 }]);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: part, qty: 100, rate: 2000 },
  ]);
  const work = await workOrder(w, {
    itemId: part,
    qty: 100,
    ...forLine(order),
  });
  const road = (): Promise<Road> =>
    read(w.admin, `/dtv/workOrders/${work}/road`);
  const states = async (): Promise<string[]> =>
    (await road()).steps.map(({ state }) => state);
  const at = async (key: StepKey): Promise<WorkStep> =>
    (await road()).steps.find((one) => one.key === key) as WorkStep;

  expect(await states()).toEqual([
    'doing',
    'waiting',
    'waiting',
    'waiting',
    'waiting',
    'waiting',
  ]);
  expect((await road()).orders).toMatchObject([{ id: order.id, due: TODAY }]);

  // Released with a material nobody has: it is said, not refused.
  const released = await call(
    w.admin,
    `/dtv/plan/orders/${work}/release`,
    send({}),
  );
  ok(released, 200);
  expect(await states()).toEqual([
    'done',
    'blocked',
    'waiting',
    'waiting',
    'waiting',
    'waiting',
  ]);
  expect(await at('materials')).toMatchObject({
    done: 0,
    total: 2,
    why: { code: 'missing', count: 1 },
  });

  await received(w, [{ itemId: tool, qty: 100, rate: 1000 }]);
  expect(await at('materials')).toMatchObject({ state: 'doing', why: null });
  ok(await issueMaterial(app, w, work, steel, 100), 200);
  expect(await at('materials')).toMatchObject({ done: 1, total: 2 });
  ok(await issueMaterial(app, w, work, tool, 100), 200);
  expect(await at('materials')).toMatchObject({ state: 'done', done: 2 });
  expect((await at('materials')).papers).toHaveLength(2);
  expect(await at('make')).toMatchObject({ state: 'doing', done: 0 });

  const rows = await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .select(['id'])
    .where('documentId', '=', work)
    .orderBy('sort')
    .execute<Row>();
  const started = Date.now() - 48 * 3_600_000;
  let hour = 0;
  const write = async (index: number, qty: number): Promise<void> => {
    const moment = (more: number): string =>
      new Date(started + (hour + more) * 3_600_000).toISOString();
    ok(
      await call(
        w.admin,
        `/dtv/workOrders/${work}/output`,
        send({
          rows: [
            {
              operationRowId: rows[index].id,
              qty,
              employeeName: null,
              fromTime: moment(0),
              toTime: moment(1),
            },
          ],
        }),
      ),
      200,
    );
    hour += 1;
  };
  await write(0, 40);
  expect(await at('make')).toMatchObject({
    state: 'doing',
    done: 40,
    total: 100,
  });
  expect(await at('check')).toMatchObject({
    state: 'doing',
    why: { code: 'unchecked' },
  });
  expect((await at('receive')).state).toBe('waiting');
  await write(0, 60);
  await write(1, 100);
  expect((await at('make')).state).toBe('done');
  expect((await at('receive')).state).toBe('doing');

  const inspect = async (values: Row): Promise<string> => {
    const id = ok(
      await call(
        w.admin,
        '/documents/dtvInspection/records',
        send({
          values: {
            workOrderId: work,
            inspectedOn: TODAY,
            inspector: 'Tổ KCS',
            checkedQty: 100,
            ...values,
          },
          lines: {
            defects: values.failedQty
              ? [{ values: { kind: 'spec', qty: values.failedQty } }]
              : [],
          },
        }),
      ),
      201,
    );
    ok(await step(w.admin, 'dtvInspection', id, 'submit'), 200);
    return id;
  };
  // One operation looked at is not the order looked at, and the figures of two inspections are never added up.
  await inspect({ operationId: cut, failedQty: 0, result: 'pass' });
  expect(await at('check')).toMatchObject({
    state: 'doing',
    done: 1,
    total: 2,
    inspected: {
      operation: expect.stringMatching(/^Phay/u) as string,
      passed: 100,
      checked: 100,
    },
  });
  await inspect({ operationId: polish, failedQty: 0, result: 'pass' });
  expect(await at('check')).toMatchObject({
    state: 'done',
    done: 2,
    total: 2,
    inspected: {
      operation: expect.stringMatching(/^Mài/u) as string,
      passed: 100,
      checked: 100,
    },
  });
  const failed = await inspect({ failedQty: 10, result: 'fail' });
  expect(await at('check')).toMatchObject({
    state: 'blocked',
    done: 2,
    total: 2,
    inspected: { operation: null, passed: 90, checked: 100 },
    why: { code: 'failed', paper: { id: failed } },
  });
  expect(await at('receive')).toMatchObject({
    state: 'blocked',
    why: { code: 'failed', paper: { id: failed } },
  });
  await inspect({ failedQty: 0, result: 'pass' });
  expect((await at('check')).state).toBe('done');

  const entry = ok(
    await call(
      w.admin,
      '/documents/manufactureEntry/records',
      send({
        sources: [{ type: 'workOrder', id: work }],
        values: { workOrderId: work, fgCompletedQty: 60 },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'manufactureEntry', entry, 'submit'), 200);
  expect(await at('receive')).toMatchObject({
    state: 'doing',
    done: 60,
    total: 100,
    papers: [{ id: entry }],
  });
  expect(await at('ship')).toMatchObject({
    state: 'doing',
    done: 0,
    total: 100,
  });
  // What came in can leave, by the line of the order.
  expect((await road()).ready).toEqual([
    { orderId: order.id, lineId: order.lines[0], take: 60 },
  ]);
  const slip = await issued(
    w,
    [{ itemId: part, qty: 60, rate: 2000, from: 0 }],
    order,
  );
  expect(await at('ship')).toMatchObject({
    state: 'doing',
    done: 60,
    papers: [{ type: 'dtvGoodsIssue', id: slip }],
  });
});

test('một lệnh làm hai món khác đơn vị: bước Giao khách đếm dòng của đơn, không cộng cái với bộ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sets = await create(w.admin, 'uom', { name: named('Bộ') });
  const [part, kit, steel] = [
    await newItem(w),
    await newItem({ ...w, uom: sets }),
    await newItem(w),
  ];
  await bomOf(w, part, { [steel]: 100 });
  await bomOf(w, kit, { [steel]: 100 });
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: part, qty: 2, rate: 2000 },
    { itemCode: kit, qty: 3, rate: 2000 },
  ]);
  const made = await call(
    w.admin,
    '/manufacturing/workOrders/make',
    send({
      lines: [
        { lineId: order.lines[0], qty: 2, seen: 0 },
        { lineId: order.lines[1], qty: 3, seen: 0 },
      ],
      mode: 'together',
      send: true,
    }),
  );
  expect([made.status, made.body.error]).toEqual([200, undefined]);
  const [{ id: work }] = made.body.data as unknown as { id: string }[];
  const ship = async (): Promise<WorkStep | undefined> =>
    (await read<Road>(w.admin, `/dtv/workOrders/${work}/road`)).steps.at(-1);
  expect(await ship()).toMatchObject({ byLine: true, done: 0, total: 2 });
  await received(w, [{ itemId: part, qty: 2, rate: 1000 }]);
  await issued(w, [{ itemId: part, qty: 2, rate: 2000, from: 0 }], order);
  expect(await ship()).toMatchObject({
    state: 'doing',
    byLine: true,
    done: 1,
    total: 2,
  });
});

test('gia công bị chặn khi công đoạn đầu đã xong mà chưa xuất nguyên liệu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  const mill = await station(w, 'Phay');
  await bomOf(w, part, { [steel]: 100 }, [
    { id: await operation(w, 'Lập trình'), station: mill, minutes: 30 },
    { id: await operation(w, 'Phay'), station: mill, minutes: 30 },
  ]);
  await received(w, [{ itemId: steel, qty: 100, rate: 1000 }]);
  const work = await workOrder(w, { itemId: part, qty: 100 }, true);
  const first = await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .select(['id'])
    .where('documentId', '=', work)
    .orderBy('sort')
    .executeTakeFirst<Row>();
  const now = Date.now();
  ok(
    await call(
      w.admin,
      `/dtv/workOrders/${work}/output`,
      send({
        rows: [
          {
            operationRowId: first?.id,
            qty: 100,
            employeeName: null,
            fromTime: new Date(now - 7_200_000).toISOString(),
            toTime: new Date(now - 3_600_000).toISOString(),
          },
        ],
      }),
    ),
    200,
  );
  const { steps } = await read<Road>(w.admin, `/dtv/workOrders/${work}/road`);
  expect(steps.find(({ key }) => key === 'make')).toMatchObject({
    state: 'blocked',
    why: { code: 'noMaterial' },
  });
  // Made for no order: nothing is delivered.
  expect(steps.at(-1)).toMatchObject({
    key: 'ship',
    state: 'waiting',
    why: { code: 'forStock' },
  });
});

test('phiếu nói thuộc lệnh, đơn, khách nào và lệnh đang ở bước nào; đơn hàng nói lệnh nào đang làm cho nó', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  await received(w, [{ itemId: steel, qty: 60, rate: 1000 }]);
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: part, qty: 100, rate: 2000 },
  ]);
  const work = await workOrder(
    w,
    { itemId: part, qty: 100, ...forLine(order) },
    true,
  );
  const chain = (session: Session, type: string, id: string): Promise<Chain> =>
    read(session, `/dtv/plan/papers/${type}/${id}`);

  const asked = await call(
    w.admin,
    '/dtv/plan/request',
    send({ orders: [work] }),
  );
  const request = ok(asked, 200);
  expect(await chain(w.admin, 'materialRequest', request)).toMatchObject({
    works: [
      {
        id: work,
        step: { key: 'materials', state: 'blocked' },
        why: 'waits',
        orders: [{ id: order.id }],
      },
    ],
    orders: [{ id: order.id, due: TODAY }],
  });

  ok(await issueMaterial(app, w, work, steel, 60), 200);
  const transfer = await connectionOf(app)
    .query.selectFrom('manufactureTransfers')
    .select(['id'])
    .where('workOrderId', '=', work)
    .executeTakeFirst<Row>();
  expect(
    (await chain(w.admin, 'manufactureTransfer', String(transfer?.id))).works,
  ).toMatchObject([{ id: work }]);

  const next = await read<{
    lines: { works: { id: string | null; step: Row | null }[] }[];
  }>(w.admin, `/dtv/orders/${order.id}/next`);
  expect(next.lines[0].works).toMatchObject([
    { id: work, step: { key: 'materials' }, plannedEnd: null },
  ]);

  // Goods of the order that left by another way still name the work order of the line.
  await received(w, [{ itemId: part, qty: 5, rate: 1000 }]);
  const slip = await issued(
    w,
    [{ itemId: part, qty: 5, rate: 2000, from: 0 }],
    order,
  );
  expect(await chain(w.admin, 'dtvGoodsIssue', slip)).toMatchObject({
    works: [{ id: work }],
    orders: [{ id: order.id }],
  });
  const keeper = await personWith(app, testApp, w, {
    dtvGoodsIssue: ['view'],
  });
  expect(await chain(keeper, 'dtvGoodsIssue', slip)).toMatchObject({
    works: [{ id: null, number: null }],
    orders: [{ id: null, number: null, customerName: null }],
  });
  expect([403, 404]).toContain(
    (await call(keeper, `/dtv/plan/papers/materialRequest/${request}`)).status,
  );
});

test('quyền: xem lệnh thì xem kế hoạch, không sửa hay phát hành được; không xem đơn thì không thấy số đơn và khách', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const [part, steel] = [await newItem(w), await newItem(w)];
  await bomOf(w, part, { [steel]: 100 });
  const order = await sold(app, w, await newCustomer(w), [
    { itemCode: part, qty: 10, rate: 2000 },
  ]);
  const work = await workOrder(w, { itemId: part, qty: 4, ...forLine(order) });

  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  for (const path of [
    '/dtv/plan/lines',
    '/dtv/plan/orders',
    `/dtv/plan/materials?orders=${work}`,
    '/dtv/plan/board?from=2083-05-03&to=2083-05-09',
  ])
    expect((await call(stranger, path)).status).toBe(403);
  for (const path of [
    `/dtv/plan/orders/${work}`,
    `/dtv/workOrders/${work}/road`,
  ])
    expect([403, 404]).toContain((await call(stranger, path)).status);

  const seller = await personWith(app, testApp, w, {
    workOrder: ['view'],
    salesOrder: ['view'],
  });
  expect((await lineOf(seller, order.lines[0]))?.order).toMatchObject({
    id: order.id,
  });
  expect(await planned(seller, work)).toMatchObject({ canEdit: false });
  for (const reply of [
    await call(
      seller,
      `/dtv/plan/orders/${work}`,
      send({ priority: 'urgent' }, 'PATCH'),
    ),
    await call(seller, `/dtv/plan/orders/${work}/schedule`, send({})),
    await call(seller, `/dtv/plan/orders/${work}/release`, send({})),
    await call(seller, '/dtv/plan/request', send({ orders: [work] })),
  ])
    expect(reasonOf(reply)).toEqual([403, 'ACTION_DENIED']);
  expect(await planned(w.admin, work)).toMatchObject({
    priority: 'normal',
    status: 'draft',
  });

  const maker = await personWith(app, testApp, w, {
    workOrder: ['view', 'create', 'update', 'submit'],
  });
  expect((await lineOf(maker, order.lines[0]))?.order).toMatchObject({
    id: null,
    number: null,
    customerName: null,
  });
  expect(
    (await read<Road>(maker, `/dtv/workOrders/${work}/road`)).orders,
  ).toMatchObject([{ id: null, number: null, customerName: null }]);
  ok(await call(maker, `/dtv/plan/orders/${work}/release`, send({})), 200);
  // Nothing of money is answered to anybody.
  expect(
    JSON.stringify([
      await read(w.admin, '/dtv/plan/lines'),
      await read(w.admin, '/dtv/plan/orders'),
      await read(w.admin, `/dtv/plan/orders/${work}`),
    ]),
  ).not.toMatch(/rate|amount|price|cost/iu);
});
