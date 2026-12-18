// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
  rowOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  entries,
  makeOrder,
  orderLines,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const operationKey = () => `${Date.now()}.${randomUUID()}`;

const keyed = (body: unknown, key?: string) => {
  const made = send(body);
  return key
    ? { ...made, headers: { ...made.headers, 'Idempotency-Key': key } }
    : made;
};

const ok = async (w: World, path: string, body?: unknown, key?: string) => {
  const reply = await call(
    w.admin,
    path,
    body === undefined ? undefined : keyed(body, key),
  );
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

let built: ReturnType<typeof buildWorld> | undefined;

for (const off of [false, true])
  test(`paying ahead, paying invoices, cancelling; books off: ${off}`, async ({
    app,
    testApp,
  }) => {
    // One application for the file: its chart, year and supplier are made once.
    const shared = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
    // Each case pays a supplier of its own.
    const w = {
      ...shared,
      supplier: await create(shared.admin, 'supplier', {
        name: `Nhà cung cấp ${randomUUID().slice(0, 6)}`,
      }),
    };
    const service = await create(w.admin, 'item', {
      name: 'Cước vận chuyển',
      uom: w.uom,
      itemGroup: w.itemGroup,
      isStockItem: false,
    });
    await books(app, off, w.admin);
    const payable = await accountBalance(app, '331');

    // 6.9: an order of 1,000,000, 300,000 paid ahead.
    const order = await makeOrder(w, [
      { itemCode: service, qty: 1000, rate: 1000 },
    ]);
    await approve(w, 'purchaseOrder', order);
    const open = await ok(w, `/purchasing/pay/open?supplier=${w.supplier}`);
    expect((open.orders as Row[])[0]).toMatchObject({
      id: order,
      total: 1_000_000,
      left: 1_000_000,
    });
    const ahead = await ok(
      w,
      '/purchasing/pay',
      {
        supplier: w.supplier,
        source: 'cash',
        date: today,
        amount: 300_000,
        allocations: [{ type: 'purchaseOrder', id: order, amount: 300_000 }],
      },
      operationKey(),
    );
    expect(ahead.status).toBe('approved');
    // The payment's own note names the order by its number, never by its id.
    const note = String(
      (await rowOf(app, 'paymentEntries', String(ahead.id))).remarks,
    );
    expect(note).toContain(
      String((await rowOf(app, 'purchaseOrders', order)).number),
    );
    expect(note).not.toContain(order);
    expect(await entries(app, String(ahead.id))).toEqual([
      '111 C 300000',
      '331 D 300000',
    ]);
    expect(
      Number((await rowOf(app, 'purchaseOrders', order)).advancePaid),
    ).toBe(300_000);

    // The invoice of that order takes the advance by itself.
    const [line] = await orderLines(app, order);
    const invoice = await create(
      w.admin,
      'purchaseInvoice',
      {
        supplier: w.supplier,
        postingDate: today,
        billNo: `HD-${off}`,
        billDate: today,
        dueDate: today,
        allocateAdvancesAutomatically: true,
      },
      {
        lines: {
          items: [
            {
              values: {
                itemCode: service,
                qty: 1000,
                rate: 1000,
                purchaseOrder: order,
                purchaseOrderItem: String(line.id),
              },
            },
          ],
        },
      },
    );
    await approve(w, 'purchaseInvoice', invoice);
    expect(
      Number((await rowOf(app, 'purchaseInvoices', invoice)).outstandingAmount),
    ).toBe(700_000);
    expect(
      Number((await rowOf(app, 'purchaseOrders', order)).advancePaid),
    ).toBe(0);

    // The preview spreads by due date and says what stays owed.
    const preview = await ok(w, '/purchasing/pay/preview', {
      supplier: w.supplier,
      amount: 500_000,
      select: 'all',
    });
    expect(preview).toMatchObject({
      total: 500_000,
      remaining: 200_000,
      count: 1,
      of: 1,
      ahead: 0,
    });

    // Too much on one invoice is refused; the same press twice pays once.
    const body = {
      supplier: w.supplier,
      source: 'cash',
      date: today,
      amount: 693_000,
      discount: 7000,
      allocations: [{ type: 'purchaseInvoice', id: invoice, amount: 700_000 }],
    };
    const over = await call(
      w.admin,
      '/purchasing/pay',
      keyed(
        {
          ...body,
          allocations: [
            { type: 'purchaseInvoice', id: invoice, amount: 700_001 },
          ],
        },
        operationKey(),
      ),
    );
    expect(over.body.error?.reason).toBe('PURCHASING_PAY_OVER');
    const key = operationKey();
    const paid = await ok(w, '/purchasing/pay', body, key);
    const again = await ok(w, '/purchasing/pay', body, key);
    expect(again.id).toBe(paid.id);
    expect(await entries(app, String(paid.id))).toEqual([
      '111 C 693000',
      '331 D 700000',
      '515 C 7000',
    ]);
    expect(
      Number((await rowOf(app, 'purchaseInvoices', invoice)).outstandingAmount),
    ).toBe(0);
    expect((await accountBalance(app, '331')) - payable).toBe(0);

    const list = await ok(w, `/purchasing/payments?search=hd-${off}`);
    // The payment ahead is found too: its money now pays this invoice.
    expect((list.rows as Row[]).map((row) => row.id).sort()).toEqual(
      [String(ahead.id), String(paid.id)].sort(),
    );
    expect((list.counts as Row).all).toBeGreaterThanOrEqual(2);

    // Cancelling puts the debt back.
    const cancelled = await step(
      w.admin,
      'paymentEntry',
      String(paid.id),
      'cancel',
    );
    expect(cancelled.body.error).toBeUndefined();
    expect(
      Number((await rowOf(app, 'purchaseInvoices', invoice)).outstandingAmount),
    ).toBe(700_000);
    expect(await entries(app, String(paid.id))).toEqual([]);

    const stranger = await strangerOf(testApp, w);
    for (const path of [
      `/purchasing/pay/open?supplier=${w.supplier}`,
      '/purchasing/payments',
    ]) {
      expect((await call(stranger, path)).status).toBe(403);
      expect(
        (
          await testApp.fetch(
            new Request(`http://localhost${testApp.publicBasePath}/api${path}`),
          )
        ).status,
      ).toBe(401);
    }
    await books(app, false, w.admin);
  });
