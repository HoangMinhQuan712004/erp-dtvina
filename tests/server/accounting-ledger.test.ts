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
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { accountingLedgerToken } from '../../server/accounting/ledger.js';
import { postingServiceToken } from '../../server/accounting/posting.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import {
  NO_GUARDS,
  type PostingGuards,
  type PostingLine,
} from '../../server/accounting/posting-types.js';
import {
  defineDocumentType,
  documentRegistryToken,
  type DocumentTypeDefinition,
} from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { createDocumentTable } from './documents-fixture.js';

/**
 * The ledger and its posting path (accounting-plan.md, B4) on two test-only document types: a journal (GJ: free lines, merges
 * when the setting is on, a difference of up to five units is rounded off) and an invoice (INV: one customer, carries the
 * outstanding amount, a difference of half a unit). Vouchers are written straight into their tables and posted through the
 * service, or driven through `/api/documents` when the gate itself is under test.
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
    error?: { reason: string };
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

const lineFields = {
  account: { type: 'string', title: 'tests.fields.account', maxLength: 64 },
  debit: { type: 'decimal', title: 'tests.fields.debit' },
  credit: { type: 'decimal', title: 'tests.fields.credit' },
  party: { type: 'string', title: 'tests.fields.party', maxLength: 64 },
  partyType: { type: 'string', title: 'tests.fields.partyType', maxLength: 16 },
  costCenter: {
    type: 'string',
    title: 'tests.fields.costCenter',
    maxLength: 64,
  },
  againstType: {
    type: 'string',
    title: 'tests.fields.againstType',
    maxLength: 64,
  },
  againstNo: { type: 'string', title: 'tests.fields.againstNo', maxLength: 64 },
} as const;

const buildLines = ({
  lines,
}: {
  lines: Readonly<Record<string, readonly Record<string, unknown>[]>>;
}): PostingLine[] =>
  (lines.entries ?? []).map((row) => ({
    account: String(row.account),
    debit: Number(row.debit ?? 0),
    credit: Number(row.credit ?? 0),
    partyType: (row.partyType as 'customer' | 'supplier' | null) ?? null,
    party: (row.party as string | null) ?? null,
    costCenter: (row.costCenter as string | null) ?? null,
    againstVoucherType: (row.againstType as string | null) ?? null,
    againstVoucher: (row.againstNo as string | null) ?? null,
  }));

const entriesLine = (collection: string) => ({
  key: 'entries',
  collection,
  title: 'tests.lines.entries',
  fields: lineFields,
});

const GJ: DocumentTypeDefinition = {
  key: 'GJ',
  collection: 'testGj',
  kind: 'document',
  title: 'tests.docs.GJ',
  subsystem: 'test',
  fields: {
    postDate: { type: 'date', title: 'tests.fields.postDate' },
    isOpening: { type: 'boolean', title: 'tests.fields.isOpening' },
    title: { type: 'string', title: 'tests.fields.title', maxLength: 100 },
    bulk: { type: 'boolean', title: 'tests.fields.bulk' },
  },
  lines: [entriesLine('testGjEntries')],
  accounting: {
    postingDate: 'postDate',
    isOpening: 'isOpening',
    build: buildLines,
    mergeWhenEnabled: true,
    balanceAllowance: 'fiveUnits',
    // A voucher marked "bulk" waits for the background job (accounting.md 3.4).
    deferred: (record) => record.bulk === true || record.bulk === 1,
  },
};
const INV: DocumentTypeDefinition = {
  key: 'INV',
  collection: 'testInv',
  kind: 'document',
  title: 'tests.docs.INV',
  subsystem: 'test',
  fields: {
    postDate: { type: 'date', title: 'tests.fields.postDate' },
    customer: { type: 'string', title: 'tests.fields.customer', maxLength: 64 },
    debitTo: { type: 'string', title: 'tests.fields.debitTo', maxLength: 64 },
    outstanding: { type: 'decimal', title: 'tests.fields.outstanding' },
  },
  lines: [entriesLine('testInvEntries')],
  accounting: {
    postingDate: 'postDate',
    build: buildLines,
    party: (record) => ({ type: 'customer', id: String(record.customer) }),
    partyAccount: (record) => String(record.debitTo),
    outstandingColumn: 'outstanding',
  },
};

interface World {
  admin: Session;
  stranger: Session;
  adminId: string;
  /** Account ids by their number in the mini chart. */
  acc: Record<string, string>;
  costCenter: string;
  customer: string;
  supplier: string;
}
let built: Promise<World> | undefined;
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const database = app.container.resolve(databaseManagerToken);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    for (const definition of [GJ, INV]) {
      await createDocumentTable(database, definition);
      // The posting path's own column (accounting.md 3.4), which the migration of a real type adds.
      await database.builder().alterCollection(definition.collection, (c) => {
        c.string('postingStatus', { length: 16 }).nullable();
      });
      app.container
        .resolve(documentRegistryToken)
        .add(defineDocumentType(definition));
    }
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
    const rows = await database
      .connection()
      .query.selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    const company = (await database
      .connection()
      .query.selectFrom('companies')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirstOrThrow()) as Record<string, unknown>;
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
    expect([customer.status, supplier.status]).toEqual([201, 201]);
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const made = await admin.fetch(
      '/users',
      send({
        name: 'stranger',
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(made.status).toBe(201);
    const adminId = admin.user.id;
    return {
      admin,
      stranger: await signIn(testApp, { username, password: PASSWORD }),
      adminId: adminId ?? '',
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
  againstType?: string;
  againstNo?: string;
}

/** Writes a voucher straight into its tables, Đã duyệt and not yet posted. */
async function voucher(
  app: Application,
  type: 'GJ' | 'INV',
  values: Record<string, unknown>,
  entries: readonly Entry[],
): Promise<string> {
  const connection = connectionOf(app);
  const definition = type === 'GJ' ? GJ : INV;
  const id = randomUUID();
  const now = new Date();
  await connection.query
    .insertInto(definition.collection)
    .values({
      id,
      number: `${type}-${id.slice(0, 6)}`,
      status: 'approved',
      postDate: '2026-06-15',
      createdAt: now,
      updatedAt: now,
      ...values,
    })
    .execute();
  let sort = 0;
  for (const entry of entries)
    await connection.query
      .insertInto(definition.lines![0].collection)
      .values({
        id: randomUUID(),
        documentId: id,
        sort: (sort += 1),
        ...entry,
      })
      .execute();
  return id;
}

const post = (app: Application, type: string, id: string) =>
  connectionOf(app).transaction((tx) =>
    app.container
      .resolve(postingServiceToken)
      .post(tx, { type, id, actorId: null }),
  );
const reverse = (app: Application, type: string, id: string) =>
  connectionOf(app).transaction((tx) =>
    app.container
      .resolve(postingServiceToken)
      .reverse(tx, { type, id, actorId: null }),
  );

async function ledgerOf(app: Application, id: string) {
  return (await connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .orderBy('sort')
    .execute<Record<string, unknown>>()) as Record<string, unknown>[];
}
const amount = (value: unknown) => Number(value ?? 0);
const net = (rows: Record<string, unknown>[], live = false) =>
  rows
    .filter(
      (row) => !live || !(row.isCancelled === true || row.isCancelled === 1),
    )
    .reduce((sum, row) => sum + amount(row.debit) - amount(row.credit), 0);
const dayText = (value: unknown) =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value).slice(0, 10);
const flag = (value: unknown) => value === true || value === 1;

async function setting(app: Application, name: string, value: boolean | string) {
  const service = app.container.resolve(accountingServiceToken);
  const userId = (await world2(app)).adminId;
  // The rounding method is a field of System Settings (ERPNext `System Settings.rounding_method`), the rest of Accounts Settings.
  if (name === 'roundingMethod')
    await service.updateErpSettings('system', userId, { [name]: value });
  else await service.updateSettings(userId, { [name]: value } as never);
}
let lastWorld: World | undefined;
const world2 = async (_app: Application): Promise<World> => lastWorld!;

async function refused(
  app: Application,
  type: 'GJ' | 'INV',
  entries: readonly Entry[],
  reason: string,
  values: Record<string, unknown> = {},
) {
  const id = await voucher(app, type, values, entries);
  await expect(post(app, type, id)).rejects.toMatchObject({ reason });
  expect(await ledgerOf(app, id)).toHaveLength(0);
}

const PAIR = (w: World, amountValue = 1000): Entry[] => [
  { account: w.acc['111'], debit: amountValue },
  { account: w.acc['51'], credit: amountValue },
];

test('the migration tables take a posted voucher with every column the path writes', async ({
  app,
  testApp,
}) => {
  lastWorld = await world(app, testApp);
  const w = lastWorld;
  const id = await voucher(app, 'GJ', {}, PAIR(w, 1000));
  expect(await post(app, 'GJ', id)).toMatchObject({
    status: 'posted',
    entries: 2,
  });
  const rows = await ledgerOf(app, id);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    voucherType: 'GJ',
    accountCurrency: 'VND',
    transactionCurrency: 'VND',
  });
  expect(dayText(rows[0].postingDate)).toBe('2026-06-15');
  expect(rows[0].fiscalYear).toBeTruthy();
  expect(rows[0].voucherNumber).toBe(`GJ-${id.slice(0, 6)}`);
  expect(amount(rows[0].debit)).toBe(1000);
  expect(amount(rows[1].credit)).toBe(1000);
  // `against` names the other side (ERPNext `update_against_account`).
  expect(String(rows[0].against)).toBe(w.acc['51']);
  expect(flag(rows[0].isCancelled)).toBe(false);
  const state = await connectionOf(app)
    .query.selectFrom('testGj')
    .select(['postingStatus'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow<{ postingStatus: string }>();
  expect(state.postingStatus).toBe('posted');
  // Posted once: a second call writes nothing.
  expect(await post(app, 'GJ', id)).toMatchObject({ entries: 0 });
  expect(await ledgerOf(app, id)).toHaveLength(2);
});

test('cancel marks the entries cancelled and writes reversing ones; again does nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await voucher(app, 'GJ', {}, PAIR(w, 700));
  await post(app, 'GJ', id);
  expect(await reverse(app, 'GJ', id)).toMatchObject({
    status: 'reversed',
    entries: 2,
  });
  const rows = await ledgerOf(app, id);
  expect(rows).toHaveLength(4);
  expect(rows.every((row) => flag(row.isCancelled))).toBe(true);
  expect(net(rows)).toBe(0);
  expect(net(rows, true)).toBe(0);
  expect(String(rows[2].remarks)).toContain('On cancellation of');
  expect(await reverse(app, 'GJ', id)).toMatchObject({ status: 'unposted' });
  expect(await ledgerOf(app, id)).toHaveLength(4);
});

test('with the immutable ledger on, cancel keeps the entries live and adds reversing ones dated today', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  lastWorld = w;
  const posting = app.container.resolve(postingServiceToken);
  posting.now = () => new Date('2026-08-20T05:00:00Z');
  const id = await voucher(app, 'GJ', {}, PAIR(w, 900));
  await post(app, 'GJ', id);
  await setting(app, 'enableImmutableLedger', true);
  posting.forget();
  try {
    await reverse(app, 'GJ', id);
    const rows = await ledgerOf(app, id);
    expect(rows).toHaveLength(4);
    expect(rows.some((row) => flag(row.isCancelled))).toBe(false);
    expect(net(rows, true)).toBe(0);
    expect(
      rows.filter((row) => dayText(row.postingDate) === '2026-08-20'),
    ).toHaveLength(2);
    expect(
      rows.filter((row) => dayText(row.postingDate) === '2026-06-15'),
    ).toHaveLength(2);
  } finally {
    await setting(app, 'enableImmutableLedger', false);
    posting.forget();
  }
});

test('the rounding method of System Settings decides how a half unit is posted', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  lastWorld = w;
  const posting = app.container.resolve(postingServiceToken);
  const lines = [
    { account: w.acc['111'], debit: 1000.5 },
    { account: w.acc['51'], credit: 1000 },
  ];
  try {
    // Commercial rounds the half up: 1001 against 1000, so one unit goes to the round-off account.
    await setting(app, 'roundingMethod', 'commercial');
    posting.forget();
    const up = await voucher(app, 'GJ', {}, lines);
    await post(app, 'GJ', up);
    const rowsUp = await ledgerOf(app, up);
    expect(rowsUp).toHaveLength(3);
    expect(
      amount(rowsUp.find((row) => row.account === w.acc['111'])!.debit),
    ).toBe(1001);
    // Bankers rounds the half to the even unit: 1000, nothing left over.
    await setting(app, 'roundingMethod', 'bankers');
    posting.forget();
    const even = await voucher(app, 'GJ', {}, lines);
    await post(app, 'GJ', even);
    const rowsEven = await ledgerOf(app, even);
    expect(rowsEven).toHaveLength(2);
    expect(
      amount(rowsEven.find((row) => row.account === w.acc['111'])!.debit),
    ).toBe(1000);
  } finally {
    await setting(app, 'roundingMethod', 'bankers');
    posting.forget();
  }
});

test('a small difference goes to the round-off account; a large one refuses the voucher', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // The journal rounds away up to five units: here three.
  const id = await voucher(app, 'GJ', {}, [
    { account: w.acc['111'], debit: 1003 },
    { account: w.acc['51'], credit: 1000 },
  ]);
  await post(app, 'GJ', id);
  const rows = await ledgerOf(app, id);
  expect(rows).toHaveLength(3);
  expect(net(rows)).toBe(0);
  const round = rows.find((row) => row.account === w.acc['44'])!;
  expect(amount(round.credit)).toBe(3);
  expect(round.costCenter).toBeTruthy();
  await refused(
    app,
    'GJ',
    [
      { account: w.acc['111'], debit: 1006 },
      { account: w.acc['51'], credit: 1000 },
    ],
    'ACCOUNTING_GL_UNBALANCED',
  );
  // The invoice rounds half a unit only, which a whole-unit currency never has: a difference of one is refused.
  await refused(
    app,
    'INV',
    [
      {
        account: w.acc['113'],
        debit: 1001,
        party: w.customer,
        partyType: 'customer',
      },
      { account: w.acc['31'], credit: 1000, costCenter: w.costCenter },
    ],
    'ACCOUNTING_GL_UNBALANCED',
    { customer: w.customer, debitTo: w.acc['113'] },
  );
});

test('each check of step 9 refuses with its own reason and writes nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = connectionOf(app);
  const set = (id: string, values: Record<string, unknown>) =>
    knex.query
      .updateTable('accounts')
      .set(values)
      .where('id', '=', id)
      .execute();
  // A disabled account.
  await set(w.acc['111'], { active: false });
  await refused(app, 'GJ', PAIR(w), 'ACCOUNTING_GL_ACCOUNT_DISABLED');
  await set(w.acc['111'], { active: true });
  // A group account.
  await refused(
    app,
    'GJ',
    [
      { account: w.acc['11'], debit: 10 },
      { account: w.acc['51'], credit: 10 },
    ],
    'ACCOUNTING_GL_ACCOUNT_GROUP',
  );
  // A frozen account: refused for an ordinary person, allowed for the role (the plan says so).
  await set(w.acc['111'], { freezeAccount: 'yes' });
  await refused(app, 'GJ', PAIR(w), 'ACCOUNTING_GL_ACCOUNT_FROZEN');
  const posting = app.container.resolve(postingServiceToken);
  const plan = {
    ...(await posting.declarations(knex)),
    bypassFrozen: true,
  };
  const frozen = await voucher(app, 'GJ', {}, PAIR(w, 12));
  await knex.transaction((tx) =>
    posting.post(tx, { type: 'GJ', id: frozen, actorId: null, plan }),
  );
  expect(await ledgerOf(app, frozen)).toHaveLength(2);
  await set(w.acc['111'], { freezeAccount: null });
  // A profit and loss account needs a cost centre, and may not be in an opening entry.
  await refused(
    app,
    'GJ',
    [
      { account: w.acc['111'], debit: 10 },
      { account: w.acc['31'], credit: 10 },
    ],
    'ACCOUNTING_GL_COST_CENTER_REQUIRED',
  );
  await refused(
    app,
    'GJ',
    [
      { account: w.acc['111'], debit: 10 },
      { account: w.acc['31'], credit: 10, costCenter: w.costCenter },
    ],
    'ACCOUNTING_GL_OPENING_PL',
    { isOpening: true },
  );
  // A party only on a receivable or payable account, and always there.
  await refused(
    app,
    'GJ',
    [
      {
        account: w.acc['111'],
        debit: 10,
        party: w.customer,
        partyType: 'customer',
      },
      { account: w.acc['51'], credit: 10 },
    ],
    'ACCOUNTING_GL_PARTY_ACCOUNT_TYPE',
  );
  await refused(
    app,
    'GJ',
    [
      { account: w.acc['113'], debit: 10 },
      { account: w.acc['51'], credit: 10 },
    ],
    'ACCOUNTING_GL_PARTY_REQUIRED',
  );
  // A party that is disabled or frozen.
  const receivable = (party: string): Entry[] => [
    { account: w.acc['113'], debit: 10, party, partyType: 'customer' },
    { account: w.acc['51'], credit: 10 },
  ];
  await knex.query
    .updateTable('customers')
    .set({ active: false })
    .where('id', '=', w.customer)
    .execute();
  await refused(
    app,
    'GJ',
    receivable(w.customer),
    'ACCOUNTING_GL_PARTY_DISABLED',
  );
  await knex.query
    .updateTable('customers')
    .set({ active: true, isFrozen: true })
    .where('id', '=', w.customer)
    .execute();
  await refused(
    app,
    'GJ',
    receivable(w.customer),
    'ACCOUNTING_GL_PARTY_FROZEN',
  );
  await knex.query
    .updateTable('customers')
    .set({ isFrozen: false })
    .where('id', '=', w.customer)
    .execute();
  // B17: a line takes its account's currency from the account, so a voucher can no longer carry a currency that is not the
  // account's; `ACCOUNTING_GL_CURRENCY` stays as the guard for a builder that does (tests/server/accounting-foreign-currency.test.ts).
  // The balance an account must keep: a cash account that must stay debit cannot go below zero.
  await set(w.acc['51'], { balanceMustBe: 'credit' });
  await refused(
    app,
    'GJ',
    [
      { account: w.acc['51'], debit: 999_999_999 },
      { account: w.acc['111'], credit: 999_999_999 },
    ],
    'ACCOUNTING_GL_BALANCE_MUST_BE',
  );
  await set(w.acc['51'], { balanceMustBe: null });
  // A voucher that makes one line, one that has no amount, one that has no date, one outside every fiscal year.
  await refused(
    app,
    'GJ',
    [
      { account: w.acc['111'], debit: 0 },
      { account: w.acc['51'], credit: 0 },
    ],
    'ACCOUNTING_GL_ZERO_AMOUNT',
  );
  await refused(
    app,
    'GJ',
    [{ account: w.acc['111'], debit: 5 }],
    'ACCOUNTING_GL_SINGLE_ENTRY',
  );
  await refused(app, 'GJ', PAIR(w), 'ACCOUNTING_GL_NO_FISCAL_YEAR', {
    postDate: '2031-01-01',
  });
  await refused(app, 'GJ', PAIR(w), 'ACCOUNTING_GL_POSTING_DATE', {
    postDate: null,
  });
});

test('a lone line made by merging is refused, and merging only happens when the setting is on', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  lastWorld = w;
  const two: Entry[] = [
    { account: w.acc['111'], debit: 300 },
    { account: w.acc['111'], debit: 200 },
    { account: w.acc['51'], credit: 500 },
  ];
  const plain = await voucher(app, 'GJ', {}, two);
  await post(app, 'GJ', plain);
  expect(await ledgerOf(app, plain)).toHaveLength(3);
  await setting(app, 'mergeSimilarAccountHeads', true);
  const posting = app.container.resolve(postingServiceToken);
  posting.forget();
  try {
    const merged = await voucher(app, 'GJ', {}, two);
    await post(app, 'GJ', merged);
    const rows = await ledgerOf(app, merged);
    expect(rows).toHaveLength(2);
    expect(amount(rows.find((r) => r.account === w.acc['111'])!.debit)).toBe(
      500,
    );
    // An invoice never merges (ERPNext: invoices skip merging).
    const invoice = await voucher(
      app,
      'INV',
      { customer: w.customer, debitTo: w.acc['113'] },
      [
        {
          account: w.acc['113'],
          debit: 300,
          party: w.customer,
          partyType: 'customer',
        },
        {
          account: w.acc['113'],
          debit: 200,
          party: w.customer,
          partyType: 'customer',
        },
        { account: w.acc['51'], credit: 500 },
      ],
    );
    await post(app, 'INV', invoice);
    expect(await ledgerOf(app, invoice)).toHaveLength(3);
    // Lines that cancel out leave one line, which the path refuses.
    await refused(
      app,
      'GJ',
      [
        { account: w.acc['111'], debit: 100 },
        { account: w.acc['111'], credit: 100 },
      ],
      'ACCOUNTING_GL_SINGLE_ENTRY',
    );
  } finally {
    await setting(app, 'mergeSimilarAccountHeads', false);
    posting.forget();
  }
});

test('a negative amount goes to the other side', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await voucher(app, 'GJ', {}, [
    { account: w.acc['111'], debit: 400 },
    { account: w.acc['51'], debit: -400 },
  ]);
  await post(app, 'GJ', id);
  const rows = await ledgerOf(app, id);
  const capital = rows.find((row) => row.account === w.acc['51'])!;
  expect([amount(capital.debit), amount(capital.credit)]).toEqual([0, 400]);
});

test('the guards of B8 and the later phases are called where accounting.md 3.5 puts them', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const posting = app.container.resolve(postingServiceToken);
  const calls: string[] = [];
  const spy =
    (name: string): ((...args: unknown[]) => unknown) =>
    (...args) => {
      calls.push(
        `${name}${args.length > 1 && typeof args[1] === 'string' ? `:${args[1]}` : ''}`,
      );
      return name === 'addDimensionOffsetEntries' ||
        name === 'distributeByCostCenterAllocation'
        ? args[1]
        : undefined;
    };
  const guards = {
    validateBudget: spy('budget'),
    addDimensionOffsetEntries: spy('addDimensionOffsetEntries'),
    validateAccountingPeriod: spy('period'),
    distributeByCostCenterAllocation: spy('distributeByCostCenterAllocation'),
    validateFrozenDate: spy('frozenDate'),
    validatePeriodClosing: spy('closing'),
    validateRequiredDimensions: spy('dimensions'),
  } as unknown as PostingGuards;
  const release = posting.useGuards(guards);
  try {
    const id = await voucher(app, 'GJ', {}, PAIR(w, 55));
    await post(app, 'GJ', id);
    expect(calls).toEqual([
      'budget',
      'addDimensionOffsetEntries',
      'period:2026-06-15',
      'distributeByCostCenterAllocation',
      'frozenDate:2026-06-15',
      'closing:2026-06-15',
      'dimensions',
    ]);
    calls.length = 0;
    await reverse(app, 'GJ', id);
    // Cancelling checks the period, the freezing date and the closing voucher; the budget and dimensions are for posting.
    expect(calls).toEqual([
      'period:2026-06-15',
      'frozenDate:2026-06-15',
      'closing:2026-06-15',
    ]);
    // A guard that throws refuses the voucher and writes nothing.
    release();
    const refusing = posting.useGuards({
      ...NO_GUARDS,
      validatePeriodClosing: () => {
        throw Object.assign(new Error('closed'), { reason: 'CLOSED' });
      },
    });
    try {
      const blocked = await voucher(app, 'GJ', {}, PAIR(w, 5));
      await expect(post(app, 'GJ', blocked)).rejects.toThrow('closed');
      expect(await ledgerOf(app, blocked)).toHaveLength(0);
    } finally {
      refusing();
    }
  } finally {
    release();
  }
});

test('the payment ledger signs its rows and the outstanding amount of an invoice follows the payments', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const invoice = await voucher(
    app,
    'INV',
    { customer: w.customer, debitTo: w.acc['113'], outstanding: 0 },
    [
      {
        account: w.acc['113'],
        debit: 1000,
        party: w.customer,
        partyType: 'customer',
      },
      { account: w.acc['31'], credit: 1000, costCenter: w.costCenter },
    ],
  );
  await post(app, 'INV', invoice);
  const outstanding = async (id: string) =>
    amount(
      (
        await connectionOf(app)
          .query.selectFrom('testInv')
          .select(['outstanding'])
          .where('id', '=', id)
          .executeTakeFirstOrThrow<{ outstanding: unknown }>()
      ).outstanding,
    );
  const rows = async (id: string) =>
    (await connectionOf(app)
      .query.selectFrom('paymentLedgerEntries')
      .selectAll()
      .where('voucherNo', '=', id)
      .execute<Record<string, unknown>>()) as Record<string, unknown>[];
  const own = await rows(invoice);
  expect(own).toHaveLength(1);
  expect(amount(own[0].amount)).toBe(1000);
  expect(own[0]).toMatchObject({
    accountType: 'receivable',
    againstVoucherNo: invoice,
  });
  expect(await outstanding(invoice)).toBe(1000);
  // A receipt of 400 against it: Nợ tiền mặt, Có phải thu (against the invoice).
  const receipt = await voucher(app, 'GJ', {}, [
    { account: w.acc['111'], debit: 400 },
    {
      account: w.acc['113'],
      credit: 400,
      party: w.customer,
      partyType: 'customer',
      againstType: 'INV',
      againstNo: invoice,
    },
  ]);
  await post(app, 'GJ', receipt);
  const paid = await rows(receipt);
  expect(paid).toHaveLength(1);
  expect(amount(paid[0].amount)).toBe(-400);
  expect(await outstanding(invoice)).toBe(600);
  // Cancelling the receipt gives the 400 back; the rows are delinked, not deleted.
  await reverse(app, 'GJ', receipt);
  expect(await outstanding(invoice)).toBe(1000);
  expect((await rows(receipt)).every((row) => flag(row.delinked))).toBe(true);
  // A payable account signs the other way: a credit to a supplier is a positive amount.
  const bill = await voucher(app, 'GJ', {}, [
    { account: w.acc['41'], debit: 80, costCenter: w.costCenter },
    {
      account: w.acc['21'],
      credit: 80,
      party: w.supplier,
      partyType: 'supplier',
    },
  ]);
  await post(app, 'GJ', bill);
  expect(amount((await rows(bill))[0].amount)).toBe(80);
  // Cancelling the invoice itself empties it.
  await reverse(app, 'INV', invoice);
  expect(await outstanding(invoice)).toBe(0);
});

test('two payments of one invoice at once leave the outstanding amount right', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const invoice = await voucher(
    app,
    'INV',
    { customer: w.customer, debitTo: w.acc['113'], outstanding: 0 },
    [
      {
        account: w.acc['113'],
        debit: 1000,
        party: w.customer,
        partyType: 'customer',
      },
      { account: w.acc['31'], credit: 1000, costCenter: w.costCenter },
    ],
  );
  await post(app, 'INV', invoice);
  const pay = (value: number) =>
    voucher(app, 'GJ', {}, [
      { account: w.acc['111'], debit: value },
      {
        account: w.acc['113'],
        credit: value,
        party: w.customer,
        partyType: 'customer',
        againstType: 'INV',
        againstNo: invoice,
      },
    ]);
  const [a, b] = [await pay(300), await pay(200)];
  await Promise.all([post(app, 'GJ', a), post(app, 'GJ', b)]);
  const row = await connectionOf(app)
    .query.selectFrom('testInv')
    .select(['outstanding'])
    .where('id', '=', invoice)
    .executeTakeFirstOrThrow<{ outstanding: unknown }>();
  expect(amount(row.outstanding)).toBe(500);
});

test('the statements of a posting do not grow with the number of lines', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  let count = 0;
  const listener = () => {
    count += 1;
  };
  const measure = async (pairs: number) => {
    const entries: Entry[] = [];
    for (let index = 0; index < pairs; index += 1)
      entries.push(
        {
          account: w.acc['113'],
          debit: 10,
          party: w.customer,
          partyType: 'customer',
          againstType: 'INV',
          againstNo: `none-${index}`,
        },
        { account: w.acc['51'], credit: 10 },
      );
    const id = await voucher(app, 'GJ', {}, entries);
    count = 0;
    knex.on('query', listener);
    try {
      await post(app, 'GJ', id);
    } finally {
      knex.off('query', listener);
    }
    return count;
  };
  const small = await measure(2);
  const large = await measure(40);
  expect(large).toBe(small);
});

test('the gate posts when a document is approved and reverses when it is cancelled; a refusal rolls the step back', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const create = (lines: Entry[], values: Record<string, unknown> = {}) =>
    call(
      w.admin,
      '/documents/GJ/records',
      send({
        values: { postDate: '2026-07-01', ...values },
        lines: { entries: lines.map((line) => ({ values: line })) },
      }),
    );
  const made = await create(PAIR(w, 250));
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  const submit = await call(
    w.admin,
    `/documents/GJ/records/${id}/transitions/submit`,
    send({}),
  );
  expect(submit.body).toMatchObject({ data: { status: 'approved' } });
  expect(await ledgerOf(app, id)).toHaveLength(2);
  const cancel = await call(
    w.admin,
    `/documents/GJ/records/${id}/transitions/cancel`,
    send({ reason: 'sai' }),
  );
  expect(cancel.status).toBe(200);
  const rows = await ledgerOf(app, id);
  expect(rows).toHaveLength(4);
  expect(net(rows, true)).toBe(0);
  // An unbalanced voucher: the submit is refused and the document stays a draft with no entries.
  const bad = await create([
    { account: w.acc['111'], debit: 900 },
    { account: w.acc['51'], credit: 100 },
  ]);
  const badId = bad.body.data!.id;
  const refusal = await call(
    w.admin,
    `/documents/GJ/records/${badId}/transitions/submit`,
    send({}),
  );
  expect(refusal.status).toBeGreaterThanOrEqual(400);
  expect(refusal.body.error?.reason).toBe('ACCOUNTING_GL_UNBALANCED');
  expect(await ledgerOf(app, badId)).toHaveLength(0);
  const draft = await connectionOf(app)
    .query.selectFrom('testGj')
    .select(['status', 'postingStatus'])
    .where('id', '=', badId)
    .executeTakeFirstOrThrow<{
      status: string;
      postingStatus: string | null;
    }>();
  expect(draft).toMatchObject({ status: 'draft', postingStatus: null });
});

test('a deferred voucher waits as pending; the background job posts it, and cancelling a pending one writes nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const posting = app.container.resolve(postingServiceToken);
  const created = await call(
    w.admin,
    '/documents/GJ/records',
    send({
      values: { postDate: '2026-07-02', bulk: true },
      lines: { entries: PAIR(w, 120).map((line) => ({ values: line })) },
    }),
  );
  const id = created.body.data!.id;
  await call(
    w.admin,
    `/documents/GJ/records/${id}/transitions/submit`,
    send({}),
  );
  const state = () =>
    connectionOf(app)
      .query.selectFrom('testGj')
      .select(['status', 'postingStatus'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow<{ status: string; postingStatus: string }>();
  expect(await state()).toEqual({
    status: 'approved',
    postingStatus: 'pending',
  });
  expect(await ledgerOf(app, id)).toHaveLength(0);
  await connectionOf(app).transaction((tx) =>
    posting.postPending(tx, { type: 'GJ', id, actorId: null }),
  );
  expect(await ledgerOf(app, id)).toHaveLength(2);
  expect((await state()).postingStatus).toBe('posted');
  // Cancelled while still pending: reversed, nothing written.
  const second = await call(
    w.admin,
    '/documents/GJ/records',
    send({
      values: { postDate: '2026-07-02', bulk: true },
      lines: { entries: PAIR(w, 60).map((line) => ({ values: line })) },
    }),
  );
  const pending = second.body.data!.id;
  await call(
    w.admin,
    `/documents/GJ/records/${pending}/transitions/submit`,
    send({}),
  );
  await call(
    w.admin,
    `/documents/GJ/records/${pending}/transitions/cancel`,
    send({ reason: 'bỏ' }),
  );
  expect(await ledgerOf(app, pending)).toHaveLength(0);
});

test('the balance of a node is its own entries or, for a group, everything below it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // A window of its own, so the other tests' entries do not count.
  const window = { postDate: '2026-03-10' };
  const a = await voucher(app, 'GJ', window, [
    { account: w.acc['111'], debit: 300 },
    { account: w.acc['51'], credit: 300 },
  ]);
  const b = await voucher(app, 'GJ', window, [
    { account: w.acc['112'], debit: 200 },
    { account: w.acc['51'], credit: 200 },
  ]);
  const cancelled = await voucher(app, 'GJ', window, [
    { account: w.acc['111'], debit: 77 },
    { account: w.acc['51'], credit: 77 },
  ]);
  for (const id of [a, b, cancelled]) await post(app, 'GJ', id);
  await reverse(app, 'GJ', cancelled);
  const query = '?tree=account&from=2026-03-10&to=2026-03-10';
  const reply = await call(w.admin, `/accounting/ledger/balances${query}`);
  expect(reply.status).toBe(200);
  const data = reply.body.data as unknown as {
    id: string;
    debit: number;
    credit: number;
    balance: number;
  }[];
  const of = (number: string) => data.find((row) => row.id === w.acc[number])!;
  expect(of('111').balance).toBe(300);
  expect(of('112').balance).toBe(200);
  expect(of('11').balance).toBe(500);
  expect(of('1').balance).toBe(500);
  expect(of('51').balance).toBe(-500);
  expect(of('5').balance).toBe(-500);
  // Outside the window nothing counts.
  const other = await call(
    w.admin,
    '/accounting/ledger/balances?tree=account&from=2025-01-01&to=2025-12-31',
  );
  expect(
    (other.body.data as unknown as { balance: number }[]).every(
      (row) => row.balance === 0,
    ),
  ).toBe(true);
  // Cost centres: the P&L lines carry one.
  const cc = await call(w.admin, '/accounting/ledger/balances?tree=costCenter');
  expect(cc.status).toBe(200);
});

test('the balance and preview routes need a signed-in person who may see the data', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const id = await voucher(app, 'GJ', {}, PAIR(w, 15));
  for (const url of [
    '/accounting/ledger/balances?tree=account',
    `/accounting/ledger/preview/GJ/${id}`,
  ]) {
    expect((await request(url)).status).toBe(401);
    expect((await call(w.stranger, url)).status).toBe(403);
    expect((await call(w.admin, url)).status).toBe(200);
  }
  const preview = (await call(w.admin, `/accounting/ledger/preview/GJ/${id}`))
    .body.data as unknown as {
    lines: { account: string; accountNumber: string }[];
    issues: unknown[];
    totalDebit: number;
    totalCredit: number;
  };
  expect(preview.lines.map((line) => line.accountNumber)).toEqual([
    '111',
    '51',
  ]);
  expect(preview).toMatchObject({
    issues: [],
    totalDebit: 15,
    totalCredit: 15,
  });
  // The preview writes nothing and reports what would refuse, all of it.
  expect(await ledgerOf(app, id)).toHaveLength(0);
  const bad = await voucher(app, 'GJ', {}, [
    { account: w.acc['11'], debit: 40 },
    { account: w.acc['31'], credit: 10 },
  ]);
  const refusal = (await call(w.admin, `/accounting/ledger/preview/GJ/${bad}`))
    .body.data as unknown as { issues: { reason: string }[] };
  expect(refusal.issues.map((issue) => issue.reason)).toEqual(
    expect.arrayContaining([
      'ACCOUNTING_GL_ACCOUNT_GROUP',
      'ACCOUNTING_GL_COST_CENTER_REQUIRED',
      'ACCOUNTING_GL_UNBALANCED',
    ]),
  );
  expect(await ledgerOf(app, bad)).toHaveLength(0);
  expect(
    (await call(w.admin, '/accounting/ledger/preview/GJ/missing')).status,
  ).toBe(404);
  expect(
    (await call(w.admin, '/accounting/ledger/preview/nothing/x')).status,
  ).toBe(404);
});

test('the account rules read the real ledger: an account with entries is in use, a merge moves its entries', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const probe = app.container.resolve(accountingLedgerToken).current;
  const connection = connectionOf(app);
  expect(await probe.hasAnyEntries(connection)).toBe(true);
  expect(await probe.accountHasEntries(connection, w.acc['111'])).toBe(true);
  expect(await probe.accountHasEntries(connection, w.acc['121'])).toBe(false);
  const group = await connection.query
    .selectFrom('accounts')
    .select(['lft', 'rgt'])
    .where('id', '=', w.acc['11'])
    .executeTakeFirstOrThrow<{ lft: number; rgt: number }>();
  expect(await probe.subtreeHasEntries(connection, group)).toBe(true);
  expect(await probe.costCenterHasEntries(connection, w.costCenter)).toBe(true);
  expect(await probe.balanceOf(connection, w.acc['111'])).not.toBe(0);
});

/**
 * PostgreSQL only: SQLite runs one writer at a time, so `FOR UPDATE` does nothing there (accounting.md 3.5 step 10). Each
 * transaction is a real one on a connection of its own.
 */
const onPostgres = process.env.NOCOBASE_TEST_DB_DIALECT === 'postgres';
const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The registry row the lock is taken on: vouchers written straight into their tables have none. */
async function register(app: Application, type: string, id: string) {
  await connectionOf(app)
    .query.insertInto('docRegistry')
    .values({
      key: `${type}:${id}`,
      type,
      recordId: id,
      status: 'approved',
      createdAt: new Date(),
    })
    .execute();
}

async function outstandingOf(app: Application, id: string): Promise<number> {
  const row = await connectionOf(app)
    .query.selectFrom('testInv')
    .select(['outstanding'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow<{ outstanding: unknown }>();
  return amount(row.outstanding);
}

const invoiceEntries = (w: World, value: number): Entry[] => [
  {
    account: w.acc['113'],
    debit: value,
    party: w.customer,
    partyType: 'customer',
  },
  { account: w.acc['31'], credit: value, costCenter: w.costCenter },
];

/* eslint-disable vitest/no-standalone-expect -- `test.skipIf` is not a name the rule knows as a test block. */
test.skipIf(!onPostgres)(
  'on PostgreSQL the second payment of an invoice waits for the lock of the first, and the outstanding amount is right',
  async ({ app, testApp }) => {
    const w = await world(app, testApp);
    const invoice = await voucher(
      app,
      'INV',
      { customer: w.customer, debitTo: w.acc['113'], outstanding: 0 },
      invoiceEntries(w, 1000),
    );
    await register(app, 'INV', invoice);
    await post(app, 'INV', invoice);
    const pay = (value: number) =>
      voucher(app, 'GJ', {}, [
        { account: w.acc['111'], debit: value },
        {
          account: w.acc['113'],
          credit: value,
          party: w.customer,
          partyType: 'customer',
          againstType: 'INV',
          againstNo: invoice,
        },
      ]);
    const [a, b] = [await pay(300), await pay(200)];
    const posting = app.container.resolve(postingServiceToken);
    const started = performance.now();
    const events: string[] = [];
    const mark = (event: string) =>
      events.push(`${Math.round(performance.now() - started)}ms ${event}`);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let holding!: () => void;
    const held = new Promise<void>((resolve) => (holding = resolve));
    const first = connectionOf(app).transaction(async (tx) => {
      await posting.post(tx, { type: 'GJ', id: a, actorId: null });
      mark('A has posted and holds the lock');
      holding();
      await gate;
      mark('A commits');
    });
    await held;
    let secondDone = false;
    const second = connectionOf(app)
      .transaction(async (tx) => {
        mark('B starts');
        await posting.post(tx, { type: 'GJ', id: b, actorId: null });
        mark('B has posted');
      })
      .then(() => {
        secondDone = true;
      });
    await pause(1500);
    // While A has not committed, B is stuck, and the server says it waits on a lock.
    expect(secondDone).toBe(false);
    const knex = await connectionOf(app).client<Knex>();
    const waiting = await knex.raw(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE wait_event_type = 'Lock' AND query ILIKE '%doc_registry%' AND datname = current_database()`,
    );
    expect(waiting.rows[0].n).toBeGreaterThanOrEqual(1);
    release();
    await Promise.all([first, second]);
    const order = events.map((event) => event.replace(/^\d+ms /, ''));
    expect(order.indexOf('A commits')).toBeLessThan(
      order.indexOf('B has posted'),
    );
    const waited =
      Number(events.find((e) => e.endsWith('B has posted'))!.split('ms')[0]) -
      Number(events.find((e) => e.endsWith('B starts'))!.split('ms')[0]);
    expect(waited).toBeGreaterThanOrEqual(1400);
    console.info(`B waited ${waited} ms on A's lock:\n${events.join('\n')}`);
    // Both payments counted, in either order of commit.
    expect(await outstandingOf(app, invoice)).toBe(500);
  },
);

test.skipIf(!onPostgres)(
  'on PostgreSQL payments that point at two invoices in opposite order lock in key order and never deadlock',
  async ({ app, testApp }) => {
    const w = await world(app, testApp);
    const made: string[] = [];
    for (let index = 0; index < 2; index += 1) {
      const id = await voucher(
        app,
        'INV',
        { customer: w.customer, debitTo: w.acc['113'], outstanding: 0 },
        invoiceEntries(w, 1000),
      );
      await register(app, 'INV', id);
      await post(app, 'INV', id);
      made.push(id);
    }
    const [low, high] = [...made].sort();
    const against = (id: string, value: number): Entry => ({
      account: w.acc['113'],
      credit: value,
      party: w.customer,
      partyType: 'customer',
      againstType: 'INV',
      againstNo: id,
    });
    // One payment names the higher key first, the other the lower: locked in line order they would wait on each other.
    const payment = (first: string, second: string, value: number) =>
      voucher(app, 'GJ', {}, [
        { account: w.acc['111'], debit: value * 2 },
        against(first, value),
        against(second, value),
      ]);
    const knex = await connectionOf(app).client<Knex>();
    const locked: string[][] = [];
    const listener = (query: { sql: string; bindings: unknown[] }) => {
      if (/doc_registry.*for update/is.test(query.sql))
        locked.push(query.bindings.map(String));
    };
    (knex as unknown as { on(e: string, l: unknown): void }).on(
      'query',
      listener,
    );
    const rounds = 5;
    try {
      for (let round = 0; round < rounds; round += 1) {
        const [x, y] = [
          await payment(high, low, 30),
          await payment(low, high, 10),
        ];
        const results = await Promise.allSettled([
          post(app, 'GJ', x),
          post(app, 'GJ', y),
        ]);
        expect(results.map((r) => r.status)).toEqual([
          'fulfilled',
          'fulfilled',
        ]);
      }
    } finally {
      (knex as unknown as { off(e: string, l: unknown): void }).off(
        'query',
        listener,
      );
    }
    // Every lock statement named the keys in ascending order.
    expect(locked.length).toBeGreaterThanOrEqual(rounds * 2);
    for (const keys of locked) expect([...keys]).toEqual([...keys].sort());
    const paid = rounds * (30 + 10);
    expect(await outstandingOf(app, low)).toBe(1000 - paid);
    expect(await outstandingOf(app, high)).toBe(1000 - paid);
  },
);
/* eslint-enable vitest/no-standalone-expect */
