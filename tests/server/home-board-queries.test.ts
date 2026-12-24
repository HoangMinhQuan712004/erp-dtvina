// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { DatabaseConnection } from '@nocobase/db';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  newItem,
} from './purchasing-cases.js';

/** An overview reads its rows together: more waiting papers must not mean more statements. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

type Knex = {
  on(event: 'query', listener: (query: { sql: string }) => void): void;
  off(event: 'query', listener: (query: { sql: string }) => void): void;
};

interface Board {
  rows: { id: string; qty: number | null; item: { name: string } | null }[];
}

/** The statements one board takes; the fewest of three, so a cache that expires once does not count. */
async function measure(
  connection: DatabaseConnection,
  read: () => ReturnType<typeof call>,
): Promise<{ count: number; board: Board }> {
  const knex = await connection.client<Knex>();
  let best: { count: number; board: Board } | undefined;
  for (let run = 0; run < 3; run += 1) {
    let count = 0;
    const listener = () => {
      count += 1;
    };
    knex.on('query', listener);
    const reply = await read();
    knex.off('query', listener);
    expect(reply.status).toBe(200);
    if (!best || count < best.count)
      best = { count, board: reply.body.data as unknown as Board };
  }
  return best!;
}

test('the rows of Mua hàng and Kho cost the same statements for one order or five', async ({
  app,
  testApp,
  connection,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const order = async (qty: number) =>
    approve(
      w,
      'purchaseOrder',
      await makeOrder(w, [{ itemCode: item, qty, rate: 1000 }]),
    );
  const boards = [
    '/purchasing/home/board?step=orders',
    '/stock/home/board?step=receive',
  ];
  await order(1);
  const one = [];
  for (const path of boards)
    one.push(await measure(connection, () => call(w.admin, path)));
  for (const qty of [2, 3, 4, 5]) await order(qty);
  for (const [at, path] of boards.entries()) {
    const five = await measure(connection, () => call(w.admin, path));
    expect(five.board.rows.map((row) => row.qty).sort()).toEqual([
      1, 2, 3, 4, 5,
    ]);
    // A cache read by the first call only may make the later board cheaper, never dearer.
    expect(five.count).toBeLessThanOrEqual(one[at]!.count);
  }
});
