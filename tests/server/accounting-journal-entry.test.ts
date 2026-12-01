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
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { realtimeServiceToken } from '@nocobase/app-server/realtime';
import { expect, vi } from 'vitest';

import { journalReferencesToken } from '../../server/accounting/journal-references.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { moneyInWords } from '../../server/accounting/money-words.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The journal entry (accounting-plan.md, B5) on the real type: made, checked, approved, posted, reversed, cancelled, and a long
 * one posted by the background follow-up. Posting goes through the real gate, so these also prove the type's `accounting` part.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
const PASSWORD = 'Member-test-123!';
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

interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  costCenter: string;
  customer: string;
  supplier: string;
}
let built: Promise<World> | undefined;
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
    expect(
      (
        await call(
          admin,
          '/documents/fiscalYear/records',
          send({
            values: {
              name: '2026',
              yearStartDate: '2026-01-01',
              yearEndDate: '2026-12-31',
            },
          }),
        )
      ).status,
    ).toBe(201);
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
    const company = await connection.query
      .selectFrom('companies')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirstOrThrow<Record<string, unknown>>();
    const customer = await call(
      admin,
      '/documents/customer/records',
      send({ values: { name: 'Khách A' } }),
    );
    const supplier = await call(
      admin,
      '/documents/supplier/records',
      send({ values: { name: 'Nhà cung cấp B' } }),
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
      costCenter: String(company.costCenter),
      customer: customer.body.data!.id,
      supplier: supplier.body.data!.id,
    };
  })();
  return built;
}

interface Entry {
  account: string;
  debit?: number;
  credit?: number;
  party?: string;
  partyType?: 'customer' | 'supplier';
  costCenter?: string;
  referenceType?: string;
  referenceName?: string;
  isAdvance?: string;
  referenceDetailNo?: string;
}
const pair = (w: World, amount = 1000): Entry[] => [
  { account: w.acc['111'], debit: amount },
  { account: w.acc['51'], credit: amount },
];
const toLine = (entry: Entry) => ({
  values: {
    account: entry.account,
    debitInAccountCurrency: entry.debit ?? 0,
    creditInAccountCurrency: entry.credit ?? 0,
    ...(entry.party ? { party: entry.party, partyType: entry.partyType } : {}),
    ...(entry.costCenter ? { costCenter: entry.costCenter } : {}),
    ...(entry.referenceType
      ? {
          referenceType: entry.referenceType,
          referenceName: entry.referenceName,
        }
      : {}),
    ...(entry.isAdvance ? { isAdvance: entry.isAdvance } : {}),
    ...(entry.referenceDetailNo
      ? { referenceDetailNo: entry.referenceDetailNo }
      : {}),
  },
});

const make = (
  w: World,
  lines: readonly Entry[],
  values: Record<string, unknown> = {},
) =>
  call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: '2026-06-15', ...values },
      lines: { accounts: lines.map(toLine) },
    }),
  );
const step = (w: World, id: string, name: string, body: unknown = {}) =>
  call(
    w.admin,
    `/documents/journalEntry/records/${id}/transitions/${name}`,
    send(body),
  );
/** Made and approved (and so posted): the id. */
async function approved(
  w: World,
  lines: readonly Entry[],
  values: Record<string, unknown> = {},
): Promise<string> {
  const made = await make(w, lines, values);
  expect(made.status).toBe(201);
  const done = await step(w, made.body.data!.id, 'submit');
  expect(done.status).toBe(200);
  return made.body.data!.id;
}
const ledgerOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .orderBy('sort')
    .execute<Record<string, unknown>>();
const header = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('journalEntries')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow<Record<string, unknown>>();
const amount = (value: unknown) => Number(value ?? 0);
const net = (rows: Record<string, unknown>[]) =>
  rows.reduce((sum, row) => sum + amount(row.debit) - amount(row.credit), 0);
async function eventually<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs = 15_000,
): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > until) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
/** The reason a call was refused with. */
const reasonOf = (reply: Reply) => reply.body.error?.reason;

test('a journal entry is made with its totals, title and words, approved into the ledger, and cancelled by reversing lines', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await make(w, [
    { account: w.acc['111'], debit: 1_200_000, referenceDetailNo: 'ROW-7' },
    { account: w.acc['31'], credit: 1_200_000, costCenter: w.costCenter },
  ]);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  expect(String(made.body.data!.number)).toMatch(/^PKT-2026-\d{5}$/u);
  const row = await header(app, id);
  expect(amount(row.totalDebit)).toBe(1_200_000);
  expect(amount(row.totalCredit)).toBe(1_200_000);
  expect(amount(row.difference)).toBe(0);
  expect(row.voucherType).toBe('journalEntry');
  expect(row.title).toBeTruthy();
  const lines = await connectionOf(app)
    .query.selectFrom('journalEntryAccounts')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  expect(lines.map((line) => amount(line.debit))).toEqual([1_200_000, 0]);
  expect(lines[0]).toMatchObject({
    accountCurrency: 'VND',
    accountType: 'cash',
  });
  expect(String(lines[0].againstAccount)).toContain('Sales');
  expect(await ledgerOf(app, id)).toHaveLength(0);
  expect((await step(w, id, 'submit')).body.data).toMatchObject({
    status: 'approved',
  });
  const posted = await ledgerOf(app, id);
  expect(posted).toHaveLength(2);
  expect(posted[0]).toMatchObject({
    voucherType: 'journalEntry',
    voucherSubtype: 'journalEntry',
  });
  expect(net(posted)).toBe(0);
  // `voucher_detail_no` of a journal line is its `referenceDetailNo` (journal_entry gl_composer).
  expect(posted.map((line) => line.voucherDetailNo)).toEqual(['ROW-7', null]);
  expect((await header(app, id)).postingStatus).toBe('posted');
  expect((await step(w, id, 'cancel', { reason: 'sai' })).status).toBe(200);
  const after = await ledgerOf(app, id);
  expect(after).toHaveLength(4);
  expect(net(after)).toBe(0);
  expect((await header(app, id)).postingStatus).toBe('reversed');
  expect(moneyInWords(1_200_000, 'VND')).toBe(
    'Một triệu hai trăm nghìn đồng chẵn',
  );
  expect(moneyInWords(1_005_015, 'VND')).toBe(
    'Một triệu không trăm lẻ năm nghìn không trăm mười lăm đồng chẵn',
  );
});

test('each check of the entry refuses with its own reason', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const refused = async (
    lines: readonly Entry[],
    reason: string,
    values: Record<string, unknown> = {},
  ) => {
    const reply = await make(w, lines, values);
    expect(reasonOf(reply)).toBe(reason);
    expect(reply.status).toBeGreaterThanOrEqual(400);
  };
  const empty = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({ values: { postingDate: '2026-06-15' }, lines: { accounts: [] } }),
  );
  expect(reasonOf(empty)).toBe('ACCOUNTING_JE_NO_ACCOUNTS');
  await refused(
    [{ account: w.acc['111'] }, { account: w.acc['51'], credit: 5 }],
    'ACCOUNTING_GL_ZERO_AMOUNT',
  );
  await refused(
    [{ account: w.acc['111'], debit: 5, credit: 5 }, ...pair(w, 5)],
    'ACCOUNTING_JE_BOTH_SIDES',
  );
  // A receivable account needs a party, of the matching kind; no other account takes one.
  await refused(
    [
      { account: w.acc['113'], debit: 10 },
      { account: w.acc['51'], credit: 10 },
    ],
    'ACCOUNTING_GL_PARTY_REQUIRED',
  );
  await refused(
    [
      {
        account: w.acc['113'],
        debit: 10,
        partyType: 'supplier',
        party: w.supplier,
      },
      { account: w.acc['51'], credit: 10 },
    ],
    'ACCOUNTING_JE_PARTY_TYPE_MISMATCH',
  );
  await refused(
    [
      {
        account: w.acc['111'],
        debit: 10,
        partyType: 'customer',
        party: w.customer,
      },
      { account: w.acc['51'], credit: 10 },
    ],
    'ACCOUNTING_GL_PARTY_ACCOUNT_TYPE',
  );
  // Advances: a customer's advance is a credit, a supplier's a debit.
  await refused(
    [
      {
        account: w.acc['113'],
        debit: 10,
        partyType: 'customer',
        party: w.customer,
        isAdvance: 'yes',
      },
      { account: w.acc['51'], credit: 10 },
    ],
    'ACCOUNTING_JE_ADVANCE_CUSTOMER_DEBIT',
  );
  await refused(
    [
      {
        account: w.acc['21'],
        credit: 10,
        partyType: 'supplier',
        party: w.supplier,
        isAdvance: 'yes',
      },
      { account: w.acc['51'], debit: 10 },
    ],
    'ACCOUNTING_JE_ADVANCE_SUPPLIER_CREDIT',
  );
  // An order is a payment in advance, so the line must say so; and the order must exist to be named.
  await refused(
    [
      {
        account: w.acc['113'],
        credit: 10,
        partyType: 'customer',
        party: w.customer,
        referenceType: 'salesOrder',
        referenceName: 'SO-1',
      },
      { account: w.acc['111'], debit: 10 },
    ],
    'ACCOUNTING_JE_ADVANCE_ORDER',
  );
  // A refusal of a save names the row (from 1) and the cell, for the form to show it there.
  const cell = await make(w, [
    {
      account: w.acc['113'],
      credit: 10,
      partyType: 'customer',
      party: w.customer,
      referenceType: 'salesOrder',
      referenceName: 'SO-1',
    },
    { account: w.acc['111'], debit: 10 },
  ]);
  expect(cell.body.error?.fieldViolations?.[0]?.field).toBe(
    'lines.accounts.0.isAdvance',
  );
  expect(cell.body.error?.metadata?.location).toEqual({
    field: 'isAdvance',
    line: 'accounts',
    row: 1,
  });
  await refused(
    [
      {
        account: w.acc['113'],
        credit: 10,
        partyType: 'customer',
        party: w.customer,
        referenceType: 'salesOrder',
        referenceName: 'SO-1',
        isAdvance: 'yes',
      },
      { account: w.acc['111'], debit: 10 },
    ],
    'ACCOUNTING_JE_REFERENCE_UNAVAILABLE',
  );
  // A bank document date without its number.
  await refused(pair(w, 5), 'ACCOUNTING_JE_CHEQUE_DATE_REQUIRED', {
    chequeNo: 'CK1',
  });
  // Unbalanced saves as a draft, and the approval is refused with its reason; the draft stays a draft with no entries.
  const unbalanced = await make(w, [
    { account: w.acc['111'], debit: 900 },
    { account: w.acc['51'], credit: 100 },
  ]);
  expect(unbalanced.status).toBe(201);
  const id = unbalanced.body.data!.id;
  expect(amount((await header(app, id)).difference)).toBe(800);
  const refusal = await step(w, id, 'submit');
  expect(refusal.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(refusal.body)).toContain(
    'Total Debit must be equal to Total Credit',
  );
  // The step's refusal carries the rule's own reason and the field to show it at, not a bare RULE_REJECTED.
  expect(reasonOf(refusal)).toBe('ACCOUNTING_JE_UNBALANCED');
  expect(refusal.body.error?.fieldViolations?.[0]?.field).toBe('difference');
  expect(refusal.body.error?.metadata?.location).toEqual({
    field: 'difference',
  });
  expect(await ledgerOf(app, id)).toHaveLength(0);
  expect((await header(app, id)).status).toBe('draft');
});

test('a bank entry needs the number and date of its bank document; an opening entry is forced to opening', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const bank = await make(
    w,
    [
      { account: w.acc['112'], debit: 500 },
      { account: w.acc['51'], credit: 500 },
    ],
    { voucherType: 'bankEntry' },
  );
  expect(bank.status).toBe(201);
  const missing = await step(w, bank.body.data!.id, 'submit');
  expect(missing.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(missing.body)).toContain(
    'number and date of the bank document',
  );
  const number = await call(
    w.admin,
    `/documents/journalEntry/records/${bank.body.data!.id}`,
    send({ values: { chequeNo: 'UNC-9', chequeDate: '2026-06-14' } }, 'PATCH'),
  );
  expect(number.status).toBe(200);
  expect((await step(w, bank.body.data!.id, 'submit')).status).toBe(200);
  expect(String((await header(app, bank.body.data!.id)).remark)).toContain(
    'UNC-9',
  );
  // Opening entry: `isOpening` is set whatever was sent, and the ledger lines carry it.
  const opening = await approved(
    w,
    [
      { account: w.acc['111'], debit: 7_000 },
      { account: w.acc['51'], credit: 7_000 },
    ],
    { voucherType: 'openingEntry', isOpening: false },
  );
  expect(Boolean((await header(app, opening)).isOpening)).toBe(true);
  const lines = await ledgerOf(app, opening);
  expect(lines).toHaveLength(2);
  expect(
    lines.every((row) => row.isOpening === true || row.isOpening === 1),
  ).toBe(true);
  // The ledger refuses an opening entry on a profit-and-loss account (the posting path's own check).
  const bad = await make(
    w,
    [
      { account: w.acc['111'], debit: 10 },
      { account: w.acc['31'], credit: 10, costCenter: w.costCenter },
    ],
    { voucherType: 'openingEntry' },
  );
  const refusal = await step(w, bad.body.data!.id, 'submit');
  expect(JSON.stringify(refusal.body)).toContain('ACCOUNTING_GL_OPENING_PL');
});

test('a line pays off a line of another entry, in the right direction, once', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cust = { partyType: 'customer' as const, party: w.customer };
  // A owes: the customer is debited on the receivable account.
  const a = await approved(w, [
    { account: w.acc['113'], debit: 1000, ...cust },
    { account: w.acc['51'], credit: 1000 },
  ]);
  const refuse = async (lines: Entry[], reason: string) => {
    const reply = await make(w, lines);
    expect(reasonOf(reply)).toBe(reason);
  };
  // Not itself, not an account it does not have, not an asset debited, and not a side with nothing to pay.
  await refuse(
    [
      { account: w.acc['111'], debit: 1000 },
      {
        account: w.acc['113'],
        credit: 1000,
        ...cust,
        referenceType: 'journalEntry',
        referenceName: 'no-such',
      },
    ],
    'ACCOUNTING_JE_REFERENCE_ACCOUNT_MISSING',
  );
  await refuse(
    [
      {
        account: w.acc['113'],
        debit: 1000,
        ...cust,
        referenceType: 'journalEntry',
        referenceName: a,
      },
      { account: w.acc['51'], credit: 1000 },
    ],
    'ACCOUNTING_JE_REFERENCE_DIRECTION',
  );
  await refuse(
    [
      { account: w.acc['111'], debit: 1000 },
      {
        account: w.acc['21'],
        credit: 1000,
        partyType: 'supplier',
        party: w.supplier,
        referenceType: 'journalEntry',
        referenceName: a,
      },
    ],
    'ACCOUNTING_JE_REFERENCE_DIRECTION',
  );
  const paid = await make(w, [
    { account: w.acc['111'], debit: 1000 },
    {
      account: w.acc['113'],
      credit: 1000,
      ...cust,
      referenceType: 'journalEntry',
      referenceName: a,
    },
  ]);
  expect(paid.status).toBe(201);
  const b = paid.body.data!.id;
  // Self reference on an existing draft.
  const self = await call(
    w.admin,
    `/documents/journalEntry/records/${b}`,
    send(
      {
        values: {},
        lines: {
          accounts: [
            toLine({ account: w.acc['111'], debit: 1000 }),
            toLine({
              account: w.acc['113'],
              credit: 1000,
              ...cust,
              referenceType: 'journalEntry',
              referenceName: b,
            }),
          ],
        },
      },
      'PATCH',
    ),
  );
  expect(reasonOf(self)).toBe('ACCOUNTING_JE_REFERENCE_SELF');
  expect((await step(w, b, 'submit')).status).toBe(200);
  // The payment ledger of A nets to nothing once B is posted.
  const ple = await connectionOf(app)
    .query.selectFrom('paymentLedgerEntries')
    .selectAll()
    .where('againstVoucherNo', '=', a)
    .execute<Record<string, unknown>>();
  expect(ple).toHaveLength(2);
  expect(ple.reduce((sum, row) => sum + amount(row.amount), 0)).toBe(0);
  expect(ple.every((row) => row.againstVoucherType === 'journalEntry')).toBe(
    true,
  );
  // A line with nothing left to pay: A has no unmatched credit on 51 to be paid by a debit... use an entry with no debit on 113.
  const credits = await approved(w, [
    { account: w.acc['111'], debit: 40 },
    { account: w.acc['113'], credit: 40, ...cust },
  ]);
  await refuse(
    [
      { account: w.acc['111'], debit: 40 },
      {
        account: w.acc['113'],
        credit: 40,
        ...cust,
        referenceType: 'journalEntry',
        referenceName: credits,
      },
    ],
    'ACCOUNTING_JE_REFERENCE_NO_UNMATCHED',
  );
});

test('references to invoices and orders go through the resolver B6 registers', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const references = app.container.resolve(journalReferencesToken);
  const cust = { partyType: 'customer' as const, party: w.customer };
  const line = (name: string, extra: Partial<Entry> = {}): Entry[] => [
    { account: w.acc['111'], debit: 300 },
    {
      account: w.acc['113'],
      credit: 300,
      ...cust,
      referenceType: 'salesInvoice',
      referenceName: name,
      ...extra,
    },
  ];
  // B6b registers the real invoice resolvers; take them out to see a type nobody registered refused.
  references.register('salesInvoice', { read: () => Promise.resolve(null) })();
  expect(reasonOf(await make(w, line('SI-1')))).toBe(
    'ACCOUNTING_JE_REFERENCE_UNAVAILABLE',
  );
  const invoices: Record<
    string,
    {
      party: string;
      partyAccount: string;
      outstanding: number;
      approved: boolean;
    }
  > = {
    ok: {
      party: w.customer,
      partyAccount: w.acc['113'],
      outstanding: 500,
      approved: true,
    },
    other: {
      party: w.supplier,
      partyAccount: w.acc['113'],
      outstanding: 500,
      approved: true,
    },
    small: {
      party: w.customer,
      partyAccount: w.acc['113'],
      outstanding: 100,
      approved: true,
    },
    draft: {
      party: w.customer,
      partyAccount: w.acc['113'],
      outstanding: 500,
      approved: false,
    },
  };
  const release = references.register('salesInvoice', {
    read: (_tx, id) =>
      Promise.resolve(
        invoices[id]
          ? { kind: 'invoice' as const, number: `SI-${id}`, ...invoices[id] }
          : null,
      ),
  });
  try {
    expect(reasonOf(await make(w, line('none')))).toBe(
      'ACCOUNTING_JE_REFERENCE_INVALID',
    );
    expect(reasonOf(await make(w, line('other')))).toBe(
      'ACCOUNTING_JE_REFERENCE_PARTY_ACCOUNT',
    );
    expect(reasonOf(await make(w, line('small')))).toBe(
      'ACCOUNTING_JE_REFERENCE_OUTSTANDING',
    );
    expect(reasonOf(await make(w, line('draft')))).toBe(
      'ACCOUNTING_JE_REFERENCE_NOT_APPROVED',
    );
    // A credit note is not held to the outstanding amount.
    expect(
      (await make(w, line('small'), { voucherType: 'creditNote' })).status,
    ).toBe(201);
    const good = await make(w, line('ok'));
    expect(good.status).toBe(201);
    expect(String((await header(app, good.body.data!.id)).remark)).toContain(
      'SI-ok',
    );
    // The posted line is booked against the invoice.
    expect((await step(w, good.body.data!.id, 'submit')).status).toBe(200);
    const ple = await connectionOf(app)
      .query.selectFrom('paymentLedgerEntries')
      .selectAll()
      .where('voucherNo', '=', good.body.data!.id)
      .execute<Record<string, unknown>>();
    expect(ple[0]).toMatchObject({
      againstVoucherType: 'salesInvoice',
      againstVoucherNo: 'ok',
    });
    // The advance flag: a customer credited with nothing to pay is a caution, never a refusal.
    const caution = await make(w, [
      { account: w.acc['111'], debit: 20 },
      { account: w.acc['113'], credit: 20, ...cust },
    ]);
    expect(caution.status).toBe(201);
    const warned = await call(
      w.admin,
      `/accounting/journalEntries/${caution.body.data!.id}/warnings`,
    );
    expect(warned.status).toBe(200);
    expect(warned.body.data).toMatchObject({
      warnings: [{ reason: 'ADVANCE_NOT_MARKED', line: 2 }],
    });
  } finally {
    release();
  }
});

test('an approved entry has one reversal, and a reversal is not reversed again', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const original = await approved(w, [
    { account: w.acc['111'], debit: 777 },
    { account: w.acc['51'], credit: 777 },
  ]);
  const draft = await make(w, pair(w, 5));
  expect(
    reasonOf(
      await call(
        w.admin,
        `/accounting/journalEntries/${draft.body.data!.id}/reverse`,
        send({}),
      ),
    ),
  ).toBe('ACCOUNTING_JE_REVERSAL_SOURCE_NOT_APPROVED');
  const reversed = await call(
    w.admin,
    `/accounting/journalEntries/${original}/reverse`,
    send({ postingDate: '2026-06-20' }),
  );
  expect(reversed.status).toBe(201);
  const reversal = reversed.body.data!.id;
  const row = await header(app, reversal);
  expect(row.reversalOf).toBe(original);
  expect(amount(row.totalDebit)).toBe(777);
  const lines = await connectionOf(app)
    .query.selectFrom('journalEntryAccounts')
    .selectAll()
    .where('documentId', '=', reversal)
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  expect(lines.map((l) => [amount(l.debit), amount(l.credit)])).toEqual([
    [0, 777],
    [777, 0],
  ]);
  // One reversal for each entry, even while it is a draft.
  expect(
    reasonOf(
      await call(
        w.admin,
        `/accounting/journalEntries/${original}/reverse`,
        send({}),
      ),
    ),
  ).toBe('ACCOUNTING_JE_REVERSAL_EXISTS');
  expect((await step(w, reversal, 'submit')).status).toBe(200);
  expect(
    net([
      ...(await ledgerOf(app, original)),
      ...(await ledgerOf(app, reversal)),
    ]),
  ).toBe(0);
  expect(
    reasonOf(
      await call(
        w.admin,
        `/accounting/journalEntries/${reversal}/reverse`,
        send({}),
      ),
    ),
  ).toBe('ACCOUNTING_JE_REVERSAL_OF_REVERSAL');
  // Once the reversal is cancelled the entry may be reversed again.
  expect((await step(w, reversal, 'cancel', { reason: 'x' })).status).toBe(200);
  expect(
    (
      await call(
        w.admin,
        `/accounting/journalEntries/${original}/reverse`,
        send({}),
      )
    ).status,
  ).toBe(201);
  // A client cannot forge or change `reversalOf` on a plain entry.
  const forged = await make(w, pair(w, 3), { reversalOf: original });
  expect(reasonOf(forged)).toBe('ACCOUNTING_JE_REVERSAL_EXISTS');
});

test('the reversal draft is read and saved nothing; the saved form is the entry\'s one reversal', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const original = await approved(w, [
    { account: w.acc['111'], debit: 321 },
    { account: w.acc['51'], credit: 321 },
  ]);
  const draft = await make(w, pair(w, 4));
  const refused = await call(
    w.admin,
    `/accounting/journalEntries/${draft.body.data!.id}/reversalDraft`,
  );
  expect(reasonOf(refused)).toBe('ACCOUNTING_JE_REVERSAL_SOURCE_NOT_APPROVED');
  const before = (
    await connectionOf(app)
      .query.selectFrom('journalEntries')
      .select('id')
      .execute<Record<string, unknown>>()
  ).length;
  const read = await call(
    w.admin,
    `/accounting/journalEntries/${original}/reversalDraft`,
  );
  expect(read.status).toBe(200);
  const data = read.body.data as unknown as {
    values: Record<string, unknown>;
    lines: { accounts: { values: Record<string, unknown> }[] };
  };
  expect(data.values.reversalOf).toBe(original);
  expect(
    data.lines.accounts.map((l) => [
      amount(l.values.debitInAccountCurrency),
      amount(l.values.creditInAccountCurrency),
    ]),
  ).toEqual([
    [0, 321],
    [321, 0],
  ]);
  // Nothing was saved by reading it.
  expect(
    (
      await connectionOf(app)
        .query.selectFrom('journalEntries')
        .select('id')
        .execute<Record<string, unknown>>()
    ).length,
  ).toBe(before);
  // The person saves the form: the one reversal exists, and a second draft is refused.
  const saved = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { ...data.values, postingDate: '2026-06-20' },
      lines: { accounts: data.lines.accounts },
    }),
  );
  expect(saved.status).toBe(201);
  expect(
    reasonOf(
      await call(
        w.admin,
        `/accounting/journalEntries/${original}/reversalDraft`,
      ),
    ),
  ).toBe('ACCOUNTING_JE_REVERSAL_EXISTS');
});

test('an entry of more than 100 lines is submitted and cancelled by the submission queue, as journal_entry.py:216-234', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const realtime = app.container.resolve(realtimeServiceToken);
  const published = () => realtime.diagnostics().published;
  const before = published();
  try {
    const lines: Entry[] = [
      ...Array.from({ length: 100 }, () => ({
        account: w.acc['111'],
        debit: 1,
      })),
      { account: w.acc['51'], credit: 100 },
    ];
    expect(lines).toHaveLength(101);
    const made = await make(w, lines);
    expect(made.status).toBe(201);
    const id = made.body.data!.id;
    // Duyệt answers 202 at once: the document is still a draft until the job has run.
    const queued = await step(w, id, 'submit');
    expect(queued.status).toBe(202);
    expect(queued.body.data).toMatchObject({ queued: { status: 'queued', action: 'submit', alreadyQueued: false } });
    const state = async () => (await header(app, id)).postingStatus;
    expect(await eventually(state, (value) => value === 'posted')).toBe('posted');
    expect((await header(app, id)).status).toBe('approved');
    expect(await ledgerOf(app, id)).toHaveLength(101);
    // The person who clicked is told at once on their screen, since it ended within 60 seconds (`notify`, :129): one realtime
    // publication and no Inbox message.
    expect(await eventually(async () => published() - before, (count) => count >= 1)).toBe(1);
    expect(sent.mock.calls.filter(([message]) => message.source?.type === 'erp2.submissionQueue.finished')).toHaveLength(0);
    // Cancelling goes to the queue too (:228-234) and reverses it in the job.
    const cancelled = await step(w, id, 'cancel', { reason: 'x' });
    expect(cancelled.status).toBe(202);
    expect(await eventually(state, (value) => value === 'reversed')).toBe('reversed');
    expect((await header(app, id)).status).toBe('cancelled');
    expect(await ledgerOf(app, id)).toHaveLength(202);
  } finally {
    sent.mockRestore();
  }
}, 60_000);

test('an unbalanced entry of more than 100 lines is queued on Duyệt; the job checks Debit and Credit and tells the person who pressed it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const realtime = app.container.resolve(realtimeServiceToken);
  const before = realtime.diagnostics().published;
  try {
    // `before_submit` (journal_entry.py:236) runs in the queue for these entries: the click is not refused, the job is.
    const lines: Entry[] = [
      ...Array.from({ length: 100 }, () => ({
        account: w.acc['111'],
        debit: 1,
      })),
      { account: w.acc['51'], credit: 90 },
    ];
    const made = await make(w, lines);
    expect(made.status).toBe(201);
    const id = made.body.data!.id;
    const queued = await step(w, id, 'submit');
    expect(queued.status).toBe(202);
    // Ended within 60 seconds: told on the screen at once (no Inbox message), with a link to the failed request (`notify`, :114-139).
    const published = () => realtime.diagnostics().published - before;
    expect(await eventually(async () => published(), (count) => count >= 1)).toBe(1);
    expect(sent.mock.calls.filter(([message]) => message.source?.type === 'erp2.submissionQueue.failed')).toHaveLength(0);
    // The document is as it was, and the request says why.
    expect((await header(app, id)).status).toBe('draft');
    expect(await ledgerOf(app, id)).toHaveLength(0);
    const row = await connectionOf(app)
      .query.selectFrom('submissionQueues')
      .select(['status', 'exception', 'enqueuedById'])
      .where('refId', '=', id)
      .executeTakeFirstOrThrow<{ status: string; exception: string; enqueuedById: string }>();
    expect(row.status).toBe('failed');
    expect(row.exception).toContain('Total Debit must be equal to Total Credit');
    // An entry of 100 lines or fewer is still refused at the click.
    const small = await make(w, [{ account: w.acc['111'], debit: 5 }, { account: w.acc['51'], credit: 4 }]);
    const refused = await step(w, small.body.data!.id, 'submit');
    expect(refused.status).toBe(400);
    expect(reasonOf(refused)).toBe('ACCOUNTING_JE_UNBALANCED');
  } finally {
    sent.mockRestore();
  }
}, 60_000);

test('the routes need a signed-in person with the right to the entry', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const id = await approved(w, pair(w, 11));
  for (const url of [
    `/accounting/journalEntries/${id}/warnings`,
    `/accounting/ledger/preview/journalEntry/${id}`,
  ])
    expect((await request(url)).status).toBe(401);
  expect(
    (await request(`/accounting/journalEntries/${id}/reverse`, send({})))
      .status,
  ).toBe(401);
  // A person with no grant on the type is refused the routes and the generic ones.
  expect(
    (await call(w.stranger, `/accounting/journalEntries/${id}/warnings`))
      .status,
  ).toBe(403);
  expect(
    (
      await call(
        w.stranger,
        `/accounting/journalEntries/${id}/reverse`,
        send({}),
      )
    ).status,
  ).toBe(403);
  expect(
    (await call(w.stranger, `/documents/journalEntry/records/${id}`)).status,
  ).toBeGreaterThanOrEqual(403);
  expect(
    (
      await call(
        w.stranger,
        '/documents/journalEntry/records',
        send({
          values: { postingDate: '2026-06-15' },
          lines: { accounts: [] },
        }),
      )
    ).status,
  ).toBe(403);
  // The person who may do it gets the answer.
  expect(
    (await call(w.admin, `/accounting/journalEntries/${id}/warnings`)).status,
  ).toBe(200);
  const preview = await call(
    w.admin,
    `/accounting/ledger/preview/journalEntry/${id}`,
  );
  expect(preview.status).toBe(200);
});

test('the screen reads the posted entries with their names, the reversal link and the party choices of a line', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const id = await approved(w, [
    { account: w.acc['111'], debit: 4_321 },
    { account: w.acc['31'], credit: 4_321, costCenter: w.costCenter },
  ]);
  const entries = await call(
    w.admin,
    `/accounting/ledger/entries/journalEntry/${id}`,
  );
  expect(entries.status).toBe(200);
  const data = entries.body.data as unknown as {
    postingStatus: string;
    totalDebit: number;
    totalCredit: number;
    lines: {
      accountNumber: string | null;
      accountName: string | null;
      costCenterName: string | null;
      debit: number;
      credit: number;
    }[];
  };
  expect(data.postingStatus).toBe('posted');
  expect([data.totalDebit, data.totalCredit]).toEqual([4_321, 4_321]);
  expect(data.lines.map((line) => line.accountNumber)).toEqual(['111', '31']);
  expect(data.lines.every((line) => line.accountName)).toBe(true);
  expect(data.lines[1].costCenterName).toBeTruthy();
  // The same two reads need a session and the right to the entry.
  expect(
    (await request(`/accounting/ledger/entries/journalEntry/${id}`)).status,
  ).toBe(401);
  expect(
    (await call(w.stranger, `/accounting/ledger/entries/journalEntry/${id}`))
      .status,
  ).toBe(403);
  expect(
    (await request(`/accounting/journalEntries/${id}/reversal`)).status,
  ).toBe(401);
  expect(
    (await call(w.stranger, `/accounting/journalEntries/${id}/reversal`))
      .status,
  ).toBe(403);

  // "Liên quan": the entry and its reversal point at each other; a cancelled reversal does not count.
  const none = await call(w.admin, `/accounting/journalEntries/${id}/reversal`);
  expect(none.body.data).toEqual({ reversalOf: null, reversedBy: null });
  const made = await call(
    w.admin,
    `/accounting/journalEntries/${id}/reverse`,
    send({ postingDate: '2026-06-20' }),
  );
  const reversal = made.body.data!.id;
  const forward = await call(
    w.admin,
    `/accounting/journalEntries/${id}/reversal`,
  );
  expect(forward.body.data).toMatchObject({
    reversedBy: { id: reversal, status: 'draft' },
    reversalOf: null,
  });
  const back = await call(
    w.admin,
    `/accounting/journalEntries/${reversal}/reversal`,
  );
  expect(back.body.data).toMatchObject({ reversalOf: { id } });
  // A draft cannot be cancelled (document.py:1809): the reversal is approved first.
  expect((await step(w, reversal, 'submit')).status).toBe(200);
  expect((await step(w, reversal, 'cancel', { reason: 'x' })).status).toBe(200);
  expect(
    (await call(w.admin, `/accounting/journalEntries/${id}/reversal`)).body
      .data,
  ).toEqual({ reversalOf: null, reversedBy: null });

  // The party of a line is a record of the type chosen beside it: the picker's options are that type's records.
  const parties = await call(
    w.admin,
    '/documents/journalEntry/options/accounts.party/linked?target=customer',
  );
  expect(parties.status).toBe(200);
  expect(
    (parties.body.data as unknown as { id: string }[]).some(
      (option) => option.id === w.customer,
    ),
  ).toBe(true);
});

test('the fill-the-table read: the outstanding invoices of a write-off entry', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const anonymous = await request(
    '/accounting/journalEntries/outstandingInvoices?basedOn=receivable',
  );
  expect(anonymous.status).toBe(401);
  expect(
    (
      await call(
        w.stranger,
        '/accounting/journalEntries/outstandingInvoices?basedOn=receivable',
      )
    ).status,
  ).toBe(403);

  const owed = await call(
    w.admin,
    '/accounting/journalEntries/outstandingInvoices?basedOn=receivable&writeOffAmount=100',
  );
  expect(owed.status).toBe(200);
  expect(owed.body.data).toEqual({ items: [], truncated: false });
  expect(
    (
      await call(
        w.admin,
        '/accounting/journalEntries/outstandingInvoices?basedOn=nonsense',
      )
    ).status,
  ).toBe(400);
});

// ---- The submission queue's lock, banner, list, notice and clean-up (Frappe: model/document.py:1110, :2714, :4340; submission_queue.py) ----

interface QueueRow {
  id: string;
  status?: string;
  ageMinutes?: number;
  unlocked?: boolean;
  by?: string;
}
/** A request that waits in the queue with no job behind it, so the lock can be looked at as long as the test wants. */
async function waiting(
  app: Application,
  entryId: string,
  row: QueueRow = { id: randomUUID() },
): Promise<string> {
  const admin = { id: 'person-1' };
  await connectionOf(app)
    .query.insertInto('submissionQueues')
    .values({
      id: row.id,
      refType: 'journalEntry',
      refId: entryId,
      refLabel: 'PKT-TEST',
      action: 'submit',
      status: row.status ?? 'queued',
      enqueuedById: row.by ?? admin.id,
      createdAt: new Date(
        Date.now() - (row.ageMinutes ?? 1) * 60_000,
      ).toISOString(),
      ...(row.unlocked
        ? { unlockedAt: new Date().toISOString(), unlockedById: admin.id }
        : {}),
    })
    .execute();
  return row.id;
}
const bigEntry = (w: World): Entry[] => [
  ...Array.from({ length: 100 }, () => ({ account: w.acc['111'], debit: 1 })),
  { account: w.acc['51'], credit: 100 },
];
const edit = (w: World, id: string, remark: string) =>
  call(
    w.admin,
    `/documents/journalEntry/records/${id}`,
    send({ values: { userRemark: remark } }, 'PATCH'),
  );

test('a document with a request in the queue is locked: no save, no step, "already queued" for a second click; the lock lapses after 3 hours (document.py:820-830, :1110-1132)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await make(w, bigEntry(w));
  const id = made.body.data!.id;
  // Nothing is waiting: the document is saved.
  expect((await edit(w, id, 'free')).status).toBe(200);
  const queueId = await waiting(app, id, { id: randomUUID(), ageMinutes: 1 });
  // A save is refused with the sentence of check_if_locked, and "Force Unlock" is not yet offered (30 minutes, :1116).
  const refused = await edit(w, id, 'locked');
  expect(refused.status).toBe(409);
  expect(reasonOf(refused)).toBe('DOCUMENT_LOCKED');
  expect(refused.body.error).toMatchObject({
    metadata: { unlockable: false, queueId },
  });
  // A second click on Duyệt is not queued again: it names the request that is waiting (queue_submission, :169-179).
  const again = await step(w, id, 'submit');
  expect(again.status).toBe(202);
  expect(again.body.data).toMatchObject({
    queued: { id: queueId, status: 'queued', alreadyQueued: true },
  });
  const rows = await connectionOf(app)
    .query.selectFrom('submissionQueues')
    .select(['id'])
    .where('refId', '=', id)
    .execute<{ id: string }>();
  expect(rows).toHaveLength(1);
  // Deleting is refused too.
  expect(
    (await call(w.admin, `/documents/journalEntry/records/${id}`, send(undefined, 'DELETE'))).status,
  ).toBe(409);
  // After 30 minutes the refusal offers the unlock.
  await connectionOf(app)
    .query.updateTable('submissionQueues')
    .set({ createdAt: new Date(Date.now() - 31 * 60_000).toISOString() })
    .where('id', '=', queueId)
    .execute();
  const soft = await edit(w, id, 'soft');
  expect(soft.status).toBe(409);
  expect(soft.body.error).toMatchObject({ metadata: { unlockable: true } });
  // After 3 hours the lock has lapsed by itself, and the request is still `queued` (DOCUMENT_LOCK_EXPIRY, :323).
  await connectionOf(app)
    .query.updateTable('submissionQueues')
    .set({ createdAt: new Date(Date.now() - 181 * 60_000).toISOString() })
    .where('id', '=', queueId)
    .execute();
  expect((await edit(w, id, 'lapsed')).status).toBe(200);
  const row = await connectionOf(app)
    .query.selectFrom('submissionQueues')
    .select(['status'])
    .where('id', '=', queueId)
    .executeTakeFirstOrThrow<{ status: string }>();
  expect(row.status).toBe('queued');
}, 60_000);

test('Force Unlock takes the lock off a document (unlock_document), "Mở khoá chứng từ" does it from the request (unlock_doc), and a finished request has nothing to unlock', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const id = (await make(w, bigEntry(w))).body.data!.id;
  const queueId = await waiting(app, id, { id: randomUUID(), ageMinutes: 40 });
  expect(await eventually(async () => (await edit(w, id, 'a')).status, (s) => s === 409)).toBe(409);
  // Not signed in, and a person with no grant on the type, are refused.
  expect((await request(`/documents/journalEntry/records/${id}/unlock`, send({}))).status).toBe(401);
  expect((await call(w.stranger, `/documents/journalEntry/records/${id}/unlock`, send({}))).status).toBeGreaterThanOrEqual(403);
  // The one who may save the document unlocks it; the request stays `queued`.
  const unlocked = await call(w.admin, `/documents/journalEntry/records/${id}/unlock`, send({}));
  expect(unlocked.status).toBe(200);
  expect(unlocked.body.data).toMatchObject({ unlocked: true });
  expect((await edit(w, id, 'b')).status).toBe(200);
  const kept = await connectionOf(app)
    .query.selectFrom('submissionQueues')
    .select(['status', 'unlockedAt'])
    .where('id', '=', queueId)
    .executeTakeFirstOrThrow<{ status: string; unlockedAt: unknown }>();
  expect(kept.status).toBe('queued');
  expect(kept.unlockedAt).toBeTruthy();
  // From the request: a second document, locked again by a new request, unlocked by the screen's route.
  const second = (await make(w, bigEntry(w))).body.data!.id;
  const other = await waiting(app, second, { id: randomUUID(), ageMinutes: 2 });
  expect((await edit(w, second, 'a')).status).toBe(409);
  expect((await request(`/accounting/submissionQueues/${other}/unlockDocument`, send({}))).status).toBe(401);
  expect((await call(w.stranger, `/accounting/submissionQueues/${other}/unlockDocument`, send({}))).status).toBe(403);
  expect((await call(w.admin, `/accounting/submissionQueues/${randomUUID()}/unlockDocument`, send({}))).status).toBe(404);
  const done = await call(w.admin, `/accounting/submissionQueues/${other}/unlockDocument`, send({}));
  expect(done.status).toBe(200);
  expect(done.body.data).toMatchObject({ unlocked: true });
  expect((await edit(w, second, 'b')).status).toBe(200);
  // A request that has ended unlocks nothing (:155-165).
  const finished = await waiting(app, second, { id: randomUUID(), status: 'finished' });
  const nothing = await call(w.admin, `/accounting/submissionQueues/${finished}/unlockDocument`, send({}));
  expect(nothing.body.data).toMatchObject({ unlocked: false });
});

test('the list and the detail of the queue: filters by type and number, a person sees their own, the manager sees all (submission_queue.json permissions)', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const id = (await make(w, bigEntry(w))).body.data!.id;
  const mine = await waiting(app, id, { id: randomUUID(), status: 'failed', ageMinutes: 5 });
  await connectionOf(app)
    .query.updateTable('submissionQueues')
    .set({ exception: 'Error: Total Debit must be equal to Total Credit.\n    at x', refLabel: 'PKT-2026-00099' })
    .where('id', '=', mine)
    .execute();
  expect((await request('/accounting/submissionQueues')).status).toBe(401);
  expect((await request(`/accounting/submissionQueues/${mine}`)).status).toBe(401);
  expect((await call(w.stranger, '/accounting/submissionQueues')).status).toBe(403);
  expect((await call(w.stranger, `/accounting/submissionQueues/${mine}`)).status).toBe(403);
  const list = await call(w.admin, `/accounting/submissionQueues?refType=journalEntry&refId=${id}`);
  expect(list.status).toBe(200);
  const rows = list.body.data as unknown as { id: string; status: string; refLabel: string }[];
  expect(rows.map((row) => row.id)).toContain(mine);
  expect((list.body as { canUnlock?: boolean }).canUnlock).toBe(true);
  const byNumber = await call(w.admin, '/accounting/submissionQueues?refLabel=PKT-2026-00099&status=failed');
  expect((byNumber.body.data as unknown as { id: string }[]).map((row) => row.id)).toEqual([mine]);
  const none = await call(w.admin, '/accounting/submissionQueues?refLabel=NOPE&status=failed');
  expect(none.body.data).toEqual([]);
  const one = await call(w.admin, `/accounting/submissionQueues/${mine}`);
  expect(one.status).toBe(200);
  expect(one.body.data).toMatchObject({ id: mine, status: 'failed', refType: 'journalEntry' });
  // The banner reads the latest request of the document: the state, the last line of the error, and no lock for a failed one.
  const banner = await call(w.admin, `/documents/journalEntry/records/${id}/submissionQueue`);
  expect(banner.status).toBe(200);
  expect(banner.body.data).toMatchObject({
    latest: { id: mine, status: 'failed', error: '    at x' },
    lock: null,
  });
  expect((await request(`/documents/journalEntry/records/${id}/submissionQueue`)).status).toBe(401);
  expect((await call(w.stranger, `/documents/journalEntry/records/${id}/submissionQueue`)).status).toBeGreaterThanOrEqual(403);
});

test('a request that ended within 60 seconds is told on the person\'s screen, a later one in the Inbox; a failed realtime goes to the Inbox (notify, :129-153)', async ({
  app,
}) => {
  const { SubmissionQueueService } = await import('../../server/documents/submission-queue.js');
  const publish = vi.fn(async () => true);
  const notify = vi.fn(async () => undefined);
  const make1 = (publishWith: typeof publish | undefined) =>
    new SubmissionQueueService({
      database: app.container.resolve(databaseManagerToken),
      registry: () => ({ get: () => ({ title: 'journalEntry' }) }) as never,
      documents: () => ({ transition: async () => ({}) }) as never,
      authorization: () => ({ for: () => ({}) }) as never,
      dispatch: async () => undefined,
      notify,
      ...(publishWith ? { publish: publishWith } : {}),
      translator: async () => (key: string) => key,
      locale: 'en-US',
    });
  const queued = async (ageSeconds: number): Promise<string> => {
    const id = randomUUID();
    await connectionOf(app)
      .query.insertInto('submissionQueues')
      .values({
        id,
        refType: 'journalEntry',
        refId: 'x',
        refLabel: 'PKT-1',
        action: 'submit',
        status: 'queued',
        enqueuedById: 'person-1',
        identity: JSON.stringify({ principal: { type: 'user', id: 'person-1' }, input: {} }),
        createdAt: new Date(Date.now() - ageSeconds * 1000).toISOString(),
      })
      .execute();
    return id;
  };
  const service = make1(publish);
  const quick = await queued(10);
  await service.run(quick);
  expect(publish).toHaveBeenCalledTimes(1);
  expect(publish).toHaveBeenCalledWith('person-1', expect.objectContaining({ queueId: quick, status: 'finished', number: 'PKT-1' }));
  expect(notify).not.toHaveBeenCalled();
  const slow = await queued(120);
  await service.run(slow);
  expect(publish).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenCalledTimes(1);
  // The realtime could not be published: the Inbox gets it.
  const failing = make1(vi.fn(async () => false));
  await failing.run(await queued(5));
  expect(notify).toHaveBeenCalledTimes(2);
  // A request that is no longer queued is not run again.
  await service.run(quick);
  expect(publish).toHaveBeenCalledTimes(1);
});

test('requests older than 7 days are cleared (clear_old_logs, hooks.py:647), ended or not', async ({
  app,
}) => {
  const { submissionQueueServiceToken } = await import('../../server/documents/submission-queue.js');
  const service = app.container.resolve(submissionQueueServiceToken);
  const old = await waiting(app, 'old-entry', { id: randomUUID(), status: 'finished', ageMinutes: 8 * 24 * 60 });
  const stuck = await waiting(app, 'stuck-entry', { id: randomUUID(), ageMinutes: 8 * 24 * 60 });
  const recent = await waiting(app, 'recent-entry', { id: randomUUID(), status: 'failed', ageMinutes: 6 * 24 * 60 });
  expect(await service.clearOld()).toBeGreaterThanOrEqual(2);
  const left = (
    await connectionOf(app)
      .query.selectFrom('submissionQueues')
      .select(['id'])
      .where('id', 'in', [old, stuck, recent])
      .execute<{ id: string }>()
  ).map((row) => row.id);
  expect(left).toEqual([recent]);
});
