// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { authorizationToken } from '@nocobase/app-plugin-authorization';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * Accounting audit A, item A2 (docs/design/accounting-audit-a.md): the discounts an invoice books to their own accounts, the
 * advances `only_include_allocated_payments` leaves out, the due date held against the payment terms, the rules nobody had a test for
 * (rounded total, ignore default terms template, margin), and root accounts made by hand. The numbers are ERPNext's: the three
 * discount cases are `test_additional_discount_for_sales_invoice_with_discount_accounting_enabled` and the `is_cash_or_non_trade_discount`
 * posting of `sales_invoice/services/gl_composer.py:89`.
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
interface Row {
  [key: string]: unknown;
}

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
      metadata?: Record<string, unknown>;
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
const ok = (reply: Reply) =>
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: reply.status < 300 ? reply.status : 200,
    error: undefined,
  });

interface World {
  admin: Session;
  controller: Session;
  acc: Record<string, string>;
  customer: string;
  supplier: string;
  item: string;
  salesTax: string;
  purchaseTax: string;
  half: string;
  discountAccount: string;
  otherAccount: string;
}
let built: Promise<World> | undefined;
const create = async (
  admin: Session,
  type: string,
  values: Row,
  extra: Row = {},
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
    const discountAccount = await create(admin, 'account', {
      name: 'Chiết khấu bán hàng',
      accountNumber: '45',
      parentAccount: acc['4'],
    });
    const otherAccount = await create(admin, 'account', {
      name: 'Chi phí khác',
      accountNumber: '46',
      parentAccount: acc['4'],
    });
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
    Object.assign(acc, { '211': vatOut, '115': vatIn });
    const customer = await create(admin, 'customer', { name: 'Khách A2' });
    const supplier = await create(admin, 'supplier', {
      name: 'Nhà cung cấp A2',
    });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const item = await create(admin, 'item', {
      name: `Bút ${mark}`,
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
    const first = await create(admin, 'paymentTerm', {
      name: `Một nửa ${mark}`,
      invoicePortion: 50,
      dueDateBasedOn: 'daysAfterInvoiceDate',
      creditDays: 15,
    });
    const second = await create(admin, 'paymentTerm', {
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
            { values: { paymentTerm: first } },
            { values: { paymentTerm: second } },
          ],
        },
      },
    );
    // A person who holds the credit controller role of Accounts Settings.
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'creditControllerA2',
      grants: [
        {
          resource: { type: 'settings', id: 'accounting.settings' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    const username = `controller${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const made = await admin.fetch(
      '/users',
      send({
        name: 'controller',
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(made.status).toBe(201);
    const { data } = (await made.json()) as { data: { id: string } };
    for (const role of ['root', 'creditControllerA2'])
      await authz.permissionSets.assign({
        permissionSet: role,
        subject: { type: 'user', id: data.id },
      });
    return {
      admin,
      controller: await signIn(testApp, { username, password: PASSWORD }),
      acc,
      customer,
      supplier,
      item,
      salesTax,
      purchaseTax,
      half,
      discountAccount,
      otherAccount,
    };
  })();
  return built;
}

type Kind = 'salesInvoice' | 'purchaseInvoice';
const step = (
  w: World,
  type: string,
  id: string,
  name: string,
  body: unknown = name === 'cancel' ? { reason: 'test' } : {},
) =>
  call(
    w.admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
const row = (app: Application, table: string, id: string): Promise<Row> =>
  connectionOf(app)
    .query.selectFrom(table)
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
const settings = (w: World, body: Row) =>
  call(w.admin, '/accounting/settings', send(body, 'PUT'));

/** Saves an invoice with one item row (`item` extra values) and the header `values`; the reply. */
function save(
  w: World,
  kind: Kind,
  rate: number,
  values: Row = {},
  item: Row = {},
  session: Session = w.admin,
  extra: Row = {},
): Promise<Reply> {
  const party =
    kind === 'salesInvoice'
      ? { customer: w.customer }
      : { supplier: w.supplier };
  return call(
    session,
    `/documents/${kind}/records`,
    send({
      values: { postingDate: `${YEAR}-06-15`, ...party, ...values },
      lines: {
        items: [{ values: { itemCode: w.item, qty: 1, rate, ...item } }],
        ...extra,
      },
    }),
  );
}
async function approve(
  w: World,
  kind: Kind,
  rate: number,
  values: Row = {},
  item: Row = {},
): Promise<string> {
  const made = await save(w, kind, rate, values, item);
  ok(made);
  ok(await step(w, kind, made.body.data!.id, 'submit'));
  return made.body.data!.id;
}
/** The live ledger lines of a voucher as `[account number, 'D' | 'C', amount]`, in order. */
async function ledger(
  app: Application,
  w: World,
  id: string,
): Promise<[string, 'D' | 'C', number][]> {
  const byId = new Map(
    Object.entries(w.acc).map(([number, key]) => [key, number]),
  );
  byId.set(w.discountAccount, '45');
  byId.set(w.otherAccount, '46');
  const rows = await connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .orderBy('sort')
    .execute<Row>();
  return rows
    .filter((entry) => !entry.isCancelled)
    .map((entry) => [
      byId.get(String(entry.account)) ?? String(entry.account),
      amount(entry.debit) ? 'D' : 'C',
      amount(entry.debit) || amount(entry.credit),
    ]);
}
const sorted = (lines: [string, string, number][]) =>
  [...lines].sort((a, b) => a[0].localeCompare(b[0]) || a[2] - b[2]);
const net = (lines: [string, string, number][]) =>
  lines.reduce(
    (sum, [, side, value]) => sum + (side === 'D' ? value : -value),
    0,
  );

test('a cash or non-trade discount is booked to its own account: the invoice approves and the books balance', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const values = {
    taxesAndCharges: w.salesTax,
    applyDiscountOn: 'grandTotal',
    discountAmount: 110_000,
    isCashOrNonTradeDiscount: true,
  };
  // Without an account the discount has nowhere to go; ERPNext asks nothing at the cell and refuses only when posting, where
  // "debit and credit are not equal" (gl_composer.py:100-114). The draft saves, approving it is refused.
  const unbooked = await save(w, 'salesInvoice', 1_000_000, values);
  ok(unbooked);
  const stuck = await step(w, 'salesInvoice', unbooked.body.data!.id, 'submit');
  expect(stuck.status).toBeGreaterThanOrEqual(400);
  // With discount accounting on, the account is mandatory while the invoice has a discount (selling_settings.py:195-225).
  ok(await settings(w, { enableDiscountAccounting: true }));
  try {
    const refused = await save(w, 'salesInvoice', 1_000_000, {
      taxesAndCharges: w.salesTax,
      applyDiscountOn: 'grandTotal',
      discountAmount: 110_000,
    });
    expect(refused.status).toBe(400);
    expect(reasonOf(refused)).toBe('ACCOUNTING_SI_DISCOUNT_ACCOUNT_REQUIRED');
    expect(refused.body.error?.fieldViolations?.[0]?.field).toBe(
      'additionalDiscountAccount',
    );
  } finally {
    ok(await settings(w, { enableDiscountAccounting: false }));
  }
  // The flag with no discount asks for no account.
  ok(
    await save(w, 'salesInvoice', 1_000_000, {
      ...values,
      discountAmount: 0,
    }),
  );

  const id = await approve(w, 'salesInvoice', 1_000_000, {
    ...values,
    additionalDiscountAccount: w.discountAccount,
  });
  const head = await row(app, 'salesInvoices', id);
  // The discount lowers what the customer owes; the income and the tax keep the full amount.
  expect(amount(head.netTotal)).toBe(1_000_000);
  expect(amount(head.totalTaxesAndCharges)).toBe(100_000);
  expect(amount(head.grandTotal)).toBe(990_000);
  expect(amount(head.baseDiscountAmount)).toBe(110_000);
  const lines = await ledger(app, w, id);
  expect(sorted(lines)).toEqual(
    sorted([
      ['113', 'D', 990_000],
      ['45', 'D', 110_000],
      ['211', 'C', 100_000],
      ['31', 'C', 1_000_000],
    ]),
  );
  expect(net(lines)).toBe(0);
  expect(amount((await row(app, 'salesInvoices', id)).outstandingAmount)).toBe(
    990_000,
  );
  // Cancelling takes every line back.
  ok(await step(w, 'salesInvoice', id, 'cancel'));
  expect(await ledger(app, w, id)).toEqual([]);
});

test('discount accounting (the sales setting): the invoice discount is debited to its account and the income keeps the full amount, in every state of the rows', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  ok(await settings(w, { enableDiscountAccounting: true }));
  try {
    // ERPNext: a row of 100, tax 10 %, a 20 % discount on the grand total, to its discount account:
    // VAT 10 (Cr), Debtors 88 (Dr), Discount 22 (Dr), Sales 100 (Cr). Here in thousands.
    const id = await approve(w, 'salesInvoice', 100_000, {
      taxesAndCharges: w.salesTax,
      applyDiscountOn: 'grandTotal',
      additionalDiscountPercentage: 20,
      additionalDiscountAccount: w.discountAccount,
    });
    const head = await row(app, 'salesInvoices', id);
    expect(amount(head.grandTotal)).toBe(88_000);
    const expected = sorted([
      ['211', 'C', 10_000],
      ['113', 'D', 88_000],
      ['45', 'D', 22_000],
      ['31', 'C', 100_000],
    ]);
    expect(sorted(await ledger(app, w, id))).toEqual(expected);

    // "Update after submit": the discount account is changed and the entries are posted again.
    const patch = (account: string) =>
      call(
        w.admin,
        `/documents/salesInvoice/records/${id}`,
        send({ values: { additionalDiscountAccount: account } }, 'PATCH'),
      );
    ok(await patch(w.otherAccount));
    expect(sorted(await ledger(app, w, id))).toEqual(
      sorted([
        ['211', 'C', 10_000],
        ['113', 'D', 88_000],
        ['46', 'D', 22_000],
        ['31', 'C', 100_000],
      ]),
    );
    // ERPNext's last step: no row holds a distributed discount (an invoice made before it was kept): the income is the row's amount.
    await connectionOf(app)
      .query.updateTable('salesInvoiceItems')
      .set({ distributedDiscountAmount: 0 })
      .where('documentId', '=', id)
      .execute();
    ok(await patch(w.discountAccount));
    expect(sorted(await ledger(app, w, id))).toEqual(expected);
  } finally {
    await settings(w, { enableDiscountAccounting: false });
  }
});

test('discount accounting: a row discount is debited to the discount account of the row and credited back to income', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const row2 = {
    qty: 2,
    priceListRate: 100_000,
    discountAmount: 10_000,
    discountAccount: w.discountAccount,
  };
  ok(await settings(w, { enableDiscountAccounting: true }));
  let withSetting: string;
  try {
    withSetting = await approve(
      w,
      'salesInvoice',
      90_000,
      { taxesAndCharges: w.salesTax },
      row2,
    );
    const head = await row(app, 'salesInvoices', withSetting);
    expect(amount(head.grandTotal)).toBe(198_000);
    // Income 180,000 for the row and 2 × 10,000 more, the discount debited: ERPNext `_append_item_discount_gl_entries`.
    const lines = await ledger(app, w, withSetting);
    expect(sorted(lines)).toEqual(
      sorted([
        ['113', 'D', 198_000],
        ['211', 'C', 18_000],
        ['31', 'C', 180_000],
        ['45', 'D', 20_000],
        ['31', 'C', 20_000],
      ]),
    );
    expect(net(lines)).toBe(0);
  } finally {
    await settings(w, { enableDiscountAccounting: false });
  }
  // The setting off: the same invoice books no discount line.
  const without = await approve(
    w,
    'salesInvoice',
    90_000,
    { taxesAndCharges: w.salesTax },
    row2,
  );
  expect(sorted(await ledger(app, w, without))).toEqual(
    sorted([
      ['113', 'D', 198_000],
      ['211', 'C', 18_000],
      ['31', 'C', 180_000],
    ]),
  );
});

test('discount accounting is a sales setting: a purchase invoice posts as it always did', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  ok(await settings(w, { enableDiscountAccounting: true }));
  try {
    const id = await approve(
      w,
      'purchaseInvoice',
      50_000,
      { taxesAndCharges: w.purchaseTax },
      { priceListRate: 60_000, discountAmount: 10_000 },
    );
    const lines = await ledger(app, w, id);
    // The payable, the input tax and the one expense line: no discount line, whatever the setting.
    expect(lines).toHaveLength(3);
    expect(lines).toContainEqual(['21', 'C', 55_000]);
    expect(lines).toContainEqual(['115', 'D', 5_000]);
    expect(
      lines.filter(([, side, value]) => side === 'D' && value === 50_000),
    ).toHaveLength(1);
    expect(net(lines)).toBe(0);
  } finally {
    await settings(w, { enableDiscountAccounting: false });
  }
});

test('only_include_allocated_payments: the advances an invoice takes by itself leave out a payment that no order names', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const fresh = await create(w.admin, 'customer', {
    name: 'Khách trả trước A2',
  });
  const paid = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: `${YEAR}-06-10`,
        paidAmount: 300_000,
        partyType: 'customer',
        party: fresh,
        paidTo: w.acc['111'],
      },
      lines: { references: [], deductions: [] },
    }),
  );
  ok(paid);
  ok(await step(w, 'paymentEntry', paid.body.data!.id, 'submit'));

  // The flag on: no payment is taken (the invoice has no order), the payment keeps its money.
  const skipped = await save(w, 'salesInvoice', 500_000, {
    customer: fresh,
    allocateAdvancesAutomatically: true,
    onlyIncludeAllocatedPayments: true,
  });
  ok(skipped);
  expect(
    await linesOf(app, 'salesInvoiceAdvances', skipped.body.data!.id),
  ).toHaveLength(0);
  // "Get advances" shows the same.
  const listed = await call(
    w.admin,
    `/accounting/invoices/salesInvoice/${skipped.body.data!.id}/advances`,
  );
  expect(listed.body.data).toEqual([]);

  // The flag off: the same invoice takes it.
  const taken = await save(w, 'salesInvoice', 500_000, {
    customer: fresh,
    allocateAdvancesAutomatically: true,
  });
  ok(taken);
  const advances = await linesOf(
    app,
    'salesInvoiceAdvances',
    taken.body.data!.id,
  );
  expect(advances.map((advance) => amount(advance.allocatedAmount))).toEqual([
    300_000,
  ]);
});

test('a due date typed beyond the payment terms is refused, and the credit controller is only told', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  ok(await settings(w, { creditController: 'creditControllerA2' }));
  try {
    const day = `${YEAR}-06-15`;
    const items = { taxesAndCharges: w.salesTax, paymentTermsTemplate: w.half };
    // The template allows the invoice date + 45 days.
    const refused = await save(w, 'salesInvoice', 100_000, {
      ...items,
      dueDate: shift(day, 60),
    });
    expect(refused.status).toBe(400);
    expect(reasonOf(refused)).toBe('ACCOUNTING_SI_DUE_DATE_BEYOND_TERMS');
    expect(refused.body.error?.fieldViolations?.[0]?.field).toBe('dueDate');
    expect(refused.body.error?.metadata).toMatchObject({
      allowedDate: shift(day, 45),
      daysOver: 15,
    });
    // Before the invoice date: refused too (it used to be replaced by the template's date without a word).
    const before = await save(w, 'salesInvoice', 100_000, {
      ...items,
      dueDate: shift(day, -3),
    });
    expect(reasonOf(before)).toBe('ACCOUNTING_SI_DUE_DATE_BEFORE_POSTING');
    // Inside the terms: kept, and the schedule holds the template's rows.
    const fine = await save(w, 'salesInvoice', 100_000, {
      ...items,
      dueDate: shift(day, 45),
    });
    ok(fine);
    // A purchase invoice goes by the supplier invoice date.
    const purchase = await save(w, 'purchaseInvoice', 100_000, {
      paymentTermsTemplate: w.half,
      billDate: shift(day, -10),
      dueDate: shift(day, 40),
    });
    expect(reasonOf(purchase)).toBe('ACCOUNTING_PI_DUE_DATE_BEYOND_TERMS');

    // The credit controller may go past the terms: saved, and the note is there to read.
    const allowed = await save(
      w,
      'salesInvoice',
      100_000,
      { ...items, dueDate: shift(day, 60) },
      {},
      w.controller,
    );
    ok(allowed);
    const notes = await call(
      w.controller,
      `/accounting/invoices/salesInvoice/${allowed.body.data!.id}/warnings`,
    );
    expect(notes.status).toBe(200);
    expect(
      (
        notes.body.data as unknown as {
          warnings: { reason: string; metadata?: Row }[];
        }
      ).warnings,
    ).toEqual([
      expect.objectContaining({
        reason: 'ACCOUNTING_SI_DUE_DATE_BEYOND_TERMS',
        metadata: { allowedDate: shift(day, 45), daysOver: 15 },
      }),
    ]);

    // `ignore_default_payment_terms_template` skips the check, as ERPNext's `validate_invoice_documents_schedule` does.
    ok(
      await save(w, 'salesInvoice', 100_000, {
        ...items,
        dueDate: shift(day, 90),
        ignoreDefaultPaymentTermsTemplate: true,
      }),
    );
  } finally {
    await settings(w, { creditController: null });
  }
});

test('ignore_default_payment_terms_template lets a schedule that does not add up to the total through; without it the total is refused', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const day = `${YEAR}-06-15`;
  const schedule = [
    { values: { dueDate: shift(day, 10), paymentAmount: 40_000 } },
    { values: { dueDate: shift(day, 20), paymentAmount: 40_000 } },
  ];
  const refused = await save(w, 'salesInvoice', 100_000, {}, {}, w.admin, {
    paymentSchedule: schedule,
  });
  expect(refused.status).toBe(400);
  expect(reasonOf(refused)).toBe('ACCOUNTING_SI_PAYMENT_SCHEDULE_TOTAL');
  const saved = await save(
    w,
    'salesInvoice',
    100_000,
    { ignoreDefaultPaymentTermsTemplate: true },
    {},
    w.admin,
    { paymentSchedule: schedule },
  );
  ok(saved);
  expect(
    (
      await linesOf(app, 'salesInvoicePaymentSchedule', saved.body.data!.id)
    ).map((line) => amount(line.paymentAmount)),
  ).toEqual([40_000, 40_000]);
});

test('disable_rounded_total: the rounded total is the grand total, or nothing when rounding is turned off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const on = await save(w, 'salesInvoice', 123_456, {
    taxesAndCharges: w.salesTax,
  });
  ok(on);
  const rounded = await row(app, 'salesInvoices', on.body.data!.id);
  expect(amount(rounded.grandTotal)).toBe(135_802);
  expect(amount(rounded.roundedTotal)).toBe(135_802);
  expect(amount(rounded.roundingAdjustment)).toBe(0);
  const off = await save(w, 'salesInvoice', 123_456, {
    taxesAndCharges: w.salesTax,
    disableRoundedTotal: true,
  });
  ok(off);
  const plain = await row(app, 'salesInvoices', off.body.data!.id);
  expect(amount(plain.grandTotal)).toBe(135_802);
  expect(amount(plain.roundedTotal)).toBe(0);
  expect(amount(plain.roundingAdjustment)).toBe(0);
  // The receivable is the grand total either way.
  ok(await step(w, 'salesInvoice', off.body.data!.id, 'submit'));
  expect(
    (await ledger(app, w, off.body.data!.id)).find(
      ([account]) => account === '113',
    ),
  ).toEqual(['113', 'D', 135_802]);
});

test('margin: a percentage on the price list rate, then the row discount, as ERPNext prices a row (1,000 → 1,100 → 55 → 1,045)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await save(
    w,
    'salesInvoice',
    1_045,
    {},
    {
      priceListRate: 1_000,
      marginType: 'percentage',
      marginRateOrAmount: 10,
      discountPercentage: 5,
    },
  );
  ok(made);
  const [line] = await linesOf(app, 'salesInvoiceItems', made.body.data!.id);
  expect(amount(line.rateWithMargin)).toBe(1_100);
  expect(amount(line.discountAmount)).toBe(55);
  expect(amount(line.rate)).toBe(1_045);
  expect(amount(line.amount)).toBe(1_045);
  // An amount margin adds it to the rate as it is.
  const flat = await save(
    w,
    'salesInvoice',
    1_200,
    {},
    { priceListRate: 1_000, marginType: 'amount', marginRateOrAmount: 200 },
  );
  ok(flat);
  const [flatLine] = await linesOf(
    app,
    'salesInvoiceItems',
    flat.body.data!.id,
  );
  expect(amount(flatLine.rateWithMargin)).toBe(1_200);
  expect(amount(flatLine.rate)).toBe(1_200);
});

test('a root account is made by hand: no parent, a group, its root type; the report type follows it; the chart is "Standard Template"', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const make = (values: Row) =>
    call(w.admin, '/documents/account/records', send({ values }));
  const notGroup = await make({ name: 'Gốc lẻ', accountNumber: '7' });
  expect(reasonOf(notGroup)).toBe('ACCOUNTING_ACCOUNT_ROOT_MUST_BE_GROUP');
  expect(notGroup.body.error?.fieldViolations?.[0]?.field).toBe('isGroup');
  const noType = await make({
    name: 'Gốc thiếu loại',
    accountNumber: '7',
    isGroup: true,
  });
  expect(reasonOf(noType)).toBe('ACCOUNTING_ACCOUNT_ROOT_TYPE_REQUIRED');
  expect(noType.body.error?.fieldViolations?.[0]?.field).toBe('rootType');

  const asset = await make({
    name: 'Tài sản khác',
    accountNumber: '7',
    isGroup: true,
    rootType: 'asset',
  });
  ok(asset);
  expect(await row(app, 'accounts', asset.body.data!.id)).toMatchObject({
    rootType: 'asset',
    reportType: 'balanceSheet',
    parentAccount: null,
  });
  const income = await make({
    name: 'Thu khác',
    accountNumber: '8',
    isGroup: true,
    rootType: 'income',
  });
  ok(income);
  expect((await row(app, 'accounts', income.body.data!.id)).reportType).toBe(
    'profitAndLoss',
  );
  // An account under it takes its types, whatever was sent; a root cannot be edited.
  const child = await make({
    name: 'Con',
    accountNumber: '71',
    parentAccount: asset.body.data!.id,
    rootType: 'expense',
  });
  ok(child);
  expect(await row(app, 'accounts', child.body.data!.id)).toMatchObject({
    rootType: 'asset',
    reportType: 'balanceSheet',
  });
  const edited = await call(
    w.admin,
    `/documents/account/records/${asset.body.data!.id}`,
    send({ values: { name: 'Đổi tên' } }, 'PATCH'),
  );
  expect(reasonOf(edited)).toBe('ACCOUNTING_ACCOUNT_ROOT_NOT_EDITABLE');

  // `validate_coa_input`: whatever is sent, the company is built from the standard template; the chart tab reads it back.
  ok(
    await call(
      w.admin,
      '/accounting/company',
      send({ createChartOfAccountsBasedOn: null }, 'PUT'),
    ),
  );
  const status = await call(w.admin, '/accounting/charts/status');
  expect(status.body.data).toMatchObject({
    createChartOfAccountsBasedOn: 'standardTemplate',
  });
});

test('a purchase invoice copies "vatDeductible" from the tax template row, and a template that says nothing means deductible', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const template = (mark: string, deductible?: boolean) =>
    create(
      w.admin,
      'purchaseTaxesAndChargesTemplate',
      { name: `VAT mua khấu trừ ${mark}` },
      {
        lines: {
          taxes: [
            {
              values: {
                chargeType: 'onNetTotal',
                accountHead: w.acc['115'],
                rate: 10,
                description: 'VAT 10%',
                category: 'total',
                addDeductTax: 'add',
                ...(deductible === undefined ? {} : { vatDeductible: deductible }),
              },
            },
          ],
        },
      },
    );
  const flagOf = async (templateId: string): Promise<unknown> => {
    const made = await save(w, 'purchaseInvoice', 100_000, {
      taxesAndCharges: templateId,
    });
    ok(made);
    const rows = await connectionOf(app)
      .query.selectFrom('purchaseInvoiceTaxes')
      .selectAll()
      .where('documentId', '=', made.body.data!.id)
      .execute<Row>();
    expect(rows).toHaveLength(1);
    return rows[0]!.vatDeductible;
  };
  expect(await flagOf(await template(randomUUID().slice(0, 6), false))).toBe(false);
  expect(await flagOf(await template(randomUUID().slice(0, 6)))).toBe(true);
});
