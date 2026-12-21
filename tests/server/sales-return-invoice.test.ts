// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, rowOf, send, type Row } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  entries,
  stockRows,
  type World,
} from './purchasing-cases.js';
import {
  cancel,
  customerOf,
  deliveredFrom,
  invoiceOf,
  link,
  orderOf,
  outputVat,
  rowsOf,
  stocked,
  today,
} from './sales-invoice-cases.js';

/**
 * Bán hàng dot 4 (docs/design/ban-hang-fields/dot-4-tra-hang.md 2.2, 4, 5.2, 6), TT99: the sales invoice that returns goods or lowers a
 * price. What it takes off the revenue is TK 521; the order and the note count the goods back; a return that takes the goods back
 * puts them into the warehouse at the cost they left at.
 */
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

type App = Parameters<typeof buildWorld>[0];

/** An approved invoice of `qty` at 100,000 with 8 per cent VAT, billed from an order and a note of the same goods. */
async function soldInvoice(app: App, w: World, qty: number) {
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, qty);
  const note = await deliveredFrom(app, w, customer, item, qty, from);
  const invoice = await invoiceOf(w, customer, item, qty, {
    tax: 8,
    taxAccount: await outputVat(app),
  });
  await link(app, invoice, {
    dnDetail: note.line,
    deliveryNote: note.note,
    soDetail: from.line,
    salesOrder: from.order,
  });
  await approve(w, 'salesInvoice', invoice);
  const row = (await rowsOf(app, invoice))[0];
  return { customer, item, from, note, invoice, row: String(row.id) };
}

/** A return of the invoice: `qty` of goods (negative on the row), or a reduction of `amount` when `kind` is `discount`. */
async function returnInvoiceOf(
  app: App,
  w: World,
  sold: Awaited<ReturnType<typeof soldInvoice>>,
  options: {
    readonly qty?: number;
    readonly amount?: number;
    readonly kind?: 'goods' | 'discount';
    readonly updateStock?: boolean;
    readonly values?: Row;
  },
): Promise<{ id: string } | { status: number; reason: string | undefined }> {
  const discount = options.kind === 'discount';
  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: {
        customer: sold.customer,
        isReturn: true,
        returnAgainst: sold.invoice,
        postingDate: today,
        dueDate: today,
        ...(discount ? { returnKind: 'discount' } : {}),
        ...(options.updateStock ? { updateStock: true } : {}),
        ...options.values,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: sold.item,
              salesInvoiceItem: sold.row,
              qty: discount ? -1 : -(options.qty ?? 1),
              rate: discount ? (options.amount ?? 0) : 100_000,
              ...(options.updateStock ? { warehouse: w.warehouse } : {}),
            },
          },
        ],
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              rate: 8,
              accountHead: await outputVat(app),
              description: 'VAT',
            },
          },
        ],
      },
    }),
  );
  return made.status === 201
    ? { id: String(made.body.data!.id) }
    : { status: made.status, reason: made.body.error?.reason };
}

const idOf = (made: { id: string } | { status: number; reason: string | undefined }): string => {
  if (!('id' in made)) throw new Error(`refused: ${made.status} ${made.reason}`);
  return made.id;
};

test('the example of the spec: 3 of 10 come back, TK 521 and the VAT are taken off 131, the order and the note count the goods back', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const sold = await soldInvoice(app, w, 10);
  const id = idOf(await returnInvoiceOf(app, w, sold, { qty: 3 }));
  const draft = await rowOf(app, 'salesInvoices', id);
  expect(draft.isReturn).toBeTruthy();
  // The electronic invoice that adjusts: the kind, and the invoice it adjusts.
  expect(String(draft.einvoiceKind)).toBe('adjustment');
  expect(String(draft.returnKind)).toBe('goods');
  const row = (await rowsOf(app, id))[0];
  expect(Number(row.qty)).toBe(-3);
  expect(String(row.sales_invoice_item)).toBe(sold.row);
  // The order and the note of the row it returns go onto the row, so both count the goods back.
  expect(String(row.dn_detail)).toBe(sold.note.line);
  expect(String(row.so_detail)).toBe(sold.from.line);

  await approve(w, 'salesInvoice', id);
  expect(await entries(app, id)).toEqual(['131 C 324000', '33311 D 24000', '521 D 300000']);
  const after = await rowOf(app, 'salesInvoices', id);
  expect(Number(after.grandTotal)).toBe(-324_000);
  // "Đã trả" of the invoice and its row; the share of the invoice that came back.
  expect(Number((await rowOf(app, 'salesInvoiceItems', sold.row)).returnedQty)).toBe(3);
  expect(Number((await rowOf(app, 'salesInvoices', sold.invoice)).progressReturned)).toBe(30);
  // What the order and the note count as billed goes down by what came back (`updateOrderInvoiced`).
  expect(Number((await rowOf(app, 'salesOrderItems', sold.from.line)).invoicedQty)).toBe(7);
  expect(Number((await rowOf(app, 'deliveryNoteItems', sold.note.line)).invoicedQty)).toBe(7);

  // The invoice with a return standing on it is not cancelled before it; cancelling the return gives it all back.
  expect((await cancel(w, 'salesInvoice', sold.invoice)).body.error?.reason).toBeDefined();
  expect((await cancel(w, 'salesInvoice', id)).status).toBe(200);
  expect(await entries(app, id)).toEqual([]);
  expect(Number((await rowOf(app, 'salesInvoices', sold.invoice)).progressReturned)).toBe(0);
  expect(Number((await rowOf(app, 'salesOrderItems', sold.from.line)).invoicedQty)).toBe(10);
});

test('a reduction of price has no goods: it is TK 521 and the VAT too, counts no quantity and cannot be more than the row is worth', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const sold = await soldInvoice(app, w, 10);
  const id = idOf(await returnInvoiceOf(app, w, sold, { kind: 'discount', amount: 50_000 }));
  await approve(w, 'salesInvoice', id);
  expect(await entries(app, id)).toEqual(['131 C 54000', '33311 D 4000', '521 D 50000']);
  expect(await stockRows(app, id)).toEqual([]);
  // Quantity counts are untouched; the money that came back is counted.
  expect(Number((await rowOf(app, 'salesInvoiceItems', sold.row)).returnedQty ?? 0)).toBe(0);
  expect(Number((await rowOf(app, 'salesOrderItems', sold.from.line)).invoicedQty)).toBe(10);
  expect(Number((await rowOf(app, 'salesInvoices', sold.invoice)).progressReturned)).toBe(5);

  // 1,000,000 is the row's worth; 50,000 is taken, so 950,001 is too much.
  const over = await returnInvoiceOf(app, w, sold, { kind: 'discount', amount: 950_001 });
  expect(over).toEqual({ status: 400, reason: 'SALES_RETURN_DISCOUNT_EXCEEDS' });
  // The reductions do not use up the goods that can come back.
  const goods = idOf(await returnInvoiceOf(app, w, sold, { qty: 10 }));
  await approve(w, 'salesInvoice', goods);
  expect(Number((await rowOf(app, 'salesInvoiceItems', sold.row)).returnedQty)).toBe(10);
});

test('a return does not go past what the invoice sold', async ({ app, testApp }) => {
  const w = await worldOf(app, testApp);
  const sold = await soldInvoice(app, w, 4);
  const refused = await returnInvoiceOf(app, w, sold, { qty: 5 });
  expect('status' in refused && refused.status).toBe(400);
  const one = idOf(await returnInvoiceOf(app, w, sold, { qty: 3 }));
  await approve(w, 'salesInvoice', one);
  const second = await returnInvoiceOf(app, w, sold, { qty: 2 });
  expect('status' in second && second.status).toBe(400);
});

test('a return of an invoice that took the goods out puts them back at their cost: Nợ 156 / Có 632, and the rest as above', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const invoice = await invoiceOf(w, customer, item, 4, {
    tax: 8,
    taxAccount: await outputVat(app),
  });
  await link(app, invoice, { warehouse: w.warehouse }, { updateStock: true });
  await approve(w, 'salesInvoice', invoice);
  const sold = { customer, item, from: { order: '', line: '' }, note: { note: '', line: '' }, invoice, row: String((await rowsOf(app, invoice))[0].id) };
  expect(await stockRows(app, invoice)).toEqual(['-4 x 0']);

  const id = idOf(await returnInvoiceOf(app, w, sold, { qty: 3, updateStock: true }));
  await approve(w, 'salesInvoice', id);
  expect(await stockRows(app, id)).toEqual(['3 x 80000']);
  expect(await entries(app, id)).toEqual([
    '131 C 324000',
    '156 D 240000',
    '33311 D 24000',
    '521 D 300000',
    '632 C 240000',
  ]);
  expect(Number((await rowOf(app, 'salesInvoices', id)).costOfGoods)).toBe(240_000);
  // Cancelling takes the goods out again.
  expect((await cancel(w, 'salesInvoice', id)).status).toBe(200);
  expect(await stockRows(app, id)).toEqual([]);

  // An invoice that did not take the goods out has no goods to put back: the delivery note of return does that.
  const plain = await soldInvoice(app, w, 2);
  const refused = await returnInvoiceOf(app, w, plain, { qty: 1, updateStock: true });
  expect(refused).toEqual({ status: 400, reason: 'SALES_RETURN_STOCK_OFF' });
});

test('the credit of a return is the refund still owed: it stays on the return, or comes off the debt of the invoice', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const sold = await soldInvoice(app, w, 10);
  const own = idOf(await returnInvoiceOf(app, w, sold, { qty: 1 }));
  await approve(w, 'salesInvoice', own);
  expect(Number((await rowOf(app, 'salesInvoices', own)).outstandingAmount)).toBe(-108_000);
  expect(Number((await rowOf(app, 'salesInvoices', sold.invoice)).outstandingAmount)).toBe(1_080_000);

  const off = idOf(
    await returnInvoiceOf(app, w, sold, { qty: 1, values: { updateOutstandingForSelf: false } }),
  );
  await approve(w, 'salesInvoice', off);
  expect(Number((await rowOf(app, 'salesInvoices', off)).outstandingAmount)).toBe(0);
  expect(Number((await rowOf(app, 'salesInvoices', sold.invoice)).outstandingAmount)).toBe(972_000);
});

void create;
