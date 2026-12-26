// @vitest-environment node
import type { Knex } from 'knex';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import {
  checkSalesChain,
  creditLimitApplies,
  fillSalesChain,
} from '../../server/sales/invoice-chain.js';
import {
  billableLines,
  writeSalesInvoiced,
} from '../../server/sales/invoice-progress.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  connectionOf,
  create,
  rowOf,
  type Row,
} from './accounting-fx-world.js';
import { approve, buildWorld, type World } from './purchasing-cases.js';
import {
  cancel,
  customerOf,
  deliveredFrom,
  invoiceOf,
  link,
  orderOf,
  outputVat,
  salesDepsOf,
  setSelling,
  stocked,
  today,
} from './sales-invoice-cases.js';

/**
 * Bán hàng dot 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md 2, 5, 6): what an approved invoice says of its order and its note, what is
 * left to bill, and the rules of the chain. The invoice type does not declare the new columns yet, so the rows are linked straight in
 * the table and the functions are called as the wiring will call them.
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

const reason = async (run: Promise<unknown>): Promise<string | null> => {
  try {
    await run;
    return null;
  } catch (error) {
    return (error as { reason?: string }).reason ?? String(error);
  }
};

test('an approved invoice tells its order and its note what is billed; a cancel takes it back', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 10);
  const sent = await deliveredFrom(app, w, customer, item, 10, from);

  // The example of the spec (7): 4 of 10 at 100,000 billed from the note; 40 per cent of it, 6 left.
  const invoice = await invoiceOf(w, customer, item, 4, {
    tax: 8,
    taxAccount: await outputVat(app),
  });
  await link(app, invoice, {
    dnDetail: sent.line,
    deliveryNote: sent.note,
    soDetail: from.line,
    salesOrder: from.order,
  });
  await approve(w, 'salesInvoice', invoice);
  await writeSalesInvoiced(connection, invoice, null);
  expect(
    Number((await rowOf(app, 'salesOrderItems', from.line)).invoicedQty),
  ).toBe(4);
  expect(
    Number((await rowOf(app, 'deliveryNoteItems', sent.line)).invoicedQty),
  ).toBe(4);
  expect(
    Number((await rowOf(app, 'deliveryNotes', sent.note)).progressInvoiced),
  ).toBe(40);

  for (const kind of ['salesOrder', 'deliveryNote'] as const) {
    const [one] = await billableLines(connection, {
      kind,
      id: kind === 'salesOrder' ? from.order : sent.note,
    });
    expect(one).toMatchObject({
      qty: 10,
      invoiced: 4,
      drafting: 0,
      remaining: 6,
    });
  }

  // A draft that names the same line takes its share off what is left, unless it is the one being edited.
  const draft = await invoiceOf(w, customer, item, 2);
  await link(app, draft, { dnDetail: sent.line, deliveryNote: sent.note });
  const [reduced] = await billableLines(connection, {
    kind: 'deliveryNote',
    id: sent.note,
  });
  expect(reduced).toMatchObject({ drafting: 2, remaining: 4 });
  const [own] = await billableLines(
    connection,
    { kind: 'deliveryNote', id: sent.note },
    draft,
  );
  expect(own).toMatchObject({ drafting: 0, remaining: 6 });

  // The invoice taken back leaves the order and the note as they were.
  expect((await cancel(w, 'salesInvoice', invoice)).status).toBe(200);
  await writeSalesInvoiced(connection, invoice, null);
  expect(
    Number((await rowOf(app, 'salesOrderItems', from.line)).invoicedQty),
  ).toBe(0);
  expect(
    Number((await rowOf(app, 'deliveryNoteItems', sent.line)).invoicedQty),
  ).toBe(0);
  expect(
    Number((await rowOf(app, 'deliveryNotes', sent.note)).progressInvoiced),
  ).toBe(0);
});

test('the invoice takes what the note and the order say, and does not bill past them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const deps = salesDepsOf(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 10);
  const sent = await deliveredFrom(app, w, customer, item, 10, from);

  // From the note: the order's line, the customer and what the note delivered.
  const header: Row = {};
  const rows: Row[] = [
    {
      itemCode: item,
      itemName: 'x',
      qty: 4,
      conversionFactor: 1,
      rate: 100_000,
      dnDetail: sent.line,
    },
  ];
  const set = await fillSalesChain(connection, deps, header, rows);
  expect(set).toMatchObject({
    customer,
    salesOrder: from.order,
    deliveryNote: sent.note,
    updateStock: false,
  });
  expect(rows[0]).toMatchObject({
    deliveryNote: sent.note,
    soDetail: from.line,
    salesOrder: from.order,
    deliveredQty: 4,
  });
  const check = (input: Row, lines: Row[], extra: Row = {}) =>
    checkSalesChain(connection, deps, {
      header: { customer, postingDate: today, ...input },
      rows: lines,
      id: null,
      overrideRate: false,
      ...extra,
    });
  expect(await check({}, rows)).toEqual([]);

  // Past what is left of the note (10 delivered): refused; the invoice being edited is not counted against itself.
  const first = await invoiceOf(w, customer, item, 7);
  await link(app, first, {
    dnDetail: sent.line,
    deliveryNote: sent.note,
    soDetail: from.line,
    salesOrder: from.order,
  });
  await approve(w, 'salesInvoice', first);
  const six = [{ ...rows[0], qty: 4 }];
  expect(await reason(check({}, six))).toBe('SALES_OVER_INVOICED');
  expect(await check({}, [{ ...rows[0], qty: 3 }])).toEqual([]);

  // An invoice later than the day the goods left is said, not refused (NĐ254/2026 Điều 9).
  const late = await check({ postingDate: '2099-01-01' }, [
    { ...rows[0], qty: 3 },
  ]);
  expect(late.map((one) => one.code)).toEqual(['SALES_LATE_INVOICE']);

  // An invoice that takes the goods out names no note (sales_invoice.py `validate_delivery_note`).
  expect(await reason(check({ updateStock: true }, rows))).toBe(
    'SALES_UPDATE_STOCK_WITH_DN',
  );

  // Stock goods with no note and no stock rows stay in the warehouse: a warning.
  const free: Row[] = [
    {
      itemCode: item,
      itemName: 'x',
      qty: 1,
      conversionFactor: 1,
      rate: 100_000,
    },
  ];
  expect((await check({}, free)).map((one) => one.code)).toEqual([
    'SALES_STOCK_NOT_MOVED',
  ]);
  expect(await reason(check({ updateStock: true }, free))).toBe(
    'SALES_WAREHOUSE_REQUIRED',
  );
  expect(
    await check({ updateStock: true }, [
      { ...free[0], warehouse: w.warehouse },
    ]),
  ).toEqual([]);

  // An order on hold or a closed note takes no invoice.
  const knex = await connection.client<Knex>();
  await knex('sales_orders')
    .where({ id: from.order })
    .update({ status: 'paused' });
  // Goods already delivered are still billed (#290); a row straight from the order, not yet delivered, is refused.
  expect(await reason(check({}, [{ ...rows[0], qty: 3 }]))).toBeNull();
  expect(
    await reason(
      check({}, [{ ...rows[0], qty: 3, deliveryNote: null, dnDetail: null }]),
    ),
  ).toBe('SALES_ORDER_PAUSED_UNDELIVERED');
  await knex('sales_orders')
    .where({ id: from.order })
    .update({ status: 'approved' });
  await knex('delivery_notes')
    .where({ id: sent.note })
    .update({ status: 'closed' });
  expect(await reason(check({}, [{ ...rows[0], qty: 3 }]))).toBe(
    'SALES_DELIVERY_CLOSED',
  );
  await knex('delivery_notes')
    .where({ id: sent.note })
    .update({ status: 'approved' });
  // A note made from an invoice that bills it is not billed by another.
  await knex('delivery_note_items')
    .where({ id: sent.line })
    .update({ against_sales_invoice: first });
  expect(await reason(check({}, [{ ...rows[0], qty: 3 }]))).toBe(
    'SALES_DELIVERY_BILLED',
  );
  await knex('delivery_note_items')
    .where({ id: sent.line })
    .update({ against_sales_invoice: null });
});

test('"an order is required" and "a delivery note is required" are asked of every stock line; a sale with no tax shows none', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const deps = salesDepsOf(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const lines: Row[] = [
    {
      itemCode: item,
      itemName: 'x',
      qty: 1,
      conversionFactor: 1,
      rate: 1,
      warehouse: w.warehouse,
    },
  ];
  const check = (input: Row, rows: Row[], taxes?: Row[]) =>
    checkSalesChain(connection, deps, {
      header: { customer, postingDate: today, ...input },
      rows,
      taxes,
      id: null,
      overrideRate: false,
    });
  await setSelling(w, { soRequired: true });
  try {
    expect(await reason(check({}, lines))).toBe('SALES_ORDER_REQUIRED');
    // A return needs neither.
    expect(await reason(check({ isReturn: true }, lines))).toBeNull();
  } finally {
    await setSelling(w, { soRequired: false });
  }
  await setSelling(w, { dnRequired: true });
  try {
    expect(await reason(check({}, lines))).toBe('SALES_DELIVERY_REQUIRED');
    // An invoice that takes the goods out is its own note.
    expect(await reason(check({ updateStock: true }, lines))).toBeNull();
  } finally {
    await setSelling(w, { dnRequired: false });
  }

  // `taxMode = plain`: no VAT line (NĐ254/2026 Điều 8 khoản 2).
  const knex = await connection.client<Knex>();
  const vat = (await knex('accounts')
    .where({ account_number: '33311' })
    .first('id')) as { id: string };
  expect(vat).toBeDefined();
  const taxes = [{ accountHead: vat.id, rate: 8 }];
  expect(await reason(check({ taxMode: 'plain' }, lines, taxes))).toBe(
    'SALES_TAX_NOT_ALLOWED',
  );
  expect(await reason(check({ taxMode: 'vat' }, lines, taxes))).toBeNull();
  // Bán hàng dot 6: a plain invoice needs a tax industry group on every line.
  expect(await reason(check({ taxMode: 'plain' }, lines, []))).toBe(
    'SALES_TAX_GROUP_REQUIRED',
  );
  const grouped = lines.map((line) => ({
    ...line,
    taxIndustryGroup: 'tax-industry-g1',
  }));
  expect(await reason(check({ taxMode: 'plain' }, grouped, []))).toBeNull();
  // A tax that is not VAT stays.
  const other = (await knex('accounts')
    .where({ account_number: '3332' })
    .first('id')) as { id: string } | undefined;
  if (other)
    expect(
      await reason(
        check({ taxMode: 'plain' }, grouped, [
          { accountHead: other.id, rate: 5 },
        ]),
      ),
    ).toBeNull();
});

test('the credit limit is asked only of an invoice with a free line (sales_invoice.py check_credit_limit)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const connection = connectionOf(app);
  expect(
    await creditLimitApplies(connection, customer, [{ salesOrder: 'a' }]),
  ).toBe(false);
  expect(
    await creditLimitApplies(connection, customer, [{ deliveryNote: 'a' }]),
  ).toBe(false);
  expect(
    await creditLimitApplies(connection, customer, [{ salesOrder: 'a' }, {}]),
  ).toBe(true);
});

test('a price per box that does not divide by its pieces still makes an invoice', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const mark = Math.random().toString(36).slice(2, 8);
  const box = await create(w.admin, 'uom', { name: `Box ${mark}` });
  const item = await create(
    w.admin,
    'item',
    { name: `Tin ${mark}`, uom: w.uom, itemGroup: w.itemGroup },
    { lines: { uoms: [{ values: { uom: box, conversionFactor: 18 } }] } },
  );
  const invoice = await create(
    w.admin,
    'salesInvoice',
    { customer, postingDate: today, dueDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 1,
              uom: box,
              conversionFactor: 18,
              rate: 960_000,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  const [line] = await connectionOf(app)
    .query.selectFrom('salesInvoiceItems')
    .select(['stockUomRate'])
    .where('documentId', '=', invoice)
    .execute<Row>();
  expect(Number(line.stockUomRate)).toBeCloseTo(960_000 / 18, 8);
});
