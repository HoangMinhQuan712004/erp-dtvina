import { randomUUID } from 'node:crypto';

import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { call, connectionOf, create, send } from './accounting-fx-world.js';
import {
  approve,
  makeOrder,
  makeReceipt,
  newItem,
  receiptLines,
  today,
  type World,
} from './purchasing-cases.js';

/** The documents the tests of returns to a supplier write. */

/** A purchase order and its receipt, approved. */
export async function received(
  app: Application,
  w: World,
  qty: number,
  rate: number,
) {
  const item = await newItem(w);
  const orderId = await makeOrder(w, [{ itemCode: item, qty, rate }]);
  await approve(w, 'purchaseOrder', orderId);
  const receipt = await makeReceipt(app, w, orderId, [{ itemCode: item, qty }]);
  await approve(w, 'purchaseReceipt', receipt);
  return { item, orderId, receipt };
}

export async function sendReturn(
  app: Application,
  w: World,
  receipt: string,
  item: string,
  qty: number,
  extra: Record<string, unknown> = {},
) {
  const lines = await receiptLines(app, receipt);
  return call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: {
        isReturn: true,
        returnAgainst: receipt,
        postingDate: today,
        ...extra,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              returnAgainstItem: String(lines[0].id),
              qty,
              returnReason: 'Vón cục',
            },
          },
        ],
      },
    }),
  );
}

export async function returnOf(
  app: Application,
  w: World,
  receipt: string,
  item: string,
  qty: number,
): Promise<string> {
  const made = await sendReturn(app, w, receipt, item, qty);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseReceipt', id);
  return id;
}

/** What the payment ledger still holds against one voucher. */
export async function owed(app: Application, voucher: string): Promise<number> {
  const knex = await connectionOf(app).client<Knex>();
  const row = (await knex('payment_ledger_entries')
    .where({ against_voucher_no: voucher, delinked: false })
    .sum({ total: 'amount' })
    .first()) as { total?: unknown } | undefined;
  return Number(row?.total ?? 0);
}

export const reason = (reply: { body: { error?: unknown } }) =>
  JSON.stringify(reply.body.error);

export async function vatAccount(app: Application, number = '1331') {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts')
    .where({ account_number: number })
    .first('id');
  return String(row.id);
}

/** Indicators of this month's 01/GTGT; the tests share one application, so they compare what changed. */
export async function declared(w: World): Promise<Record<string, number>> {
  const reply = await call(
    w.admin,
    '/accounting/reports/vatReturn',
    send({
      periodKind: 'month',
      year: Number(today.slice(0, 4)),
      period: Number(today.slice(5, 7)),
    }),
  );
  expect(reply.body.error).toBeUndefined();
  const data = reply.body.data as unknown as {
    indicators: { key: string; value: number }[];
  };
  return Object.fromEntries(data.indicators.map((one) => [one.key, one.value]));
}

export const moved = async (
  w: World,
  before: Record<string, number>,
  keys: string[],
) => {
  const now = await declared(w);
  return keys.map((key) => now[key] - before[key]);
};

/** The rows of one invoice in the list by VAT rate. */
export async function listed(w: World, kind: 'sales' | 'purchase', id: string) {
  const month = today.slice(0, 7);
  const last = new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0),
  ).getUTCDate();
  const reply = await call(
    w.admin,
    `/accounting/reports/taxStatement?kind=${kind}&from=${month}-01&to=${month}-${last}&limit=1000`,
  );
  expect(reply.body.error).toBeUndefined();
  const data = reply.body.data as unknown as {
    rows: { invoiceId: string; taxable: number; tax: number }[];
  };
  return data.rows
    .filter((row) => row.invoiceId === id)
    .map((row) => [row.taxable, row.tax]);
}

/** An approved invoice with 10% input tax. */
export async function invoice(
  app: Application,
  w: World,
  items: Record<string, unknown>[],
  values: Record<string, unknown> = {},
  taxRate = 10,
) {
  const account = await vatAccount(app);
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: w.supplier, postingDate: today, ...values },
      lines: {
        items: items.map((row) => ({ values: row })),
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              accountHead: account,
              rate: taxRate,
              description: `VAT ${taxRate}%`,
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
  const id = made.body.data!.id;
  await approve(w, 'purchaseInvoice', id);
  return id;
}

export async function invoiceLines(app: Application, id: string) {
  const knex = await connectionOf(app).client<Knex>();
  return knex('purchase_invoice_items')
    .where({ document_id: id })
    .orderBy('sort');
}

export async function sendInvoiceReturn(
  app: Application,
  w: World,
  original: string,
  qty: number,
  values: Record<string, unknown> = {},
) {
  const [line] = await invoiceLines(app, original);
  return call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        isReturn: true,
        returnAgainst: original,
        postingDate: today,
        ...values,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: String(line.item_code),
              purchaseInvoiceItem: String(line.id),
              qty,
              returnReason: 'Vón cục',
            },
          },
        ],
      },
    }),
  );
}

export async function invoiceReturn(
  app: Application,
  w: World,
  original: string,
  qty: number,
  values: Record<string, unknown> = {},
) {
  const made = await sendInvoiceReturn(app, w, original, qty, values);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseInvoice', id);
  return id;
}

/** An invoice that brought its own goods in. */
export async function stocked(
  app: Application,
  w: World,
  qty: number,
  rate: number,
  values: Record<string, unknown> = {},
  made?: string,
  line: Record<string, unknown> = {},
) {
  const item = made ?? (await newItem(w));
  const id = await invoice(
    app,
    w,
    [{ itemCode: item, qty, rate, warehouse: w.warehouse, ...line }],
    { updateStock: true, ...values },
  );
  return { item, id };
}

/**
 * An invoice stamps the UTC hour (invoice-rules.ts) while a stock entry stamps Vietnam's: a test that issues after an
 * invoice names the hour, or it would fail between 0 and 7 in Vietnam.
 */
export const early = { postingTime: '00:00:01' };

/** A supplier of its own, so the debts and the cash of one test do not reach into another. */
/** The same world with another supplier. */
export async function supplierOf(base: World) {
  return {
    ...base,
    supplier: await create(base.admin, 'supplier', {
      name: `NCC ${randomUUID().slice(0, 8)}`,
    }),
  };
}

export async function issue(w: World, item: string, qty: number) {
  const made = await call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-issue',
        postingDate: today,
      },
      lines: {
        items: [{ values: { itemCode: item, qty, sWarehouse: w.warehouse } }],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  await approve(w, 'stockEntry', made.body.data!.id);
}

export const pay = (w: World, body: Record<string, unknown>) =>
  call(
    w.admin,
    '/purchasing/pay',
    send({ supplier: w.supplier, source: 'cash', date: today, ...body }),
  );
