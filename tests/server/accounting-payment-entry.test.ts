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

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The payment entry (accounting-plan.md, B7a) on the real types: receipts, payments and transfers saved with their derived
 * fields and approved into the ledgers; allocation checked against what is owed; advances; the advances an invoice takes; what a
 * cancelled invoice or payment gives back.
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

interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  customer: string;
  supplier: string;
  item: string;
  half: string;
  discountAccount: string;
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
    send({ values, ...extra }),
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
      name: 'Chiết khấu thanh toán',
      accountNumber: '45',
      parentAccount: acc['4'],
    });
    await connection.query
      .updateTable('companies')
      .set({ defaultDiscountAccount: discountAccount })
      .where('id', '=', 'main')
      .execute();
    const customer = await create(admin, 'customer', { name: 'Khách A' });
    const supplier = await create(admin, 'supplier', {
      name: 'Nhà cung cấp B',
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
    });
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
      { name: `50/50 ${mark}`, allocatePaymentBasedOnPaymentTerms: true },
      {
        lines: {
          terms: [
            { values: { paymentTerm: first } },
            { values: { paymentTerm: second } },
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
      customer,
      supplier,
      item,
      half,
      discountAccount,
    };
  })();
  return built;
}

type Kind = 'salesInvoice' | 'purchaseInvoice';
const TABLES = {
  salesInvoice: 'salesInvoices',
  purchaseInvoice: 'purchaseInvoices',
} as const;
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
const row = (
  app: Application,
  table: string,
  id: string,
): Promise<Row> =>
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
const glOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .orderBy('sort')
    .execute<Row>();
const pleOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('paymentLedgerEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .execute<Row>();
const net = (rows: Row[]) =>
  rows.reduce((sum, r) => sum + amount(r.debit) - amount(r.credit), 0);
const ok = (reply: Reply) =>
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: reply.status < 300 ? reply.status : 200,
    error: undefined,
  });

/** A saved and approved invoice of one line; its id. */
async function invoice(
  w: World,
  kind: Kind,
  total: number,
  values: Row = {},
  lines: Row = {},
): Promise<string> {
  const party =
    kind === 'salesInvoice'
      ? { customer: w.customer }
      : { supplier: w.supplier };
  const made = await call(
    w.admin,
    `/documents/${kind}/records`,
    send({
      values: { postingDate: `${YEAR}-06-15`, ...party, ...values },
      lines: {
        items: [{ values: { itemCode: w.item, qty: 1, rate: total } }],
        ...lines,
      },
    }),
  );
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

interface PaymentSpec {
  paymentType: 'receive' | 'pay' | 'internalTransfer';
  amount: number;
  refs?: Row[];
  deductions?: Row[];
  values?: Row;
}
/** Saves a payment from the cash account; `refs` are `{ referenceDoctype, referenceName, allocatedAmount }`. */
function savePayment(w: World, spec: PaymentSpec): Promise<Reply> {
  const receive = spec.paymentType === 'receive';
  const transfer = spec.paymentType === 'internalTransfer';
  const party = transfer
    ? {}
    : receive
      ? { partyType: 'customer', party: w.customer, paidTo: w.acc['111'] }
      : { partyType: 'supplier', party: w.supplier, paidFrom: w.acc['111'] };
  const accounts = transfer
    ? { paidFrom: w.acc['111'], paidTo: w.acc['112'] }
    : {};
  return call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: spec.paymentType,
        postingDate: `${YEAR}-06-20`,
        paidAmount: spec.amount,
        ...(transfer ? { receivedAmount: spec.amount } : {}),
        ...party,
        ...accounts,
        ...spec.values,
      },
      lines: {
        references: (spec.refs ?? []).map((values) => ({ values })),
        deductions: (spec.deductions ?? []).map((values) => ({ values })),
      },
    }),
  );
}
const ref = (kind: Kind, id: string, allocatedAmount: number, extra: Row = {}) => ({
  referenceDoctype: kind,
  referenceName: id,
  allocatedAmount,
  ...extra,
});
async function payment(w: World, spec: PaymentSpec): Promise<string> {
  const made = await savePayment(w, spec);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await step(w, 'paymentEntry', made.body.data!.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return made.body.data!.id;
}

test('a receipt pays an invoice in full: numbered PT, posted to both ledgers, the invoice becomes Paid', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 1_000_000);
  const made = await savePayment(w, {
    paymentType: 'receive',
    amount: 1_000_000,
    refs: [ref('salesInvoice', inv, 1_000_000)],
  });
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  expect(String(made.body.data!.number)).toMatch(
    new RegExp(`^PT-${YEAR}-\\d{5}$`, 'u'),
  );
  const head = await row(app, 'paymentEntries', id);
  expect(amount(head.totalAllocatedAmount)).toBe(1_000_000);
  expect(amount(head.unallocatedAmount)).toBe(0);
  expect(amount(head.differenceAmount)).toBe(0);
  expect(head.paidFrom).toBe(w.acc['113']);
  expect(head.partyName).toBe('Khách A');
  expect(head.title).toBe('Khách A');
  expect(String(head.inWords)).toContain('đồng');
  const refs = await linesOf(app, 'paymentEntryReferences', id);
  expect(refs).toHaveLength(1);
  expect(amount(refs[0].outstandingAmount)).toBe(1_000_000);
  expect(refs[0].account).toBe(w.acc['113']);
  expect((await step(w, 'paymentEntry', id, 'submit')).body.data).toMatchObject(
    { status: 'approved' },
  );
  const gl = await glOf(app, id);
  expect(net(gl)).toBe(0);
  expect(gl.map((r) => r.account)).toEqual([w.acc['113'], w.acc['111']]);
  expect(amount(gl[0].credit)).toBe(1_000_000);
  expect(amount(gl[1].debit)).toBe(1_000_000);
  expect(gl[0]).toMatchObject({ partyType: 'customer', party: w.customer });
  const ple = await pleOf(app, id);
  expect(ple).toHaveLength(1);
  expect(amount(ple[0].amount)).toBe(-1_000_000);
  expect(ple[0].againstVoucherNo).toBe(inv);
  const after = await row(app, 'salesInvoices', inv);
  expect(amount(after.outstandingAmount)).toBe(0);
  expect(after.paymentStatus).toBe('paid');
});

test('a part payment leaves the invoice Partly Paid; allocating more than is owed is refused with the cell named', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 500_000, {
    dueDate: shift(TODAY, 30),
  });
  await payment(w, {
    paymentType: 'receive',
    amount: 200_000,
    refs: [ref('salesInvoice', inv, 200_000)],
  });
  const part = await row(app, 'salesInvoices', inv);
  expect(amount(part.outstandingAmount)).toBe(300_000);
  expect(part.paymentStatus).toBe('partlyPaid');
  const refused = await savePayment(w, {
    paymentType: 'receive',
    amount: 400_000,
    refs: [ref('salesInvoice', inv, 400_000)],
  });
  expect(refused.status).toBe(400);
  expect(reasonOf(refused)).toBe('ACCOUNTING_PE_ALLOCATED_EXCEEDS_OUTSTANDING');
  expect(JSON.stringify(refused.body.error)).toContain(
    'lines.references.0.allocatedAmount',
  );
});

test('what a receipt pays beyond the invoice stays unallocated: an advance on the payment ledgers', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 100_000);
  const id = await payment(w, {
    paymentType: 'receive',
    amount: 160_000,
    refs: [ref('salesInvoice', inv, 100_000)],
  });
  const head = await row(app, 'paymentEntries', id);
  expect(amount(head.totalAllocatedAmount)).toBe(100_000);
  expect(amount(head.unallocatedAmount)).toBe(60_000);
  const gl = await glOf(app, id);
  expect(net(gl)).toBe(0);
  const credits = gl.filter((r) => r.account === w.acc['113']);
  expect(credits.map((r) => amount(r.credit)).sort((a, b) => a - b)).toEqual([
    60_000, 100_000,
  ]);
  const ple = await pleOf(app, id);
  const advance = ple.find((r) => r.againstVoucherNo === id);
  expect(amount(advance?.amount)).toBe(-60_000);
  const available = await call(
    w.admin,
    `/accounting/invoices/salesInvoice/${await invoice(w, 'salesInvoice', 40_000)}/advances`,
  );
  expect(available.status).toBe(200);
  expect(
    (available.body.data as unknown as { id: string }[]).some(
      (entry) => entry.id === id,
    ),
  ).toBe(true);
});

test('a payment to a supplier is posted the other way round and pays a purchase invoice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'purchaseInvoice', 700_000);
  const id = await payment(w, {
    paymentType: 'pay',
    amount: 700_000,
    refs: [ref('purchaseInvoice', inv, 700_000)],
  });
  const gl = await glOf(app, id);
  expect(net(gl)).toBe(0);
  expect(amount(gl.find((r) => r.account === w.acc['21'])?.debit)).toBe(700_000);
  expect(amount(gl.find((r) => r.account === w.acc['111'])?.credit)).toBe(700_000);
  expect(String((await row(app, 'paymentEntries', id)).number)).toMatch(/^PC-/u);
  const after = await row(app, 'purchaseInvoices', inv);
  expect(amount(after.outstandingAmount)).toBe(0);
  expect(after.paymentStatus).toBe('paid');
});

test('an internal transfer is numbered CT; paying out more than is received books the rest as a bank charge', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await payment(w, {
    paymentType: 'internalTransfer',
    amount: 1_000_000,
    values: { receivedAmount: 990_000, chequeNo: 'UNC-1', chequeDate: `${YEAR}-06-20` },
  });
  const head = await row(app, 'paymentEntries', id);
  expect(String(head.number)).toMatch(new RegExp(`^CT-${YEAR}-\\d{5}$`, 'u'));
  expect(amount(head.differenceAmount)).toBe(0);
  const deductions = await linesOf(app, 'paymentEntryDeductions', id);
  expect(deductions).toHaveLength(1);
  expect(amount(deductions[0].amount)).toBe(10_000);
  expect(deductions[0].account).toBe(w.acc['44']);
  const gl = await glOf(app, id);
  expect(net(gl)).toBe(0);
  expect(amount(gl.find((r) => r.account === w.acc['111'])?.credit)).toBe(1_000_000);
  expect(amount(gl.find((r) => r.account === w.acc['112'])?.debit)).toBe(990_000);
  expect(amount(gl.find((r) => r.account === w.acc['44'])?.debit)).toBe(10_000);
});

test('a bank fee as a deduction on a payment, and a bank account asks for its document number and date', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'purchaseInvoice', 1_000_000);
  const id = await payment(w, {
    paymentType: 'pay',
    amount: 1_000_000,
    refs: [ref('purchaseInvoice', inv, 990_000)],
    deductions: [{ account: w.acc['44'], amount: 10_000 }],
  });
  const head = await row(app, 'paymentEntries', id);
  expect(amount(head.unallocatedAmount)).toBe(0);
  const gl = await glOf(app, id);
  expect(net(gl)).toBe(0);
  expect(amount(gl.find((r) => r.account === w.acc['44'])?.debit)).toBe(10_000);
  const bank = await savePayment(w, {
    paymentType: 'receive',
    amount: 10_000,
    values: { paidTo: w.acc['112'] },
  });
  expect(bank.status).toBe(400);
  expect(reasonOf(bank)).toBe('ACCOUNTING_PE_CHEQUE_REQUIRED');
});

test('a payment that does not balance cannot be approved', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 300_000);
  // The invoice is allocated more than the money paid: the difference is not zero.
  const made = await savePayment(w, {
    paymentType: 'receive',
    amount: 100_000,
    refs: [ref('salesInvoice', inv, 300_000)],
  });
  expect(made.status).toBe(201);
  const head = await row(app, 'paymentEntries', made.body.data!.id);
  expect(amount(head.differenceAmount)).not.toBe(0);
  const done = await step(w, 'paymentEntry', made.body.data!.id, 'submit');
  expect(JSON.stringify(done.body.error)).toContain(
    'ACCOUNTING_PE_DIFFERENCE_NOT_ZERO',
  );
});

test('an early payment discount of a payment term is read from the deduction and settles the term', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(
    w,
    'salesInvoice',
    1_000_000,
    { paymentTermsTemplate: w.half },
  );
  const connection = connectionOf(app);
  const schedule = await linesOf(app, 'salesInvoicePaymentSchedule', inv);
  expect(schedule).toHaveLength(2);
  const first = schedule[0];
  await connection.query
    .updateTable('salesInvoicePaymentSchedule')
    .set({ discount: 2, discountType: 'percentage', discountDate: shift(TODAY, 30) })
    .where('id', '=', String(first.id))
    .execute();
  // 2% of 1 000 000 is 20 000: the customer pays 480 000 and 20 000 is the discount given.
  const id = await payment(w, {
    paymentType: 'receive',
    amount: 480_000,
    refs: [
      ref('salesInvoice', inv, 500_000, { paymentTerm: first.paymentTerm }),
    ],
    deductions: [{ account: w.discountAccount, amount: 20_000 }],
    values: { postingDate: TODAY },
  });
  const refs = await linesOf(app, 'paymentEntryReferences', id);
  expect(amount(refs[0].paymentTermDiscount)).toBe(20_000);
  const rows = await linesOf(app, 'salesInvoicePaymentSchedule', inv);
  expect(amount(rows[0].outstanding)).toBe(0);
  expect(amount(rows[0].discountedAmount)).toBe(20_000);
  expect(amount(rows[0].paidAmount)).toBe(480_000);
  expect(amount(rows[1].outstanding)).toBe(500_000);
});

test('a payment term is required when the invoice is paid by terms, and cannot be paid beyond', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 800_000, {
    paymentTermsTemplate: w.half,
  });
  const schedule = await linesOf(app, 'salesInvoicePaymentSchedule', inv);
  const missing = await savePayment(w, {
    paymentType: 'receive',
    amount: 100_000,
    refs: [ref('salesInvoice', inv, 100_000)],
  });
  expect(reasonOf(missing)).toBe('ACCOUNTING_PE_PAYMENT_TERM_REQUIRED');
  const beyond = await savePayment(w, {
    paymentType: 'receive',
    amount: 500_000,
    refs: [
      ref('salesInvoice', inv, 500_000, { paymentTerm: schedule[0].paymentTerm }),
    ],
  });
  expect(reasonOf(beyond)).toBe('ACCOUNTING_PE_ALLOCATED_EXCEEDS_TERM');
});

test('two payments of one invoice at the same moment: one is approved, the other sees what is left', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 600_000);
  const ids: string[] = [];
  for (let n = 0; n < 2; n += 1) {
    const made = await savePayment(w, {
      paymentType: 'receive',
      amount: 600_000,
      refs: [ref('salesInvoice', inv, 600_000)],
    });
    expect(made.status).toBe(201);
    ids.push(made.body.data!.id);
  }
  const replies = await Promise.all(
    ids.map((id) => step(w, 'paymentEntry', id, 'submit')),
  );
  const refused = replies.filter((reply) => reply.status >= 400);
  expect(refused).toHaveLength(1);
  expect(JSON.stringify(refused[0].body.error)).toContain(
    'ACCOUNTING_PE_ALLOCATED_EXCEEDS_OUTSTANDING',
  );
  expect(amount((await row(app, 'salesInvoices', inv)).outstandingAmount)).toBe(0);
});

test('an invoice that allocates advances automatically takes the unallocated money of a payment when it is approved', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const fresh = await create(w.admin, 'customer', { name: 'Khách trả trước' });
  const advance = await payment(w, {
    paymentType: 'receive',
    amount: 300_000,
    values: { party: fresh },
  });
  expect(amount((await row(app, 'paymentEntries', advance)).unallocatedAmount)).toBe(300_000);
  const inv = await invoice(w, 'salesInvoice', 500_000, {
    customer: fresh,
    allocateAdvancesAutomatically: true,
  });
  const advances = await linesOf(app, 'salesInvoiceAdvances', inv);
  expect(advances).toHaveLength(1);
  expect(amount(advances[0].allocatedAmount)).toBe(300_000);
  const after = await row(app, 'salesInvoices', inv);
  expect(amount(after.totalAdvance)).toBe(300_000);
  expect(amount(after.outstandingAmount)).toBe(200_000);
  expect(after.paymentStatus).toBe('partlyPaid');
  const pe = await row(app, 'paymentEntries', advance);
  expect(amount(pe.unallocatedAmount)).toBe(0);
  expect(amount(pe.totalAllocatedAmount)).toBe(300_000);
  const refs = await linesOf(app, 'paymentEntryReferences', advance);
  expect(refs.map((r) => r.referenceName)).toEqual([inv]);
  // The ledger of the payment did not change; only what its line points at.
  expect(net(await glOf(app, advance))).toBe(0);
  const ple = (await pleOf(app, advance)).filter((r) => !r.delinked);
  expect(ple.map((r) => r.againstVoucherNo)).toEqual([inv]);
  // Cancelling the payment frees the invoice again and the invoice forgets the advance.
  ok(await step(w, 'paymentEntry', advance, 'cancel'));
  const reopened = await row(app, 'salesInvoices', inv);
  expect(amount(reopened.outstandingAmount)).toBe(500_000);
  expect(amount(reopened.totalAdvance)).toBe(0);
  expect(await linesOf(app, 'salesInvoiceAdvances', inv)).toHaveLength(0);
});

test('an advance row of an invoice cannot take more than the payment has left', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const advance = await payment(w, { paymentType: 'receive', amount: 50_000 });
  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: { postingDate: `${YEAR}-06-15`, customer: w.customer },
      lines: {
        items: [{ values: { itemCode: w.item, qty: 1, rate: 200_000 } }],
        advances: [
          {
            values: {
              referenceType: 'paymentEntry',
              referenceName: advance,
              allocatedAmount: 80_000,
            },
          },
        ],
      },
    }),
  );
  expect(reasonOf(made)).toBe('ACCOUNTING_SI_ADVANCE_EXCEEDS_UNALLOCATED');
});

test('cancelling an invoice that was paid gives the payment back as an advance; with the setting off it refuses', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 400_000);
  const id = await payment(w, {
    paymentType: 'receive',
    amount: 400_000,
    refs: [ref('salesInvoice', inv, 400_000)],
  });
  const off = await call(
    w.admin,
    '/accounting/settings',
    send({ unlinkPaymentOnCancellationOfInvoice: false }, 'PUT'),
  );
  expect(off.status).toBe(200);
  const refused = await step(w, 'salesInvoice', inv, 'cancel');
  expect(JSON.stringify(refused.body.error)).toContain(
    'ACCOUNTING_PE_INVOICE_HAS_PAYMENTS',
  );
  await call(
    w.admin,
    '/accounting/settings',
    send({ unlinkPaymentOnCancellationOfInvoice: true }, 'PUT'),
  );
  ok(await step(w, 'salesInvoice', inv, 'cancel'));
  const pe = await row(app, 'paymentEntries', id);
  expect(amount(pe.unallocatedAmount)).toBe(400_000);
  expect(amount(pe.totalAllocatedAmount)).toBe(0);
  expect(await linesOf(app, 'paymentEntryReferences', id)).toHaveLength(0);
  const live = (await pleOf(app, id)).filter((r) => !r.delinked);
  expect(live.map((r) => r.againstVoucherNo)).toEqual([id]);
});

test('cancelling a payment reverses both ledgers and reopens the invoice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'purchaseInvoice', 250_000, {
    dueDate: shift(TODAY, 30),
  });
  const id = await payment(w, {
    paymentType: 'pay',
    amount: 250_000,
    refs: [ref('purchaseInvoice', inv, 250_000)],
  });
  expect((await row(app, 'purchaseInvoices', inv)).paymentStatus).toBe('paid');
  ok(await step(w, 'paymentEntry', id, 'cancel'));
  const gl = await glOf(app, id);
  expect(net(gl)).toBe(0);
  expect(gl.every((r) => r.isCancelled === true || r.isCancelled === 1)).toBe(true);
  const reopened = await row(app, 'purchaseInvoices', inv);
  expect(amount(reopened.outstandingAmount)).toBe(250_000);
  expect(reopened.paymentStatus).toBe('unpaid');
  expect((await row(app, 'paymentEntries', id)).postingStatus).toBe('reversed');
});

test('the order references are not available yet, and an unknown payment type is refused', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const order = await savePayment(w, {
    paymentType: 'receive',
    amount: 10_000,
    refs: [{ referenceDoctype: 'salesOrder', referenceName: 'x', allocatedAmount: 10_000 }],
  });
  expect(reasonOf(order)).toBe('ACCOUNTING_PE_REFERENCE_UNAVAILABLE');
  const wrong = await savePayment(w, {
    paymentType: 'receive',
    amount: 10_000,
    refs: [ref('purchaseInvoice', 'x', 10_000)],
  });
  expect(reasonOf(wrong)).toBe('ACCOUNTING_PE_REFERENCE_TYPE_INVALID');
});

test('the advances route needs a session and the right to view the invoice type', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 10_000);
  const url = `/accounting/invoices/salesInvoice/${inv}/advances`;
  expect((await request(url)).status).toBe(401);
  const denied = await call(w.stranger, url);
  expect(denied.status).toBe(403);
  expect((await call(w.admin, url)).status).toBe(200);
  expect(TABLES.salesInvoice).toBe('salesInvoices');
});
