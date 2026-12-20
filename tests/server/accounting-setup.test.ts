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
import { databaseManagerToken } from '@nocobase/db';
import ExcelJS from 'exceljs';
import { expect } from 'vitest';

import {
  accountingLedgerToken,
  NO_LEDGER,
  type LedgerProbe,
} from '../../server/accounting/ledger.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * Kế toán, stage 1 setup (accounting-plan.md, B2): the routes of System settings › Kế toán, the chart loader (from a template
 * and from CSV and Excel), the default accounts it fills, and the rules of Account, Cost Center and Fiscal Year. The charts
 * are read from a small fixture (`tests/fixtures/accounting-charts`), not from the shipped chart.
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

const headers = () => ({
  origin: 'http://localhost',
  'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
});
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json', ...headers() },
  body: body === undefined ? undefined : JSON.stringify(body),
});

interface World {
  admin: Session;
  /** Holds `accounting.settings` read only. */
  reader: Session;
  /** Holds no role. */
  stranger: Session;
}
let built: Promise<World> | undefined;
function world(app: Application, testApp: Parameters<typeof signIn>[0]) {
  built ??= (async () => {
    await foreignCurrencyOn(app);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'accountingReader',
      grants: [
        {
          resource: { type: 'settings', id: 'accounting.settings' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    const person = async (name: string, role?: string) => {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      const { data } = (await response.json()) as { data: { id: string } };
      if (role)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    return {
      admin,
      reader: await person('reader', 'accountingReader'),
      stranger: await person('stranger'),
    };
  })();
  return built;
}

interface Reply {
  status: number;
  body: {
    data?: Record<string, unknown> & { id: string };
    error?: { reason: string; fieldViolations?: { field: string }[] };
  };
}
async function call(
  session: Session,
  path: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(path, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
const reasonOf = (reply: Reply) => reply.body.error?.reason;

const connectionOf = (app: Application) =>
  app.container.resolve(databaseManagerToken).connection();

/** Every account as the table holds it, in tree order. */
async function accounts(app: Application) {
  const rows = await connectionOf(app)
    .query.selectFrom('accounts')
    .selectAll()
    .orderBy('lft')
    .execute<Record<string, unknown>>();
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    number: (row.accountNumber as string | null) ?? null,
    parent: (row.parentAccount as string | null) ?? null,
    lft: Number(row.lft),
    rgt: Number(row.rgt),
    isGroup: row.isGroup === true || row.isGroup === 1,
    rootType: row.rootType as string | null,
    reportType: row.reportType as string | null,
    accountType: row.accountType as string | null,
    currency: row.accountCurrency as string | null,
  }));
}
const byNumber = async (app: Application, number: string) =>
  (await accounts(app)).find((row) => row.number === number)!;

async function company(app: Application) {
  return (await connectionOf(app)
    .query.selectFrom('companies')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow()) as Record<string, unknown>;
}

const loadMini = (admin: Session) =>
  call(admin, '/accounting/charts/load', send({ template: 'mini' }));

/** A probe that says what each test needs: entries on some accounts, a balance on one. */
function probe(partial: Partial<LedgerProbe>): LedgerProbe {
  return { ...NO_LEDGER, ...partial };
}

const ROUTES: readonly [string, string, unknown?][] = [
  ['GET', '/accounting/company'],
  ['PUT', '/accounting/company', { taxId: '0123456789' }],
  ['GET', '/accounting/settings'],
  ['PUT', '/accounting/settings', { previewMode: true }],
  ['GET', '/accounting/charts'],
  ['GET', '/accounting/options/account'],
  ['POST', '/accounting/charts/load', { template: 'mini' }],
  ['POST', '/accounting/accounts/merge', { from: 'a', into: 'b' }],
];

test('every route needs a signed-in person and the settings item; reading is not changing', async ({
  app,
  testApp,
  request,
}) => {
  const { admin, reader, stranger } = await world(app, testApp);
  for (const [method, route, body] of ROUTES) {
    const bare = await request(
      route,
      method === 'GET' ? undefined : { ...send(body, method), headers: {} },
    );
    expect(bare.status, `${method} ${route}`).toBe(401);
    const refused = await call(
      stranger,
      route,
      method === 'GET' ? undefined : send(body, method),
    );
    expect(refused.status, `${method} ${route}`).toBe(403);
    expect(reasonOf(refused)).toBe('ACCOUNTING_SETTINGS_FORBIDDEN');
    const viewed = await call(
      reader,
      route,
      method === 'GET' ? undefined : send(body, method),
    );
    expect(viewed.status, `${method} ${route}`).toBe(
      method === 'GET' ? 200 : 403,
    );
  }
  const allowed = await call(admin, '/accounting/company');
  expect(allowed.status).toBe(200);
  expect(allowed.body.data).toMatchObject({
    defaultCurrency: 'VND',
    reconciliationTakesEffectOn: 'oldestOfInvoiceOrAdvance',
  });
});

test('loading a chart builds an exact tree, the cost centres and the default accounts', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const charts = await call(admin, '/accounting/charts');
  expect(charts.body.data).toEqual([
    expect.objectContaining({
      key: 'mini',
      name: 'Mini test chart',
      accounts: 19,
    }),
  ]);
  const loaded = await loadMini(admin);
  expect(loaded.status).toBe(200);
  expect(loaded.body.data).toMatchObject({
    accounts: 19,
    costCenters: 2,
    defaultsMissing: ['defaultDiscountAccount'],
  });

  // One nested set over five roots: 1 to 38 once each, every width matching the subtree.
  const rows = await accounts(app);
  expect(rows).toHaveLength(19);
  expect(
    rows.flatMap((row) => [row.lft, row.rgt]).sort((a, b) => a - b),
  ).toEqual(Array.from({ length: 38 }, (_, i) => i + 1));
  expect(rows.filter((row) => !row.parent).map((row) => row.rootType)).toEqual([
    'asset',
    'liability',
    'income',
    'expense',
    'equity',
  ]);
  const cash = await byNumber(app, '111');
  expect(cash).toMatchObject({
    isGroup: false,
    rootType: 'asset',
    reportType: 'balanceSheet',
    accountType: 'cash',
    currency: 'VND',
  });
  expect(await byNumber(app, '31')).toMatchObject({
    rootType: 'income',
    reportType: 'profitAndLoss',
  });
  expect((await byNumber(app, '11')).isGroup).toBe(true);

  // The company: by account type, and by the chart's defaults file.
  const row = await company(app);
  expect(row).toMatchObject({
    chartOfAccounts: 'mini',
    createChartOfAccountsBasedOn: 'standardTemplate',
    defaultCashAccount: cash.id,
    defaultBankAccount: (await byNumber(app, '112')).id,
    defaultReceivableAccount: (await byNumber(app, '113')).id,
    defaultPayableAccount: (await byNumber(app, '21')).id,
    roundOffAccount: (await byNumber(app, '44')).id,
    defaultIncomeAccount: (await byNumber(app, '31')).id,
    writeOffAccount: (await byNumber(app, '44')).id,
    bankChargesAccount: (await byNumber(app, '44')).id,
    defaultDiscountAccount: null,
  });

  // The root and "Chính" cost centres.
  const centres = await connectionOf(app)
    .query.selectFrom('costCenters')
    .selectAll()
    .orderBy('lft')
    .execute<Record<string, unknown>>();
  expect(centres.map((item) => [item.name, item.lft, item.rgt])).toEqual([
    [row.companyName, 1, 4],
    ['Chính', 2, 3],
  ]);
  expect(centres[1]!.parentCostCenter).toBe(centres[0]!.id);
  expect(row.costCenter).toBe(centres[1]!.id);
  expect(row.roundOffCostCenter).toBe(centres[1]!.id);

  // The load is written to the audit trail.
  const audit = await connectionOf(app)
    .query.selectFrom('auditEvents')
    .select(['action', 'objectType'])
    .where('action', '=', 'accounting.chartLoad')
    .execute<{ action: string; objectType: string }>();
  expect(audit.length).toBeGreaterThan(0);

  // A second load replaces the accounts; none of the old rows stay.
  const before = new Set(rows.map((item) => item.id));
  expect((await loadMini(admin)).status).toBe(200);
  const after = await accounts(app);
  expect(after).toHaveLength(19);
  expect(after.some((item) => before.has(item.id))).toBe(false);
});

test('a chart is not loaded once there are entries, and the old one stays', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  expect((await loadMini(admin)).status).toBe(200);
  const ledger = app.container.resolve(accountingLedgerToken);
  const release = ledger.use(
    probe({ hasAnyEntries: () => Promise.resolve(true) }),
  );
  try {
    const refused = await loadMini(admin);
    expect(refused.status).toBe(400);
    expect(reasonOf(refused)).toBe('ACCOUNTING_CHART_HAS_ENTRIES');
    expect(await accounts(app)).toHaveLength(19);
  } finally {
    release();
  }
});

const CSV_HEADER =
  'Account Name,Parent Account,Account Number,Parent Account Number,Is Group,Account Type,Root Type,Account Currency';
const CSV_ROWS = [
  'Assets,,1,,1,,Asset,',
  'Cash,Assets,11,1,0,Cash,,',
  'Bank,Assets,12,1,0,Bank,,',
  'Receivables,Assets,13,1,0,Receivable,,',
  'Stock,Assets,14,1,0,Stock,,',
  'Equipment,Assets,15,1,0,Fixed Asset,,',
  'Liabilities,,2,,1,,Liability,',
  'Payables,Liabilities,21,2,0,Payable,,',
  'Income,,3,,1,,Income,',
  'Sales,Income,31,3,0,,,',
  'Expenses,,4,,1,,Expense,',
  'Cost of Goods,Expenses,41,4,0,Cost of Goods Sold,,',
  'Depreciation,Expenses,42,4,0,Depreciation,,',
  'Stock Adjustment,Expenses,43,4,0,Stock Adjustment,,',
  'Equity,,5,,1,,Equity,',
];
const upload = (admin: Session, name: string, content: BlobPart) => {
  const body = new FormData();
  body.set('file', new File([content], name));
  return call(admin, '/accounting/charts/upload', {
    method: 'POST',
    headers: headers(),
    body,
  });
};

test('a CSV or Excel file loads, and one without a root or a mandatory type is refused whole', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  expect((await loadMini(admin)).status).toBe(200);

  const csv = (rows: readonly string[]) => [CSV_HEADER, ...rows].join('\n');
  const noEquity = await upload(
    admin,
    'chart.csv',
    csv(CSV_ROWS.filter((row) => !row.startsWith('Equity'))),
  );
  expect(noEquity.status).toBe(400);
  expect(reasonOf(noEquity)).toBe('ACCOUNTING_CHART_MISSING_ROOT');
  const noStockAdjustment = await upload(
    admin,
    'chart.csv',
    csv(CSV_ROWS.filter((row) => !row.startsWith('Depreciation'))),
  );
  expect(noStockAdjustment.status).toBe(400);
  expect(reasonOf(noStockAdjustment)).toBe('ACCOUNTING_CHART_MISSING_TYPES');
  const wrongName = await upload(admin, 'chart.txt', 'x');
  expect(reasonOf(wrongName)).toBe('ACCOUNTING_CHART_FILE');
  // A refused file changes nothing.
  expect((await accounts(app)).map((item) => item.number)).toContain('111');

  const fromCsv = await upload(admin, 'chart.csv', csv(CSV_ROWS));
  expect(fromCsv.status).toBe(200);
  expect(fromCsv.body.data).toMatchObject({ accounts: 15, costCenters: 2 });
  const rows = await accounts(app);
  expect(rows).toHaveLength(15);
  expect(rows.map((item) => item.number)).not.toContain('111');
  // A file has no defaults file: only the ones found by account type are set.
  const row = await company(app);
  expect(row).toMatchObject({
    chartOfAccounts: null,
    defaultCashAccount: (await byNumber(app, '11')).id,
    defaultIncomeAccount: null,
  });

  // The same chart as an Excel workbook.
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Chart');
  for (const line of [CSV_HEADER, ...CSV_ROWS]) sheet.addRow(line.split(','));
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const fromExcel = await upload(admin, 'chart.xlsx', buffer);
  expect(fromExcel.status).toBe(200);
  expect(fromExcel.body.data).toMatchObject({ accounts: 15 });

  const unknown = await call(
    admin,
    '/accounting/charts/load',
    send({ template: 'nope' }),
  );
  expect(unknown.status).toBe(400);
  expect(reasonOf(unknown)).toBe('ACCOUNTING_CHART_UNKNOWN_TEMPLATE');
});

const create = (
  admin: Session,
  type: string,
  values: Record<string, unknown>,
) =>
  call(
    admin,
    `/documents/${type}/records`,
    send({ values, ...withItemCode(type) }),
  );
const patch = (
  admin: Session,
  type: string,
  id: string,
  values: Record<string, unknown>,
) => call(admin, `/documents/${type}/records/${id}`, send({ values }, 'PATCH'));
const remove = (admin: Session, type: string, id: string) =>
  call(admin, `/documents/${type}/records/${id}`, send(undefined, 'DELETE'));

test('account rules: parent, root and report type, numbers, default accounts, ledger entries, freezing', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  expect((await loadMini(admin)).status).toBe(200);
  const fixed = await byNumber(app, '12');
  const current = await byNumber(app, '11');
  const root = await byNumber(app, '1');
  const cash = await byNumber(app, '111');

  // A new account sits under a group and takes its root and report type, whatever was sent. With no parent it is a root, which must
  // be a group (account.py `validate_root_details`; the root type rules are in accounting-invoices-a2.test.ts).
  expect(
    reasonOf(
      await create(admin, 'account', { name: 'Loose', accountNumber: '9' }),
    ),
  ).toBe('ACCOUNTING_ACCOUNT_ROOT_MUST_BE_GROUP');
  const laptops = await create(admin, 'account', {
    name: 'Laptops',
    accountNumber: '122',
    parentAccount: fixed.id,
    rootType: 'expense',
    reportType: 'profitAndLoss',
  });
  expect(laptops.status).toBe(201);
  expect(await byNumber(app, '122')).toMatchObject({
    rootType: 'asset',
    reportType: 'balanceSheet',
    currency: 'VND',
    parent: fixed.id,
  });
  // A picker draws the number in a column of its own, coloured by the account's root: both option endpoints send both apart
  // from the name.
  const numbered = await call(admin, '/accounting/options/account?search=122');
  expect(numbered.body.data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'Laptops',
        number: '122',
        rootType: 'asset',
      }),
    ]),
  );
  const generic = await call(
    admin,
    `/documents/bankAccount/options/companyAccount?ids=${laptops.body.data!.id}`,
  );
  expect(generic.body.data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'Laptops',
        number: '122',
        rootType: 'asset',
      }),
    ]),
  );
  const taken = await create(admin, 'account', {
    name: 'Again',
    accountNumber: '122',
    parentAccount: fixed.id,
  });
  expect(reasonOf(taken)).toBe('ACCOUNTING_ACCOUNT_NUMBER_TAKEN');

  // A type that belongs to a group only cannot sit on a child of a group that has it.
  expect(
    (await patch(admin, 'account', current.id, { accountType: 'currentAsset' }))
      .status,
  ).toBe(200);
  const parentOnly = await create(admin, 'account', {
    name: 'Cheque',
    accountNumber: '115',
    parentAccount: current.id,
    accountType: 'currentAsset',
  });
  expect(reasonOf(parentOnly)).toBe('ACCOUNTING_ACCOUNT_TYPE_PARENT_ONLY');

  // The root is not edited, a default account is neither deleted nor retired.
  expect(
    reasonOf(await patch(admin, 'account', root.id, { name: 'Renamed' })),
  ).toBe('ACCOUNTING_ACCOUNT_ROOT_NOT_EDITABLE');
  expect(reasonOf(await remove(admin, 'account', cash.id))).toBe(
    'ACCOUNTING_ACCOUNT_IS_DEFAULT',
  );
  const retire = await call(
    admin,
    `/documents/account/records/${cash.id}/active`,
    send({ active: false }, 'PUT'),
  );
  expect(reasonOf(retire)).toBe('ACCOUNTING_ACCOUNT_IS_DEFAULT');
  // A typed account cannot become a group; the group cannot take a type that blocks it.
  expect(
    reasonOf(await patch(admin, 'account', cash.id, { isGroup: true })),
  ).toBe('ACCOUNTING_ACCOUNT_TYPE_BLOCKS_GROUP');

  // A move into another root changes root and report type for the whole branch.
  const sales = await byNumber(app, '31');
  const sub = await create(admin, 'account', {
    name: 'Sub sales',
    accountNumber: '311',
    parentAccount: (await byNumber(app, '3')).id,
    isGroup: true,
  });
  expect(sub.status).toBe(201);
  const child = await create(admin, 'account', {
    name: 'Sub child',
    accountNumber: '3111',
    parentAccount: sub.body.data!.id,
  });
  expect(child.status).toBe(201);
  expect(
    (
      await patch(admin, 'account', sub.body.data!.id, {
        parentAccount: (await byNumber(app, '4')).id,
      })
    ).status,
  ).toBe(200);
  expect(await byNumber(app, '3111')).toMatchObject({
    rootType: 'expense',
    reportType: 'profitAndLoss',
  });
  expect(sales.rootType).toBe('income');

  // The ledger: with entries, the group flag, the currency, the delete and the report type of a branch are locked.
  const ledger = app.container.resolve(accountingLedgerToken);
  const entries = new Set([laptops.body.data!.id]);
  const release = ledger.use(
    probe({
      accountHasEntries: (_tx, id) => Promise.resolve(entries.has(id)),
      subtreeHasEntries: () => Promise.resolve(true),
      balanceOf: (_tx, id) =>
        Promise.resolve(id === laptops.body.data!.id ? 500 : 0),
    }),
  );
  try {
    const id = laptops.body.data!.id;
    expect(reasonOf(await patch(admin, 'account', id, { isGroup: true }))).toBe(
      'ACCOUNTING_ACCOUNT_HAS_ENTRIES',
    );
    // B17: an account may be in another currency, but only one that exists (USD is in the catalog but switched off).
    expect(
      reasonOf(await patch(admin, 'account', id, { accountCurrency: 'USD' })),
    ).toBe('ACCOUNTING_FX_CURRENCY_DISABLED');
    expect(reasonOf(await remove(admin, 'account', id))).toBe(
      'ACCOUNTING_ACCOUNT_HAS_ENTRIES',
    );
    // A balance on the debit side cannot be told to be credit.
    expect(
      reasonOf(await patch(admin, 'account', id, { balanceMustBe: 'credit' })),
    ).toBe('ACCOUNTING_ACCOUNT_BALANCE_MUST_BE');
    expect(
      (await patch(admin, 'account', id, { balanceMustBe: 'debit' })).status,
    ).toBe(200);
    // Moving it under another root would change its report type, which entries forbid.
    expect(
      reasonOf(
        await patch(admin, 'account', id, {
          parentAccount: (await byNumber(app, '4')).id,
        }),
      ),
    ).toBe('ACCOUNTING_ACCOUNT_REPORT_TYPE_LOCKED');
  } finally {
    release();
  }

  // Freezing belongs to the role the company names: nobody holds it here.
  const named = await call(
    admin,
    '/accounting/company',
    send({ roleAllowedForFrozenEntries: 'accountingReader' }, 'PUT'),
  );
  expect(named.status).toBe(200);
  expect(
    reasonOf(
      await patch(admin, 'account', laptops.body.data!.id, {
        freezeAccount: 'yes',
      }),
    ),
  ).toBe('ACCOUNTING_ACCOUNT_FREEZE_NOT_ALLOWED');
  await call(
    admin,
    '/accounting/company',
    send({ roleAllowedForFrozenEntries: null }, 'PUT'),
  );
  expect(
    (
      await patch(admin, 'account', laptops.body.data!.id, {
        freezeAccount: 'yes',
      })
    ).status,
  ).toBe(200);
});

test("the tree lists an account's children by number then name, with the number and the listed fields", async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  expect((await loadMini(admin)).status).toBe(200);
  const fixed = await byNumber(app, '12');
  for (const [name, accountNumber] of [
    ['Zeta', '1299'],
    ['Alpha', '1281'],
    ['No number', ''],
    ['Beta', '1282'],
  ] as const)
    expect(
      (
        await create(admin, 'account', {
          name,
          accountNumber: accountNumber || undefined,
          parentAccount: fixed.id,
          accountType: 'fixedAsset',
        })
      ).status,
    ).toBe(201);
  const page = await call(
    admin,
    `/documents/account/tree/children?parent=${fixed.id}`,
  );
  expect(page.status).toBe(200);
  const items = (
    page.body.data as unknown as {
      items: {
        name: string;
        number: string | null;
        values: Record<string, string>;
      }[];
    }
  ).items;
  const mine = items.filter((item) =>
    ['Zeta', 'Alpha', 'No number', 'Beta'].includes(item.name),
  );
  // 1281 Alpha, 1282 Beta, 1299 Zeta, then the one with no number; anything the chart put there keeps its own place.
  expect(mine.map((item) => item.name)).toEqual([
    'Alpha',
    'Beta',
    'Zeta',
    'No number',
  ]);
  expect(mine[0]).toMatchObject({ number: '1281' });
  expect(mine[0]?.values.accountType).toBeTruthy();
  expect(mine[3]?.number).toBeNull();
  const numbers = items.map((item) => item.number);
  const withNumber = numbers.filter((value) => value !== null);
  expect(withNumber).toEqual([...withNumber].sort());
  expect(numbers.slice(withNumber.length)).toEqual(
    numbers.slice(withNumber.length).map(() => null),
  );
});

test('merging an account moves its children and the company defaults, and keeps the tree exact', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  expect((await loadMini(admin)).status).toBe(200);
  const merge = (from: string, into: string) =>
    call(admin, '/accounting/accounts/merge', send({ from, into }));
  const cash = await byNumber(app, '111');
  const bank = await byNumber(app, '112');
  // Different account types: refused.
  expect(reasonOf(await merge(cash.id, bank.id))).toBe(
    'ACCOUNTING_ACCOUNT_MERGE',
  );
  // A ledger account into a group: refused; into itself: refused; a root: refused.
  expect(reasonOf(await merge(cash.id, (await byNumber(app, '11')).id))).toBe(
    'ACCOUNTING_ACCOUNT_MERGE',
  );
  expect(reasonOf(await merge(cash.id, cash.id))).toBe(
    'ACCOUNTING_ACCOUNT_MERGE',
  );
  expect(
    reasonOf(
      await merge((await byNumber(app, '1')).id, (await byNumber(app, '2')).id),
    ),
  ).toBe('ACCOUNTING_ACCOUNT_ROOT_NOT_EDITABLE');

  // Two cash accounts: the second goes, the company default follows.
  const spare = await create(admin, 'account', {
    name: 'Spare cash',
    accountNumber: '119',
    parentAccount: (await byNumber(app, '11')).id,
    accountType: 'cash',
  });
  expect(spare.status).toBe(201);
  const merged = await merge(cash.id, spare.body.data!.id);
  expect(merged.status).toBe(200);
  expect((await company(app)).defaultCashAccount).toBe(spare.body.data!.id);
  const rows = await accounts(app);
  expect(rows.find((item) => item.id === cash.id)).toBeUndefined();
  expect(
    rows.flatMap((row) => [row.lft, row.rgt]).sort((a, b) => a - b),
  ).toEqual(Array.from({ length: rows.length * 2 }, (_, i) => i + 1));

  // Two groups: the children of the first go under the second.
  const west = await create(admin, 'account', {
    name: 'West',
    accountNumber: '116',
    parentAccount: (await byNumber(app, '11')).id,
    isGroup: true,
  });
  const east = await create(admin, 'account', {
    name: 'East',
    accountNumber: '117',
    parentAccount: (await byNumber(app, '11')).id,
    isGroup: true,
  });
  const leaf = await create(admin, 'account', {
    name: 'West box',
    accountNumber: '1161',
    parentAccount: west.body.data!.id,
  });
  expect(leaf.status).toBe(201);
  expect((await merge(west.body.data!.id, east.body.data!.id)).status).toBe(
    200,
  );
  expect((await byNumber(app, '1161')).parent).toBe(east.body.data!.id);
  const after = await accounts(app);
  expect(
    after.flatMap((row) => [row.lft, row.rgt]).sort((a, b) => a - b),
  ).toEqual(Array.from({ length: after.length * 2 }, (_, i) => i + 1));
});

test('cost centre rules: a parent, the root keeps the company name, the number is locked, a default stays', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  expect((await loadMini(admin)).status).toBe(200);
  const centres = await connectionOf(app)
    .query.selectFrom('costCenters')
    .select(['id', 'name', 'parentCostCenter'])
    .orderBy('lft')
    .execute<{ id: string; name: string; parentCostCenter: string | null }>();
  const [root, main] = centres as [
    (typeof centres)[number],
    (typeof centres)[number],
  ];
  expect(reasonOf(await create(admin, 'costCenter', { name: 'Loose' }))).toBe(
    'ACCOUNTING_COST_CENTER_PARENT_REQUIRED',
  );
  const west = await create(admin, 'costCenter', {
    name: 'West',
    costCenterNumber: 'W1',
    parentCostCenter: root.id,
  });
  expect(west.status).toBe(201);
  expect(
    reasonOf(
      await patch(admin, 'costCenter', west.body.data!.id, {
        costCenterNumber: 'W2',
      }),
    ),
  ).toBe('ACCOUNTING_COST_CENTER_NUMBER_LOCKED');
  expect(
    reasonOf(
      await patch(admin, 'costCenter', root.id, {
        parentCostCenter: west.body.data!.id,
      }),
    ),
  ).toBe('ACCOUNTING_COST_CENTER_ROOT_HAS_PARENT');
  expect(reasonOf(await remove(admin, 'costCenter', main.id))).toBe(
    'ACCOUNTING_COST_CENTER_IS_DEFAULT',
  );
  const ledger = app.container.resolve(accountingLedgerToken);
  const release = ledger.use(
    probe({
      costCenterHasEntries: (_tx, id) =>
        Promise.resolve(id === west.body.data!.id),
    }),
  );
  try {
    expect(
      reasonOf(await remove(admin, 'costCenter', west.body.data!.id)),
    ).toBe('ACCOUNTING_COST_CENTER_HAS_ENTRIES');
    expect(
      reasonOf(
        await patch(admin, 'costCenter', west.body.data!.id, { isGroup: true }),
      ),
    ).toBe('ACCOUNTING_COST_CENTER_HAS_ENTRIES');
  } finally {
    release();
  }
  expect((await remove(admin, 'costCenter', west.body.data!.id)).status).toBe(
    204,
  );
});

test('company: default accounts must be active ledger accounts in its currency; the name follows to the root cost centre', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  expect((await loadMini(admin)).status).toBe(200);
  const put = (body: unknown) =>
    call(admin, '/accounting/company', send(body, 'PUT'));
  const group = await byNumber(app, '11');
  const sales = await byNumber(app, '31');
  expect(reasonOf(await put({ defaultBankAccount: group.id }))).toBe(
    'ACCOUNTING_COMPANY_ACCOUNT_INVALID',
  );
  expect(reasonOf(await put({ defaultBankAccount: 'nope' }))).toBe(
    'ACCOUNTING_COMPANY_ACCOUNT_INVALID',
  );
  const usd = await create(admin, 'account', {
    name: 'Dollars',
    accountNumber: '1121',
    parentAccount: group.id,
  });
  expect(usd.status).toBe(201);
  // An account in another currency cannot be made through the API yet; the table may hold one (an import, later).
  await connectionOf(app)
    .query.updateTable('accounts')
    .set({ accountCurrency: 'USD' })
    .where('id', '=', usd.body.data!.id)
    .execute();
  const dollars = await put({ defaultBankAccount: usd.body.data!.id });
  expect(dollars.status).toBe(400);
  expect(dollars.body.error?.fieldViolations?.[0]?.field).toBe(
    'defaultBankAccount',
  );
  expect((await put({ defaultIncomeAccount: sales.id })).status).toBe(200);
  expect(reasonOf(await put({ costCenter: 'nope' }))).toBe(
    'ACCOUNTING_COMPANY_COST_CENTER_INVALID',
  );
  expect(reasonOf(await put({ roleAllowedForFrozenEntries: 'ghost' }))).toBe(
    'ACCOUNTING_COMPANY_ROLE_NOT_FOUND',
  );
  expect(reasonOf(await put({ chartOfAccounts: 'ghost' }))).toBe(
    'ACCOUNTING_COMPANY_CHART_SOURCE',
  );

  const renamed = await put({ companyName: 'Superb Co' });
  expect(renamed.status).toBe(200);
  const root = await connectionOf(app)
    .query.selectFrom('costCenters')
    .select(['name'])
    .where('parentCostCenter', 'is', null)
    .executeTakeFirstOrThrow<{ name: string }>();
  expect(root.name).toBe('Superb Co');

  // Entries lock the currency.
  const ledger = app.container.resolve(accountingLedgerToken);
  const release = ledger.use(
    probe({ hasAnyEntries: () => Promise.resolve(true) }),
  );
  try {
    expect(reasonOf(await put({ defaultCurrency: 'USD' }))).toBe(
      'ACCOUNTING_COMPANY_CURRENCY_LOCKED',
    );
  } finally {
    release();
  }
  // Without entries the currency may change, but the default accounts are in VND, so they no longer fit (company.py 364 to 418).
  expect(reasonOf(await put({ defaultCurrency: 'USD' }))).toBe(
    'ACCOUNTING_COMPANY_ACCOUNT_INVALID',
  );
  expect((await put({ defaultCurrency: 'VND' })).status).toBe(200);

  const trail = await connectionOf(app)
    .query.selectFrom('auditEvents')
    .select(['action'])
    .where('action', '=', 'accounting.companyUpdate')
    .execute<{ action: string }>();
  expect(trail.length).toBeGreaterThan(0);
});

test('accounts settings: both tax templates are refused, roles must exist, the ageing range must grow', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const put = (body: unknown) =>
    call(admin, '/accounting/settings', send(body, 'PUT'));
  const first = await call(admin, '/accounting/settings');
  expect(first.body.data).toMatchObject({
    unlinkPaymentOnCancellationOfInvoice: true,
    addTaxesFromItemTaxTemplate: true,
    addTaxesFromTaxesAndChargesTemplate: false,
    showBalanceInCoa: true,
    defaultAgeingRange: '30, 60, 90, 120',
    generalLedgerRemarksLength: 0,
  });
  expect(
    reasonOf(await put({ addTaxesFromTaxesAndChargesTemplate: true })),
  ).toBe('ACCOUNTING_SETTINGS_TAX_TEMPLATES_BOTH');
  expect(
    (
      await put({
        addTaxesFromItemTaxTemplate: false,
        addTaxesFromTaxesAndChargesTemplate: true,
      })
    ).status,
  ).toBe(200);
  expect(reasonOf(await put({ creditController: 'ghost' }))).toBe(
    'ACCOUNTING_SETTINGS_ROLE_NOT_FOUND',
  );
  // ERPNext checks nothing about the ranges (`accounts_settings.py`): a text that does not grow is kept as it is typed.
  const backwards = await put({ defaultAgeingRange: '90, 30' });
  expect(backwards.status).toBe(200);
  expect(backwards.body.data).toMatchObject({ defaultAgeingRange: '90, 30' });
  const saved = await put({
    defaultAgeingRange: '15,45,75',
    creditController: 'accountingReader',
  });
  expect(saved.status).toBe(200);
  expect(saved.body.data).toMatchObject({
    defaultAgeingRange: '15,45,75',
    creditController: 'accountingReader',
  });
  // Restore the defaults the other tests rely on.
  await put({
    addTaxesFromItemTaxTemplate: true,
    addTaxesFromTaxesAndChargesTemplate: false,
    creditController: null,
    defaultAgeingRange: '30, 60, 90, 120',
  });
});

test('fiscal years: dates, overlap, locked fields, and the schedule makes the next year once', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const year = (name: string, start: string, end: string, extra = {}) =>
    create(admin, 'fiscalYear', {
      name,
      yearStartDate: start,
      yearEndDate: end,
      ...extra,
    });
  expect(reasonOf(await year('bad', '2030-06-01', '2030-01-01'))).toBe(
    'ACCOUNTING_FISCAL_YEAR_DATES',
  );
  expect(reasonOf(await year('half', '2030-01-01', '2030-06-30'))).toBe(
    'ACCOUNTING_FISCAL_YEAR_NOT_ONE_YEAR',
  );
  const first = await year('2030', '2030-01-01', '2030-12-31');
  expect(first.status).toBe(201);
  // The statement basis (bctc-bo-sung.md 1): going concern is the default; the micro set exists in Circular 133 only.
  expect(first.body.data!.statementBasis).toBe('goingConcern');
  expect(
    reasonOf(
      await year('2031-micro', '2031-01-01', '2031-12-31', {
        statementBasis: 'micro',
      }),
    ),
  ).toBe('ACCOUNTING_FISCAL_YEAR_BASIS');
  expect(
    (
      await patch(admin, 'fiscalYear', first.body.data!.id, {
        statementBasis: 'notGoingConcern',
      })
    ).status,
  ).toBe(200);
  expect(reasonOf(await year('2030b', '2030-07-01', '2031-06-30'))).toBe(
    'ACCOUNTING_FISCAL_YEAR_OVERLAP',
  );
  // A short year may be any length, but may not overlap.
  expect(
    (
      await year('2029-short', '2029-10-01', '2029-12-31', {
        isShortYear: true,
      })
    ).status,
  ).toBe(201);
  expect(
    reasonOf(
      await year('2029-bad', '2029-12-31', '2030-02-01', { isShortYear: true }),
    ),
  ).toBe('ACCOUNTING_FISCAL_YEAR_OVERLAP');
  // The dates and the short flag are set once; "created automatically" is the schedule's.
  expect(
    reasonOf(
      await patch(admin, 'fiscalYear', first.body.data!.id, {
        yearEndDate: '2031-01-31',
      }),
    ),
  ).toBe('ACCOUNTING_FISCAL_YEAR_LOCKED');
  expect(
    reasonOf(
      await patch(admin, 'fiscalYear', first.body.data!.id, {
        autoCreated: true,
      }),
    ),
  ).toBe('ACCOUNTING_FISCAL_YEAR_LOCKED');
  expect(
    reasonOf(
      await year('x', '2040-01-01', '2040-12-31', { autoCreated: true }),
    ),
  ).toBeUndefined();
  const forced = await connectionOf(app)
    .query.selectFrom('fiscalYears')
    .select(['autoCreated'])
    .where('name', '=', 'x')
    .executeTakeFirstOrThrow<{ autoCreated: unknown }>();
  expect(forced.autoCreated === false || forced.autoCreated === 0).toBe(true);

  // The schedule: three days before 2030 ends it makes 2031, flagged as automatic; again, nothing more.
  const service = app.container.resolve(accountingServiceToken);
  expect(
    (await service.autoCreateFiscalYear(new Date('2030-06-01T00:00:00Z')))
      .created,
  ).toEqual([]);
  expect(
    (await service.autoCreateFiscalYear(new Date('2030-12-29T00:00:00Z')))
      .created,
  ).toEqual(['2031']);
  expect(
    (await service.autoCreateFiscalYear(new Date('2030-12-30T00:00:00Z')))
      .created,
  ).toEqual([]);
  const made = await connectionOf(app)
    .query.selectFrom('fiscalYears')
    .select(['yearStartDate', 'yearEndDate', 'autoCreated', 'isShortYear'])
    .where('name', '=', '2031')
    .executeTakeFirstOrThrow<Record<string, unknown>>();
  expect(String(made.yearStartDate).slice(0, 10)).toBe('2031-01-01');
  expect(String(made.yearEndDate).slice(0, 10)).toBe('2031-12-31');
  expect(made.autoCreated === true || made.autoCreated === 1).toBe(true);
  // Two processes running it together make the year once (the name is unique, so the second skips).
  const [a, b] = await Promise.all([
    service.autoCreateFiscalYear(new Date('2031-12-30T00:00:00Z')),
    service.autoCreateFiscalYear(new Date('2031-12-30T00:00:00Z')),
  ]);
  expect([...a.created, ...b.created]).toEqual(['2032']);
});
