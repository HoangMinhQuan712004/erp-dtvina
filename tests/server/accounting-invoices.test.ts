// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { expect } from 'vitest';

import {
  sweepOverdue,
  setPurchaseHold,
} from '../../server/accounting/invoices.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { journalReferencesToken } from '../../server/accounting/journal-references.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * The sales and the purchase invoice (accounting-plan.md, B6b) on the real types: saved with their derived fields, approved into
 * the ledger, returned, paid in part by a journal entry, cancelled; the checks refuse with their own reasons and name the cell.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
const PASSWORD = 'Member-test-123!';
/** The tests run on any day: dates are built from today and the year it falls in. */
const TODAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
const YEAR = Number(TODAY.slice(0, 4));
const shift = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
type Session = Awaited<ReturnType<typeof signIn>>;

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
interface Reply {
  status: number;
  body: {
    data?: Record<string, unknown> & { id: string };
    error?: {
      reason: string;
      message?: string;
      fieldViolations?: { field: string }[];
      metadata?: {
        location?: { field: string; line?: string; row?: number };
      };
    };
  };
}
async function call(
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
const amount = (value: unknown) => Number(value ?? 0);
const reasonOf = (reply: Reply) => reply.body.error?.reason;

interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  vatOut: string;
  vatIn: string;
  customer: string;
  supplier: string;
  itemA: string;
  itemB: string;
  salesTax: string;
  purchaseTax: string;
  half: string;
}
let built: Promise<World> | undefined;
const create = async (
  admin: Session,
  type: string,
  values: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<string> => {
  const reply = await call(
    admin,
    `/documents/${type}/records`,
    send({ values, ...withItemCode(type, extra) }),
  );
  if (reply.status !== 201)
    throw new Error(
      `${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`,
    );
  return reply.body.data!.id;
};

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
        .status,
    ).toBe(200);
    for (const year of [YEAR - 1, YEAR])
      await create(admin, 'fiscalYear', {
        name: String(year),
        yearStartDate: `${year}-01-01`,
        yearEndDate: `${year}-12-31`,
      });
    const connection = connectionOf(app);
    const rows = await connection.query
      .selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    const vatOut = await create(admin, 'account', {
      name: 'VAT phải nộp',
      accountNumber: '211',
      parentAccount: acc['2'],
      accountType: 'tax',
    });
    const vatIn = await create(admin, 'account', {
      name: 'VAT được khấu trừ',
      accountNumber: '115',
      parentAccount: acc['11'],
      accountType: 'tax',
    });
    const customer = await create(admin, 'customer', { name: 'Khách A' });
    const supplier = await create(admin, 'supplier', {
      name: 'Nhà cung cấp B',
    });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const itemA = await create(admin, 'item', {
      name: `Bút ${mark}`,
      uom,
      itemGroup,
      // About the books, not stock: a stock item billed with no warehouse would be goods on their way.
      isStockItem: false,
    });
    const itemB = await create(admin, 'item', {
      name: `Vở ${mark}`,
      uom,
      itemGroup,
      // About the books, not stock: a stock item billed with no warehouse would be goods on their way.
      isStockItem: false,
    });
    const salesTax = await create(
      admin,
      'salesTaxesAndChargesTemplate',
      { name: `VAT bán ${mark}` },
      {
        lines: {
          taxes: [
            {
              values: {
                chargeType: 'onNetTotal',
                accountHead: vatOut,
                rate: 10,
                description: 'VAT 10%',
              },
            },
          ],
        },
      },
    );
    const purchaseTax = await create(
      admin,
      'purchaseTaxesAndChargesTemplate',
      { name: `VAT mua ${mark}` },
      {
        lines: {
          taxes: [
            {
              values: {
                chargeType: 'onNetTotal',
                accountHead: vatIn,
                rate: 10,
                description: 'VAT 10%',
                category: 'total',
                addDeductTax: 'add',
              },
            },
          ],
        },
      },
    );
    const term = await create(admin, 'paymentTerm', {
      name: `Một nửa ${mark}`,
      invoicePortion: 50,
      dueDateBasedOn: 'daysAfterInvoiceDate',
      creditDays: 15,
    });
    const later = await create(admin, 'paymentTerm', {
      name: `Nửa sau ${mark}`,
      invoicePortion: 50,
      dueDateBasedOn: 'daysAfterInvoiceDate',
      creditDays: 45,
    });
    const half = await create(
      admin,
      'paymentTermsTemplate',
      { name: `50/50 ${mark}` },
      {
        lines: {
          terms: [
            { values: { paymentTerm: term } },
            { values: { paymentTerm: later } },
          ],
        },
      },
    );
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({
            name: 'stranger',
            username,
            email: `${username}@example.test`,
            password: PASSWORD,
          }),
        )
      ).status,
    ).toBe(201);
    return {
      admin,
      stranger: await signIn(testApp, { username, password: PASSWORD }),
      acc,
      vatOut,
      vatIn,
      customer,
      supplier,
      itemA,
      itemB,
      salesTax,
      purchaseTax,
      half,
    };
  })();
  return built;
}

type Kind = 'salesInvoice' | 'purchaseInvoice';
const TABLES = {
  salesInvoice: 'salesInvoices',
  purchaseInvoice: 'purchaseInvoices',
} as const;
const LINE_TABLES = {
  salesInvoice: {
    items: 'salesInvoiceItems',
    taxes: 'salesInvoiceTaxes',
    schedule: 'salesInvoicePaymentSchedule',
    details: 'salesInvoiceItemWiseTaxDetails',
  },
  purchaseInvoice: {
    items: 'purchaseInvoiceItems',
    taxes: 'purchaseInvoiceTaxes',
    schedule: 'purchaseInvoicePaymentSchedule',
    details: 'purchaseInvoiceItemWiseTaxDetails',
  },
} as const;

interface Row {
  [key: string]: unknown;
}
const itemRow = (item: string, qty: number, rate: number, extra: Row = {}) => ({
  values: { itemCode: item, qty, rate, ...extra },
});

/** Saves an invoice; `values` are header values, `items` the rows. */
function save(
  w: World,
  kind: Kind,
  values: Row,
  items: Row[],
  extra: Row = {},
): Promise<Reply> {
  const party =
    kind === 'salesInvoice'
      ? { customer: w.customer }
      : { supplier: w.supplier };
  return call(
    w.admin,
    `/documents/${kind}/records`,
    send({
      values: { postingDate: `${YEAR}-06-15`, ...party, ...values },
      lines: { items, ...extra },
    }),
  );
}
const step = (
  w: World,
  kind: Kind,
  id: string,
  name: string,
  body: unknown = {},
) =>
  call(
    w.admin,
    `/documents/${kind}/records/${id}/transitions/${name}`,
    send(body),
  );
const header = (app: Application, kind: Kind, id: string) =>
  connectionOf(app)
    .query.selectFrom(TABLES[kind])
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow<Row>();
const linesOf = (app: Application, table: string, id: string) =>
  connectionOf(app)
    .query.selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
const ledgerOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .orderBy('sort')
    .execute<Row>();
const net = (rows: Row[]) =>
  rows.reduce((sum, row) => sum + amount(row.debit) - amount(row.credit), 0);

test('a sales invoice is saved with its totals, tax, schedule and words, then approved into the ledger', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await save(
    w,
    'salesInvoice',
    {
      taxesAndCharges: w.salesTax,
      paymentTermsTemplate: w.half,
      postingDate: TODAY,
    },
    [itemRow(w.itemA, 3, 100_000), itemRow(w.itemB, 2, 55_555)],
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  expect(String(made.body.data!.number)).toMatch(
    new RegExp(`^HDB-${YEAR}-\\d{5}$`, 'u'),
  );
  const head = await header(app, 'salesInvoice', id);
  expect(amount(head.total)).toBe(411_110);
  expect(amount(head.netTotal)).toBe(411_110);
  expect(amount(head.totalTaxesAndCharges)).toBe(41_111);
  expect(amount(head.grandTotal)).toBe(452_221);
  expect(amount(head.outstandingAmount)).toBe(452_221);
  expect(head.paymentStatus).toBe('draft');
  expect(head.customerName).toBe('Khách A');
  expect(head.debitTo).toBe(w.acc['113']);
  expect(String(head.inWords)).toContain('đồng');
  const items = await linesOf(app, LINE_TABLES.salesInvoice.items, id);
  expect(items.map((row) => amount(row.amount))).toEqual([300_000, 111_110]);
  expect(items[0].incomeAccount).toBe(w.acc['31']);
  const taxes = await linesOf(app, LINE_TABLES.salesInvoice.taxes, id);
  expect(taxes).toHaveLength(1);
  expect(amount(taxes[0].taxAmount)).toBe(41_111);
  const schedule = await linesOf(app, LINE_TABLES.salesInvoice.schedule, id);
  expect(schedule.map((row) => amount(row.paymentAmount))).toEqual([
    226_110, 226_111,
  ]);
  expect(String(head.dueDate).slice(0, 10)).toBe(shift(TODAY, 45));
  const details = await linesOf(app, LINE_TABLES.salesInvoice.details, id);
  expect(details).toHaveLength(2);
  expect((await step(w, 'salesInvoice', id, 'submit')).body.data).toMatchObject(
    {
      status: 'approved',
    },
  );
  const posted = await ledgerOf(app, id);
  // `voucher_detail_no`: each income line carries the id of the item row it came from; the receivable and the tax have none.
  expect(
    posted
      .filter((row) => row.account === w.acc['31'])
      .map((row) => row.voucherDetailNo),
  ).toEqual(items.map((row) => row.id));
  expect(
    posted.find((row) => row.account === w.acc['113'])?.voucherDetailNo,
  ).toBeNull();
  expect(net(posted)).toBe(0);
  const receivable = posted.find((row) => row.account === w.acc['113']);
  expect(amount(receivable?.debit)).toBe(452_221);
  expect(receivable).toMatchObject({
    partyType: 'customer',
    party: w.customer,
  });
  expect(
    posted
      .filter((row) => row.account === w.acc['31'])
      .map((row) => amount(row.credit)),
  ).toEqual([300_000, 111_110]);
  expect(amount(posted.find((row) => row.account === w.vatOut)?.credit)).toBe(
    41_111,
  );
  const after = await header(app, 'salesInvoice', id);
  expect(after.paymentStatus).toBe('unpaid');
  expect(amount(after.outstandingAmount)).toBe(452_221);
  expect(after.postingStatus).toBe('posted');
});

/** Saved and approved (and so posted): the id. */
async function approved(
  w: World,
  kind: Kind,
  values: Row,
  items: Row[],
  extra: Row = {},
): Promise<string> {
  const made = await save(w, kind, values, items, extra);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await step(w, kind, made.body.data!.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return made.body.data!.id;
}
const settings = (w: World, body: Row) =>
  call(w.admin, '/accounting/settings', send(body, 'PUT'));
const journalLine = (
  account: string,
  side: 'debit' | 'credit',
  value: number,
  extra: Row = {},
) => ({
  values: {
    account,
    [side === 'debit' ? 'debitInAccountCurrency' : 'creditInAccountCurrency']:
      value,
    ...extra,
  },
});
/** An approved journal entry that pays `value` of an invoice: cash in, receivable out (or the reverse for a supplier). */
async function pay(
  w: World,
  kind: Kind,
  invoice: string,
  value: number,
): Promise<string> {
  const sales = kind === 'salesInvoice';
  const party = sales
    ? { party: w.customer, partyType: 'customer' }
    : { party: w.supplier, partyType: 'supplier' };
  const reference = { referenceType: kind, referenceName: invoice };
  const lines = sales
    ? [
        journalLine(w.acc['111'], 'debit', value),
        journalLine(w.acc['113'], 'credit', value, { ...party, ...reference }),
      ]
    : [
        journalLine(w.acc['21'], 'debit', value, { ...party, ...reference }),
        journalLine(w.acc['111'], 'credit', value),
      ];
  const made = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: `${YEAR}-06-20` },
      lines: { accounts: lines },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await call(
    w.admin,
    `/documents/journalEntry/records/${made.body.data!.id}/transitions/submit`,
    send({}),
  );
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return made.body.data!.id;
}

test('a journal entry pays part of an invoice, which becomes Partly Paid, its schedule follows, and a full payment makes it Paid', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approved(
    w,
    'salesInvoice',
    {
      taxesAndCharges: w.salesTax,
      paymentTermsTemplate: w.half,
      postingDate: TODAY,
    },
    [itemRow(w.itemA, 3, 100_000), itemRow(w.itemB, 2, 55_555)],
  );
  expect((await header(app, 'salesInvoice', id)).paymentStatus).toBe('unpaid');
  await pay(w, 'salesInvoice', id, 200_000);
  const part = await header(app, 'salesInvoice', id);
  expect(amount(part.outstandingAmount)).toBe(252_221);
  expect(part.paymentStatus).toBe('partlyPaid');
  const rows = await linesOf(app, LINE_TABLES.salesInvoice.schedule, id);
  expect(rows.map((row) => amount(row.outstanding))).toEqual([26_110, 226_111]);
  expect(rows.map((row) => amount(row.paidAmount))).toEqual([200_000, 0]);
  await pay(w, 'salesInvoice', id, 252_221);
  const done = await header(app, 'salesInvoice', id);
  expect(amount(done.outstandingAmount)).toBe(0);
  expect(done.paymentStatus).toBe('paid');
  const settled = await linesOf(app, LINE_TABLES.salesInvoice.schedule, id);
  expect(settled.map((row) => amount(row.outstanding))).toEqual([0, 0]);
});

test('a price that includes the tax, an additional discount and a second tax row on the first are all computed', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const tax = (rate: number, extra: Row = {}) => ({
    values: {
      chargeType: 'onNetTotal',
      accountHead: w.vatOut,
      rate,
      description: `VAT ${rate}%`,
      ...extra,
    },
  });
  // The price of 110 000 holds a 10% tax: net 100 000, tax 10 000, nothing added on top.
  const included = await approved(
    w,
    'salesInvoice',
    {},
    [itemRow(w.itemA, 1, 110_000)],
    { taxes: [tax(10, { includedInPrintRate: true })] },
  );
  let head = await header(app, 'salesInvoice', included);
  expect(amount(head.netTotal)).toBe(100_000);
  expect(amount(head.totalTaxesAndCharges)).toBe(10_000);
  expect(amount(head.grandTotal)).toBe(110_000);
  expect(net(await ledgerOf(app, included))).toBe(0);
  // 10% off the net total of 200 000, then 10% tax on what is left.
  const discounted = await approved(
    w,
    'salesInvoice',
    { additionalDiscountPercentage: 10, applyDiscountOn: 'netTotal' },
    [itemRow(w.itemA, 2, 100_000)],
    { taxes: [tax(10)] },
  );
  head = await header(app, 'salesInvoice', discounted);
  expect(amount(head.discountAmount)).toBe(20_000);
  expect(amount(head.netTotal)).toBe(180_000);
  expect(amount(head.totalTaxesAndCharges)).toBe(18_000);
  expect(amount(head.grandTotal)).toBe(198_000);
  // A second row of 2% on the total of the first: 10 000, then 2% of 110 000.
  const stacked = await approved(
    w,
    'salesInvoice',
    {},
    [itemRow(w.itemA, 1, 100_000)],
    {
      taxes: [
        tax(10),
        // Another account: the rate of an item is looked up by the account head, as in ERPNext.
        tax(2, {
          chargeType: 'onPreviousRowTotal',
          rowId: 1,
          accountHead: w.vatIn,
        }),
      ],
    },
  );
  head = await header(app, 'salesInvoice', stacked);
  expect(amount(head.totalTaxesAndCharges)).toBe(12_200);
  expect(amount(head.grandTotal)).toBe(112_200);
  const posted = await ledgerOf(app, stacked);
  expect(net(posted)).toBe(0);
  expect(amount(posted.find((row) => row.account === w.vatOut)?.credit)).toBe(
    10_000,
  );
  expect(amount(posted.find((row) => row.account === w.vatIn)?.credit)).toBe(
    2_200,
  );
});

test('a return with the original keeps its own negative outstanding, or pays the original down when it does not keep it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const original = await approved(
    w,
    'salesInvoice',
    { taxesAndCharges: w.salesTax, postingDate: `${YEAR}-05-01` },
    [itemRow(w.itemA, 3, 100_000)],
  );
  const first = await header(app, 'salesInvoice', original);
  expect(amount(first.grandTotal)).toBe(330_000);
  const returnOf = (extra: Row, qty = -1) =>
    save(
      w,
      'salesInvoice',
      {
        isReturn: true,
        returnAgainst: original,
        taxesAndCharges: w.salesTax,
        postingDate: `${YEAR}-06-01`,
        ...extra,
      },
      [itemRow(w.itemA, qty, 100_000)],
    );
  // Keeps its own outstanding (the default): the original is untouched, the return owes -110 000.
  const own = await returnOf({});
  expect({ status: own.status, error: own.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const ownId = own.body.data!.id;
  const draft = await header(app, 'salesInvoice', ownId);
  expect(amount(draft.grandTotal)).toBe(-110_000);
  expect(draft.updateOutstandingForSelf).toBeTruthy();
  expect(
    await linesOf(app, LINE_TABLES.salesInvoice.schedule, ownId),
  ).toHaveLength(0);
  expect((await step(w, 'salesInvoice', ownId, 'submit')).status).toBe(200);
  const posted = await ledgerOf(app, ownId);
  expect(net(posted)).toBe(0);
  expect(
    amount(posted.find((row) => row.account === w.acc['113'])?.credit),
  ).toBe(110_000);
  expect(amount(posted.find((row) => row.account === w.acc['31'])?.debit)).toBe(
    100_000,
  );
  expect(amount(posted.find((row) => row.account === w.vatOut)?.debit)).toBe(
    10_000,
  );
  const returned = await header(app, 'salesInvoice', ownId);
  expect(amount(returned.outstandingAmount)).toBe(-110_000);
  expect(returned.paymentStatus).toBe('return');
  expect(
    amount((await header(app, 'salesInvoice', original)).outstandingAmount),
  ).toBe(330_000);
  // Does not keep it: the amount comes off the original, the return itself owes nothing.
  const other = await returnOf({ updateOutstandingForSelf: false });
  const otherId = other.body.data!.id;
  expect((await step(w, 'salesInvoice', otherId, 'submit')).status).toBe(200);
  expect(
    amount((await header(app, 'salesInvoice', otherId)).outstandingAmount),
  ).toBe(0);
  expect(
    amount((await header(app, 'salesInvoice', original)).outstandingAmount),
  ).toBe(220_000);
  const against = (await ledgerOf(app, otherId)).find(
    (row) => row.account === w.acc['113'],
  );
  expect(against).toMatchObject({ againstVoucher: original });
  // Cancelling it gives the amount back.
  expect(
    (await step(w, 'salesInvoice', otherId, 'cancel', { reason: 'x' })).status,
  ).toBe(200);
  expect(
    amount((await header(app, 'salesInvoice', original)).outstandingAmount),
  ).toBe(330_000);
  expect((await header(app, 'salesInvoice', otherId)).paymentStatus).toBe(
    'cancelled',
  );
});

test('a return is checked against the invoice it returns', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const original = await approved(
    w,
    'salesInvoice',
    { postingDate: `${YEAR}-05-01` },
    [itemRow(w.itemA, 3, 100_000)],
  );
  const back = (extra: Row, items: Row[]) =>
    save(
      w,
      'salesInvoice',
      {
        isReturn: true,
        returnAgainst: original,
        postingDate: `${YEAR}-06-01`,
        ...extra,
      },
      items,
    );
  const tooMany = await back({}, [itemRow(w.itemA, -4, 100_000)]);
  expect(reasonOf(tooMany)).toBe('ACCOUNTING_SI_RETURN_QTY_EXCEEDED');
  expect(tooMany.body.error?.metadata?.location).toMatchObject({
    field: 'qty',
    line: 'items',
    row: 1,
  });
  expect(reasonOf(await back({}, [itemRow(w.itemA, 1, 100_000)]))).toBe(
    'ACCOUNTING_SI_RETURN_QTY_POSITIVE',
  );
  expect(reasonOf(await back({}, [itemRow(w.itemB, -1, 100_000)]))).toBe(
    'ACCOUNTING_SI_RETURN_ITEM_NOT_FOUND',
  );
  expect(reasonOf(await back({}, [itemRow(w.itemA, -1, 120_000)]))).toBe(
    'ACCOUNTING_SI_RETURN_RATE_EXCEEDED',
  );
  expect(
    reasonOf(
      await back({ postingDate: `${YEAR}-04-01` }, [
        itemRow(w.itemA, -1, 100_000),
      ]),
    ),
  ).toBe('ACCOUNTING_SI_RETURN_DATE_BEFORE_ORIGINAL');
  const stranger = await create(w.admin, 'customer', { name: 'Khách khác' });
  expect(
    reasonOf(
      await back({ customer: stranger }, [itemRow(w.itemA, -1, 100_000)]),
    ),
  ).toBe('ACCOUNTING_SI_RETURN_PARTY_MISMATCH');
  const draft = await save(w, 'salesInvoice', {}, [itemRow(w.itemA, 1, 1)]);
  expect(
    reasonOf(
      await save(
        w,
        'salesInvoice',
        { isReturn: true, returnAgainst: draft.body.data!.id },
        [itemRow(w.itemA, -1, 1)],
      ),
    ),
  ).toBe('ACCOUNTING_SI_RETURN_AGAINST_NOT_APPROVED');
  // A return that is more than what is still owed keeps its own outstanding whatever was asked (accounts_controller.py:199).
  await pay(w, 'salesInvoice', original, 250_000);
  const big = await back({ updateOutstandingForSelf: false }, [
    itemRow(w.itemA, -2, 100_000),
  ]);
  expect({ status: big.status, error: big.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(
    (await header(app, 'salesInvoice', big.body.data!.id))
      .updateOutstandingForSelf,
  ).toBeTruthy();
  // A return with no original is allowed.
  const free = await save(w, 'salesInvoice', { isReturn: true }, [
    itemRow(w.itemA, -1, 50_000),
  ]);
  expect({ status: free.status, error: free.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(
    amount((await header(app, 'salesInvoice', free.body.data!.id)).grandTotal),
  ).toBe(-50_000);
});

test('a debit note may have no quantity, an opening invoice has no schedule, a cancelled invoice reverses its entries', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(
    reasonOf(await save(w, 'salesInvoice', {}, [itemRow(w.itemA, 0, 5_000)])),
  ).toBe('ACCOUNTING_SI_QTY_ZERO');
  const note = await save(
    w,
    'salesInvoice',
    { isDebitNote: true, taxesAndCharges: w.salesTax },
    [itemRow(w.itemA, 0, 5_000)],
  );
  expect({ status: note.status, error: note.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(
    amount((await header(app, 'salesInvoice', note.body.data!.id)).grandTotal),
  ).toBe(5_500);
  expect(
    reasonOf(
      await save(w, 'salesInvoice', { isDebitNote: true, isReturn: true }, [
        itemRow(w.itemA, 0, 1),
      ]),
    ),
  ).toBe('ACCOUNTING_SI_DEBIT_NOTE_AND_RETURN');
  const opening = await approved(
    w,
    'salesInvoice',
    {
      isOpening: true,
      paymentTermsTemplate: w.half,
      dueDate: `${YEAR}-03-31`,
      postingDate: `${YEAR}-01-02`,
    },
    // An opening invoice books to a balance sheet account, not to income (general_ledger.py `validate_opening`).
    [itemRow(w.itemA, 1, 700_000, { incomeAccount: w.acc['51'] })],
  );
  const head = await header(app, 'salesInvoice', opening);
  expect(head.paymentTermsTemplate).toBeNull();
  expect(String(head.dueDate).slice(0, 10)).toBe(`${YEAR}-03-31`);
  expect(
    await linesOf(app, LINE_TABLES.salesInvoice.schedule, opening),
  ).toHaveLength(0);
  expect(
    (await ledgerOf(app, opening)).every(
      (row) => row.isOpening === true || row.isOpening === 1,
    ),
  ).toBe(true);
  // Cancel.
  const id = await approved(
    w,
    'salesInvoice',
    { taxesAndCharges: w.salesTax },
    [itemRow(w.itemA, 1, 100_000)],
  );
  expect(
    (await step(w, 'salesInvoice', id, 'cancel', { reason: 'x' })).status,
  ).toBe(200);
  const after = await ledgerOf(app, id);
  expect(after).toHaveLength(6);
  expect(net(after)).toBe(0);
  const cancelled = await header(app, 'salesInvoice', id);
  expect(cancelled.paymentStatus).toBe('cancelled');
  expect(cancelled.postingStatus).toBe('reversed');
  expect(amount(cancelled.outstandingAmount)).toBe(0);
});

test('the money follows the rounding method of System Settings', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const grand = async () => {
    const made = await save(
      w,
      'salesInvoice',
      { taxesAndCharges: w.salesTax },
      [itemRow(w.itemA, 1, 105)],
    );
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    return amount(
      (await header(app, 'salesInvoice', made.body.data!.id)).grandTotal,
    );
  };
  // System Settings.rounding_method, saved on `/settings/system`.
  const rounding = (roundingMethod: string) =>
    call(w.admin, '/settings/system', send({ roundingMethod }, 'PUT'));
  expect((await rounding('commercial')).status).toBe(200);
  expect(await grand()).toBe(116);
  expect((await rounding('bankers')).status).toBe(200);
  expect(await grand()).toBe(115);
  expect(reasonOf(await rounding('floor'))).toBeTruthy();
});

test('a purchase invoice posts expense and tax to the payable account, pays at once, and can be put on hold', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approved(
    w,
    'purchaseInvoice',
    {
      taxesAndCharges: w.purchaseTax,
      billNo: 'HD-001',
      billDate: TODAY,
      postingDate: TODAY,
    },
    [itemRow(w.itemA, 10, 20_000)],
  );
  const head = await header(app, 'purchaseInvoice', id);
  expect(String(head.number)).toMatch(new RegExp(`^HDM-${YEAR}-\\d{5}$`, 'u'));
  expect(amount(head.grandTotal)).toBe(220_000);
  expect(head.creditTo).toBe(w.acc['21']);
  expect(head.paymentStatus).toBe('unpaid');
  expect(amount(head.outstandingAmount)).toBe(220_000);
  const posted = await ledgerOf(app, id);
  expect(net(posted)).toBe(0);
  expect(
    amount(posted.find((row) => row.account === w.acc['21'])?.credit),
  ).toBe(220_000);
  expect(amount(posted.find((row) => row.account === w.acc['41'])?.debit)).toBe(
    200_000,
  );
  expect(amount(posted.find((row) => row.account === w.vatIn)?.debit)).toBe(
    20_000,
  );
  // The schedule counts from the supplier's invoice date.
  const rows = await linesOf(app, LINE_TABLES.purchaseInvoice.schedule, id);
  expect(rows).toHaveLength(1);
  expect(String(head.dueDate).slice(0, 10)).toBe(TODAY);
  // A hold: until a date, then released; the journal reference learns of it.
  const connection = connectionOf(app);
  const references = app.container.resolve(journalReferencesToken);
  await connection.transaction((tx) =>
    setPurchaseHold(tx, id, {
      onHold: true,
      releaseDate: `${YEAR + 1}-01-31`,
      holdComment: 'đối chiếu',
    }),
  );
  const read = (await references
    .get('purchaseInvoice')!
    .read(connection, id)) as Row;
  expect(read).toMatchObject({
    kind: 'invoice',
    approved: true,
    party: w.supplier,
    partyAccount: w.acc['21'],
  });
  expect(read.blockedUntil).toBe(`${YEAR + 1}-01-31`);
  expect(amount(read.outstanding)).toBe(220_000);
  await connection.transaction((tx) =>
    setPurchaseHold(tx, id, { onHold: false }),
  );
  expect(
    ((await references.get('purchaseInvoice')!.read(connection, id)) as Row)
      .blockedUntil,
  ).toBeNull();
  // Paying at once: the payable is debited again and the cash account credited; nothing is left to pay.
  const paid = await approved(
    w,
    'purchaseInvoice',
    {
      taxesAndCharges: w.purchaseTax,
      isPaid: true,
      cashBankAccount: w.acc['111'],
    },
    [itemRow(w.itemB, 1, 100_000)],
  );
  const cash = await header(app, 'purchaseInvoice', paid);
  expect(amount(cash.paidAmount)).toBe(110_000);
  expect(amount(cash.outstandingAmount)).toBe(0);
  expect(cash.paymentStatus).toBe('paid');
  const entries = await ledgerOf(app, paid);
  expect(net(entries)).toBe(0);
  expect(
    amount(entries.find((row) => row.account === w.acc['111'])?.credit),
  ).toBe(110_000);
  expect(
    amount(
      entries.find(
        (row) => row.account === w.acc['21'] && amount(row.debit) > 0,
      )?.debit,
    ),
  ).toBe(110_000);
  // The package still writes the single row ERPNext writes for a paid invoice, and nothing of it is outstanding.
  const paidRows = await linesOf(
    app,
    LINE_TABLES.purchaseInvoice.schedule,
    paid,
  );
  expect(paidRows.reduce((sum, row) => sum + amount(row.outstanding), 0)).toBe(
    0,
  );
});

test('the checks of an invoice refuse with their own reason and name the cell', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const refused = async (
    reply: Reply,
    reason: string,
    field?: string,
    line?: string,
    row?: number,
  ) => {
    expect({ reason: reasonOf(reply), error: reply.body.error }).toMatchObject({
      reason,
    });
    expect(reply.status).toBeGreaterThanOrEqual(400);
    if (field)
      expect(reply.body.error?.metadata?.location).toMatchObject({
        field,
        ...(line ? { line, row } : {}),
      });
  };
  const one = [itemRow(w.itemA, 1, 1_000)];
  await refused(
    await save(w, 'salesInvoice', { customer: null }, one),
    'ACCOUNTING_SI_PARTY_REQUIRED',
    'customer',
  );
  await refused(
    await save(w, 'salesInvoice', {}, []),
    'ACCOUNTING_SI_ITEMS_REQUIRED',
  );
  await refused(
    await save(w, 'salesInvoice', {}, [itemRow(w.itemA, 0, 1_000)]),
    'ACCOUNTING_SI_QTY_ZERO',
    'qty',
    'items',
    1,
  );
  await refused(
    await save(w, 'salesInvoice', { postingDate: `${YEAR + 2}-03-01` }, one),
    'ACCOUNTING_SI_NO_FISCAL_YEAR',
    'postingDate',
  );
  await refused(
    await save(w, 'salesInvoice', {}, [itemRow(w.itemA, -1, 100)]),
    'ACCOUNTING_SI_NEGATIVE_TOTAL',
    'grandTotal',
  );
  await refused(
    await save(w, 'salesInvoice', { debitTo: w.acc['31'] }, one),
    'ACCOUNTING_SI_ACCOUNT_INVALID',
    'debitTo',
  );
  await refused(
    await save(w, 'salesInvoice', {}, [
      itemRow(w.itemA, 1, 1_000, { incomeAccount: w.acc['113'] }),
    ]),
    'ACCOUNTING_SI_ACCOUNT_SAME_AS_ITEM',
    'incomeAccount',
    'items',
    1,
  );
  await refused(
    await save(w, 'salesInvoice', {}, one, {
      taxes: [
        {
          values: {
            chargeType: 'onPreviousRowTotal',
            rowId: 1,
            accountHead: w.vatOut,
            rate: 5,
          },
        },
      ],
    }),
    'ACCOUNTING_SI_TAX_ROW_REFERENCE_FIRST_ROW',
    'rowId',
    'taxes',
    1,
  );
  await refused(
    await save(w, 'salesInvoice', { discountAmount: 5_000 }, one),
    'ACCOUNTING_SI_DISCOUNT_EXCEEDS_TOTAL',
    'discountAmount',
  );
  await refused(
    await save(w, 'salesInvoice', {}, one, {
      advances: [{ values: { allocatedAmount: 10 } }],
    }),
    'ACCOUNTING_SI_ADVANCE_REFERENCE_REQUIRED',
    'referenceName',
    'advances',
    1,
  );
  await refused(
    await save(w, 'salesInvoice', {}, one, {
      paymentSchedule: [
        { values: { dueDate: `${YEAR}-07-01`, paymentAmount: 500 } },
        { values: { dueDate: `${YEAR}-07-01`, paymentAmount: 500 } },
      ],
    }),
    'ACCOUNTING_SI_PAYMENT_SCHEDULE_DUPLICATE_DUE_DATE',
    'dueDate',
    'paymentSchedule',
    2,
  );
  await refused(
    await save(w, 'salesInvoice', {}, one, {
      paymentSchedule: [
        { values: { dueDate: `${YEAR}-07-01`, paymentAmount: 400 } },
      ],
    }),
    'ACCOUNTING_SI_PAYMENT_SCHEDULE_TOTAL',
  );
  await refused(
    await save(w, 'salesInvoice', { dueDate: `${YEAR}-06-01` }, one),
    'ACCOUNTING_SI_DUE_DATE_BEFORE_POSTING',
    'dueDate',
  );
  const limited = await create(w.admin, 'item', {
    name: `Hàng giới hạn ${randomUUID().slice(0, 4)}`,
    uom: (
      await connectionOf(app)
        .query.selectFrom('items')
        .select(['uom'])
        .where('id', '=', w.itemA)
        .executeTakeFirstOrThrow<Row>()
    ).uom,
    itemGroup: (
      await connectionOf(app)
        .query.selectFrom('items')
        .select(['itemGroup'])
        .where('id', '=', w.itemA)
        .executeTakeFirstOrThrow<Row>()
    ).itemGroup,
    maxDiscount: 10,
  });
  await refused(
    await save(w, 'salesInvoice', {}, [
      itemRow(limited, 1, 1_000, { discountPercentage: 20 }),
    ]),
    'ACCOUNTING_SI_DISCOUNT_ABOVE_MAX',
    'discountPercentage',
    'items',
    1,
  );
  const blocked = await create(w.admin, 'customer', {
    name: 'Khách bị giữ',
    onHold: true,
    holdReason: 'nợ',
  });
  await refused(
    await save(w, 'salesInvoice', { customer: blocked }, one),
    'ACCOUNTING_SI_PARTY_BLOCKED',
    'customer',
  );
  // Purchase.
  const buy = [itemRow(w.itemA, 1, 1_000)];
  await refused(
    await save(w, 'purchaseInvoice', { supplier: null }, buy),
    'ACCOUNTING_PI_PARTY_REQUIRED',
    'supplier',
  );
  await refused(
    await save(
      w,
      'purchaseInvoice',
      { isPaid: true, cashBankAccount: w.acc['31'] },
      buy,
    ),
    'ACCOUNTING_PI_PAID_ACCOUNT_REQUIRED',
    'cashBankAccount',
  );
  await refused(
    await save(
      w,
      'purchaseInvoice',
      { isPaid: true, cashBankAccount: w.acc['111'], paidAmount: 5_000 },
      buy,
    ),
    'ACCOUNTING_PI_PAID_AMOUNT_EXCEEDS',
    'paidAmount',
  );
  await refused(
    await save(w, 'purchaseInvoice', { onHold: true }, buy),
    'ACCOUNTING_PI_HOLD_NOT_APPROVED',
    'onHold',
  );
  expect(
    (await settings(w, { checkSupplierInvoiceUniqueness: true })).status,
  ).toBe(200);
  expect(
    (await save(w, 'purchaseInvoice', { billNo: 'DUP-1' }, buy)).status,
  ).toBe(201);
  await refused(
    await save(w, 'purchaseInvoice', { billNo: 'DUP-1' }, buy),
    'ACCOUNTING_PI_BILL_NO_DUPLICATE',
    'billNo',
  );
  expect(
    (await settings(w, { checkSupplierInvoiceUniqueness: false })).status,
  ).toBe(200);
});

test('the hold route holds an approved purchase invoice and releases it, and refuses the signed-out and the person with no grant', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const id = await approved(
    w,
    'purchaseInvoice',
    { taxesAndCharges: w.purchaseTax, billNo: 'HD-HOLD', billDate: TODAY, postingDate: TODAY },
    [itemRow(w.itemA, 1, 50_000)],
  );
  const url = `/accounting/invoices/purchaseInvoice/${id}/hold`;
  const blocked = async (): Promise<unknown> =>
    (
      (await app.container
        .resolve(journalReferencesToken)
        .get('purchaseInvoice')!
        .read(connectionOf(app), id)) as Row
    ).blockedUntil;

  // Signed out: 401. A person with no grant on the type: 403, and nothing is held.
  expect(
    (await request(url, send({ onHold: true }))).status,
  ).toBe(401);
  expect((await call(w.stranger, url, send({ onHold: true }))).status).toBe(403);
  expect(await blocked()).toBeNull();

  // Held until a later date, then released.
  const until = `${YEAR + 1}-01-31`;
  const held = await call(
    w.admin,
    url,
    send({ onHold: true, releaseDate: until, holdComment: 'đối chiếu' }),
  );
  expect(held.status).toBe(200);
  expect(await blocked()).toBe(until);
  const released = await call(w.admin, url, send({ onHold: false }));
  expect(released.status).toBe(200);
  expect(await blocked()).toBeNull();

  // Who held it and who released it is in the audit trail, in the same transaction: the date and the reason are the changes.
  const trail = (
    await connectionOf(app)
      .query.selectFrom('auditEvents')
      .select(['action', 'actorId', 'changes', 'objectLabel'])
      .where('objectType', '=', 'purchaseInvoice')
      .where('objectId', '=', id)
      .where('action', 'in', ['accounting.invoiceHold', 'accounting.invoiceRelease'])
      .execute<Row>()
  ).map((row) => ({
    action: row.action,
    actorId: row.actorId,
    changes:
      typeof row.changes === 'string' ? JSON.parse(row.changes) : row.changes,
  }));
  const fieldsOf = (row: (typeof trail)[number]) =>
    (row.changes as { fields?: Record<string, { from: unknown; to: unknown }> })
      .fields ?? {};
  const detailsOf = (row: (typeof trail)[number]) =>
    (row.changes as { details?: Record<string, unknown> }).details ?? {};
  const heldRow = trail.find((row) => row.action === 'accounting.invoiceHold');
  expect(heldRow, 'the hold left a row').toBeDefined();
  expect(heldRow!.actorId).toBeTruthy();
  expect(detailsOf(heldRow!)).toEqual({ releaseDate: until, reason: 'đối chiếu' });
  expect(fieldsOf(heldRow!).releaseDate?.to).toBe(until);
  expect(fieldsOf(heldRow!).holdComment?.to).toBe('đối chiếu');
  const releasedRow = trail.find(
    (row) => row.action === 'accounting.invoiceRelease',
  );
  expect(releasedRow, 'the release left a row').toBeDefined();
  expect(releasedRow!.actorId).toBeTruthy();
  // A release says what was held, and until when.
  expect(detailsOf(releasedRow!)).toEqual({ releaseDate: until, reason: 'đối chiếu' });
  expect(fieldsOf(releasedRow!).releaseDate).toEqual({ from: until, to: null });
  expect(fieldsOf(releasedRow!).holdComment).toEqual({
    from: 'đối chiếu',
    to: null,
  });

  // A release date that is not after today is refused on its own cell.
  const past = await call(
    w.admin,
    url,
    send({ onHold: true, releaseDate: shift(TODAY, -1) }),
  );
  expect(past.status).toBe(400);
  expect(past.body.error?.metadata?.location?.field).toBe('releaseDate');
  expect(await blocked()).toBeNull();

  // "Change Release Date" (add-e1): an invoice that is not held cannot have its date changed; a held one moves the date only.
  const notHeld = await call(
    w.admin,
    url,
    send({ onHold: true, releaseDate: until, changeRelease: true }),
  );
  expect(notHeld.status).toBe(400);
  expect(await blocked()).toBeNull();
  expect(
    (await call(w.admin, url, send({ onHold: true, releaseDate: until, holdComment: 'giữ' }))).status,
  ).toBe(200);
  const later = `${YEAR + 1}-02-28`;
  expect(
    (await call(w.admin, url, send({ onHold: true, releaseDate: later, changeRelease: true }))).status,
  ).toBe(200);
  expect(await blocked()).toBe(later);
  const reason = await connectionOf(app)
    .query.selectFrom('purchaseInvoices')
    .select(['holdComment'])
    .where('id', '=', id)
    .executeTakeFirst<{ holdComment: string | null }>();
  expect(reason?.holdComment).toBe('giữ');
  const pastChange = await call(
    w.admin,
    url,
    send({ onHold: true, releaseDate: shift(TODAY, -1), changeRelease: true }),
  );
  expect(pastChange.status).toBe(400);
  expect(await blocked()).toBe(later);
});

test('the invoice API needs a signed-in person with the permission', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  for (const kind of ['salesInvoice', 'purchaseInvoice'] as const) {
    expect((await request(`/documents/${kind}/records`)).status).toBe(401);
    // A person with no grant on the type neither reads nor writes a record.
    expect(
      (
        await call(
          w.stranger,
          `/documents/${kind}/records`,
          send({
            values: { postingDate: `${YEAR}-06-15` },
            lines: { items: [] },
          }),
        )
      ).status,
    ).toBe(403);
    expect((await call(w.admin, `/documents/${kind}/records`)).status).toBe(
      200,
    );
  }
});

test('the daily sweep turns an unpaid invoice that fell due into Overdue, once', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approved(
    w,
    'salesInvoice',
    { postingDate: `${YEAR - 1}-06-10`, taxesAndCharges: w.salesTax },
    [itemRow(w.itemA, 1, 100_000)],
  );
  // Posted after its due date: it is Overdue at once.
  expect((await header(app, 'salesInvoice', id)).paymentStatus).toBe('overdue');
  const connection = connectionOf(app);
  await connection.query
    .updateTable('salesInvoices')
    .set({ paymentStatus: 'unpaid' })
    .where('id', '=', id)
    .execute();
  const first = await connection.transaction((tx) => sweepOverdue(tx));
  expect(first.changed).toBeGreaterThanOrEqual(1);
  expect((await header(app, 'salesInvoice', id)).paymentStatus).toBe('overdue');
  const again = await connection.transaction((tx) => sweepOverdue(tx));
  expect(again.changed).toBe(0);
  // Paid in full it leaves the sweep.
  await pay(w, 'salesInvoice', id, 110_000);
  expect((await header(app, 'salesInvoice', id)).paymentStatus).toBe('paid');
});
