// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { approve, buildWorld, newItem, today } from './purchasing-cases.js';
import {
  autoReorderOn,
  made,
  makeRequest,
  orderFrom,
  reorderItem,
  reorderRun,
  viewOf,
} from './purchasing-requests-cases.js';

/**
 * Two processes at once and 5,000 items with a reorder level. SQLite has one writer, so only PostgreSQL
 * (`NOCOBASE_TEST_DB_DIALECT=postgres`) says anything here; elsewhere the test does nothing.
 */

const postgres =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const ITEMS = 5_000;

test('two processes at once, then 5,000 items at their reorder level', async ({
  app,
  testApp,
}) => {
  if (!postgres) return;
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const knex = await connectionOf(app).client<Knex>();

  // Two runs of the night at the same moment: one request, not two.
  const steel = await reorderItem(w, [{ reorderLevel: 80, reorderQty: 275 }]);
  await autoReorderOn(app);
  const runs = await Promise.all([reorderRun(app), reorderRun(app)]);
  expect(runs.flatMap((run) => run.failures)).toEqual([]);
  expect(runs.flatMap((run) => run.created)).toHaveLength(1);
  expect(
    await knex('material_request_items').where({ item_code: steel }),
  ).toHaveLength(1);

  // Two people order one request at the same moment: the second finds nothing left.
  const item = await newItem(w);
  const request = await makeRequest(w, [
    { itemCode: item, qty: 10, supplier: w.supplier },
  ]);
  await approve(w, 'materialRequest', request);
  const [line] = (await viewOf(w, request)).lines;
  const both = await Promise.all([
    orderFrom(w, request, [{ lineId: line.id }]),
    orderFrom(w, request, [{ lineId: line.id }]),
  ]);
  expect(both.map((reply) => reply.status).sort()).toEqual([200, 400]);

  // Two orders written apart, each for the whole of one request, approved at the same moment.
  const second = await makeRequest(w, [{ itemCode: item, qty: 10 }]);
  await approve(w, 'materialRequest', second);
  const [asked] = (await viewOf(w, second)).lines;
  const draftOrder = () =>
    made(
      call(
        w.admin,
        '/documents/purchaseOrder/records',
        send({
          values: {
            supplier: w.supplier,
            transactionDate: today,
            scheduleDate: today,
            setWarehouse: w.warehouse,
          },
          sources: [{ type: 'materialRequest', id: second }],
          lines: {
            items: [
              {
                values: {
                  itemCode: item,
                  qty: 10,
                  rate: 1000,
                  materialRequest: second,
                  materialRequestItem: asked.id,
                },
              },
            ],
          },
        }),
      ),
    );
  const orders = [await draftOrder(), await draftOrder()];
  const approved = await Promise.all(
    orders.map((id) =>
      call(
        w.admin,
        `/documents/purchaseOrder/records/${id}/transitions/submit`,
        send({}),
      ),
    ),
  );
  expect(approved.map((reply) => reply.status).sort()).toEqual([200, 400]);
  expect(approved.flatMap((reply) => reply.body.error?.reason ?? [])).toEqual([
    'PURCHASING_PO_OVER_REQUEST',
  ]);
  expect((await viewOf(w, second)).lines[0].orderedQty).toBe(10);

  // 5,000 items with a level: the rows of one made through the API, copied.
  // Their own warehouse: one request a warehouse a day, and the case above took today's for the first one.
  const yard = await create(w.admin, 'warehouse', { name: 'Bãi đo' });
  const [template] = (await knex('items').where({ id: steel })) as Row[];
  const [level] = (await knex('item_reorders').where({
    document_id: steel,
  })) as Row[];
  const items = Array.from({ length: ITEMS }, (_, at) => ({
    ...template,
    id: `perf-item-${at}`,
    name: `Hàng đo ${at}`,
    code: `PERF-${at}`,
  }));
  const levels = items.map((one, at) => ({
    ...level,
    id: `perf-level-${at}`,
    document_id: one.id,
    warehouse: yard,
  }));
  for (let at = 0; at < ITEMS; at += 100) {
    await knex('items').insert(items.slice(at, at + 100));
    await knex('item_reorders').insert(levels.slice(at, at + 100));
  }
  await knex.raw('analyze');

  const started = Date.now();
  const night = await reorderRun(app, true);
  const took = Date.now() - started;
  console.log(`reorder of ${ITEMS} items: ${took} ms`);
  expect(night.failures).toEqual([]);
  const lines = await knex('material_request_items')
    .where('item_code', 'like', 'perf-item-%')
    .count({ total: '*' })
    .first();
  expect(Number((lines as Row).total)).toBe(ITEMS);
  expect(took).toBeLessThan(10_000);
}, 600_000);
