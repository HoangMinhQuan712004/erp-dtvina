// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, rowOf, send } from './accounting-fx-world.js';
import { approve, buildWorld, today } from './purchasing-cases.js';
import {
  customerOf,
  deliveredNote,
  orderOf,
  returnNoteOf,
  stocked,
} from './sales-return-cases.js';

/** The three faults of the returns found on 2026-12-22: the day, the money and scope of the list, the money left to reduce. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);

test('a chosen day stands, the list keeps money and scope, a reduction reads what is left', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 10);
  const sent = await deliveredNote(app, w, customer, item, 10, from);
  const connection = app.container.resolve(databaseManagerToken).connection();
  const yesterday = dayBefore(today);
  await connection.query
    .updateTable('deliveryNotes')
    .set({ postingDate: yesterday })
    .where('id', '=', sent.note)
    .execute();

  const made = await returnNoteOf(w, sent, 2);
  const back = String(made.body.data!.id);
  const edit = await call(
    w.admin,
    `/documents/deliveryNote/records/${back}`,
    send({ values: { postingDate: yesterday } }, 'PATCH'),
  );
  expect(edit.status).toBe(200);
  await approve(w, 'deliveryNote', back);
  expect(
    String((await rowOf(app, 'delivery_notes', back)).postingDate).slice(0, 10),
  ).toBe(yesterday);

  // Money: a person who may view the returns but holds no "Giá" reads none of it.
  const type = app.container
    .resolve(documentRegistryToken)
    .get('deliveryNote')!;
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'returnsNoPrice',
    grants: [
      {
        resource: { type: 'composite', id: type.compositeId },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          },
        ],
      },
    ] as never,
  });
  const username = `viewer${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const password = 'Member-test-123!';
  const user = await call(
    w.admin,
    '/users',
    send({
      name: 'viewer',
      username,
      email: `${username}@example.test`,
      password,
    }),
  );
  await authz.permissionSets.assign({
    permissionSet: 'returnsNoPrice',
    subject: { type: 'user', id: String(user.body.data!.id) },
  });
  const viewer = await signIn(testApp, { username, password });
  const list = await call(viewer, `/sales/returns?of=${sent.note}`);
  expect(list.status).toBe(200);
  const rows = list.body.data!.rows as Array<Record<string, unknown>>;
  expect(rows.map((one) => one.id)).toEqual([back]);
  expect(rows[0]).not.toHaveProperty('grandTotal');

  // What is left to reduce on an invoice row: its net amount less earlier reductions.
  const invoice = await create(
    w.admin,
    'salesInvoice',
    { customer, postingDate: today, dueDate: today },
    {
      lines: { items: [{ values: { itemCode: item, qty: 2, rate: 100_000 } }] },
    },
  );
  await approve(w, 'salesInvoice', invoice);
  const source = await call(
    w.admin,
    `/sales/returns/source?type=salesInvoice&id=${invoice}`,
  );
  const line = (source.body.data!.lines as Array<Record<string, unknown>>)[0]!;
  expect(line.reducible).toBe(200_000);
});
