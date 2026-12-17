// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  buildWorld,
  today,
} from './purchasing-cases.js';

/**
 * Two people at once. SQLite serialises writers, so the locks are proved on PostgreSQL
 * (`.agents/rules/accounting.md`, "The ledger suite on PostgreSQL").
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('two payments of one invoice, and two cash payments of one day', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const service = await create(w.admin, 'item', {
    name: 'Dịch vụ',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const invoice = async (amount: number) => {
    const id = await create(
      w.admin,
      'purchaseInvoice',
      {
        supplier: w.supplier,
        postingDate: today,
        billDate: today,
        billNo: randomUUID().slice(0, 8),
        dueDate: today,
      },
      {
        lines: {
          items: [{ values: { itemCode: service, qty: 1, rate: amount } }],
        },
      },
    );
    await approve(w, 'purchaseInvoice', id);
    return id;
  };
  const pay = (id: string, amount: number) => {
    const made = send({
      supplier: w.supplier,
      source: 'cash',
      date: today,
      amount,
      confirmCash: true,
      allocations: [{ type: 'purchaseInvoice', id, amount }],
    });
    return call(w.admin, '/purchasing/pay', {
      ...made,
      headers: {
        ...made.headers,
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
    });
  };

  // The first payment ever makes the numbering series of its kind; two at once collide there (numbering, not paying).
  const first = await invoice(100_000);
  expect((await pay(first, 100_000)).status).toBe(200);
  const one = await invoice(1_000_000);
  const payable = await accountBalance(app, '331');
  const twice = await Promise.all([pay(one, 1_000_000), pay(one, 1_000_000)]);
  expect(twice.map((reply) => reply.status).sort()).toEqual([200, 400]);
  expect((await accountBalance(app, '331')) - payable).toBe(1_000_000);
  expect(
    Number((await rowOf(app, 'purchaseInvoices', one)).outstandingAmount),
  ).toBe(0);

  // Two invoices that together pass the limit, paid in cash at the same time: each loses once.
  const a = await invoice(3_000_000);
  const b = await invoice(3_000_000);
  const both = await Promise.all([pay(a, 3_000_000), pay(b, 3_000_000)]);
  expect(both.map((reply) => reply.body.error?.reason)).toEqual([
    undefined,
    undefined,
  ]);
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('purchase_cash_losses').where({
    supplier: w.supplier,
    status: 'posted',
  })) as {
    purchase_invoice: string;
    paid_amount: string | number;
  }[];
  const paid = new Map<string, number>();
  for (const row of rows)
    paid.set(
      row.purchase_invoice,
      (paid.get(row.purchase_invoice) ?? 0) + Number(row.paid_amount),
    );
  expect(paid.get(a)).toBe(3_000_000);
  expect(paid.get(b)).toBe(3_000_000);
  // The two paid before are of the same day, so they count too.
  expect(rows).toHaveLength(4);
});
