// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { DEFAULT_ADMIN_CREDENTIALS } from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../../server/documents/service.js';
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
import { orderOf, worldFor } from './manufacturing-material-world.js';
import { strangerOf } from './purchasing-cases.js';

/**
 * Sản xuất đợt 4 through the real routes (the list "nối sau commit" of dot-4-phieu-cong-doan.md, points 4 and 10): the work order's
 * approval makes a draft card for each operation, the card is written and put in force with the document routes, the order follows, and
 * cancelling the order puts the drafts away. The quantity rules themselves are in `manufacturing-job-cards.test.ts`.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worldOf = worldFor('vn_tt99_2025');
const at = (hour: number, minute = 0) =>
  new Date(Date.UTC(2026, 11, 20, hour, minute)).toISOString();

const cardsOf = (app: Parameters<typeof connectionOf>[0], order: string) =>
  connectionOf(app)
    .query.selectFrom('jobCards')
    .selectAll()
    .where('workOrderId', '=', order)
    .orderBy('sequence')
    .execute<Row>();

test('approving the order makes a card for each operation; the card is filled and approved by the routes and the order follows; cancelling the order puts the drafts away', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const p = await plant(app, w, {}, true);
  // The order's approval made a draft card for each operation row, for the whole quantity.
  const cards = await cardsOf(app, p.order);
  expect(cards.map((card) => [card.status, Number(card.forQuantity)])).toEqual([
    ['draft', 20],
    ['draft', 20],
  ]);
  expect((await orderOf(app, p.order)).status).toBe('approved');

  // The first card: 18 made in 90 minutes, the other 2 are the loss (the card works it out); approving it starts the order.
  const first = String(cards[0]!.id);
  const saved = await call(
    w.admin,
    `/documents/jobCard/records/${first}`,
    send(
      {
        values: {},
        lines: {
          timeLogs: [
            {
              values: {
                employeeName: 'An',
                fromTime: at(8),
                toTime: at(9, 30),
                completedQty: 18,
              },
            },
          ],
        },
      },
      'PATCH',
    ),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  // The person who wrote the run is the card's worker ("Của tôi"), and with nothing left for another card the loss is what was not made.
  const written = (await cardsOf(app, p.order))[0]!;
  expect(String(written.lastWorkerId ?? '')).not.toBe('');
  expect(Number(written.processLossQty)).toBe(2);
  // The loss follows what the person types (ERPNext `complete_job_card`: pending = for - completed - loss): one is left for another card.
  const logsOf = (): { values: Record<string, unknown> }[] => [
    {
      values: {
        employeeName: 'An',
        fromTime: at(8),
        toTime: at(9, 30),
        completedQty: 18,
      },
    },
  ];
  const kept = await call(
    w.admin,
    `/documents/jobCard/records/${first}`,
    send({ values: { pendingQty: 1 }, lines: { timeLogs: logsOf() } }, 'PATCH'),
  );
  expect({ status: kept.status, error: kept.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(Number((await cardsOf(app, p.order))[0]!.processLossQty)).toBe(1);
  const back = await call(
    w.admin,
    `/documents/jobCard/records/${first}`,
    send({ values: { pendingQty: 0 }, lines: { timeLogs: logsOf() } }, 'PATCH'),
  );
  expect(back.status).toBe(200);
  const done = await step(w.admin, 'jobCard', first, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const order = await orderOf(app, p.order);
  expect(order.status).toBe('active');
  expect(Number(order.actualOperatingCost)).toBe(90000);

  // A card in force: the order is not cancelled under it, and cancelling the card sets the order back.
  const blocked = await step(w.admin, 'workOrder', p.order, 'cancel');
  expect(blocked.status).toBe(400);
  expect((await step(w.admin, 'jobCard', first, 'cancel')).status).toBe(200);
  expect((await orderOf(app, p.order)).status).toBe('approved');

  // With no card in force the order is cancelled and its drafts are put away.
  const gone = await step(w.admin, 'workOrder', p.order, 'cancel');
  expect({ status: gone.status, error: gone.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await cardsOf(app, p.order)).map((card) => card.status)).toEqual([
    'cancelled',
    'cancelled',
  ]);
});

test('a card: 401 without a session, 403 without the right, the hour rate only for the price group, two approvals at once make one', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const p = await plant(app, w, {}, true);
  const [card] = await cardsOf(app, p.order);
  const id = String(card!.id);
  expect((await anonymous(testApp, '/documents/jobCard/records')).status).toBe(
    401,
  );
  const stranger = await strangerOf(testApp, w);
  expect(
    (await call(stranger, `/documents/jobCard/records/${id}`)).status,
  ).toBe(404);
  expect((await step(stranger, 'jobCard', id, 'submit')).status).toBe(404);

  // A person who views and edits cards but has not the group sees no hour rate.
  const worker = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `mfg${randomUUID().slice(0, 8)}`;
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: {
          type: 'composite',
          id: registry.get('jobCard')!.compositeId,
        },
        actions: ['view', 'update'].map((action) => ({ action, policy: all })),
      },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: worker.userId },
  });
  const seen = await call(worker, `/documents/jobCard/records/${id}`);
  expect(seen.status).toBe(200);
  expect('hourRate' in seen.body.data!).toBe(false);

  await call(
    w.admin,
    `/documents/jobCard/records/${id}`,
    send(
      {
        values: {},
        lines: {
          timeLogs: [
            {
              values: {
                employeeName: 'Binh',
                fromTime: at(10),
                toTime: at(11),
                completedQty: 20,
              },
            },
          ],
        },
      },
      'PATCH',
    ),
  );
  const [a, b] = await Promise.all([
    step(w.admin, 'jobCard', id, 'submit'),
    step(w.admin, 'jobCard', id, 'submit'),
  ]);
  expect([a.status, b.status].filter((status) => status === 200)).toHaveLength(
    1,
  );
  const row = await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .select(['completedQty'])
    .where('id', '=', p.rows[0]!)
    .executeTakeFirst<Row>();
  expect(Number(row!.completedQty)).toBe(20);
});

test('a card added by hand for one operation row (the page "Thêm phiếu công đoạn"): the quantity the operation still lacks, never past the order', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const p = await plant(app, w, {}, true);
  const drafts = await cardsOf(app, p.order);
  const rowId = String(drafts[0]!.workOrderOperationId);
  // The draft the order's approval made is cut to 8, so the operation still lacks cards for 12.
  const cut = await call(
    w.admin,
    `/documents/jobCard/records/${String(drafts[0]!.id)}`,
    send({ values: { forQuantity: 8 } }, 'PATCH'),
  );
  expect(cut.status).toBe(200);
  const add = (qty: number | undefined) =>
    call(
      w.admin,
      '/documents/jobCard/records',
      send({
        sources: [{ type: 'workOrder', id: p.order }],
        values: {
          workOrderId: p.order,
          workOrderOperationId: rowId,
          ...(qty === undefined ? {} : { forQuantity: qty }),
        },
      }),
    );
  // No quantity: what the operation still lacks cards for.
  const second = await add(undefined);
  expect({ status: second.status, error: second.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const mine = (await cardsOf(app, p.order)).filter(
    (card) => String(card.workOrderOperationId) === rowId,
  );
  expect(
    mine.map((card) => Number(card.forQuantity)).sort((a, b) => a - b),
  ).toEqual([8, 12]);
  expect(mine.every((card) => card.status === 'draft')).toBe(true);
  // A third card for the same operation is past the order's quantity.
  const over = await add(1);
  expect(over.status).toBe(400);
});

test('two runs on one card: the second is open (no end, no minutes) and is written; closing it later gives its minutes (ERPNext leaves time_in_mins empty until the end)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const p = await plant(app, w, {}, true);
  const [card] = await cardsOf(app, p.order);
  const id = String(card!.id);
  const patch = (logs: Record<string, unknown>[]) =>
    call(
      w.admin,
      `/documents/jobCard/records/${id}`,
      send(
        { values: {}, lines: { timeLogs: logs.map((values) => ({ values })) } },
        'PATCH',
      ),
    );
  const first = {
    employeeName: 'An',
    fromTime: at(8),
    toTime: at(9),
    completedQty: 5,
  };
  expect((await patch([first])).status).toBe(200);
  // The second run is open: it has a start and nothing else.
  const open = await patch([first, { employeeName: 'An', fromTime: at(10) }]);
  expect({ status: open.status, error: open.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const logs = await connectionOf(app)
    .query.selectFrom('jobCardTimeLogs')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  expect(logs.map((log) => Number(log.timeInMins))).toEqual([60, 0]);
  // Closed, the open run has its minutes.
  const closed = await patch([
    first,
    {
      employeeName: 'An',
      fromTime: at(10),
      toTime: at(10, 30),
      completedQty: 3,
    },
  ]);
  expect(closed.status).toBe(200);
  const after = await connectionOf(app)
    .query.selectFrom('jobCardTimeLogs')
    .select(['timeInMins'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  expect(after.map((log) => Number(log.timeInMins))).toEqual([60, 30]);
});

test('the list condition "mine" keeps the cards I made, own, ran or was assigned, and leaves out the others', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const p = await plant(app, w, {}, true);
  const cards = await cardsOf(app, p.order);
  const mine = async (): Promise<string[]> => {
    const listed = await call(
      w.admin,
      `/documents/jobCard/records?limit=100&filter=${encodeURIComponent(
        JSON.stringify([{ field: 'mine', op: 'eq', value: '@me' }]),
      )}`,
    );
    expect(listed.status).toBe(200);
    return (listed.body.data!.items as Row[]).map((row) => String(row.id));
  };
  const people = await call(w.admin, '/users?pageSize=100');
  expect(people.status).toBe(200);
  const me = String(
    (people.body.data as Row[] | { items: Row[] }) instanceof Array
      ? (people.body.data as Row[]).find(
          (u) => u.username === DEFAULT_ADMIN_CREDENTIALS.username,
        )?.id
      : (people.body.data as { items: Row[] }).items.find(
          (u) => u.username === DEFAULT_ADMIN_CREDENTIALS.username,
        )?.id,
  );
  const [first, second] = cards.map((card) => String(card.id)) as [
    string,
    string,
  ];
  // Both cards belong to somebody else: not made, not owned, not run by me, not shared with me.
  const strangerId = randomUUID();
  await connectionOf(app)
    .query.updateTable('jobCards')
    .set({
      createdById: strangerId,
      ownerId: strangerId,
      lastWorkerId: strangerId,
      viewerUsers: '',
    })
    .where('workOrderId', '=', p.order)
    .execute();
  expect(await mine()).toEqual(expect.not.arrayContaining([first, second]));
  // One is assigned to me through Assign To (the route shares the card with me).
  const assigned = await call(
    w.admin,
    `/documents/jobCard/records/${first}/assignments`,
    send({ assignTo: [me] }),
  );
  expect(assigned.status).toBeLessThan(300);
  const after = await mine();
  expect(after).toContain(first);
  expect(after).not.toContain(second);
  // One I ran myself.
  await connectionOf(app)
    .query.updateTable('jobCards')
    .set({ lastWorkerId: me })
    .where('id', '=', second)
    .execute();
  expect(await mine()).toEqual(expect.arrayContaining([first, second]));
});

test('"Đang làm" of the work order list is what the column shows: an approved order from its first Bắt đầu, on the tab, the filter, the pages and the export; "Bắt đầu" has that run', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const idle = await plant(app, w, {}, true);
  const running = await plant(app, w, {}, true);
  const paused = await plant(app, w, {}, true);
  const press = async (
    order: string,
    values: Record<string, unknown>,
    fromTime: string,
    toTime?: string,
  ) => {
    const [card] = await cardsOf(app, order);
    const saved = await call(
      w.admin,
      `/documents/jobCard/records/${String(card!.id)}`,
      send(
        {
          values,
          lines: {
            timeLogs: [{ values: { employeeName: 'An', fromTime, toTime } }],
          },
        },
        'PATCH',
      ),
    );
    expect({ status: saved.status, error: saved.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  };
  await press(running.order, {}, at(9));
  await press(paused.order, { isPaused: true }, at(7), at(8));

  const list = async (filter: unknown, extra = '') => {
    const listed = await call(
      w.admin,
      `/documents/workOrder/records?${extra || '&limit=100'}&filter=${encodeURIComponent(
        JSON.stringify(filter),
      )}`,
    );
    expect(listed.status).toBe(200);
    return listed.body.data as unknown as { items: Row[]; total?: number };
  };
  const all = (await list([])).items;
  const ids = (rows: readonly Row[]) =>
    rows.map((row) => String(row.id)).sort();
  const shownAs = (status: string) =>
    ids(all.filter((row) => row.shownStatus === status));
  expect(shownAs('active')).toEqual(
    expect.arrayContaining([running.order, paused.order]),
  );
  expect(shownAs('active')).not.toContain(idle.order);
  expect(shownAs('approved')).toContain(idle.order);
  // The first run of each order is the day "Bắt đầu" shows; an order not started has none.
  const startedOf = (order: string) =>
    all.find((row) => row.id === order)!.startedAt;
  expect(startedOf(running.order)).toBe(at(9));
  expect(startedOf(paused.order)).toBe(at(7));
  expect(startedOf(idle.order)).toBeUndefined();

  const status = (op: string, value: unknown) => [
    { field: 'status', op, value },
  ];
  expect(ids((await list(status('eq', 'active'))).items)).toEqual(
    shownAs('active'),
  );
  expect(ids((await list(status('in', ['approved']))).items)).toEqual(
    shownAs('approved'),
  );
  expect(ids((await list(status('ne', 'active'))).items)).toEqual(
    shownAs('approved'),
  );
  expect(ids((await list(status('notIn', ['approved']))).items)).toEqual(
    shownAs('active'),
  );
  // Page by page, with the count.
  const expected = shownAs('active');
  const pages: Row[] = [];
  for (let offset = 0; offset < expected.length; offset += 1) {
    const page = await list(
      status('eq', 'active'),
      `&count=true&limit=1&offset=${offset}`,
    );
    expect(page.total).toBe(expected.length);
    pages.push(...page.items);
  }
  expect(ids(pages)).toEqual(expected);

  // The export reads the list page by page the same way, and writes the state the screen shows.
  const caller: DocumentCaller = {
    userId: String(all[0]!.createdById),
    authz: {
      authorize: () => Promise.resolve({ effect: 'permit' }),
    } as unknown as DocumentCaller['authz'],
  };
  const exported = await app.container
    .resolve(documentServiceToken)
    .list(
      caller,
      'workOrder',
      { filter: [{ field: 'status', op: 'eq', value: 'active' }] },
      { scan: true },
    );
  expect(ids(exported.items as Row[])).toEqual(shownAs('active'));
  expect(exported.items.map((row) => row.status)).toEqual(
    expected.map(() => 'active'),
  );
});
