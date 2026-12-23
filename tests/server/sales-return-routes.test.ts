// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { randomUUID } from 'node:crypto';

import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call, send } from './accounting-fx-world.js';
import { approve, buildWorld, type World } from './purchasing-cases.js';
import {
  customerOf,
  deliveredNote,
  orderOf,
  returnNoteOf,
  stocked,
} from './sales-return-cases.js';

/** Bán hàng dot 4 (dot-4-tra-hang.md 6): the routes the return screens read. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

test('source, list and view answer the signed-in, and refuse the anonymous', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 10);
  const sent = await deliveredNote(app, w, customer, item, 10, from);

  for (const url of [
    '/sales/returns',
    `/sales/returns/source?type=deliveryNote&id=${sent.note}`,
    `/sales/returns/deliveryNote/${sent.note}`,
    `/sales/returns/summary?type=deliveryNote&id=${sent.note}`,
  ])
    expect((await anonymous(testApp, url)).status).toBe(401);

  const source = await call(
    w.admin,
    `/sales/returns/source?type=deliveryNote&id=${sent.note}`,
  );
  expect(source.status).toBe(200);
  const lines = source.body.data!.lines as Array<Record<string, unknown>>;
  expect(lines.map((one) => [one.delivered, one.remaining])).toEqual([
    [10, 10],
  ]);

  const made = await returnNoteOf(w, sent, 3);
  const back = String(made.body.data!.id);
  await approve(w, 'deliveryNote', back);

  const again = await call(
    w.admin,
    `/sales/returns/source?type=deliveryNote&id=${sent.note}`,
  );
  const left = again.body.data!.lines as Array<Record<string, unknown>>;
  expect(left.map((one) => [one.returned, one.remaining])).toEqual([[3, 7]]);

  const list = await call(w.admin, `/sales/returns?of=${sent.note}`);
  expect(list.status).toBe(200);
  const rows = list.body.data!.rows as Array<Record<string, unknown>>;
  expect(rows.map((one) => one.id)).toEqual([back]);

  const view = await call(w.admin, `/sales/returns/deliveryNote/${back}`);
  expect(view.status).toBe(200);
  expect(view.body.data!.source).toBe(sent.note);

  // The banner of the source and of the return read the same story: one return of 3, its goods and no invoice.
  for (const id of [sent.note, back]) {
    const summary = await call(
      w.admin,
      `/sales/returns/summary?type=deliveryNote&id=${id}`,
    );
    expect(summary.status).toBe(200);
    const data = summary.body.data as {
      source: { id: string };
      returns: Array<{ id: string; lines: Array<{ qty: number }> }>;
      billedBy: unknown[];
    };
    expect(data.source.id).toBe(sent.note);
    expect(data.returns.map((one) => [one.id, one.lines[0]?.qty])).toEqual([
      [back, 3],
    ]);
    expect(data.billedBy).toEqual([]);
  }

  const plain = await call(w.admin, `/sales/returns/deliveryNote/${sent.note}`);
  expect(plain.status).toBe(404);
});

test('a person with no role on the sales documents is refused every return route (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 5);
  const from = await orderOf(app, w, customer, item, 2);
  const sent = await deliveredNote(app, w, customer, item, 2, from);

  const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  expect(
    (
      await w.admin.fetch(
        '/users',
        send({
          name: 'stranger',
          username,
          email: `${username}@example.test`,
          password: 'Member-test-123!',
        }),
      )
    ).status,
  ).toBe(201);
  const stranger = await signIn(testApp, {
    username,
    password: 'Member-test-123!',
  });
  for (const url of [
    '/sales/returns',
    `/sales/returns/source?type=deliveryNote&id=${sent.note}`,
    `/sales/returns/summary?type=deliveryNote&id=${sent.note}`,
    `/sales/returns/deliveryNote/${sent.note}`,
  ])
    // The list is refused outright; a route about one record never says the record exists to a person who may not read it.
    expect([
      url,
      [403, 404].includes((await call(stranger, url)).status),
    ]).toEqual([url, true]);
  expect((await call(stranger, '/sales/returns')).status).toBe(403);
});
