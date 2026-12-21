// @vitest-environment node
import type { Knex } from 'knex';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { checkSalesChain } from '../../server/sales/invoice-chain.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  entries,
  stockRows,
  type World,
} from './purchasing-cases.js';
import {
  customerOf,
  deliveredFrom,
  invoiceOf,
  link,
  orderOf,
  salesDepsOf,
  setSelling,
  stocked,
  today,
} from './sales-invoice-cases.js';

/**
 * Bán hàng dot 3, phase 2 (docs/design/ban-hang-fields/dot-3-hoa-don.md 3, 4.3, 5, 6): the invoice wired into the app. The customer's
 * "allow invoices without an order / a note" boxes, the credit limit asked only of a free line, the stock written by the approver (the
 * frozen date holds), and an order's delivered quantity that a delivery note does not erase.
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

const million = 1_000_000;

test('a customer with the box on is let off the order and the note that the settings ask for (so_dn_required)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const deps = salesDepsOf(app);
  const item = await stocked(app, w, 10);
  const plain = await customerOf(w);
  const exempt = await customerOf(w);
  const knex = await connection.client<Knex>();
  await knex('customers')
    .where({ id: exempt })
    .update({ so_required: true, dn_required: true });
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
  const check = (customer: string) =>
    checkSalesChain(connection, deps, {
      header: { customer, postingDate: today },
      rows: lines,
      id: null,
      overrideRate: false,
    });
  await setSelling(w, { soRequired: true, dnRequired: true });
  try {
    expect(await reason(check(plain))).toBe('SALES_ORDER_REQUIRED');
    expect(await reason(check(exempt))).toBeNull();
  } finally {
    await setSelling(w, { soRequired: false, dnRequired: false });
  }
  await setSelling(w, { dnRequired: true });
  try {
    expect(await reason(check(plain))).toBe('SALES_DELIVERY_REQUIRED');
    expect(await reason(check(exempt))).toBeNull();
  } finally {
    await setSelling(w, { dnRequired: false });
  }
});

test('the credit limit at an invoice: a free line is checked, lines of an order are not, a customer let through at the order is', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const item = await stocked(app, w, 10);
  const limited = async (bypass: boolean) =>
    create(
      w.admin,
      'customer',
      { name: `Hạn mức ${bypass ? 'bypass' : 'plain'}` },
      {
        lines: {
          creditLimits: [
            {
              values: {
                creditLimit: 50 * million,
                bypassCreditLimitCheck: bypass,
              },
            },
          ],
        },
      },
    );
  const attempt = async (customer: string, linked: boolean) => {
    const invoice = await invoiceOf(w, customer, item, 1, {
      rate: 60 * million,
    });
    if (linked) {
      const from = await orderOf(app, w, customer, item, 1);
      await link(app, invoice, { salesOrder: from.order, soDetail: from.line });
    }
    const done = await step(w.admin, 'salesInvoice', invoice, 'submit');
    return {
      status: done.status,
      reason: (done.body.error as { reason?: string } | undefined)?.reason,
    };
  };

  // 1. A line with neither an order nor a note: the limit is asked, 60 million is over 50.
  const free = await attempt(await limited(false), false);
  expect(free.reason).toBe('ACCOUNTING_CREDIT_LIMIT_EXCEEDED');
  // 2. The same sum billed from an order: already inside what the customer owes, not asked again.
  const fromOrder = await attempt(await limited(false), true);
  expect(fromOrder).toEqual({ status: 200, reason: undefined });
  // 3. A customer whose limit is let through at the order has it asked at the invoice, order or not.
  const bypassed = await attempt(await limited(true), true);
  expect(bypassed.reason).toBe('ACCOUNTING_CREDIT_LIMIT_EXCEEDED');
});

test('the stock of an invoice is written by the approver: the frozen date of the stock holds for it as for a note', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const invoice = await invoiceOf(w, customer, item, 1);
  await link(app, invoice, { warehouse: w.warehouse }, { updateStock: true });
  const before = (await knex('stock_settings').first('stock_frozen_upto')) as
    { stock_frozen_upto: string | null } | undefined;
  await knex('stock_settings').update({ stock_frozen_upto: today });
  try {
    const refused = await step(w.admin, 'salesInvoice', invoice, 'submit');
    expect(
      (refused.body.error as { reason?: string } | undefined)?.reason,
    ).toBe('ACCOUNTING_STOCK_FROZEN');
    // Nothing stayed: no stock row, no entry, the invoice is still a draft.
    expect(
      await rowCount(knex, 'stock_ledger_entries', { voucher_no: invoice }),
    ).toBe(0);
    expect(
      (
        (await knex('sales_invoices')
          .where({ id: invoice })
          .first('status')) as { status: string }
      ).status,
    ).toBe('draft');
  } finally {
    await knex('stock_settings').update({
      stock_frozen_upto: before?.stock_frozen_upto ?? null,
    });
  }
  await approve(w, 'salesInvoice', invoice);
  expect(
    await rowCount(knex, 'stock_ledger_entries', { voucher_no: invoice }),
  ).toBe(1);
});

const rowCount = async (
  knex: Knex,
  table: string,
  where: Record<string, unknown>,
): Promise<number> =>
  Number(
    (
      (await knex(table).where(where).count({ n: '*' }).first()) as {
        n: number | string;
      }
    ).n,
  );

test('a delivery note approved after an invoice that took the goods out does not erase what the invoice added to the order', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const from = await orderOf(app, w, customer, item, 10);
  const delivered = async (): Promise<number> =>
    Number(
      (
        (await connection.query
          .selectFrom('salesOrderItems')
          .select(['deliveredQty'])
          .where('id', '=', from.line)
          .executeTakeFirstOrThrow<Row>()) as Row
      ).deliveredQty,
    );

  // An invoice from the order takes 3 out of the warehouse itself.
  const invoice = await invoiceOf(w, customer, item, 3);
  await link(
    app,
    invoice,
    { salesOrder: from.order, soDetail: from.line, warehouse: w.warehouse },
    { updateStock: true },
  );
  await approve(w, 'salesInvoice', invoice);
  expect(await delivered()).toBe(3);

  // A note of 2 from the same order is approved after it: the order has delivered 5, not 2.
  await deliveredFrom(app, w, customer, item, 2, from);
  expect(await delivered()).toBe(5);

  // Cancelling the invoice takes its 3 back and keeps the note's 2.
  expect((await step(w.admin, 'salesInvoice', invoice, 'cancel')).status).toBe(
    200,
  );
  expect(await delivered()).toBe(2);
});

test('with Kế toán off an invoice that takes the goods out moves the stock and enters the same lines underneath, with no VAT line', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const connection = connectionOf(app);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  await books(app, true, w.admin);
  try {
    const invoice = await invoiceOf(w, customer, item, 2);
    await link(app, invoice, { warehouse: w.warehouse }, { updateStock: true });
    await approve(w, 'salesInvoice', invoice);
    expect(await stockRows(app, invoice)).toEqual(['-2 x 0']);
    const knex = await connection.client<Knex>();
    // Kế toán off only hides the books: the entries are written underneath, the same as with it on (editions-hidden-accounting).
    expect(await entries(app, invoice)).toEqual([
      '131 D 200000',
      '156 C 160000',
      '511 C 200000',
      '632 D 160000',
    ]);
    const head = (await knex('sales_invoices')
      .where({ id: invoice })
      .first('cost_of_goods')) as {
      cost_of_goods: string | number;
    };
    expect(Number(head.cost_of_goods)).toBe(160_000);
  } finally {
    await books(app, false, w.admin);
  }
});

test('the sources of an invoice are the notes and orders with something left to bill, and only theirs', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const other = await customerOf(w);
  const item = await stocked(app, w, 10);
  const from = await orderOf(app, w, customer, item, 10);
  const note = await deliveredFrom(app, w, customer, item, 4, from);
  const read = async (query: string) =>
    (await call(w.admin, `/sales/invoiceSources?${query}`)).body.data as {
      notes: { id: string; lines: { qty: number }[] }[];
      orders: { id: string; lines: { qty: number }[] }[];
    };
  const found = await read(`customer=${customer}`);
  expect(found.notes.map((one) => one.id)).toEqual([note.note]);
  expect(found.notes[0]?.lines.map((line) => line.qty)).toEqual([4]);
  // The order still has the whole 10 to bill, the delivered part included (billed from the note or from the order, never twice).
  expect(found.orders.map((one) => one.id)).toEqual([from.order]);
  expect(found.orders[0]?.lines.map((line) => line.qty)).toEqual([10]);
  // A note named by "Tạo ▾" gives its customer's and only itself.
  const one = await read(`from=deliveryNote:${note.note}`);
  expect(one.notes.map((entry) => entry.id)).toEqual([note.note]);
  expect(one.orders).toEqual([]);
  expect(await read(`customer=${other}`)).toEqual({ notes: [], orders: [] });
});

test('the notices of a saved invoice say the goods did not move, and need the right to view it', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const from = await orderOf(app, w, customer, item, 5);
  const invoice = await invoiceOf(w, customer, item, 2);
  await link(app, invoice, { salesOrder: from.order, soDetail: from.line });
  const read = async (id: string) =>
    (await call(w.admin, `/sales/invoiceNotices?id=${id}`)).body.data as {
      warnings: { code: string; row?: number }[];
      notes: unknown[];
      undelivered: unknown;
    };
  const notices = await read(invoice);
  // An order's line, no note and no stock taken out: said, not refused.
  expect(notices.warnings.map((one) => one.code)).toContain(
    'SALES_STOCK_NOT_MOVED',
  );
  expect(notices.notes).toEqual([]);
  expect(notices.undelivered).toBeNull();
});
