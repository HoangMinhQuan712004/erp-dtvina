// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, rowOf, send, type Row } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  entries,
  type World,
} from './purchasing-cases.js';
import {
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
 * Bán hàng dot 4 (docs/design/ban-hang-fields/dot-4-tra-hang.md 2.2, 4, 5.2, 6), TT133: the sales invoice that returns goods or lowers a
 * price. TT133 has no TK 521, so what it takes off the revenue goes straight to 5111 (storage/legal-sources/tt133/tt133full.txt:4156-4159);
 * the order and the note count the goods back; a return that takes the goods back puts them into the warehouse at the cost they left at.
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
) => (built ??= buildWorld(app, testApp, 'vn_tt133_2016'));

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

const idOf = (
  made: { id: string } | { status: number; reason: string | undefined },
): string => {
  if (!('id' in made))
    throw new Error(`refused: ${made.status} ${made.reason}`);
  return made.id;
};

test('TT133 has no TK 521: the goods and the price reduction go straight off the revenue account (5111), with the VAT off 131', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const sold = await soldInvoice(app, w, 10);
  const goods = idOf(await returnInvoiceOf(app, w, sold, { qty: 3 }));
  await approve(w, 'salesInvoice', goods);
  expect(await entries(app, goods)).toEqual([
    '131 C 324000',
    '33311 D 24000',
    '5111 D 300000',
  ]);

  const price = idOf(
    await returnInvoiceOf(app, w, sold, { kind: 'discount', amount: 50_000 }),
  );
  await approve(w, 'salesInvoice', price);
  expect(await entries(app, price)).toEqual([
    '131 C 54000',
    '33311 D 4000',
    '5111 D 50000',
  ]);
  expect(
    Number((await rowOf(app, 'salesInvoices', sold.invoice)).progressReturned),
  ).toBe(35);
});

test('TT133: a return may not take goods into stock when the original did not', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const sold = await soldInvoice(app, w, 10);
  const stocked = await rowOf(app, 'salesInvoices', sold.invoice);
  expect(Boolean(stocked.updateStock)).toBe(false);
  const made = await returnInvoiceOf(app, w, sold, {
    qty: 3,
    updateStock: true,
  });
  // The original did not move stock, so the return may not either.
  expect('id' in made).toBe(false);
});

test('a return invoice that shows no VAT (taxMode plain) may not carry a VAT line (NĐ254/2026 Điều 8 khoản 2)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const sold = await soldInvoice(app, w, 10);
  // The helper adds an 8 per cent VAT line to every return; on a plain return that line is refused, as on any plain invoice.
  const made = await returnInvoiceOf(app, w, sold, {
    qty: 2,
    values: { taxMode: 'plain' },
  });
  expect(made).toEqual({ status: 400, reason: 'SALES_TAX_NOT_ALLOWED' });
});
