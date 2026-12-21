import { randomUUID } from 'node:crypto';

import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  makeOrder,
  makeReceipt,
  today,
  type World,
} from './purchasing-cases.js';

type App = Parameters<typeof makeReceipt>[0];

/** Bán hàng dot 4: what the tests of the returns share. Goods bought at 80,000, sold at 100,000. */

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
  await approve(w, 'purchaseReceipt', await makeReceipt(app, w, order, [{ itemCode: item, qty }]));
  return item;
}

export const customerOf = (w: World): Promise<string> =>
  create(w.admin, 'customer', { name: `Khách ${randomUUID().slice(0, 6)}` });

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

/** An approved delivery note of `qty` of the item taken from an order; returns the note and its line. */
export async function deliveredNote(
  app: App,
  w: World,
  customer: string,
  item: string,
  qty: number,
  from?: { order: string; line: string },
): Promise<{ note: string; line: string }> {
  const made = await call(
    w.admin,
    '/documents/deliveryNote/records',
    send({
      values: { customer, postingDate: today },
      ...(from ? { sources: [{ type: 'salesOrder', id: from.order }] } : {}),
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate: 100_000,
              warehouse: w.warehouse,
            },
            ...(from
              ? {
                  source: {
                    type: 'salesOrder',
                    id: from.order,
                    lineId: from.line,
                  },
                }
              : {}),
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

/** A draft return of `qty` of the line of a note. The reply is the whole reply, so a refusal can be read. */
export const returnNoteOf = (
  w: World,
  source: { note: string; line: string },
  qty: number,
  extra: Row = {},
) =>
  call(
    w.admin,
    '/documents/deliveryNote/records',
    send({
      values: {
        isReturn: true,
        returnAgainst: source.note,
        returnReason: 'Máy kêu to',
        postingDate: today,
        ...extra,
      },
      lines: { items: [{ values: { dnDetail: source.line, qty } }], taxes: [] },
    }),
  );

export const numberOfDoc = async (app: App, table: string, id: string): Promise<string> =>
  String((await rowOf(app, table, id)).number);
