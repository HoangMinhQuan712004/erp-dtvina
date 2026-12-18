// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { step } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';
import {
  owed,
  received,
  sendInvoiceReturn,
  sendReturn,
  stocked,
  supplierOf,
} from './purchasing-returns-cases.js';

/**
 * Two people return the same goods at the same moment. SQLite has one writer, so only PostgreSQL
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

test('two returns of one receipt and of one invoice: only one passes', async ({
  app,
  testApp,
}) => {
  if (!postgres) return;
  const w = await supplierOf(await buildWorld(app, testApp, 'vn_tt99_2025'));

  const goods = await received(app, w, 10, 1000);
  const drafts: string[] = [];
  for (let at = 0; at < 2; at++) {
    const made = await sendReturn(app, w, goods.receipt, goods.item, 6);
    drafts.push(made.body.data!.id);
  }
  const receipts = await Promise.all(
    drafts.map((id) => step(w.admin, 'purchaseReceipt', id, 'submit')),
  );
  expect(receipts.map((reply) => reply.status).sort()).toEqual([200, 400]);
  expect(await owed(app, goods.receipt)).toBe(4000);

  const bill = await stocked(app, w, 10, 1000);
  const notes: string[] = [];
  for (let at = 0; at < 2; at++) {
    const made = await sendInvoiceReturn(app, w, bill.id, 6, {
      billNo: `PG${at}-${bill.id}`,
    });
    notes.push(made.body.data!.id);
  }
  const invoices = await Promise.all(
    notes.map((id) => step(w.admin, 'purchaseInvoice', id, 'submit')),
  );
  expect(invoices.map((reply) => reply.status).sort()).toEqual([200, 400]);
  expect(await owed(app, bill.id)).toBe(4400);

  // A return against the cancel of what it returns.
  const last = await received(app, w, 5, 1000);
  const draft = (await sendReturn(app, w, last.receipt, last.item, 2)).body
    .data!.id;
  const both = await Promise.all([
    step(w.admin, 'purchaseReceipt', draft, 'submit'),
    step(w.admin, 'purchaseReceipt', last.receipt, 'cancel'),
  ]);
  // Exactly one passes. The other is refused by a rule, also when PostgreSQL first ended it as a deadlock of the document
  // locks (it runs again), and nothing half done stays.
  const statuses = both.map((reply) => reply.status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(1);
  expect(Math.max(...statuses)).toBeLessThan(500);
  expect(await owed(app, last.receipt)).toBe(statuses[0] === 200 ? 3000 : 0);
});
