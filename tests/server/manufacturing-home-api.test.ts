// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call, connectionOf } from './accounting-fx-world.js';
import { plant } from './manufacturing-job-card-world.js';
import { worldFor } from './manufacturing-material-world.js';
import { strangerOf } from './purchasing-cases.js';

/** `GET /api/manufacturing/home`: what waits on a person in Sản xuất, over the records the caller may see, and no money. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const PATH = '/manufacturing/home';
const world = worldFor('vn_tt99_2025');

test('counts the orders and cards that wait, and answers nothing to who may see no paper', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const p = await plant(app, w, {}, true);
  const db = connectionOf(app);
  await db.query
    .updateTable('workOrders')
    .set({ plannedStartDate: '2020-01-01', expectedEndDate: '2020-01-05' })
    .where('id', '=', p.order)
    .execute();
  const order = await db.query
    .selectFrom('workOrders')
    .select('number')
    .where('id', '=', p.order)
    .executeTakeFirstOrThrow();

  const read = await call(w.admin, PATH);
  expect({ status: read.status, error: read.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const data = read.body.data as Record<string, Record<string, unknown>>;
  expect(data.late).toMatchObject({ count: 1, number: order.number });
  expect(Number(data.late!.days)).toBeGreaterThan(300);
  expect(data.notStarted).toEqual({ count: 1, earliest: '2020-01-01' });
  expect(data.pausedCards).toEqual({ count: 0 });
  expect(data.drafts).toEqual({ transfer: 0, entry: 0, consumption: 0 });

  // A card somebody paused is counted.
  await db.query
    .updateTable('jobCards')
    .set({ workStatus: 'onHold' })
    .where('workOrderId', '=', p.order)
    .execute();
  const paused = await call(w.admin, PATH);
  expect(paused.body.data).toMatchObject({ pausedCards: { count: 2 } });

  expect((await anonymous(testApp, PATH)).status).toBe(401);
  const stranger = await call(await strangerOf(testApp, w), PATH);
  expect([200, 403]).toContain(stranger.status);
  if (stranger.status === 200) expect(stranger.body.data).toEqual({});
});

type Knex = {
  on(event: 'query', listener: () => void): void;
  off(event: 'query', listener: () => void): void;
};

test('the overview of Sản xuất costs the same statements for one work order or three', async ({
  app,
  testApp,
  connection,
}) => {
  const w = await world(app, testApp);
  const knex = await connection.client<Knex>();
  /** The fewest of three, so a cache that expires once does not count. */
  const measure = async () => {
    let best = Number.POSITIVE_INFINITY;
    let body: unknown;
    for (let run = 0; run < 3; run += 1) {
      let count = 0;
      const listener = () => {
        count += 1;
      };
      knex.on('query', listener);
      const reply = await call(w.admin, `${PATH}/board`);
      knex.off('query', listener);
      expect(reply.status).toBe(200);
      best = Math.min(best, count);
      body = reply.body.data;
    }
    return { count: best, body: JSON.stringify(body) };
  };
  await plant(app, w, {}, true);
  const one = await measure();
  await plant(app, w, {}, true);
  await plant(app, w, {}, true);
  const three = await measure();
  expect(three.body.length).toBeGreaterThan(one.body.length);
  expect(three.count).toBeLessThanOrEqual(one.count);
});
