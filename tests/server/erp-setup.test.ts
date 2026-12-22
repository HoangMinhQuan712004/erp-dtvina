// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { expect, vi } from 'vitest';

import { COMPANY_ACCOUNT_FIELDS } from '../../server/accounting/constants.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { featuresServiceToken } from '../../server/features/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The first setup on the home page (server/accounting/setup.ts): who may read and declare it, a declaration under each
 * circular with the shipped charts, a retry after it broke half way, what is refused, and the steps after it: counted,
 * skipped, put off, finished for good.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;

const send = (body: unknown, key = `${Date.now()}.${randomUUID()}`) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': key,
  },
  body: JSON.stringify(body),
});

interface SetupProgress {
  state: 'none' | 'pending' | 'applied';
  busy: boolean;
  regime: string | null;
  parts: {
    key: string;
    state: string;
    error?: { code: string; message: string };
  }[];
}
interface Status {
  setup?: SetupProgress;
  declared: boolean;
  company: { name: string; taxId: string | null };
  chart: { loaded: boolean; key: string | null };
  fiscalYear: { start: string } | null;
  guide: {
    state: string;
    steps:
      | {
          key: string;
          done: boolean;
          skipped: boolean;
          count: number;
          capped: boolean;
        }[]
      | null;
  } | null;
}
const STEPS = ['bank', 'customers', 'suppliers', 'stock', 'opening', 'users'];
const step = (status: Status | undefined, key: string) =>
  status?.guide?.steps?.find((item) => item.key === key);
async function call(
  session: Session,
  path: string,
  init?: Parameters<Session['fetch']>[1],
) {
  const response = await session.fetch(path, init);
  const body = (await response.json()) as {
    data?: Status;
    error?: {
      reason: string;
      fieldViolations?: { field: string }[];
      metadata?: { issues?: { field: string; code: string }[] };
    };
  };
  return { status: response.status, headers: response.headers, ...body };
}

type App = Application;
const connectionOf = (app: App) =>
  app.container.resolve(databaseManagerToken).connection();
const rows = (app: App, table: string) =>
  connectionOf(app)
    .query.selectFrom(table)
    .selectAll()
    .execute<Record<string, unknown>>();
const accountIds = async (app: App) =>
  (await rows(app, 'accounts')).map((row) => String(row.id)).sort();

/** Back to an installation nobody has set up. */
async function blank(app: App) {
  const query = connectionOf(app).query;
  for (const table of ['fiscalYears', 'costCenters', 'accounts'])
    await query.deleteFrom(table).allowAllRows().execute();
  await query
    .updateTable('companies')
    .set({
      companyName: 'Công ty',
      taxId: null,
      chartOfAccounts: null,
      costCenter: null,
      roundOffCostCenter: null,
      // Migration 202612111400_company_page_split copies the company's cost centre here; the cost centres are gone above.
      depreciationCostCenter: null,
      ...Object.fromEntries(
        COMPANY_ACCOUNT_FIELDS.map((field) => [field, null]),
      ),
    })
    .where('id', '=', 'main')
    .execute();
}

test('the first setup, from a blank installation to its last step', async ({
  app,
  testApp,
  request,
}) => {
  // Nobody signed in.
  expect((await request('/erp/setup')).status).toBe(401);
  expect((await request('/erp/setup', send({ companyName: 'A' }))).status).toBe(
    401,
  );

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const first = await call(admin, '/erp/setup');
  expect(first.status).toBe(200);
  expect(first.data).toEqual({
    declared: false,
    company: { name: '', taxId: null },
    chart: { loaded: false, key: null },
    fiscalYear: null,
    guide: null,
    setup: { state: 'none', busy: false, regime: null, parts: [] },
  });

  // Refused before anything is written.
  const early = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Công ty A',
      chart: 'vn_tt99_2025',
      fiscalYearStart: '2025-01-01',
    }),
  );
  expect(early.status).toBe(400);
  expect(early.error?.reason).toBe('ACCOUNTING_SETUP_TT99_START');
  expect(early.error?.fieldViolations?.[0]?.field).toBe('fiscalYearStart');
  for (const [body, reason] of [
    [{ companyName: '  ' }, 'ACCOUNTING_SETUP_COMPANY_NAME'],
    [{ companyName: 'A' }, 'ACCOUNTING_SETUP_CHART'],
    [
      {
        companyName: 'A',
        chart: 'vn_tt133_2016',
        fiscalYearStart: '2026-02-30',
      },
      'ACCOUNTING_SETUP_START',
    ],
  ] as const)
    expect((await call(admin, '/erp/setup', send(body))).error?.reason).toBe(
      reason,
    );
  expect(await rows(app, 'accounts')).toHaveLength(0);

  // It breaks after the chart: the company and the chart stay, the year is missing.
  const documents = app.container.resolve(documentServiceToken);
  const broken = vi
    .spyOn(documents, 'create')
    .mockRejectedValueOnce(new Error('the database went away'));
  const declaration = {
    companyName: 'Công ty TNHH Thử',
    taxId: '0101234567',
    chart: 'vn_tt99_2025',
    fiscalYearStart: '2026-01-01',
    valuationMethod: 'Specific Identification',
    vatMethod: 'direct',
  };
  const key = `${Date.now()}.${randomUUID()}`;
  expect((await admin.fetch('/erp/setup', send(declaration, key))).status).toBe(
    500,
  );
  broken.mockRestore();
  const half = (await call(admin, '/erp/setup')).data!;
  expect(half.declared).toBe(false);
  expect(half.chart).toEqual({ loaded: true, key: 'vn_tt99_2025' });
  expect(half.company).toEqual({
    name: 'Công ty TNHH Thử',
    taxId: '0101234567',
  });
  const loaded = await accountIds(app);

  // The same request again finishes the rest and does not load the chart again.
  const done = await call(admin, '/erp/setup', send(declaration, key));
  expect(done.status).toBe(200);
  expect(done.data?.declared).toBe(true);
  expect(done.data?.fiscalYear).toEqual({ start: '2026-01-01' });
  expect(await accountIds(app)).toEqual(loaded);
  // The two choices of the form are the company's.
  expect((await rows(app, 'companies'))[0]).toMatchObject({
    valuationMethod: 'Specific Identification',
    vatMethod: 'direct',
  });
  expect((await rows(app, 'fiscalYears')).map((year) => year.name)).toEqual([
    '2026',
  ]);
  const repeat = await call(admin, '/erp/setup', send(declaration, key));
  expect(repeat.status).toBe(200);
  expect(repeat.headers.get('idempotency-replayed')).toBe('true');
  expect(await rows(app, 'fiscalYears')).toHaveLength(1);

  // What the migrations and the chart made by themselves counts for nothing; the one person is not enough either.
  expect(done.data?.guide?.state).toBe('open');
  expect(done.data?.guide?.steps).toEqual(
    STEPS.map((key) => ({
      key,
      done: false,
      skipped: false,
      count: key === 'users' ? 1 : 0,
      capped: false,
    })),
  );
  for (const [type, name] of [
    ['customer', 'Khách một'],
    ['supplier', 'Nhà cung cấp một'],
  ] as const) {
    const made = await admin.fetch(
      `/documents/${type}/records`,
      send({ values: { name } }),
    );
    expect([made.status, await made.text()]).toEqual([201, expect.anything()]);
  }

  // A person with the read permission only, and one with none.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'setupReader',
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
  const reader = await person('reader', 'setupReader');
  const stranger = await person('stranger');
  expect((await call(stranger, '/erp/setup')).status).toBe(403);
  expect((await call(stranger, '/erp/setup', send(declaration))).status).toBe(
    403,
  );
  expect((await call(reader, '/erp/setup')).status).toBe(200);
  expect((await call(reader, '/erp/setup', send(declaration))).status).toBe(
    403,
  );
  for (const [path, body] of [
    ['/erp/setup/guideState', { state: 'later' }],
    ['/erp/setup/skippedSteps', { step: 'bank' }],
  ] as const) {
    expect((await request(path, send(body))).status).toBe(401);
    expect((await call(stranger, path, send(body))).status).toBe(403);
    expect((await call(reader, path, send(body))).status).toBe(403);
  }
  expect(
    (await call(admin, '/erp/setup/guideState', send({ state: 'finished' })))
      .status,
  ).toBe(400);
  expect(
    (await call(admin, '/erp/setup/skippedSteps', send({ step: 'company' })))
      .status,
  ).toBe(400);

  const counted = (await call(admin, '/erp/setup')).data;
  expect(step(counted, 'customers')).toMatchObject({ done: true, count: 1 });
  expect(step(counted, 'suppliers')).toMatchObject({ done: true, count: 1 });
  expect(step(counted, 'stock')).toMatchObject({ done: false, count: 0 });
  expect(step(counted, 'users')).toMatchObject({ done: true, count: 3 });

  // Put off, and continued: the same for everyone.
  const later = await call(
    admin,
    '/erp/setup/guideState',
    send({ state: 'later' }),
  );
  expect(later.data?.guide?.state).toBe('later');
  expect((await call(reader, '/erp/setup')).data?.guide?.state).toBe('later');
  expect(
    (await call(admin, '/erp/setup/guideState', send({ state: 'open' }))).data
      ?.guide?.state,
  ).toBe('open');

  // Skipped steps stay skipped, two at once as well.
  await Promise.all(
    ['bank', 'stock'].map((key) =>
      admin.fetch('/erp/setup/skippedSteps', send({ step: key })),
    ),
  );
  const skipped = await call(
    admin,
    '/erp/setup/skippedSteps',
    send({ step: 'bank' }),
  );
  expect(skipped.data?.guide?.state).toBe('open');
  expect(step(skipped.data, 'bank')).toMatchObject({
    done: false,
    skipped: true,
  });
  expect(step(skipped.data, 'stock')?.skipped).toBe(true);
  expect(step(skipped.data, 'opening')?.skipped).toBe(false);

  // The last one skipped: finished, nothing counted any more, and it stays so after the data goes.
  const finished = await call(
    admin,
    '/erp/setup/skippedSteps',
    send({ step: 'opening' }),
  );
  expect(finished.data?.guide).toEqual({ state: 'finished', steps: null });
  await connectionOf(app)
    .query.deleteFrom('customers')
    .allowAllRows()
    .execute();
  expect(
    (await call(admin, '/erp/setup/guideState', send({ state: 'open' }))).data
      ?.guide,
  ).toEqual({ state: 'finished', steps: null });
  expect((await call(reader, '/erp/setup')).data?.guide?.state).toBe(
    'finished',
  );

  // Circular 133, with a year that starts before 2026 and in the middle of a calendar year.
  await blank(app);
  const second = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Công ty Nhỏ',
      chart: 'vn_tt133_2016',
      fiscalYearStart: '2025-07-01',
    }),
  );
  expect(second.status).toBe(200);
  expect(second.data?.chart.key).toBe('vn_tt133_2016');
  expect((await rows(app, 'fiscalYears')).map((year) => year.name)).toEqual([
    '2025-2026',
  ]);

  // A chart already in the books (with an entry on it) and no year: it is not loaded again, whatever the request names.
  await connectionOf(app)
    .query.deleteFrom('fiscalYears')
    .allowAllRows()
    .execute();
  const held = await accountIds(app);
  const accounting = app.container.resolve(accountingServiceToken);
  const load = vi.spyOn(accounting, 'loadTemplate');
  const again = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Công ty Nhỏ',
      chart: 'vn_tt99_2025',
      fiscalYearStart: '2026-01-01',
    }),
  );
  expect(again.data?.declared).toBe(true);
  expect(again.data?.chart.key).toBe('vn_tt133_2016');
  expect(load).not.toHaveBeenCalled();
  expect(await accountIds(app)).toEqual(held);
}, 300_000);

/**
 * The setup of Loại công ty (server/company-type/apply.ts): the answers of the three steps become the company's type and the parts
 * are applied one by one.
 */
const PARTS = ['declare', 'features', 'masters', 'choices', 'location'];
/** A company of more than ten people with Kế toán on app: Thương mại, TT133. */
const TRADE = {
  companyName: 'Công ty TNHH Điện máy Minh An',
  taxId: '0318245967',
  address: '214 Lê Văn Sỹ, TP. Hồ Chí Minh',
  fiscalYearStart: '2026-01-01',
  industries: ['trade'],
  primaryIndustry: null,
  employeesBand: 'over10',
  revenueBand: null,
  capitalOver3: null,
  selfBooked: false,
  incomeTaxBasis: null,
  regime: 'tt133',
  valuationMethod: 'FIFO',
  valuationPeriodKind: null,
  vatMethod: 'deduction',
  enable: ['accounting', 'purchasing', 'stock', 'sales', 'purchaseOrdering'],
};
/** The database is shared by the tests of this file: back to an installation nobody has set up, with no type and no toggles. */
async function fresh(app: App) {
  await blank(app);
  const query = connectionOf(app).query;
  await query.deleteFrom('companyTypes').allowAllRows().execute();
  await query
    .updateTable('featureToggles')
    .set({ disabled: '[]', enabled: '[]' })
    .allowAllRows()
    .execute();
  await query
    .updateTable('systemSettings')
    .set({ setupState: 'open', setupSkippedSteps: '' })
    .where('id', '=', 'main')
    .execute();
  await query
    .updateTable('companies')
    .set({ valuationMethod: 'FIFO', vatMethod: 'deduction', address: null })
    .where('id', '=', 'main')
    .execute();
}
const stateOf = (progress: SetupProgress | undefined) =>
  Object.fromEntries((progress?.parts ?? []).map((p) => [p.key, p.state]));
const enabledKeys = async (app: App) =>
  (await app.container.resolve(featuresServiceToken).settings()).items
    .filter((item) => item.enabled)
    .map((item) => item.key);

test('the setup of Loại công ty for a trading company under Circular 133', async ({
  app,
  testApp,
  request,
}) => {
  await fresh(app);
  expect((await request('/erp/setup', send(TRADE))).status).toBe(401);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const done = await call(admin, '/erp/setup', send(TRADE));
  expect([done.status, done.data?.setup?.state]).toEqual([200, 'applied']);
  expect(done.data?.setup?.regime).toBe('tt133');
  expect(stateOf(done.data?.setup)).toEqual(
    Object.fromEntries(PARTS.map((key) => [key, 'done'])),
  );
  expect(done.data).toMatchObject({
    declared: true,
    company: { name: TRADE.companyName, taxId: '0318245967' },
    chart: { loaded: true, key: 'vn_tt133_2016' },
    fiscalYear: { start: '2026-01-01' },
  });
  // The company type is stored as the table of the law reads it, not as the screen wrote it.
  const [type] = await rows(app, 'companyTypes');
  expect(type).toMatchObject({
    scale: 'company',
    regime: 'tt133',
    source: 'chosen',
    employeesBand: 'over10',
  });
  expect(JSON.parse(String(type?.industries))).toEqual(['trade']);
  expect(JSON.parse(String(type?.applied))).toEqual(PARTS);
  expect(type?.appliedAt).toBeTruthy();
  // What the company holds.
  expect((await rows(app, 'companies'))[0]).toMatchObject({
    address: TRADE.address,
    valuationMethod: 'FIFO',
    vatMethod: 'deduction',
    valuationPeriodKind: 'month',
    inventoryAccountingMethod: 'perpetual',
  });
  // The parts that are on, and the small items the setup leaves off.
  const on = await enabledKeys(app);
  for (const key of [
    'accounting',
    'purchasing',
    'stock',
    'sales',
    'purchaseOrdering',
  ])
    expect(on).toContain(key);
  expect(on).not.toContain('fixedAssets');
  expect(on).not.toContain('foreignCurrency');
  // Sent again under another key: nothing changes, nothing is made twice.
  const accounts = await accountIds(app);
  const again = await call(admin, '/erp/setup', send(TRADE));
  expect(again.data?.setup?.state).toBe('applied');
  expect(await accountIds(app)).toEqual(accounts);
  expect(await rows(app, 'fiscalYears')).toHaveLength(1);
  expect(await rows(app, 'companyTypes')).toHaveLength(1);
  // The answers are checked: a table of the law that does not lead to a type, a VAT method the revenue does not allow, a
  // module that is not built, and a plan with nothing to carry on.
  await fresh(app);
  const refuse = async (body: unknown) => {
    const answer = await call(admin, '/erp/setup', send(body));
    return [
      answer.status,
      answer.error?.reason,
      answer.error?.metadata?.issues?.[0]?.code,
    ];
  };
  expect(await refuse({ ...TRADE, vatMethod: 'direct' })).toEqual([
    400,
    'SETUP_INVALID',
    'VAT_DIRECT_NOT_ALLOWED',
  ]);
  expect(
    await refuse({ ...TRADE, regime: 'tt99', fiscalYearStart: '2025-01-01' }),
  ).toEqual([400, 'SETUP_INVALID', 'TT99_START']);
  expect(await refuse({ ...TRADE, valuationMethod: 'LIFO' })).toEqual([
    400,
    'INVALID_INPUT',
    undefined,
  ]);
  expect(
    await refuse({
      ...TRADE,
      industries: ['construction'],
      primaryIndustry: null,
    }),
  ).toEqual([400, 'COMPANY_TYPE_INVALID', 'INDUSTRY_NOT_BUILT']);
  expect(await refuse({ resume: true })).toEqual([
    400,
    'SETUP_NOTHING_TO_RESUME',
    undefined,
  ]);
  expect(await rows(app, 'companyTypes')).toHaveLength(0);
  expect(await rows(app, 'accounts')).toHaveLength(0);
}, 180_000);

test('the setup of Loại công ty for a trading company under Circular 99', async ({
  app,
  testApp,
}) => {
  await fresh(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const body = {
    ...TRADE,
    companyName: 'Công ty cổ phần Thương mại An Phát',
    regime: 'tt99',
    valuationMethod: 'Weighted Average (Period)',
    valuationPeriodKind: 'quarter',
    // Foreign currency and the register of fixed assets are the person's to switch on.
    enable: [...TRADE.enable, 'foreignCurrency', 'fixedAssets'],
  };
  const done = await call(admin, '/erp/setup', send(body));
  expect(done.data?.setup?.state).toBe('applied');
  expect(done.data?.chart.key).toBe('vn_tt99_2025');
  expect((await rows(app, 'companyTypes'))[0]).toMatchObject({
    regime: 'tt99',
    scale: 'company',
  });
  expect((await rows(app, 'companies'))[0]).toMatchObject({
    valuationMethod: 'Weighted Average (Period)',
    valuationPeriodKind: 'quarter',
  });
  const on = await enabledKeys(app);
  expect(on).toEqual(
    expect.arrayContaining(['foreignCurrency', 'fixedAssets']),
  );
}, 180_000);

test('the setup of Loại công ty for a company that does not use Kế toán', async ({
  app,
  testApp,
}) => {
  await fresh(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const body = {
    ...TRADE,
    enable: ['purchasing', 'stock', 'sales', 'purchaseOrdering'],
  };
  const done = await call(admin, '/erp/setup', send(body));
  expect([done.status, done.data?.setup?.state]).toEqual([200, 'applied']);
  // The books are kept underneath, in the chart of the regime the person chose, and nobody is asked about them.
  expect(done.data).toMatchObject({
    declared: true,
    chart: { loaded: true, key: 'vn_tt133_2016' },
    guide: { state: 'open' },
  });
  expect(done.data?.fiscalYear).not.toBeNull();
  const on = await enabledKeys(app);
  expect(on).not.toContain('accounting');
  expect(on).toEqual(expect.arrayContaining(['purchasing', 'stock', 'sales']));
  // The method chosen for stock is the one stock is valued by, not the default of the hidden books.
  expect((await rows(app, 'companies'))[0]).toMatchObject({
    valuationMethod: 'FIFO',
  });
  // With Kế toán off the setup is read and sent again with the System settings permission.
  const read = await call(admin, '/erp/setup');
  expect([read.status, read.data?.setup?.state]).toEqual([200, 'applied']);
}, 180_000);

test('the setup of Loại công ty carries on after a part failed, and is applied once when two ask at once', async ({
  app,
  testApp,
}) => {
  await fresh(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  // The year cannot be made: the company and the chart stay, nothing after `declare` runs.
  const documents = app.container.resolve(documentServiceToken);
  const broken = vi
    .spyOn(documents, 'create')
    .mockRejectedValueOnce(new Error('the database went away'));
  const stopped = await call(admin, '/erp/setup', send(TRADE));
  broken.mockRestore();
  expect(stopped.status).toBe(200);
  expect(stopped.data?.setup?.state).toBe('pending');
  expect(stateOf(stopped.data?.setup)).toEqual({
    declare: 'failed',
    features: 'waiting',
    masters: 'waiting',
    choices: 'waiting',
    location: 'waiting',
  });
  expect(stopped.data?.setup?.parts[0]?.error?.message).toContain(
    'the database went away',
  );
  expect(await enabledKeys(app)).toContain('fixedAssets');
  const loaded = await accountIds(app);
  expect(loaded.length).toBeGreaterThan(0);
  // The status after a reload names the same part.
  const reread = await call(admin, '/erp/setup');
  expect(stateOf(reread.data?.setup).declare).toBe('failed');

  // "Nạp tiếp": the stored setup goes on and the answers sent now are not read.
  const resumed = await call(admin, '/erp/setup', send({ resume: true }));
  expect(resumed.data?.setup?.state).toBe('applied');
  expect(await accountIds(app)).toEqual(loaded);
  expect(await rows(app, 'fiscalYears')).toHaveLength(1);
  expect(await enabledKeys(app)).not.toContain('fixedAssets');
  const changed = await call(
    admin,
    '/erp/setup',
    send({ ...TRADE, companyName: 'Tên khác', regime: 'tt99' }),
  );
  expect(changed.data?.company.name).toBe(TRADE.companyName);
  expect((await rows(app, 'companyTypes'))[0]?.regime).toBe('tt133');

  // Two administrators press "Hoàn thành" together on an installation nobody set up.
  await fresh(app);
  const answers = await Promise.all([
    call(admin, '/erp/setup', send(TRADE)),
    call(admin, '/erp/setup', send(TRADE)),
  ]);
  expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
  expect(
    answers.some((answer) => answer.data?.setup?.state === 'applied'),
  ).toBe(true);
  const final = await call(admin, '/erp/setup', send({ resume: true }));
  expect(final.data?.setup?.state).toBe('applied');
  expect(await rows(app, 'companyTypes')).toHaveLength(1);
  expect(await rows(app, 'fiscalYears')).toHaveLength(1);
  const accountsAfter = await accountIds(app);
  expect(new Set(accountsAfter).size).toBe(accountsAfter.length);
  expect(
    JSON.parse(String((await rows(app, 'companyTypes'))[0]?.applied)),
  ).toEqual(PARTS);
}, 240_000);

test('a lease that is held answers the progress and a lease that ran out is taken over', async ({
  app,
  testApp,
}) => {
  await fresh(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const stopped = vi
    .spyOn(app.container.resolve(documentServiceToken), 'create')
    .mockRejectedValue(new Error('offline'));
  await call(admin, '/erp/setup', send(TRADE));
  stopped.mockRestore();
  const query = connectionOf(app).query;
  // Another request holds the lease: this one applies nothing and says so.
  await query
    .updateTable('companyTypes')
    .set({ claimedUntil: new Date(Date.now() + 60_000) })
    .where('id', '=', 'main')
    .execute();
  const busy = await call(admin, '/erp/setup', send({ resume: true }));
  expect([busy.data?.setup?.busy, busy.data?.setup?.state]).toEqual([
    true,
    'pending',
  ]);
  expect(await rows(app, 'fiscalYears')).toHaveLength(0);
  // It ran out (the request died): the next one takes it over and finishes.
  await query
    .updateTable('companyTypes')
    .set({ claimedUntil: new Date(Date.now() - 1000) })
    .where('id', '=', 'main')
    .execute();
  const taken = await call(admin, '/erp/setup', send({ resume: true }));
  expect([taken.data?.setup?.busy, taken.data?.setup?.state]).toEqual([
    false,
    'applied',
  ]);
  expect(await rows(app, 'fiscalYears')).toHaveLength(1);
}, 180_000);
