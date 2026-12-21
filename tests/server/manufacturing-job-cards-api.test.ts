// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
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
  expect(mine.map((card) => Number(card.forQuantity)).sort((a, b) => a - b)).toEqual([8, 12]);
  expect(mine.every((card) => card.status === 'draft')).toBe(true);
  // A third card for the same operation is past the order's quantity.
  const over = await add(1);
  expect(over.status).toBe(400);
});
