// @vitest-environment node
import type { Knex } from 'knex';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import {
  beforeSalesInvoiceCancel,
  ensureStockPosted,
  salesCostLines,
  salesStockHooks,
  writeInvoiceCost,
  type SalesStockDeps,
} from '../../server/sales/invoice-stock.js';
import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, rowOf } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  entries,
  periodic,
  stockRows,
  type World,
} from './purchasing-cases.js';
import {
  customerOf,
  invoiceOf,
  link,
  outputVat,
  rowsOf,
  salesDepsOf,
  stocked,
} from './sales-invoice-cases.js';

/**
 * Bán hàng dot 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md 4, 7), TT99: the entries of the revenue of an invoice, and the stock rows
 * and cost lines of one that takes the goods out (`updateStock`). The cost lines are read the way the builder will append them.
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

const stockDeps = (app: App): SalesStockDeps => ({
  ...salesDepsOf(app),
  stock: () => app.container.resolve(stockLedgerServiceToken),
});

/** `632 D 160000` for each cost line, sorted. */
async function costOf(app: App, id: string): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const out: string[] = [];
  for (const line of await salesCostLines(connectionOf(app), id)) {
    const account = (await knex('accounts')
      .where({ id: String(line.account) })
      .first('account_number')) as { account_number: string };
    const debit = Number(line.debit ?? 0);
    const credit = Number(line.credit ?? 0);
    out.push(
      `${account.account_number} ${debit ? `D ${debit}` : `C ${credit}`}`,
    );
  }
  return out.sort();
}

test('the example of the spec: 4 of 10 at 200,000 with 8 per cent VAT enters 131 / 511 / 33311, and a plain invoice has no VAT line', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const taxed = await invoiceOf(w, customer, item, 4, { rate: 200_000, tax: 8, taxAccount: await outputVat(app) });
  await approve(w, 'salesInvoice', taxed);
  expect(await entries(app, taxed)).toEqual([
    '131 D 864000',
    '33311 C 64000',
    '511 C 800000',
  ]);
  expect((await rowOf(app, 'salesInvoices', taxed)).taxMode).toBe('vat');

  // Nợ 131 / Có 511 for the whole sum when no VAT line stands on it (phương án B, TT99 TK 511 1.5.1: "không tách ngay được số thuế").
  const plain = await invoiceOf(w, customer, item, 4, { rate: 200_000 });
  await approve(w, 'salesInvoice', plain);
  expect(await entries(app, plain)).toEqual(['131 D 800000', '511 C 800000']);
});

test('an invoice that takes the goods out writes the stock rows when it is approved, once, and enters Nợ 632 / Có 156 into the general ledger', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const deps = stockDeps(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const invoice = await invoiceOf(w, customer, item, 2, {
    tax: 8,
    taxAccount: await outputVat(app),
  });
  await link(app, invoice, { warehouse: w.warehouse }, { updateStock: true });
  await approve(w, 'salesInvoice', invoice);
  expect(await stockRows(app, invoice)).toEqual(['-2 x 0']);
  // A repost builds the lines again and must not write the rows twice.
  await ensureStockPosted(deps, connection, invoice, null);
  expect(await stockRows(app, invoice)).toEqual(['-2 x 0']);

  // The entries are in the ledger through the real approval: the revenue and the cost of goods, line by line (TT99).
  expect(await entries(app, invoice)).toEqual([
    '131 D 216000',
    '156 C 160000',
    '33311 C 16000',
    '511 C 200000',
    '632 D 160000',
  ]);
  const head = await rowOf(app, 'salesInvoices', invoice);
  expect(Number(head.costOfGoods)).toBe(160_000);
  expect(Number((await rowsOf(app, invoice))[0].incoming_rate)).toBe(80_000);
  // The same number a second time: the cost is read from the live rows.
  await writeInvoiceCost(connection, invoice);
  expect(Number((await rowOf(app, 'salesInvoices', invoice)).costOfGoods)).toBe(160_000);

  // Taken back by a cancel: the rows go, and with them the cost lines.
  const hooks = salesStockHooks(deps, () => null);
  await hooks.afterCancel(connection, { id: invoice }, { type: 'salesInvoice' }, {
    actorId: null,
  });
  expect(await stockRows(app, invoice)).toEqual([]);
  expect(await costOf(app, invoice)).toEqual([]);
});

test('under periodic inventory the stock moves and no cost is entered in the period', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  await periodic(app, true);
  try {
    const invoice = await invoiceOf(w, customer, item, 3);
    await link(app, invoice, { warehouse: w.warehouse }, { updateStock: true });
    await approve(w, 'salesInvoice', invoice);
    expect(await stockRows(app, invoice)).toEqual(['-3 x 0']);
    expect(await costOf(app, invoice)).toEqual([]);
    // Periodic: only the revenue is entered.
    expect(await entries(app, invoice)).toEqual(['131 D 300000', '511 C 300000']);
  } finally {
    await periodic(app, false);
  }
});

test('an invoice that does not take goods out, and a return, write no stock rows', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const invoice = await invoiceOf(w, customer, item, 1);
  await link(app, invoice, { warehouse: w.warehouse });
  await approve(w, 'salesInvoice', invoice);
  await ensureStockPosted(stockDeps(app), connection, invoice, null);
  expect(await stockRows(app, invoice)).toEqual([]);
  const knex = await connection.client<Knex>();
  // A return that does not take the goods back writes no stock row either: the goods come back on a return delivery note.
  await knex('sales_invoices')
    .where({ id: invoice })
    .update({ update_stock: false, is_return: true });
  await ensureStockPosted(stockDeps(app), connection, invoice, null);
  expect(await stockRows(app, invoice)).toEqual([]);
  // Bán hàng dot 4 (dot-4-tra-hang.md 2.2): a return that DOES take the goods back (`updateStock`) puts them into the warehouse, as
  // ERPNext's sales invoice with update_stock does for a return (positive quantity, at the cost of the row it returns). This row
  // names no source row, so it comes back at no cost; the cost of a real source row is held in sales-return-invoice.test.ts.
  await knex('sales_invoices')
    .where({ id: invoice })
    .update({ update_stock: true, is_return: true });
  await ensureStockPosted(stockDeps(app), connection, invoice, null);
  expect(await stockRows(app, invoice)).toEqual(['1 x 0']);
});

test('an invoice with a return standing on it is not cancelled before the return', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const invoice = await invoiceOf(w, customer, item, 1);
  await approve(w, 'salesInvoice', invoice);
  const back = await invoiceOf(w, customer, item, 1);
  const knex = await connection.client<Knex>();
  await knex('sales_invoices')
    .where({ id: back })
    .update({ is_return: true, return_against: invoice });
  let reason: string | undefined;
  try {
    await beforeSalesInvoiceCancel(connection, invoice);
  } catch (error) {
    reason = (error as { reason?: string }).reason;
  }
  expect(reason).toBe('SALES_HAS_NEXT_DOC');
  await knex('sales_invoices').where({ id: back }).update({ status: 'cancelled' });
  await beforeSalesInvoiceCancel(connection, invoice);
});
