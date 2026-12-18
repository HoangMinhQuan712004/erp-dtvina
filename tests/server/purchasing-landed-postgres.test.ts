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
  send,
  step,
} from './accounting-fx-world.js';
import { buildWorld, today } from './purchasing-cases.js';
import {
  invoice,
  owed,
  pay,
  received,
  supplierOf,
} from './purchasing-returns-cases.js';

/**
 * Two people confirm vouchers on the same invoice line, or cancel what a voucher reads, at the same moment. SQLite has one
 * writer, so only PostgreSQL (`NOCOBASE_TEST_DB_DIALECT=postgres`) says anything here; elsewhere the test does nothing.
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

let built: ReturnType<typeof buildWorld> | undefined;
const world = (app: Parameters<typeof buildWorld>[0], testApp: unknown) =>
  (built ??= buildWorld(
    app,
    testApp as Parameters<typeof buildWorld>[1],
    'vn_tt99_2025',
  ));

test('one invoice line, two confirmations: only one passes', async ({
  app,
  testApp,
}) => {
  if (!postgres) return;
  const w = await supplierOf(await world(app, testApp));
  const service = await create(w.admin, 'item', {
    name: `Cước ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const bill = await invoice(app, w, [
    { itemCode: service, qty: 1, rate: 1000 },
  ]);
  const knex = await connectionOf(app).client<Knex>();
  const line = await knex('purchase_invoice_items')
    .where({ document_id: bill })
    .first('id');
  const voucher = async (receipt: string, charge: Record<string, unknown>) => {
    const made = await call(
      w.admin,
      '/documents/landedCostVoucher/records',
      send({
        values: { postingDate: today },
        lines: {
          receipts: [
            {
              values: { receiptType: 'purchaseReceipt', receiptId: receipt },
            },
          ],
          charges: [{ values: { chargeType: 'transport', ...charge } }],
        },
      }),
    );
    expect(made.body.error).toBeUndefined();
    return made.body.data!.id;
  };
  const take = {
    sourceKind: 'invoice',
    purchaseInvoiceItem: String(line.id),
    amount: 700,
  };
  // Two receipts, so that only the invoice line is shared by the two.
  const first = await received(app, w, 10, 1000);
  const second = await received(app, w, 10, 1000);
  const drafts = [
    await voucher(first.receipt, take),
    await voucher(second.receipt, take),
  ];
  const both = await Promise.all(
    drafts.map((id) => step(w.admin, 'landedCostVoucher', id, 'submit')),
  );
  expect(both.map((reply) => reply.status).sort()).toEqual([200, 400]);

  // A confirmation against the cancel of the receipt it shares into.
  const third = await received(app, w, 5, 1000);
  const draft = await voucher(third.receipt, {
    sourceKind: 'manual',
    supplier: w.supplier,
    amount: 100,
  });
  const race = await Promise.all([
    step(w.admin, 'landedCostVoucher', draft, 'submit'),
    step(w.admin, 'purchaseReceipt', third.receipt, 'cancel'),
  ]);
  const statuses = race.map((reply) => reply.status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(1);
  expect(Math.max(...statuses)).toBeLessThan(500);
  expect(await owed(app, draft)).toBe(statuses[0] === 200 ? 100 : 0);
});

test('two payments at once take different slip numbers', async ({
  app,
  testApp,
}) => {
  if (!postgres) return;
  const w = await supplierOf(await world(app, testApp));
  const goods = [
    await received(app, w, 10, 1000),
    await received(app, w, 10, 1000),
  ];
  const drafts: string[] = [];
  for (const one of goods) {
    const made = await call(
      w.admin,
      '/documents/landedCostVoucher/records',
      send({
        values: { postingDate: today },
        lines: {
          receipts: [
            {
              values: {
                receiptType: 'purchaseReceipt',
                receiptId: one.receipt,
              },
            },
          ],
          charges: [
            {
              values: {
                chargeType: 'transport',
                sourceKind: 'manual',
                paymentSource: 'cash',
                payeeName: 'Đội bốc xếp',
                amount: 100,
              },
            },
          ],
        },
      }),
    );
    expect(made.body.error).toBeUndefined();
    drafts.push(made.body.data!.id);
  }
  // Two vouchers that pay at once and a payment entry, all taking from one series.
  const service = await create(w.admin, 'item', {
    name: `Cước ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const bill = await invoice(app, w, [
    { itemCode: service, qty: 1, rate: 5000 },
  ]);
  const [first, second, third] = await Promise.all([
    step(w.admin, 'landedCostVoucher', drafts[0], 'submit'),
    step(w.admin, 'landedCostVoucher', drafts[1], 'submit'),
    pay(w, {
      amount: 5000,
      allocations: [{ type: 'purchaseInvoice', id: bill, amount: 5000 }],
    }),
  ]);
  expect({ error: third.body.error }).toEqual({ error: undefined });
  expect([first.status, second.status]).toEqual([200, 200]);
  const knex = await connectionOf(app).client<Knex>();
  const slips = await knex('landed_cost_charges')
    .whereIn('document_id', drafts)
    .select('payment_number');
  const numbers = slips.map((row: Record<string, unknown>) =>
    String(row.payment_number),
  );
  const payments = await knex('payment_entries')
    .where({ party: w.supplier })
    .select('number');
  numbers.push(
    ...payments.map((row: Record<string, unknown>) => String(row.number)),
  );
  expect(numbers).toHaveLength(3);
  expect(numbers.every((number) => number.startsWith('PC-'))).toBe(true);
  expect(new Set(numbers).size).toBe(numbers.length);
});
