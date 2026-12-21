// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';
import type { Knex } from 'knex';

import { COMPANY_ACCOUNT_FIELDS } from '../../server/accounting/constants.js';
import { featuresServiceToken } from '../../server/features/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send as plainSend,
  step,
  type Row,
} from './accounting-fx-world.js';
import { today } from './purchasing-cases.js';

/**
 * The first setup of a project whose ceiling leaves out Kế toán, foreign currency and the tax industry groups (the ceiling of erp-qt-mold,
 * docs/design/tat-phan-he.md, .agents/rules/features.md, "Cài đặt đầu tiên khi Kế toán bị trần đóng"): the setup runs to its end whatever
 * the screen sent, the hidden books go on posting, a small business is not put on direct VAT, and a setup that stopped can be edited.
 */
const CEILING = [
  'accounting',
  'salesPos',
  'salesTaxLocations',
  'foreignCurrency',
  'quotations',
  'landedCosts',
  'buyingLists',
  'serialNumbers',
  'traceability',
  'qualityInspection',
  'periodValuation',
  'assetMaintenance',
  'assetStock',
];
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: { disabled: CEILING, accountingRegime: 'TT99' },
  },
});

const mark = randomUUID().slice(0, 6);
const send = (body: unknown) => ({
  ...plainSend(body),
  headers: {
    ...plainSend(body).headers,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
});

/** What the old screen sent when the person kept "Kế toán làm việc trong app": Kế toán and foreign currency among the parts. */
const COMPANY = {
  companyName: 'Xưởng khuôn Minh Phát',
  taxId: '0318245967',
  address: '12 Nguyễn Văn Linh, TP. Hồ Chí Minh',
  fiscalYearStart: '2025-03-01',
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
  enable: ['accounting', 'purchasing', 'stock', 'sales', 'foreignCurrency'],
};

type App = Application;
async function blank(app: App) {
  const query = connectionOf(app).query;
  // The entries of an earlier test go too: a chart is only loaded into a company with no entry.
  for (const table of ['glEntries', 'stockLedgerEntries', 'fiscalYears', 'costCenters', 'accounts'])
    await query.deleteFrom(table).allowAllRows().execute();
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
    .set({
      companyName: 'Công ty',
      taxId: null,
      chartOfAccounts: null,
      costCenter: null,
      roundOffCostCenter: null,
      depreciationCostCenter: null,
      valuationMethod: 'FIFO',
      vatMethod: 'deduction',
      address: null,
      ...Object.fromEntries(COMPANY_ACCOUNT_FIELDS.map((field) => [field, null])),
    })
    .where('id', '=', 'main')
    .execute();
}
const on = async (app: App) =>
  (await app.container.resolve(featuresServiceToken).settings()).items
    .filter((item) => item.enabled)
    .map((item) => item.key);
interface SetupBody {
  setup?: {
    state: string;
    parts: { key: string; state: string; error?: { code: string; message: string } }[];
  };
  declared?: boolean;
  chart?: { loaded: boolean; key: string | null };
}
/** The body of an answer of `/erp/setup`, as the screen reads it. */
const bodyOf = (reply: { body: { data?: unknown } }): SetupBody =>
  (reply.body.data ?? {}) as SetupBody;
/** The state and, for a part that stopped, its reason: a failed assertion then names the part. */
const stateOf = (reply: { body: { data?: unknown } }): string =>
  `${bodyOf(reply).setup?.state} ${JSON.stringify(bodyOf(reply).setup?.parts.filter((part) => part.state === 'failed'))}`;
const typeRow = async (app: App) =>
  (await connectionOf(app).query.selectFrom('companyTypes').selectAll().execute<Row>())[0];

/** A stock receipt through the real routes, then the entries the hidden books made for it. */
async function postsAReceipt(app: App, testApp: Parameters<typeof signIn>[0]) {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const uom = await create(admin, 'uom', { name: `Cái ${mark}-${randomUUID().slice(0, 4)}` });
  const store = await create(admin, 'warehouse', { name: `Kho ${mark}-${randomUUID().slice(0, 4)}` });
  // Nhóm hàng is not in the ceiling of this project, so an item names its group.
  const group = await create(admin, 'itemGroup', { name: `Nhóm ${mark}-${randomUUID().slice(0, 4)}` });
  const item = await create(admin, 'item', { name: `Khuôn ${mark}-${randomUUID().slice(0, 4)}`, uom, itemGroup: group });
  const made = await call(
    admin,
    '/documents/stockEntry/records',
    send({
      values: { postingDate: today, stockEntryType: 'stock-entry-type-receipt' },
      lines: { items: [{ values: { itemCode: item, qty: 10, tWarehouse: store, basicRate: 200 } }] },
    }),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  const id = made.body.data!.id;
  const done = await step(admin, 'stockEntry', id, 'submit');
  expect([done.status, done.body.error]).toEqual([200, undefined]);
  const knex = await connectionOf(app).client<Knex>();
  const rows = await knex('gl_entries')
    .where('voucher_no', id)
    .where('is_cancelled', false)
    .select('debit', 'credit');
  const debit = rows.reduce((sum, row) => sum + Number(row.debit ?? 0), 0);
  const credit = rows.reduce((sum, row) => sum + Number(row.credit ?? 0), 0);
  return { entries: rows.length, debit, credit };
}

test('"Kế toán làm việc trong app" runs to the end with Kế toán in the ceiling, and the hidden books post a stock receipt', async ({
  app,
  testApp,
}) => {
  await blank(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const done = await call(admin, '/erp/setup', send(COMPANY));
  expect([done.status, done.body.error, stateOf(done).startsWith('applied')]).toEqual([200, undefined, true]);
  // The regime is the configuration's (TT99), not the screen's answer; the fiscal year is today's, not the day the screen sent.
  expect(bodyOf(done)).toMatchObject({ declared: true, chart: { loaded: true, key: 'vn_tt99_2025' } });
  expect((await typeRow(app))?.regime).toBe('tt99');
  const years = await connectionOf(app).query.selectFrom('fiscalYears').selectAll().execute<Row>();
  expect(years).toHaveLength(1);
  expect(String(years[0]?.yearStartDate).slice(0, 4)).toBe(today.slice(0, 4));
  // What the ceiling leaves out is never stored in the plan, and never on.
  const plan = JSON.parse(String((await typeRow(app))?.plan)) as { enable: string[] };
  expect(plan.enable).toEqual(['purchasing', 'stock', 'sales']);
  const open = await on(app);
  expect(open).toEqual(expect.arrayContaining(['purchasing', 'stock', 'sales']));
  for (const key of ['accounting', 'foreignCurrency']) expect(open).not.toContain(key);
  // The books underneath post.
  const posted = await postsAReceipt(app, testApp);
  expect(posted.entries).toBeGreaterThan(0);
  expect(posted.debit).toBe(2000);
  expect(posted.credit).toBe(2000);
}, 300_000);

test('"Nơi khác" (the screen sends no Kế toán) makes the same books, and they post too', async ({
  app,
  testApp,
}) => {
  await blank(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const elsewhere = { ...COMPANY, regime: null, enable: ['purchasing', 'stock', 'sales'] };
  const done = await call(admin, '/erp/setup', send(elsewhere));
  expect([done.status, done.body.error, stateOf(done).startsWith('applied')]).toEqual([200, undefined, true]);
  expect(bodyOf(done).chart?.key).toBe('vn_tt99_2025');
  const posted = await postsAReceipt(app, testApp);
  expect(posted.entries).toBeGreaterThan(0);
  expect(posted.debit).toBe(posted.credit);
}, 300_000);

test('a business under 1 billion is not put on direct VAT while the tax industry groups are left out', async ({
  app,
  testApp,
}) => {
  await blank(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const small = {
    ...COMPANY,
    employeesBand: 'upTo10',
    revenueBand: 'under1',
    regime: null,
    // A small business keeps one method (Moving Average while "Chốt giá theo kỳ" is left out).
    valuationMethod: 'Moving Average',
    vatMethod: 'direct',
    enable: ['purchasing', 'stock', 'sales'],
  };
  const done = await call(admin, '/erp/setup', send(small));
  expect([done.status, done.body.error, stateOf(done).startsWith('applied')]).toEqual([200, undefined, true]);
  const company = await connectionOf(app)
    .query.selectFrom('companies')
    .select(['vatMethod'])
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Row>();
  expect(company.vatMethod).toBe('deduction');
}, 300_000);

test('a stored plan that asks for direct VAT is carried on as deduction, and one that stopped can be edited', async ({
  app,
  testApp,
}) => {
  await blank(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const first = await call(admin, '/erp/setup', send({ ...COMPANY, enable: ['purchasing', 'stock', 'sales'] }));
  expect(stateOf(first)).toMatch(/^applied/u);

  // A setup stopped half way by an older release: Kế toán and direct VAT in the plan, the choices not applied, a failure written.
  const stored = {
    companyName: COMPANY.companyName,
    taxId: COMPANY.taxId,
    address: COMPANY.address,
    fiscalYearStart: '2026-01-01',
    valuationMethod: 'FIFO',
    valuationPeriodKind: null,
    vatMethod: 'direct',
    enable: ['accounting', 'purchasing', 'stock', 'sales'],
  };
  await connectionOf(app)
    .query.updateTable('companyTypes')
    .set({
      plan: JSON.stringify(stored),
      applied: JSON.stringify(['declare', 'masters']),
      appliedAt: null,
      failure: JSON.stringify({
        part: 'choices',
        code: 'ACCOUNTING_COMPANY_VAT_DIRECT_NEEDS_TAX_GROUPS',
        message: 'The direct method of VAT needs the tax industry groups: switch them on first.',
      }),
    })
    .where('id', '=', 'main')
    .execute();
  const stopped = await call(admin, '/erp/setup');
  expect(bodyOf(stopped).setup).toMatchObject({ state: 'pending' });
  expect(bodyOf(stopped).setup?.parts.find((part) => part.state === 'failed')?.key).toBe('choices');

  // "Nạp tiếp" now carries it on: the plan is read as this installation can take it.
  const resumed = await call(admin, '/erp/setup', send({ resume: true }));
  expect([resumed.status, stateOf(resumed).split(' ')[0]]).toEqual([200, 'applied']);
  const company = () =>
    connectionOf(app)
      .query.selectFrom('companies')
      .select(['vatMethod', 'valuationMethod'])
      .where('id', '=', 'main')
      .executeTakeFirstOrThrow<Row>();
  expect((await company()).vatMethod).toBe('deduction');
  expect(await on(app)).not.toContain('accounting');

  // The way out of a stop on an answer: the answers sent again replace the choices of the parts not done, and those parts run again.
  await connectionOf(app)
    .query.updateTable('companyTypes')
    .set({ applied: JSON.stringify(['declare', 'masters']), appliedAt: null })
    .where('id', '=', 'main')
    .execute();
  const edited = await call(
    admin,
    '/erp/setup',
    send({
      ...COMPANY,
      companyName: 'Tên khác không được đọc',
      valuationMethod: 'Moving Average',
      enable: ['purchasing', 'stock'],
    }),
  );
  expect([edited.status, edited.body.error, stateOf(edited).split(' ')[0]]).toEqual([200, undefined, 'applied']);
  expect((await company()).valuationMethod).toBe('Moving Average');
  const open = await on(app);
  expect(open).toEqual(expect.arrayContaining(['purchasing', 'stock']));
  expect(open).not.toContain('sales');
  // What the first request wrote about the company is not rewritten by the later answers.
  const name = await connectionOf(app)
    .query.selectFrom('companies')
    .select(['companyName'])
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Row>();
  expect(name.companyName).toBe(COMPANY.companyName);
}, 300_000);
