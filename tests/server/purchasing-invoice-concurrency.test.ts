// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { postingServiceToken } from '../../server/accounting/posting.js';
import { monthEndOf, runTransit } from '../../server/purchasing/transit.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, send, step } from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  buildWorld,
  makeOrder,
  newItem,
  orderLines,
  receiptLines,
  today,
} from './purchasing-cases.js';

/**
 * Two processes at once: two invoices taking one receipt, and the goods-in-transit job run twice. SQLite serialises
 * writers, so the locks are proved on PostgreSQL (`.agents/rules/accounting.md`, "The ledger suite on PostgreSQL").
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('two invoices of one receipt and two runs of the job write once', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const create = async (type: string, values: object, items: object[]) => {
    const made = await call(
      w.admin,
      `/documents/${type}/records`,
      send({
        values: { supplier: w.supplier, postingDate: today, ...values },
        lines: { items: items.map((row) => ({ values: row })) },
      }),
    );
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    return made.body.data!.id;
  };
  const receipt = await create('purchaseReceipt', {}, [
    { itemCode: item, qty: 10, rate: 1000, warehouse: w.warehouse },
  ]);
  await approve(w, 'purchaseReceipt', receipt);
  const [line] = await receiptLines(app, receipt);
  const row = {
    itemCode: item,
    qty: 10,
    rate: 1100,
    purchaseReceiptItem: String(line.id),
    missingHandling: 'await',
  };
  const bills = [
    await create('purchaseInvoice', {}, [row]),
    await create('purchaseInvoice', {}, [row]),
  ];
  const approved = await Promise.all(
    bills.map((id) => step(w.admin, 'purchaseInvoice', id, 'submit')),
  );
  // The one that comes second finds the receipt taken and is refused: the ten are invoiced once.
  expect(approved.map((one) => one.status).sort()).toEqual([200, 400]);
  expect(approved.flatMap((one) => one.body.error?.reason ?? [])).toEqual([
    'PURCHASING_PI_FULLY_INVOICED',
  ]);

  const knex = await connectionOf(app).client<Knex>();
  const rows = await knex('purchase_invoice_items')
    .whereIn('document_id', bills)
    .select('matched_qty', 'awaiting_qty');
  expect(rows.map((one) => Number(one.matched_qty)).sort()).toEqual([0, 10]);
  const [after] = await receiptLines(app, receipt);
  expect(Number(after.invoiced_qty)).toBe(10);

  const onTheWay = await create('purchaseInvoice', { updateStock: false }, [
    { itemCode: item, qty: 10, rate: 1100 },
  ]);
  await approve(w, 'purchaseInvoice', onTheWay);

  const before = await accountBalance(app, '151');
  const posting = app.container.resolve(postingServiceToken);
  const end = monthEndOf(today);
  const runs = await Promise.all([
    runTransit(connectionOf(app), posting, end),
    runTransit(connectionOf(app), posting, end),
  ]);
  expect(runs.flatMap((run) => run.refused)).toEqual([]);
  expect(runs.flatMap((run) => run.made)).toHaveLength(1);
  expect((await accountBalance(app, '151')) - before).toBe(11000);

  // The same of one order with no receipt: the order is billed once.
  const order = await makeOrder(w, [{ itemCode: item, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', order);
  const [ordered] = await orderLines(app, order);
  const fromOrder = {
    itemCode: item,
    qty: 10,
    rate: 1000,
    purchaseOrderItem: String(ordered.id),
  };
  const twice = [
    await create('purchaseInvoice', { updateStock: false }, [fromOrder]),
    await create('purchaseInvoice', { updateStock: false }, [fromOrder]),
  ];
  const settled = await Promise.all(
    twice.map((id) => step(w.admin, 'purchaseInvoice', id, 'submit')),
  );
  expect(settled.flatMap((one) => one.body.error?.reason ?? [])).toEqual([
    'PURCHASING_PI_OVER_ORDER',
  ]);
});
