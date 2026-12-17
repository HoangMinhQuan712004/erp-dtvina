// @vitest-environment node
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import recount from '../../database/main/migrations/202612190130_order_received_with_invoice.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, send, step } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
  orderLines,
  receiptLines,
  sendReceipt,
  today,
  type World,
} from './purchasing-cases.js';
import { makeRequest, orderFrom, viewOf } from './purchasing-requests-cases.js';

/**
 * An invoice that brings its goods in counts as received on its order (ERPNext `update_stock`): together with receipts,
 * refused past what the order waits for, taken back on cancel, and seen by the request behind the order.
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

/** A draft invoice of one order line that brings the goods in, or, with `receiptId`, of goods already received. */
async function bill(
  app: Application,
  w: World,
  orderId: string,
  qty: number,
  receiptId?: string,
): Promise<string> {
  const [line] = await orderLines(app, orderId);
  const [arrived] = receiptId ? await receiptLines(app, receiptId) : [];
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: today,
        updateStock: !receiptId,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: String(line.item_code),
              qty,
              rate: 1000,
              warehouse: w.warehouse,
              purchaseOrderItem: String(line.id),
              ...(arrived ? { purchaseReceiptItem: String(arrived.id) } : {}),
            },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return made.body.data!.id;
}

async function ordered(app: Application, w: World, qty = 10) {
  const item = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: item, qty, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  return id;
}

const received = async (app: Application, id: string) =>
  Number((await orderLines(app, id))[0].received_qty ?? 0);

test('goods brought in by an invoice count on the order', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const knex = await connectionOf(app).client<Knex>();

  // Part with the invoice, the rest with a receipt.
  const mixed = await ordered(app, w);
  await approve(w, 'purchaseInvoice', await bill(app, w, mixed, 4));
  expect(await received(app, mixed)).toBe(4);
  const rest = await makeReceipt(app, w, mixed, [{ qty: 6 }]);
  await approve(w, 'purchaseReceipt', rest);
  expect(await received(app, mixed)).toBe(10);

  // All with the invoice: a receipt is refused; cancelling the invoice gives the room back.
  const whole = await ordered(app, w);
  const invoice = await bill(app, w, whole, 10);
  await approve(w, 'purchaseInvoice', invoice);
  expect(await received(app, whole)).toBe(10);
  const late = await sendReceipt(app, w, whole, [{ qty: 1 }]);
  const refused =
    late.status === 201
      ? await step(w.admin, 'purchaseReceipt', late.body.data!.id, 'submit')
      : late;
  expect(refused.status).toBe(400);
  const cancelled = await step(w.admin, 'purchaseInvoice', invoice, 'cancel');
  expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(await received(app, whole)).toBe(0);
  await approve(
    w,
    'purchaseReceipt',
    await makeReceipt(app, w, whole, [{ qty: 10 }]),
  );

  // Received already: the invoice may not bring the same goods in again.
  const twice = await ordered(app, w);
  await approve(
    w,
    'purchaseReceipt',
    await makeReceipt(app, w, twice, [{ qty: 6 }]),
  );
  const again = await bill(app, w, twice, 10);
  const over = await step(w.admin, 'purchaseInvoice', again, 'submit');
  expect(over.body.error?.reason).toBe('PURCHASING_PR_OVER_ORDER');
  expect(await received(app, twice)).toBe(6);

  // The role that may take more into stock passes it, as on a receipt.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({ key: 'overReceiver', grants: [] });
  await authz.permissionSets.assign({
    permissionSet: 'overReceiver',
    subject: { type: 'user', id: w.admin.user.id },
  });
  await knex('buying_settings').update({ over_receipt_role: 'overReceiver' });
  await approve(w, 'purchaseInvoice', await bill(app, w, twice, 10));
  expect(await received(app, twice)).toBe(16);
  await knex('buying_settings').update({ over_receipt_role: null });

  // A receipt and an invoice of the same goods approved at once: one passes.
  const raced = await ordered(app, w);
  const receipt = await makeReceipt(app, w, raced, [{ qty: 10 }]);
  const both = await bill(app, w, raced, 10);
  const done = await Promise.all([
    step(w.admin, 'purchaseReceipt', receipt, 'submit'),
    step(w.admin, 'purchaseInvoice', both, 'submit'),
  ]);
  expect(done.map((reply) => reply.status).sort()).toEqual([200, 400]);
  expect(await received(app, raced)).toBe(10);

  // On hold or closed, an order takes no invoice but for goods already received.
  const act = async (id: string, name: string) => {
    const reply = await call(
      w.admin,
      `/documents/purchaseOrder/records/${id}/transitions/${name}`,
      send({ reason: 'test' }),
    );
    expect({ status: reply.status, error: reply.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  };
  const held = await ordered(app, w);
  const arrived = await makeReceipt(app, w, held, [{ qty: 4 }]);
  await approve(w, 'purchaseReceipt', arrived);
  const unseen = await bill(app, w, held, 6);
  const billed = await bill(app, w, held, 4, arrived);

  await act(held, 'pause');
  const waiting = await step(w.admin, 'purchaseInvoice', unseen, 'submit');
  expect(waiting.body.error?.reason).toBe('PURCHASING_PO_ON_HOLD');
  await act(held, 'resume');
  await act(held, 'close');
  const closed = await step(w.admin, 'purchaseInvoice', unseen, 'submit');
  expect(closed.body.error?.reason).toBe('PURCHASING_PO_CLOSED');
  await approve(w, 'purchaseInvoice', billed);
  expect(await received(app, held)).toBe(4);

  // The request behind the order counts it once.
  const item = await newItem(w);
  const request = await makeRequest(w, [
    { itemCode: item, qty: 8, supplier: w.supplier },
  ]);
  await approve(w, 'materialRequest', request);
  const [line] = (await viewOf(w, request)).lines;
  const made = await orderFrom(w, request, [{ lineId: line.id }]);
  const orderId = (made.body.data as unknown as { id: string }[])[0].id;
  const draftLines = await orderLines(app, orderId);
  await knex('purchase_order_items')
    .where({ id: String(draftLines[0].id) })
    .update({ rate: 1000 });
  await approve(w, 'purchaseOrder', orderId);
  const direct = await bill(app, w, orderId, 3);
  await approve(w, 'purchaseInvoice', direct);
  expect((await viewOf(w, request)).lines[0].receivedQty).toBe(3);
  await step(w.admin, 'purchaseInvoice', direct, 'cancel');
  expect((await viewOf(w, request)).lines[0].receivedQty).toBe(0);

  // Data from before: the migration works the figure out again, and its way back leaves the receipts only.
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  await recount.down(context);
  expect(await received(app, mixed)).toBe(6);
  await recount.up(context);
  expect(await received(app, mixed)).toBe(10);
});
