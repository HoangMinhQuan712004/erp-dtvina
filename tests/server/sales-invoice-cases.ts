import { randomUUID } from 'node:crypto';

import type { Knex } from 'knex';

import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  makeOrder,
  makeReceipt,
  today,
  type World,
} from './purchasing-cases.js';
import type { SalesDeps } from '../../server/sales/shared.js';

/**
 * What the tests of the sales invoice (Bán hàng dot 3) share: a stocked item, an approved order and note, an invoice made through the
 * API with the columns of the chain written straight into its rows (the invoice type does not declare them until it is wired in).
 */
type App = Parameters<typeof makeReceipt>[0];

export const customerOf = (w: World) =>
  create(w.admin, 'customer', { name: `Khách ${randomUUID().slice(0, 6)}` });

/** An item kept in stock, with `qty` of it bought at 80,000. */
export async function stocked(app: App, w: World, qty: number): Promise<string> {
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const order = await makeOrder(w, [{ itemCode: item, qty, rate: 80_000 }]);
  await approve(w, 'purchaseOrder', order);
  await approve(
    w,
    'purchaseReceipt',
    await makeReceipt(app, w, order, [{ itemCode: item, qty }]),
  );
  return item;
}

/** A confirmed order for `qty` of the item at 100,000; returns the order and its line. */
export async function orderOf(
  app: App,
  w: World,
  customer: string,
  item: string,
  qty: number,
): Promise<{ order: string; line: string }> {
  const order = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate: 100_000,
              warehouse: w.warehouse,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesOrder', order);
  const line = await connectionOf(app)
    .query.selectFrom('salesOrderItems')
    .select(['id'])
    .where('documentId', '=', order)
    .executeTakeFirstOrThrow<Row>();
  return { order, line: String(line.id) };
}

/** An approved delivery note of the order's goods; returns it and its line. */
export async function deliveredFrom(
  app: App,
  w: World,
  customer: string,
  item: string,
  qty: number,
  from: { order: string; line: string },
): Promise<{ note: string; line: string }> {
  const made = await call(
    w.admin,
    '/documents/deliveryNote/records',
    send({
      values: { customer, postingDate: today },
      sources: [{ type: 'salesOrder', id: from.order }],
      lines: {
        items: [
          {
            values: { itemCode: item, qty, rate: 100_000, warehouse: w.warehouse },
            source: { type: 'salesOrder', id: from.order, lineId: from.line },
          },
        ],
        taxes: [],
      },
    }),
  );
  const note = String(made.body.data!.id);
  await approve(w, 'deliveryNote', note);
  const line = await connectionOf(app)
    .query.selectFrom('deliveryNoteItems')
    .select(['id'])
    .where('documentId', '=', note)
    .executeTakeFirstOrThrow<Row>();
  return { note, line: String(line.id) };
}

/** A sales invoice of one item, made through the API (a draft); the rows get the links with `link`. */
export async function invoiceOf(
  w: World,
  customer: string,
  item: string,
  qty: number,
  options: {
    readonly rate?: number;
    readonly tax?: number;
    readonly day?: string;
    /** The account of the VAT row (`outputVat`): a tax row needs one while Kế toán is on. */
    readonly taxAccount?: string;
  } = {},
): Promise<string> {
  return create(
    w.admin,
    'salesInvoice',
    {
      customer,
      postingDate: options.day ?? today,
      dueDate: options.day ?? today,
    },
    {
      lines: {
        items: [{ values: { itemCode: item, qty, rate: options.rate ?? 100_000 } }],
        taxes: options.tax
          ? [
              {
                values: {
                  chargeType: 'onNetTotal',
                  rate: options.tax,
                  accountHead: options.taxAccount,
                  description: 'VAT',
                },
              },
            ]
          : [],
      },
    },
  );
}

/** Writes the chain columns straight into the rows (and the head) of an invoice. */
export async function link(
  app: App,
  invoice: string,
  values: {
    readonly dnDetail?: string;
    readonly deliveryNote?: string;
    readonly soDetail?: string;
    readonly salesOrder?: string;
    readonly warehouse?: string;
  },
  head: { readonly updateStock?: boolean } = {},
): Promise<void> {
  const knex = await connectionOf(app).client<Knex>();
  const row: Record<string, unknown> = {};
  if (values.dnDetail) row.dn_detail = values.dnDetail;
  if (values.deliveryNote) row.delivery_note = values.deliveryNote;
  if (values.soDetail) row.so_detail = values.soDetail;
  if (values.salesOrder) row.sales_order = values.salesOrder;
  if (values.warehouse) row.warehouse = values.warehouse;
  if (Object.keys(row).length)
    await knex('sales_invoice_items').where({ document_id: invoice }).update(row);
  if (head.updateStock !== undefined)
    await knex('sales_invoices')
      .where({ id: invoice })
      .update({ update_stock: head.updateStock });
}

/** The output VAT account of the chart (33311 of the TT99 and TT133 charts, else 3331). */
export async function outputVat(app: App): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  for (const number of ['33311', '3331']) {
    const row = (await knex('accounts')
      .where({ account_number: number, is_group: false })
      .first('id')) as { id: string } | undefined;
    if (row) return row.id;
  }
  throw new Error('The chart has no output VAT account.');
}

export const rowsOf = async (app: App, invoice: string): Promise<Row[]> => {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('sales_invoice_items')
    .where({ document_id: invoice })
    .orderBy('sort')) as Row[];
};

export const cancel = (w: World, type: string, id: string) =>
  step(w.admin, type, id, 'cancel');

export const salesDepsOf = (app: App): SalesDeps => ({
  connection: () => connectionOf(app),
  closed: () => Promise.resolve({ has: () => false }),
  holdsRole: () => Promise.resolve(false),
});

export const setSelling = (w: World, values: Record<string, unknown>) =>
  call(w.admin, '/settings/selling', send(values, 'PUT'));

export { today };
