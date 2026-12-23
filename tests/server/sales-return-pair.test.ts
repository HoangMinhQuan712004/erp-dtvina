// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, rowOf, send, type Row } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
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

/** One confirmation of a return invoice brings the goods back as well, and the pair is cancelled together (chủ dự án 2026-12-22). */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

type App = Parameters<typeof buildWorld>[0];

let built: Promise<World> | undefined;
const worldOf = (app: App, testApp: Parameters<typeof buildWorld>[1]) =>
  (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

async function sold(app: App, w: World) {
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 10);
  const note = await deliveredFrom(app, w, customer, item, 10, from);
  const invoice = await invoiceOf(w, customer, item, 10, {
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
  const row = String((await rowsOf(app, invoice))[0]!.id);
  return { customer, item, note, invoice, row };
}

async function returned(
  app: App,
  w: World,
  from: Awaited<ReturnType<typeof sold>>,
  qty: number,
): Promise<string> {
  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: {
        customer: from.customer,
        isReturn: true,
        returnAgainst: from.invoice,
        postingDate: today,
        dueDate: today,
        returnReason: 'defective',
      },
      lines: {
        items: [
          {
            values: {
              itemCode: from.item,
              salesInvoiceItem: from.row,
              qty: -qty,
              rate: 100_000,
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
  expect(made.status).toBe(201);
  return String(made.body.data!.id);
}

const noteReturns = async (w: World, note: string): Promise<Row[]> =>
  (
    (await call(w.admin, `/sales/returns?of=${note}&includeCancelled=true`))
      .body.data as unknown as { rows: Row[] }
  ).rows;

test('confirming the return invoice brings the goods back once, and cancelling it cancels both', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const from = await sold(app, w);
  const invoice = await returned(app, w, from, 3);
  await approve(w, 'salesInvoice', invoice);

  const [made, ...others] = await noteReturns(w, from.note.note);
  expect(others).toEqual([]);
  expect(made!.status).toBe('approved');
  expect(await stockRows(app, String(made!.id))).toHaveLength(1);
  const line = await rowOf(app, 'delivery_note_items', from.note.line);
  expect(Number(line.returnedQty)).toBe(3);

  // One return, one sum: the note shows no money beside its invoice.
  expect(made!.grandTotal).toBeUndefined();

  // The note made with the invoice is not cancelled on its own.
  const alone = await cancel(w, 'deliveryNote', String(made!.id));
  expect(alone.status).toBe(400);
  expect(alone.body.error?.reason).toBe('SALES_RETURN_PAIR');

  expect((await cancel(w, 'salesInvoice', invoice)).status).toBe(200);
  const after = await noteReturns(w, from.note.note);
  expect(after.map((one) => one.status)).toEqual(['cancelled']);
  expect(
    Number(
      (await rowOf(app, 'delivery_note_items', from.note.line)).returnedQty,
    ),
  ).toBe(0);
});

test('goods brought back by hand first are not brought back twice', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const from = await sold(app, w);
  const byHand = await call(
    w.admin,
    '/documents/deliveryNote/records',
    send({
      values: {
        isReturn: true,
        returnAgainst: from.note.note,
        customer: from.customer,
        postingDate: today,
        returnReason: 'defective',
      },
      lines: {
        items: [{ values: { dnDetail: from.note.line, qty: 2 } }],
        taxes: [],
      },
    }),
  );
  await approve(w, 'deliveryNote', String(byHand.body.data!.id));
  const invoice = await returned(app, w, from, 3);
  await approve(w, 'salesInvoice', invoice);

  // Two were already in the warehouse: the confirmation brings only the third.
  const made = (await noteReturns(w, from.note.note)).map((one) => one.id);
  expect(made).toHaveLength(2);
  expect(
    Number(
      (await rowOf(app, 'delivery_note_items', from.note.line)).returnedQty,
    ),
  ).toBe(3);
});

const formBody = (from: Awaited<ReturnType<typeof sold>>, qty: number) => ({
  values: {
    isReturn: true,
    returnAgainst: from.invoice,
    customer: from.customer,
    postingDate: today,
    dueDate: today,
    returnKind: 'goods',
    returnReason: 'defective',
  },
  lines: {
    items: [
      {
        values: {
          itemCode: from.item,
          salesInvoiceItem: from.row,
          qty: -qty,
          rate: 100_000,
        },
      },
    ],
  },
});

test('the form sends no tax rows: the return takes them from the invoice, and the preview says the saved figures and keeps nothing', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const from = await sold(app, w);
  const body = formBody(from, 3);
  const before = (await call(w.admin, `/sales/returns?of=${from.invoice}`)).body
    .data as unknown as { total: number };
  const preview = await call(w.admin, '/sales/returns/preview', send(body));
  expect(preview.status).toBe(200);
  expect(preview.body.data).toMatchObject({
    total: 324_000,
    net: 300_000,
    tax: 24_000,
    lines: [{ sourceLineId: from.row, amount: 300_000, taxRate: 8 }],
  });
  const after = (await call(w.admin, `/sales/returns?of=${from.invoice}`)).body
    .data as unknown as { total: number };
  expect(after.total).toBe(before.total);

  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send(body),
  );
  expect(made.status).toBe(201);
  const row = await rowOf(app, 'sales_invoices', String(made.body.data!.id));
  expect(Math.abs(Number(row.grandTotal))).toBe(324_000);
});

test('tax typed by hand: the return takes its share of it, and the preview says what is saved', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const sale = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: { customer, postingDate: today, dueDate: today },
      lines: {
        items: [{ values: { itemCode: item, qty: 10, rate: 100_000 } }],
        taxes: [
          {
            values: {
              chargeType: 'actual',
              taxAmount: 23_000,
              accountHead: await outputVat(app),
              description: 'VAT',
            },
          },
        ],
      },
    }),
  );
  expect(sale.status).toBe(201);
  const invoice = String(sale.body.data!.id);
  await approve(w, 'salesInvoice', invoice);
  const row = String((await rowsOf(app, invoice))[0]!.id);
  const body = formBody({ customer, item, invoice, row } as never, 3);

  const preview = await call(w.admin, '/sales/returns/preview', send(body));
  expect(preview.body.data).toMatchObject({
    total: 306_900,
    net: 300_000,
    tax: 6_900,
  });
  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send(body),
  );
  const id = String(made.body.data!.id);
  await approve(w, 'salesInvoice', id);
  const saved = await rowOf(app, 'sales_invoices', id);
  expect(Math.abs(Number(saved.grandTotal))).toBe(306_900);
});
