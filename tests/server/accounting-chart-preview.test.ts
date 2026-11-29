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
import { expect } from 'vitest';

import {
  accountingLedgerToken,
  NO_LEDGER,
} from '../../server/accounting/ledger.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * Kế toán U4: the preview of loading a chart (nothing written, every problem with its line of the file), the status of the
 * loader, the sample file, the company suggestions and the account filters of the pickers.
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

let built:
  Promise<{ admin: Session; reader: Session; stranger: Session }> | undefined;
function world(app: Application, testApp: Parameters<typeof signIn>[0]) {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'accountingReaderU4',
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
      reader: await person('reader', 'accountingReaderU4'),
      stranger: await person('stranger'),
    };
  })();
  return built;
}

interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string } };
  text: string;
}
async function call(
  session: Session,
  route: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(route, init);
  const text = await response.text();
  let body: Reply['body'];
  try {
    body = text ? (JSON.parse(text) as Reply['body']) : {};
  } catch {
    body = {};
  }
  return { status: response.status, body, text };
}

const HEADER =
  'Account Name,Parent Account,Account Number,Parent Account Number,Is Group,Account Type,Root Type,Account Currency';
const GOOD = [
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
const csv = (rows: readonly string[]) => [HEADER, ...rows].join('\n');
const preview = (admin: Session, name: string, content: BlobPart) => {
  const body = new FormData();
  body.set('file', new File([content], name));
  return call(admin, '/accounting/charts/preview-upload', {
    method: 'POST',
    headers: headers(),
    body,
  });
};
const count = async (app: Application, table: string) => {
  const row = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom(table)
    .select((eb) => [eb.fn.countAll().as('total')])
    .executeTakeFirst<{ total: unknown }>();
  return Number(row?.total ?? 0);
};

const ROUTES: readonly [string, string, unknown?][] = [
  ['GET', '/accounting/charts/status'],
  ['GET', '/accounting/charts/sample'],
  ['GET', '/accounting/company/suggestions'],
  ['GET', '/accounting/options/account?rootType=expense'],
  ['POST', '/accounting/charts/preview', { template: 'mini' }],
];

test('every preview route needs a signed-in person; reading is not previewing a load', async ({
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
    expect(refused.body.error?.reason).toBe('ACCOUNTING_SETTINGS_FORBIDDEN');
    const viewed = await call(
      reader,
      route,
      method === 'GET' ? undefined : send(body, method),
    );
    expect(viewed.status, `${method} ${route}`).toBe(
      method === 'GET' ? 200 : 403,
    );
    const allowed = await call(
      admin,
      route,
      method === 'GET' ? undefined : send(body, method),
    );
    expect(allowed.status, `${method} ${route}`).toBe(200);
  }
  // The upload preview has the same gate.
  const body = new FormData();
  body.set('file', new File([csv(GOOD)], 'chart.csv'));
  const bareUpload = await request('/accounting/charts/preview-upload', {
    method: 'POST',
    body,
  });
  expect(bareUpload.status).toBe(401);
  expect((await preview(reader, 'chart.csv', csv(GOOD))).status).toBe(403);
  expect((await preview(stranger, 'chart.csv', csv(GOOD))).status).toBe(403);
  expect((await preview(admin, 'chart.csv', csv(GOOD))).status).toBe(200);
});

test('previewing a shipped chart gives its tree and writes nothing', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const before = [
    await count(app, 'accounts'),
    await count(app, 'costCenters'),
    await count(app, 'auditEvents'),
  ];
  const reply = await call(
    admin,
    '/accounting/charts/preview',
    send({ template: 'mini' }),
  );
  expect(reply.status).toBe(200);
  expect(reply.body.data).toMatchObject({
    ok: true,
    roots: 5,
    problems: [],
    missingRoots: [],
    missingTypes: [],
  });
  expect(reply.body.data.accounts).toHaveLength(19);
  expect(reply.body.data.accounts[0]).toMatchObject({
    parentKey: null,
    line: null,
  });
  expect(reply.body.data.defaults.length).toBeGreaterThan(0);
  expect(reply.body.data.defaultsMissing).toEqual(['defaultDiscountAccount']);
  expect([
    await count(app, 'accounts'),
    await count(app, 'costCenters'),
    await count(app, 'auditEvents'),
  ]).toEqual(before);

  const unknown = await call(
    admin,
    '/accounting/charts/preview',
    send({ template: 'nope' }),
  );
  expect(unknown.status).toBe(400);
  expect(unknown.body.error?.reason).toBe('ACCOUNTING_CHART_UNKNOWN_TEMPLATE');
});

test('a file lists every problem with its line, and a clean file previews what the load makes', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const clean = await preview(admin, 'chart.csv', csv(GOOD));
  expect(clean.body.data).toMatchObject({ ok: true, roots: 5, problems: [] });
  expect(clean.body.data.accounts).toHaveLength(15);

  const broken = await preview(
    admin,
    'chart.csv',
    csv([
      ...GOOD,
      'Orphan,Nowhere,99,98,0,,,', // line 17: parent not in the file
      ',Assets,98,1,0,,,', // line 18: no name
      'Cash,Assets,11,1,0,Cash,,', // line 19: repeats line 3
      'Odd,Assets,97,1,0,Imaginary,,', // line 20: unknown account type
      'Loose,,96,,1,,Gold,', // line 21: unknown root type
      'Nothing,,95,,1,,,', // line 22: a root with no root type
    ]),
  );
  expect(broken.status).toBe(200);
  const found = broken.body.data.problems.map(
    (item: { line: number; code: string }) => `${item.line}:${item.code}`,
  );
  expect(found).toEqual([
    '17:parentMissing',
    '18:noName',
    '19:duplicate',
    '20:unknownAccountType',
    '21:unknownRootType',
    '22:noRootType',
  ]);
  // The parent that is missing is written as the file writes it ("98 Nowhere"), not as the server's key ("98 - Nowhere").
  expect(
    broken.body.data.problems.find(
      (item: { code: string }) => item.code === 'parentMissing',
    ),
  ).toMatchObject({ account: '99 Orphan', value: '98 Nowhere' });
  expect(broken.body.data.ok).toBe(false);
  // The tree still shows what could be read, each row with the line it is on.
  const lines = broken.body.data.accounts.map(
    (item: { line: number }) => item.line,
  );
  expect(lines).toContain(17);
  expect(
    broken.body.data.accounts.find((item: { line: number }) => item.line === 17)
      .problem,
  ).toBe(true);

  // Children of a row whose parent is missing are not listed again: only the row to fix is.
  const orphans = await preview(
    admin,
    'chart.csv',
    csv([...GOOD, 'Orphan,Nowhere,99,98,0,,,', 'Child,Orphan,991,99,0,,,']),
  );
  expect(
    orphans.body.data.problems.map((item: { code: string }) => item.code),
  ).toEqual(['parentMissing']);

  const loop = await preview(
    admin,
    'chart.csv',
    csv([...GOOD, 'A,B,91,92,0,,,', 'B,A,92,91,0,,,']),
  );
  expect(
    loop.body.data.problems.map((item: { code: string }) => item.code),
  ).toEqual(['cycle', 'cycle']);

  const noEquity = await preview(
    admin,
    'chart.csv',
    csv(GOOD.filter((row) => !row.startsWith('Equity'))),
  );
  expect(noEquity.body.data).toMatchObject({
    ok: false,
    missingRoots: ['equity'],
  });
  const noAdjustment = await preview(
    admin,
    'chart.csv',
    csv(GOOD.filter((row) => !row.startsWith('Stock Adjustment'))),
  );
  expect(noAdjustment.body.data.missingTypes).toEqual(['stockAdjustment']);

  // A parent the file does not call a group becomes one; that is a note, not a refusal.
  const promoted = await preview(
    admin,
    'chart.csv',
    csv(
      GOOD.map((row) =>
        row.replace(
          'Payables,Liabilities,21,2,0',
          'Payables,Liabilities,21,2,0',
        ),
      ).concat(['Sub,Payables,211,21,0,,,']),
    ),
  );
  expect(promoted.body.data.ok).toBe(true);
  expect(promoted.body.data.notes).toEqual([
    expect.objectContaining({ code: 'parentBecomesGroup', line: 9 }),
  ]);

  // Whole-file refusals.
  expect((await preview(admin, 'chart.csv', '')).body.data.file).toBe('blank');
  expect((await preview(admin, 'chart.csv', HEADER)).body.data.file).toBe(
    'headerOnly',
  );
  expect((await preview(admin, 'chart.csv', 'a,b\n1,2')).body.data.file).toBe(
    'columns',
  );
  expect((await preview(admin, 'chart.txt', 'x')).body.data.file).toBe('type');
  expect(
    (await preview(admin, 'chart.xlsx', 'not a workbook')).body.data.file,
  ).toBe('notWorkbook');
});

test('the status says what a load would replace, and the sample is the importer template', async ({
  app,
  testApp,
  request,
}) => {
  const { admin, reader, stranger } = await world(app, testApp);
  const loaded = await call(
    admin,
    '/accounting/charts/load',
    send({ template: 'mini' }),
  );
  expect(loaded.status).toBe(200);
  const status = await call(admin, '/accounting/charts/status');
  expect(status.body.data).toEqual({
    accounts: 19,
    costCenters: 2,
    hasEntries: false,
    chartOfAccounts: 'mini',
    // A2 item 6: `validate_coa_input` turns every value but "Existing Company" into "Standard Template", and erp2 has one company.
    createChartOfAccountsBasedOn: 'standardTemplate',
  });
  // The count of cost centres is part of the answer for anyone who may read the settings (the status card of the chart
  // tab), and the answer is refused to someone who may not, and to someone not signed in.
  const read = await call(reader, '/accounting/charts/status');
  expect(read.status).toBe(200);
  expect(read.body.data.costCenters).toBe(2);
  const refused = await call(stranger, '/accounting/charts/status');
  expect(refused.status).toBe(403);
  expect(refused.body.data).toBeUndefined();
  expect((await request('/accounting/charts/status')).status).toBe(401);
  const release = app.container
    .resolve(accountingLedgerToken)
    .use({ ...NO_LEDGER, hasAnyEntries: () => Promise.resolve(true) });
  try {
    expect(
      (await call(admin, '/accounting/charts/status')).body.data.hasEntries,
    ).toBe(true);
  } finally {
    release();
  }
  const sample = await call(admin, '/accounting/charts/sample');
  expect(sample.status).toBe(200);
  expect(sample.text).toContain('Account Name,Parent Account');
  expect(sample.text.split('\r\n').filter(Boolean)).toHaveLength(6);
});

test('the pickers filter by use and root, and the company gets its suggestions', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  await call(admin, '/accounting/charts/load', send({ template: 'mini' }));
  const names = async (query: string) =>
    (await call(admin, `/accounting/options/account?${query}`)).body.data.map(
      (item: { number: string }) => item.number,
    );
  const receivable = await names('accountType=receivable');
  expect(receivable.length).toBeGreaterThan(0);
  const expense = await names('rootType=expense');
  const both = await names('rootType=expense,income');
  expect(both.length).toBeGreaterThan(expense.length);
  expect(expense.every((number: string) => !receivable.includes(number))).toBe(
    true,
  );
  expect(await names('rootType=asset&accountType=receivable')).toEqual(
    receivable,
  );
  expect(await names('rootType=liability&accountType=receivable')).toEqual([]);
  const bad = await call(admin, '/accounting/options/account?rootType=a;b');
  expect(bad.status).toBe(400);

  const suggestions = await call(admin, '/accounting/company/suggestions');
  expect(suggestions.status).toBe(200);
  expect(Object.keys(suggestions.body.data).length).toBeGreaterThan(0);
  for (const value of Object.values(suggestions.body.data) as {
    id: string;
    number: string;
  }[])
    expect(value.number).toBeTruthy();
});
