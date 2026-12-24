// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { stockLedgerServiceToken } from '../../server/stock/ledger.js';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { applyLevels } from '../../server/permissions/levels.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import { plant } from './manufacturing-job-card-world.js';
import {
  ID,
  orderOf,
  settings,
  today,
  worldFor,
} from './manufacturing-material-world.js';
import { strangerOf } from './purchasing-cases.js';

/**
 * A job ended with less than the card asks for, written as the screens write it (`cardAfter`): "later" confirms what was made at
 * once with the rest "pending", so the next operation may work on it, and the rest goes on a card of its own (`/rest`); "no more"
 * writes it as loss.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worldOf = worldFor('vn_tt99_2025');
const at = (hour: number) =>
  new Date(Date.UTC(2026, 11, 20, hour)).toISOString();
const run = (employeeName: string, hour: number, completedQty: number) => ({
  values: {
    employeeName,
    fromTime: at(hour),
    toTime: at(hour + 1),
    completedQty,
  },
});

type App = Parameters<typeof connectionOf>[0];
const cardsOf = (app: App, order: string) =>
  connectionOf(app)
    .query.selectFrom('jobCards')
    .selectAll()
    .where('workOrderId', '=', order)
    .orderBy('sequence')
    .execute<Row>();
const rowOf = async (app: App, id: string) =>
  (await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .select(['completedQty', 'processLossQty', 'status'])
    .where('id', '=', id)
    .executeTakeFirst<Row>())!;

async function start(app: App, testApp: Parameters<typeof worldOf>[1]) {
  const w = await worldOf(app as never, testApp);
  const p = await plant(app as never, w, {}, true);
  const card = String((await cardsOf(app, p.order))[0]!.id);
  const write = async (values: Row, timeLogs: object[], id = card) => {
    const saved = await call(
      w.admin,
      `/documents/jobCard/records/${id}`,
      send({ values, lines: { timeLogs } }, 'PATCH'),
    );
    expect({ status: saved.status, error: saved.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    return (await cardsOf(app, p.order)).find((one) => one.id === id)!;
  };
  const confirm = async (id = card) => {
    const done = await step(w.admin, 'jobCard', id, 'submit');
    expect({ status: done.status, error: done.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  };
  return { w, p, card, write, confirm };
}

const rest = (
  session: Parameters<typeof call>[0],
  order: string,
  row: string,
  giveUp = false,
) =>
  call(
    session,
    `/manufacturing/workOrders/${order}/operations/${row}/rest`,
    send({ giveUp }),
  );
const cardIdOf = (reply: Awaited<ReturnType<typeof call>>) => {
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return (reply.body.data as unknown as { cardId: string | null }).cardId;
};
const figures = async (app: App, row: string) => {
  const found = await rowOf(app, row);
  return [
    Number(found.completedQty),
    Number(found.processLossQty),
    found.status,
  ];
};

/** A person whose role is the level "Làm" of Sản xuất, and nothing else. */
async function workerOf(
  app: App,
  testApp: Parameters<typeof worldOf>[1],
  w: Awaited<ReturnType<typeof worldOf>>,
) {
  const worker = await strangerOf(testApp, w);
  const authz = app.container.resolve(authorizationToken);
  const key = `mfg${randomUUID().slice(0, 8)}`;
  const grants = applyLevels(
    app.container.resolve(documentRegistryToken).list(),
    [],
    {
      prices: { sell: false, buy: false },
      subsystems: { manufacturing: { level: 'work', scope: 'erp.all' } },
    },
    key,
  );
  await authz.permissionSets.create({ key, grants } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: worker.userId },
  });
  return worker;
}

/** 20 of the two operations in a row: 15 of the first confirmed with the rest handed on, as "Làm tiếp sau" writes it. */
async function later(
  app: App,
  testApp: Parameters<typeof worldOf>[1],
  who: string,
) {
  const world = await start(app, testApp);
  await world.write({ isPaused: false, pendingQty: 5 }, [run(who, 6, 15)]);
  await world.confirm();
  const second = String((await cardsOf(app, world.p.order))[1]!.id);
  return { ...world, second };
}

test('branch A: 15 handed on at once, the next operation makes 15, the other 5 go on one card however often asked, 20 arrive', async ({
  app,
  testApp,
}) => {
  const { w, p, second, write, confirm } = await later(
    app as never,
    testApp,
    'An 1',
  );
  const [one, two] = p.rows as [string, string];
  expect(await figures(app as never, one)).toEqual([15, 0, 'inProgress']);
  // The next operation may work on what was handed over, at once, and no more than that.
  const over = await call(
    w.admin,
    `/documents/jobCard/records/${second}`,
    send({ values: {}, lines: { timeLogs: [run('Binh 1', 9, 16)] } }, 'PATCH'),
  );
  expect(over.status).toBe(400);
  await write(
    { isPaused: false, pendingQty: 5 },
    [run('Binh 1', 9, 15)],
    second,
  );
  await confirm(second);
  expect(await figures(app as never, two)).toEqual([15, 0, 'inProgress']);
  // Nothing more can be given up here while the operation before still owes 5.
  expect((await rest(w.admin, p.order, two, true)).status).toBe(400);
  expect((await cardsOf(app as never, p.order)).length).toBe(2);

  // "Làm tiếp 5": two presses at once and one after them, by a worker of level "Làm": one card for the 5.
  const worker = await workerOf(app as never, testApp, w);
  // The overview of Sản xuất offers the 5 under the confirmed card.
  const board = await call(worker, '/manufacturing/home/board?step=jobCards');
  const rows = (board.body.data as unknown as { rows: Row[] }).rows;
  expect(rows.map((row) => (row.action as Row | undefined)?.key)).toContain(
    'carryOn',
  );
  const [a, b] = await Promise.all([
    rest(worker, p.order, one),
    rest(worker, p.order, one),
  ]);
  const card = cardIdOf(a)!;
  expect(cardIdOf(b)).toBe(card);
  expect(cardIdOf(await rest(worker, p.order, one))).toBe(card);
  const mine = (await cardsOf(app as never, p.order)).filter(
    (item) => String(item.workOrderOperationId) === one,
  );
  expect(mine.map((item) => Number(item.forQuantity)).sort()).toEqual(
    [20, 5].sort(),
  );
  const saved = await call(
    worker,
    `/documents/jobCard/records/${card}`,
    send({ values: {}, lines: { timeLogs: [run('Cuc 1', 14, 5)] } }, 'PATCH'),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await step(worker, 'jobCard', card, 'submit')).status).toBe(200);
  expect(await figures(app as never, one)).toEqual([20, 0, 'completed']);

  const last = cardIdOf(await rest(worker, p.order, two))!;
  await write({ isPaused: false }, [run('Binh 1', 16, 5)], last);
  await confirm(last);
  expect(await figures(app as never, two)).toEqual([20, 0, 'completed']);
  expect(cardIdOf(await rest(worker, p.order, two))).toBeNull();
});

test('branch C: chosen "later", then nobody makes it: one press writes the loss, the next operation ends at 15', async ({
  app,
  testApp,
}) => {
  const { w, p, second, write, confirm } = await later(
    app as never,
    testApp,
    'An 2',
  );
  const [one, two] = p.rows as [string, string];
  const url = `/manufacturing/workOrders/${p.order}/operations/${one}/rest`;
  expect((await anonymous(testApp, url)).status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await rest(stranger, p.order, one, true)).status).toBe(403);

  // The press on a worker's phone, twice at once: one card, one loss of 5.
  const worker = await workerOf(app as never, testApp, w);
  const replies = await Promise.all([
    rest(worker, p.order, one, true),
    rest(worker, p.order, one, true),
  ]);
  expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
  expect((await cardsOf(app as never, p.order)).length).toBe(3);
  expect(await figures(app as never, one)).toEqual([15, 5, 'completed']);

  await write({ isPaused: false }, [run('Binh 2', 9, 15)], second);
  await confirm(second);
  expect(await figures(app as never, two)).toEqual([15, 0, 'completed']);
});

test('spoiled goods are the only loss: 15 good and 5 bad at once; 10 good and 2 bad, then the other 8', async ({
  app,
  testApp,
}) => {
  const { p, card, write, confirm } = await start(app as never, testApp);
  const whole = await write(
    { isPaused: false, pendingQty: 0, processLossQty: 5 },
    [run('An 9', 6, 15)],
  );
  expect(Number(whole.processLossQty)).toBe(5);
  const part = await write(
    { isPaused: true, pendingQty: 8, processLossQty: 2 },
    [run('An 9', 6, 10)],
  );
  expect(Number(part.processLossQty)).toBe(2);
  const rest = await write({ isPaused: false, pendingQty: 0 }, [
    run('An 9', 6, 10),
    run('Binh 9', 14, 8),
  ]);
  expect([Number(rest.totalCompletedQty), Number(rest.processLossQty)]).toEqual(
    [18, 2],
  );
  await confirm(card);
  expect((await rowOf(app as never, p.rows[0]!)).status).toBe('completed');
});

test('"No more" on the first operation: it is done with the loss, the next takes 15 at most, 15 arrive and the order is finished', async ({
  app,
  testApp,
}) => {
  const { w, p, write, confirm } = await start(app as never, testApp);
  const first = await write(
    { isPaused: false, pendingQty: 0, processLossQty: 5 },
    [run('An 4', 6, 15)],
  );
  expect(Number(first.processLossQty)).toBe(5);
  await confirm();
  expect((await rowOf(app as never, p.rows[0]!)).status).toBe('completed');
  const second = String((await cardsOf(app as never, p.order))[1]!.id);
  const over = await call(
    w.admin,
    `/documents/jobCard/records/${second}`,
    send({ values: {}, lines: { timeLogs: [run('Binh 4', 9, 16)] } }, 'PATCH'),
  );
  expect(over.status).toBe(400);
  // The card is still for 20: the 5 that never came are taken off it when it is confirmed.
  await write(
    { isPaused: false, pendingQty: 0 },
    [run('Binh 4', 9, 15)],
    second,
  );
  await confirm(second);
  const row = await rowOf(app as never, p.rows[1]!);
  expect([
    Number(row.completedQty),
    Number(row.processLossQty),
    row.status,
  ]).toEqual([15, 0, 'completed']);

  // The finished goods: 20 handled, 5 of them lost, 15 arrive, as the paper suggests.
  await settings(w, { backflushRawMaterialsBasedOn: 'bom' });
  const suggested = await call(
    w.admin,
    `/manufacturing/workOrders/${p.order}/paperDefaults?kind=entry`,
  );
  const { values, rows } = suggested.body.data as unknown as {
    values: Row;
    rows: Row[];
  };
  expect([
    Number(values.fgCompletedQty),
    Number(values.processLossQty),
  ]).toEqual([20, 5]);
  const stock = app.container.resolve(stockLedgerServiceToken);
  await connectionOf(app as never).transaction((tx) =>
    stock.post(tx, {
      voucherType: 'stockTest',
      voucherId: ID(),
      postingDate: today,
      postingTime: '00:00:01',
      entries: rows.map((one) => ({
        itemCode: String(one.itemId),
        warehouse: String(values.fromWarehouseId),
        actualQty: 100,
        incomingRate: 1000,
      })),
    }),
  );
  const entry = await call(
    w.admin,
    '/documents/manufactureEntry/records',
    send({
      sources: [{ type: 'workOrder', id: p.order }],
      values,
      lines: { items: rows.map((one) => ({ values: one })) },
    }),
  );
  expect({ status: entry.status, error: entry.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const approved = await step(
    w.admin,
    'manufactureEntry',
    String(entry.body.data!.id),
    'submit',
  );
  expect({ status: approved.status, error: approved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const order = await orderOf(app as never, p.order);
  expect([
    order.status,
    Number(order.producedQty),
    Number(order.processLossQty),
  ]).toEqual(['completed', 15, 5]);
});
