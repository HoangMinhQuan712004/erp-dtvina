// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call } from './accounting-fx-world.js';
import { approve, buildWorld, strangerOf } from './purchasing-cases.js';
import {
  customerOf,
  deliveredNote,
  orderOf,
  returnNoteOf,
  stocked,
} from './sales-return-cases.js';

/** The first screen of "Khách trả hàng": the sales that can still give goods back (chủ dự án 2026-12-22). */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Page {
  total: number;
  rows: Array<{ id: string; type: string; items: string[] }>;
}

test('lists what can still be returned, searches by item and pages', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const first = await deliveredNote(
    app,
    w,
    customer,
    item,
    4,
    await orderOf(app, w, customer, item, 4),
  );
  const second = await deliveredNote(
    app,
    w,
    customer,
    item,
    2,
    await orderOf(app, w, customer, item, 2),
  );

  expect((await anonymous(testApp, '/sales/returns/sources')).status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/sales/returns/sources')).status).toBe(403);

  const read = async (query: string): Promise<Page> => {
    const reply = await call(w.admin, `/sales/returns/sources?${query}`);
    expect(reply.status).toBe(200);
    return reply.body.data as unknown as Page;
  };
  const all = await read(`customer=${customer}`);
  expect(all.total).toBe(2);
  expect(all.rows.map((row) => row.id).sort()).toEqual(
    [first.note, second.note].sort(),
  );
  const name = all.rows[0]!.items[0]!;
  expect((await read(`search=${encodeURIComponent(name)}`)).total).toBe(2);
  expect((await read('search=khong-co-gi')).total).toBe(0);
  const one = await read(`customer=${customer}&pageSize=1&page=2`);
  expect([one.total, one.rows.length]).toEqual([2, 1]);

  // All of a note returned: it has nothing left to give back.
  const made = await returnNoteOf(w, second, 2);
  await approve(w, 'deliveryNote', String(made.body.data!.id));
  expect(
    (await read(`customer=${customer}`)).rows.map((row) => row.id),
  ).toEqual([first.note]);
});
