// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * The reconciliation tool and Unreconcile Payment (accounting-plan.md, B7b) on the real types: unreconciled payments and
 * outstanding invoices listed, paired, applied to approved documents, and released again.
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

const ENTRIES = '/accounting/reconciliation/entries';
const RECONCILE = '/accounting/reconciliation/reconcile';
const UNRECONCILE = '/accounting/unreconcile';

const queryOf = (w: World, extra: Record<string, string> = {}) =>
  new URLSearchParams({
    partyType: 'customer',
    party: w.customer,
    receivablePayableAccount: w.acc['113'],
    ...extra,
  }).toString();
const entries = (w: World, extra: Record<string, string> = {}) =>
  call(w.admin, `${ENTRIES}?${queryOf(w, extra)}`);
interface Allocation {
  referenceType: string;
  referenceName: string;
  referenceRow?: string | null;
  invoiceType: string;
  invoiceNumber: string;
  allocatedAmount: number;
  unreconciledAmount?: number | null;
}
const reconcile = (w: World, allocations: Allocation[]) =>
  call(
    w.admin,
    RECONCILE,
    send({
      partyType: 'customer',
      party: w.customer,
      receivablePayableAccount: w.acc['113'],
      allocations,
    }),
  );
const pair = (
  source: string,
  invoiceId: string,
  allocatedAmount: number,
  extra: Partial<Allocation> = {},
): Allocation => ({
  referenceType: 'paymentEntry',
  referenceName: source,
  invoiceType: 'salesInvoice',
  invoiceNumber: invoiceId,
  allocatedAmount,
  ...extra,
});
/** An approved receipt that names no invoice: an advance of the customer. */
const advance = (w: World, total: number) =>
  payment(w, { paymentType: 'receive', amount: total });
const outstandingOf = async (app: Application, id: string) =>
  amount((await row(app, 'salesInvoices', id)).outstandingAmount);
const unallocatedOf = async (app: Application, id: string) =>
  amount((await row(app, 'paymentEntries', id)).unallocatedAmount);
const openOf = (reply: Reply) =>
  reply.body.data as unknown as { payments: Row[]; invoices: Row[] };

test('one receipt is reconciled against two invoices: the tool lists, pairs and applies them, and both ledgers follow', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const first = await invoice(w, 'salesInvoice', 1_000_000, {
    postingDate: `${YEAR}-03-01`,
  });
  const second = await invoice(w, 'salesInvoice', 2_000_000, {
    postingDate: `${YEAR}-03-02`,
  });
  const receipt = await advance(w, 3_000_000);
  const listed = await entries(w);
  ok(listed);
  const data = openOf(listed);
  const payment = data.payments.find((p) => p.referenceName === receipt);
  expect(payment).toMatchObject({
    referenceType: 'paymentEntry',
    amount: 3_000_000,
    isAdvance: false,
  });
  expect(data.invoices.map((i) => i.invoiceNumber)).toEqual(
    expect.arrayContaining([first, second]),
  );
  // The filter on the invoice number narrows the list to the invoice asked for.
  const narrowed = openOf(
    await entries(w, {
      invoiceName: String((await row(app, 'salesInvoices', first)).number),
    }),
  );
  expect(narrowed.invoices.map((i) => i.invoiceNumber)).toEqual([first]);

  // Auto-allocation (`allocate_entries`): the oldest invoice first, as much as both still hold.
  const picked = await call(
    w.admin,
    '/accounting/reconciliation/allocate',
    send({
      payments: [payment],
      invoices: data.invoices.filter((i) =>
        [first, second].includes(String(i.invoiceNumber)),
      ),
    }),
  );
  ok(picked);
  expect(
    (picked.body.data as unknown as Allocation[]).map((a) => [
      a.invoiceNumber,
      a.allocatedAmount,
    ]),
  ).toEqual([
    [first, 1_000_000],
    [second, 2_000_000],
  ]);

  const done = await reconcile(w, picked.body.data as unknown as Allocation[]);
  ok(done);
  expect(done.body.data).toMatchObject({ allocations: 2, notes: [] });
  for (const id of [first, second]) {
    expect(await outstandingOf(app, id)).toBe(0);
    expect((await row(app, 'salesInvoices', id)).paymentStatus).toBe('paid');
  }
  expect(await unallocatedOf(app, receipt)).toBe(0);
  const refs = await linesOf(app, 'paymentEntryReferences', receipt);
  expect(refs.map((r) => [r.referenceName, amount(r.allocatedAmount)])).toEqual(
    [
      [first, 1_000_000],
      [second, 2_000_000],
    ],
  );
  // The payment ledger: the receipt's advance row is gone, one row per invoice.
  const ple = (await pleOf(app, receipt)).filter((r) => !r.delinked);
  expect(ple.map((r) => [r.againstVoucherNo, amount(r.amount)]).sort()).toEqual(
    [
      [first, -1_000_000],
      [second, -2_000_000],
    ].sort(),
  );
  // The general ledger is not made again (ERPNext's `reconcile_against_document`): it still balances and holds the receipt's two rows.
  const gl = await glOf(app, receipt);
  expect(net(gl)).toBe(0);
  expect(gl).toHaveLength(2);
  // A row of the audit trail on every voucher changed.
  const audit = await connectionOf(app)
    .query.selectFrom('auditEvents')
    .select(['action', 'objectId'])
    .where('action', '=', 'accounting.reconcile')
    .execute<Row>();
  expect(audit.map((r) => r.objectId)).toEqual(
    expect.arrayContaining([receipt, first, second]),
  );
  // Nothing is left to reconcile for them.
  const after = openOf(await entries(w));
  expect(
    after.payments.find((p) => p.referenceName === receipt),
  ).toBeUndefined();
});

test('a part allocation leaves both sides open; asking for more than either holds is refused with the row named', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 2_000_000);
  const receipt = await advance(w, 1_500_000);
  const over = await reconcile(w, [pair(receipt, inv, 1_600_000)]);
  expect(over.status).toBeGreaterThanOrEqual(400);
  expect(reasonOf(over)).toBe('ACCOUNTING_RECON_PAYMENT_EXCEEDS');
  const cell = over.body.error?.fieldViolations?.[0]?.field;
  expect(cell).toBe('lines.allocations.0.allocatedAmount');
  const small = await invoice(w, 'salesInvoice', 100_000);
  const tooMuch = await reconcile(w, [pair(receipt, small, 150_000)]);
  expect(reasonOf(tooMuch)).toBe('ACCOUNTING_RECON_INVOICE_EXCEEDS');
  // Nothing was written by the refusals.
  expect(await outstandingOf(app, inv)).toBe(2_000_000);
  expect(await unallocatedOf(app, receipt)).toBe(1_500_000);

  ok(await reconcile(w, [pair(receipt, inv, 600_000)]));
  expect(await outstandingOf(app, inv)).toBe(1_400_000);
  expect((await row(app, 'salesInvoices', inv)).paymentStatus).not.toBe('paid');
  expect(await unallocatedOf(app, receipt)).toBe(900_000);
  const listed = openOf(await entries(w));
  expect(listed.payments.find((p) => p.referenceName === receipt)?.amount).toBe(
    900_000,
  );
  // A stale list: the payment is no longer what the list showed.
  const stale = await reconcile(w, [
    pair(receipt, inv, 100_000, { unreconciledAmount: 1_500_000 }),
  ]);
  expect(reasonOf(stale)).toBe('ACCOUNTING_RECON_ENTRY_MODIFIED');
});

test('a journal entry line marked as an advance is listed, split when part is used, and shows in the invoice advances', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 1_000_000);
  const made = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: `${YEAR}-06-18` },
      lines: {
        accounts: [
          {
            values: {
              account: w.acc['111'],
              debitInAccountCurrency: 800_000,
              creditInAccountCurrency: 0,
            },
          },
          {
            values: {
              account: w.acc['113'],
              debitInAccountCurrency: 0,
              creditInAccountCurrency: 800_000,
              partyType: 'customer',
              party: w.customer,
              isAdvance: 'yes',
            },
          },
        ],
      },
    }),
  );
  expect(made.status).toBe(201);
  const entry = made.body.data!.id;
  ok(await step(w, 'journalEntry', entry, 'submit'));

  const advances = await call(
    w.admin,
    `/accounting/invoices/salesInvoice/${inv}/advances`,
  );
  ok(advances);
  const advanceRows = advances.body.data as unknown as Row[];
  const mine = advanceRows.find((r) => r.id === entry);
  expect(mine).toMatchObject({ referenceType: 'journalEntry' });
  expect(amount(mine?.unallocatedAmount)).toBe(800_000);

  const listed = openOf(await entries(w));
  const line = listed.payments.find((p) => p.referenceName === entry);
  expect(line).toMatchObject({
    referenceType: 'journalEntry',
    isAdvance: true,
    amount: 800_000,
  });

  ok(
    await reconcile(w, [
      pair(entry, inv, 500_000, {
        referenceType: 'journalEntry',
        referenceRow: String(line!.referenceRow),
      }),
    ]),
  );
  expect(await outstandingOf(app, inv)).toBe(500_000);
  const lines = await linesOf(app, 'journalEntryAccounts', entry);
  const party = lines.filter((l) => l.party);
  expect(
    party.map((l) => [
      amount(l.creditInAccountCurrency),
      l.referenceName ?? null,
    ]),
  ).toEqual(
    expect.arrayContaining([
      [500_000, inv],
      [300_000, null],
    ]),
  );
  // What is left of the line is still open.
  const rest = openOf(await entries(w)).payments.find(
    (p) => p.referenceName === entry,
  );
  expect(rest?.amount).toBe(300_000);
});

test('a return invoice is reconciled with its invoice through an approved credit note', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const original = await invoice(w, 'salesInvoice', 1_000_000);
  const returned = await invoice(
    w,
    'salesInvoice',
    0,
    { isReturn: true, returnAgainst: original },
    { items: [{ values: { itemCode: w.item, qty: -1, rate: 400_000 } }] },
  );
  expect(await outstandingOf(app, returned)).toBe(-400_000);
  const listed = openOf(await entries(w));
  expect(
    listed.payments.find((p) => p.referenceName === returned),
  ).toMatchObject({ referenceType: 'salesInvoice', amount: 400_000 });

  const done = await reconcile(w, [
    pair(returned, original, 400_000, { referenceType: 'salesInvoice' }),
  ]);
  ok(done);
  const notes = (done.body.data as unknown as { notes: { id: string }[] })
    .notes;
  expect(notes).toHaveLength(1);
  const note = await row(app, 'journalEntries', notes[0].id);
  expect(note).toMatchObject({ voucherType: 'creditNote', status: 'approved' });
  expect(await outstandingOf(app, original)).toBe(600_000);
  expect(await outstandingOf(app, returned)).toBe(0);
  const gl = await glOf(app, notes[0].id);
  expect(net(gl)).toBe(0);
  expect(gl).toHaveLength(2);
  // A return may not be paid as if it were an invoice.
  const wrong = await reconcile(w, [
    pair(await advance(w, 10_000), returned, 10_000),
  ]);
  expect(reasonOf(wrong)).toBe('ACCOUNTING_RECON_INVOICE_IS_RETURN');
});

test('unreconcile releases a receipt from its invoices: the amount is an advance again, and a second try finds nothing linked', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const first = await invoice(w, 'salesInvoice', 1_000_000);
  const second = await invoice(w, 'salesInvoice', 500_000);
  const receipt = await advance(w, 1_500_000);
  ok(
    await reconcile(w, [
      pair(receipt, first, 1_000_000),
      pair(receipt, second, 500_000),
    ]),
  );
  const linked = await call(
    w.admin,
    `/accounting/unreconcile/linked?voucherType=paymentEntry&voucherNo=${receipt}`,
  );
  ok(linked);
  expect(
    (linked.body.data as unknown as Row[])
      .map((r) => [r.referenceName, r.allocatedAmount])
      .sort(),
  ).toEqual(
    [
      [first, 1_000_000],
      [second, 500_000],
    ].sort(),
  );
  const done = await call(
    w.admin,
    UNRECONCILE,
    send({
      voucherType: 'paymentEntry',
      voucherNo: receipt,
      allocations: [{ referenceDoctype: 'salesInvoice', referenceName: first }],
    }),
  );
  expect(done.status).toBe(201);
  expect(String(done.body.data!.number)).toMatch(
    new RegExp(`^GDT-${YEAR}-\\d{5}$`, 'u'),
  );
  expect(await outstandingOf(app, first)).toBe(1_000_000);
  expect((await row(app, 'salesInvoices', first)).paymentStatus).not.toBe(
    'paid',
  );
  expect(await outstandingOf(app, second)).toBe(0);
  expect(await unallocatedOf(app, receipt)).toBe(1_000_000);
  const refs = await linesOf(app, 'paymentEntryReferences', receipt);
  expect(refs.map((r) => r.referenceName)).toEqual([second]);
  const stored = await row(app, 'unreconcilePayments', done.body.data!.id);
  expect(stored).toMatchObject({ status: 'approved', voucherNo: receipt });
  const again = await call(
    w.admin,
    UNRECONCILE,
    send({
      voucherType: 'paymentEntry',
      voucherNo: receipt,
      allocations: [{ referenceDoctype: 'salesInvoice', referenceName: first }],
    }),
  );
  expect(reasonOf(again)).toBe('ACCOUNTING_RECON_UNRECONCILE_NOT_LINKED');
  // The freed amount can be used again.
  ok(await reconcile(w, [pair(receipt, first, 1_000_000)]));
  expect(await outstandingOf(app, first)).toBe(0);
  // As ERPNext (`is_submittable`, no `on_cancel`): the record can be cancelled, and cancelling links nothing again.
  const cancel = await call(
    w.admin,
    `/documents/unreconcilePayment/records/${done.body.data!.id}/transitions/cancel`,
    send({ reason: 'test' }),
  );
  expect(cancel.status).toBeLessThan(300);
  expect(await outstandingOf(app, first)).toBe(0);
});

test('two reconciles of the same invoice at once: one applies, the other is refused, the invoice never owes less than nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 1_000_000);
  const a = await advance(w, 1_000_000);
  const b = await advance(w, 1_000_000);
  const [one, two] = await Promise.all([
    reconcile(w, [pair(a, inv, 1_000_000)]),
    reconcile(w, [pair(b, inv, 1_000_000)]),
  ]);
  const statuses = [one.status, two.status].sort();
  expect(statuses[0]).toBe(200);
  expect(statuses[1]).toBeGreaterThanOrEqual(400);
  const refused = one.status === 200 ? two : one;
  expect(reasonOf(refused)).toMatch(/^ACCOUNTING_RECON_/u);
  expect(await outstandingOf(app, inv)).toBe(0);
});

test('the reconciliation routes need a session and the permission item', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const query = queryOf(w);
  expect((await request(`${ENTRIES}?${query}`)).status).toBe(401);
  expect((await request(RECONCILE, send({}))).status).toBe(401);
  const denied = await call(w.stranger, `${ENTRIES}?${query}`);
  expect(denied.status).toBe(403);
  expect(reasonOf(denied)).toBe('ACCOUNTING_RECONCILIATION_FORBIDDEN');
  expect(
    (
      await call(
        w.stranger,
        UNRECONCILE,
        send({
          voucherType: 'paymentEntry',
          voucherNo: 'x',
          allocations: [
            { referenceDoctype: 'salesInvoice', referenceName: 'y' },
          ],
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await call(
        w.stranger,
        RECONCILE,
        send({
          partyType: 'customer',
          party: w.customer,
          receivablePayableAccount: w.acc['113'],
          allocations: [pair('x', 'y', 1)],
        }),
      )
    ).status,
  ).toBe(403);
  ok(await call(w.admin, `${ENTRIES}?${query}`));
  // The tool refuses a party that is missing or an account that is not a receivable one.
  const noAccount = await call(
    w.admin,
    `${ENTRIES}?${queryOf(w, { receivablePayableAccount: w.acc['111'] })}`,
  );
  expect(reasonOf(noAccount)).toBe('ACCOUNTING_RECON_ACCOUNT_INVALID');
});

test('a return invoice that cannot become a note stops the whole reconciliation before anything is applied (B8)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const inv = await invoice(w, 'salesInvoice', 2_000_000);
  const returned = await invoice(
    w,
    'salesInvoice',
    0,
    { isReturn: true, returnAgainst: inv },
    { items: [{ values: { itemCode: w.item, qty: -1, rate: 400_000 } }] },
  );
  const receipt = await advance(w, 1_000_000);
  const pairs = [
    pair(receipt, inv, 1_000_000),
    pair(returned, inv, 400_000, { referenceType: 'salesInvoice' }),
  ];
  const untouched = async () => {
    expect(await unallocatedOf(app, receipt)).toBe(1_000_000);
    expect(await outstandingOf(app, inv)).toBe(2_000_000);
  };

  // A person who may reconcile but may not make and approve a journal entry: the return's note cannot be made, so the
  // receipt is not applied either.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'reconcilerOnlyB8',
    grants: [
      {
        resource: { type: 'settings', id: 'accounting.reconciliation' },
        actions: [{ action: 'reconcile' }],
      },
    ] as never,
  });
  const username = `recon${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await w.admin.fetch(
    '/users',
    send({
      name: 'reconciler',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(created.status).toBe(201);
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  await authz.permissionSets.assign({
    permissionSet: 'reconcilerOnlyB8',
    subject: { type: 'user', id: userId },
  });
  const limited = await signIn(testApp, { username, password: PASSWORD });
  const body = {
    partyType: 'customer',
    party: w.customer,
    receivablePayableAccount: w.acc['113'],
    allocations: pairs,
  };
  const forbidden = await call(limited, RECONCILE, send(body));
  expect(forbidden.status).toBeGreaterThanOrEqual(400);
  expect(reasonOf(forbidden)).toBe('ACCOUNTING_RECON_NOTE_FORBIDDEN');
  expect(forbidden.body.error?.fieldViolations?.[0]?.field).toBe(
    'lines.allocations.1.referenceName',
  );
  await untouched();

  // The note's date falls in the frozen period nobody here may write to: refused before the receipt is applied.
  const company = (body: Row) =>
    call(w.admin, '/accounting/company', send(body, 'PUT'));
  expect((await company({ accountsFrozenTillDate: TODAY })).status).toBe(200);
  try {
    const frozen = await call(w.admin, RECONCILE, send(body));
    expect(reasonOf(frozen)).toBe('ACCOUNTING_FROZEN_POSTING');
    expect(frozen.body.error?.fieldViolations?.[0]?.field).toBe(
      'lines.allocations.1.debitOrCreditNotePostingDate',
    );
    await untouched();
  } finally {
    expect((await company({ accountsFrozenTillDate: null })).status).toBe(200);
  }

  // Nothing wrong: the same pairs apply together.
  ok(await call(w.admin, RECONCILE, send(body)));
  expect(await unallocatedOf(app, receipt)).toBe(0);
  expect(await outstandingOf(app, inv)).toBe(600_000);
});

test('default advance account: advances booked apart are listed and reconciled through it, a wrong kind of account is refused, and the party fills it in', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const connection = connectionOf(app);
  const advanceAccount = await create(w.admin, 'account', {
    name: 'Khách ứng trước (đối trừ)',
    accountNumber: '26',
    parentAccount: w.acc['2'],
    accountType: 'receivable',
  });
  const setCompany = (on: boolean) =>
    connection.query
      .updateTable('companies')
      .set({
        bookAdvancePaymentsInSeparatePartyAccount: on,
        defaultAdvanceReceivedAccount: on ? advanceAccount : null,
      })
      .where('id', '=', 'main')
      .execute();
  await setCompany(true);
  try {
    const fresh = await create(w.admin, 'customer', { name: 'Khách ứng riêng (đối trừ)' });
    const receipt = await payment(w, {
      paymentType: 'receive',
      amount: 300_000,
      values: { party: fresh },
    });
    expect((await row(app, 'paymentEntries', receipt)).paidFrom).toBe(advanceAccount);
    const of = (extra: Record<string, string>) => entries(w, { party: fresh, ...extra });
    const names = async (extra: Record<string, string>) => {
      const reply = await of(extra);
      ok(reply);
      return openOf(reply).payments.map((payment) => String(payment.referenceName));
    };
    // The tool starts with the party's account, else the company's default.
    const start = await call(
      w.admin,
      `/accounting/reconciliation/advanceAccount?partyType=customer&party=${fresh}`,
    );
    expect(start.body.data).toEqual({ account: advanceAccount });
    // Naming the account lists what was paid into it; with the company no longer booking apart, the payment keeps the mark.
    expect(await names({ defaultAdvanceAccount: advanceAccount })).toContain(receipt);
    await setCompany(false);
    expect(await names({})).not.toContain(receipt);
    expect(await names({ defaultAdvanceAccount: advanceAccount })).toContain(receipt);
    // A group, or an account that does not exist, is no advance account (the kind is the screen's filter, as in ERPNext).
    for (const bad of [w.acc['2'], 'no-such-account']) {
      const refused = await of({ defaultAdvanceAccount: bad! });
      expect(refused.status).toBe(400);
      expect(reasonOf(refused)).toBe('ACCOUNTING_RECON_ADVANCE_ACCOUNT_INVALID');
    }
    expect(
      (
        await call(
          w.admin,
          `/accounting/reconciliation/advanceAccount?partyType=customer&party=${fresh}`,
        )
      ).body.data,
    ).toEqual({ account: null });
    // Reconciling through it applies the advance to an invoice.
    const inv = await invoice(w, 'salesInvoice', 500_000, { customer: fresh });
    const applied = await call(
      w.admin,
      RECONCILE,
      send({
        partyType: 'customer',
        party: fresh,
        receivablePayableAccount: w.acc['113'],
        defaultAdvanceAccount: advanceAccount,
        allocations: [pair(receipt, inv, 300_000)],
      }),
    );
    ok(applied);
    expect(await outstandingOf(app, inv)).toBe(200_000);
    expect(await unallocatedOf(app, receipt)).toBe(0);
  } finally {
    await setCompany(false);
  }
}, 120_000);

test('default advance account: an invoice booked straight into the advance account is not listed, so no row is left that cannot be paid', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const advanceAccount = await create(w.admin, 'account', {
    name: 'Khách ứng trước (hoá đơn)',
    accountNumber: '27',
    parentAccount: w.acc['2'],
    accountType: 'receivable',
  });
  const fresh = await create(w.admin, 'customer', { name: 'Khách hoá đơn ứng riêng' });
  const inv = await invoice(w, 'salesInvoice', 400_000, {
    customer: fresh,
    debitTo: advanceAccount,
  });
  expect((await row(app, 'salesInvoices', inv)).debitTo).toBe(advanceAccount);
  const invoicesOf = async (extra: Record<string, string>) => {
    const reply = await entries(w, { party: fresh, ...extra });
    ok(reply);
    return openOf(reply).invoices.map((item) => String(item.invoiceNumber));
  };
  // An invoice's own account is a receivable or payable; the advance account holds the payment side only. An invoice forced onto it
  // is not listed (it could not be paid: its ledger rows are on another account than the payment's), named or not.
  expect(await invoicesOf({})).not.toContain(inv);
  expect(await invoicesOf({ defaultAdvanceAccount: advanceAccount })).not.toContain(inv);
  const receipt = await payment(w, {
    paymentType: 'receive',
    amount: 150_000,
    values: { party: fresh },
  });
  const refused = await call(
    w.admin,
    RECONCILE,
    send({
      partyType: 'customer',
      party: fresh,
      receivablePayableAccount: w.acc['113'],
      defaultAdvanceAccount: advanceAccount,
      allocations: [pair(receipt, inv, 150_000)],
    }),
  );
  expect(refused.status).toBe(400);
  expect(reasonOf(refused)).toBe('ACCOUNTING_RECON_INVOICE_PARTY_MISMATCH');
  expect(await outstandingOf(app, inv)).toBe(400_000);
}, 120_000);
