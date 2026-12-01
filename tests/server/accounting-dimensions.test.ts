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

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B11 (accounting-plan.md, docs/design/accounting-fields/gd2-so-ky-chieu.md 2 and 3): the dimensions and their columns, the filters on
 * their values, the offsetting entries, the cost centre allocation, the projects and the report filters. The tests run in order
 * on one database; each leaves its dimension, filter or allocation off before the next.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
/** The column of the dimension the first test makes: its name `[e2e] Department` scrubbed. */
const DEPT = 'e2edepartment';
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;
interface Reply {
  status: number;
  body: {
    data?: any;
    error?: {
      reason: string;
      message?: string;
      metadata?: { location?: { field?: string; line?: string; row?: number } };
    };
  };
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
const knexOf = (app: Application) => connectionOf(app).client<Knex>();
const reasonOf = (reply: Reply) => reply.body.error?.reason;
/** The cell a refusal names (U11-P1): a journal entry's refusal lands on its line and cell, `row` counting from 1. */
const cellOf = (reply: Reply) => reply.body.error?.metadata?.location;

interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  year: string;
  costCenter: string;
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
    const year = await call(
      admin,
      '/documents/fiscalYear/records',
      send({
        values: {
          name: '2026',
          yearStartDate: '2026-01-01',
          yearEndDate: '2026-12-31',
        },
      }),
    );
    expect(year.status).toBe(201);
    const rows = await connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    const company = await connectionOf(app)
      .query.selectFrom('companies')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirstOrThrow<Record<string, unknown>>();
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
      year: year.body.data.id,
      costCenter: String(company.costCenter),
    };
  })();
  return built;
}

interface Cells {
  [dimension: string]: string | undefined;
  project?: string;
  costCenter?: string;
}
type DLine = [string, number, number, Cells?];
const journal = (w: World, date: string, lines: DLine[]) =>
  call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: date },
      lines: {
        accounts: lines.map(([account, debit, credit, cells]) => ({
          values: {
            account: w.acc[account],
            costCenter: w.costCenter,
            debitInAccountCurrency: debit,
            creditInAccountCurrency: credit,
            ...cells,
          },
        })),
      },
    }),
  );
const transition = (
  w: World,
  type: string,
  id: string,
  name: string,
  body: unknown = {},
) =>
  call(
    w.admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
async function approvedJournal(
  w: World,
  date: string,
  lines: DLine[],
): Promise<string> {
  const made = await journal(w, date, lines);
  expect(made.status).toBe(201);
  const done = await transition(w, 'journalEntry', made.body.data.id, 'submit');
  expect(done.status).toBe(200);
  return made.body.data.id;
}
const submitJournal = async (w: World, id: string) =>
  transition(w, 'journalEntry', id, 'submit');
const ledgerOf = async (app: Application, voucher: string) =>
  (await (
    await knexOf(app)
  )('gl_entries')
    .where({ voucher_no: voucher, is_cancelled: false })
    .orderBy('sort')) as Record<string, any>[];
const create = (w: World, type: string, body: unknown) =>
  call(w.admin, `/documents/${type}/records`, send(body));

const anonymous = (testApp: Parameters<typeof signIn>[0], url: string) =>
  testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api${url}`),
  );
const unit = async (w: World, name: string) => {
  const made = await create(w, 'uom', { values: { name } });
  expect(made.status).toBe(201);
  return made.body.data.id as string;
};

test('a dimension names its own column and refuses a catalog of the books, a second dimension of one catalog and a fieldname', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const bad = (documentType: string, extra: Record<string, unknown> = {}) =>
    create(w, 'accountingDimension', {
      values: { name: `[e2e] ${documentType}`, documentType, ...extra },
    });
  expect(reasonOf(await bad('account'))).toBe(
    'ACCOUNTING_DIMENSION_DOCUMENT_TYPE',
  );
  expect(reasonOf(await bad('costCenter'))).toBe(
    'ACCOUNTING_DIMENSION_DOCUMENT_TYPE',
  );
  expect(reasonOf(await bad('notACatalog'))).toBe(
    'ACCOUNTING_DIMENSION_DOCUMENT_TYPE',
  );
  expect(reasonOf(await bad('uom', { fieldname: 'mine' }))).toBe(
    'ACCOUNTING_DIMENSION_FIELDNAME_LOCKED',
  );
  const two = await create(w, 'accountingDimension', {
    values: { name: '[e2e] two rows', documentType: 'uom' },
    lines: { defaults: [{ values: {} }, { values: {} }] },
  });
  expect(reasonOf(two)).toBe('ACCOUNTING_DIMENSION_DEFAULTS_ONE');
  const offset = await create(w, 'accountingDimension', {
    values: { name: '[e2e] no account', documentType: 'uom' },
    lines: {
      defaults: [
        { values: { automaticallyPostBalancingAccountingEntry: true } },
      ],
    },
  });
  expect(reasonOf(offset)).toBe(
    'ACCOUNTING_DIMENSION_OFFSETTING_ACCOUNT_REQUIRED',
  );
  const made = await create(w, 'accountingDimension', {
    values: { name: '[e2e] Department', documentType: 'uom' },
  });
  expect(made.status).toBe(201);
  expect(made.body.data.fieldname).toBe(DEPT);
  expect(reasonOf(await bad('uom'))).toBe(
    'ACCOUNTING_DIMENSION_DOCUMENT_TYPE_USED',
  );
  const listed = await call(w.stranger, '/accounting/dimensions');
  expect(listed.status).toBe(200);
  expect(listed.body.data.dimensions).toEqual([
    expect.objectContaining({
      fieldname: DEPT,
      label: '[e2e] Department',
      documentType: 'uom',
      active: true,
    }),
  ]);
  expect((await anonymous(testApp, '/accounting/dimensions')).status).toBe(401);
});

test('the dimension and the project of a journal line reach the ledger, and a cancel carries them to the reversal', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await unit(w, '[e2e] Dim A');
  const project = await create(w, 'project', {
    values: { name: '[e2e] Project A' },
  });
  expect(project.status).toBe(201);
  const dates = await create(w, 'project', {
    values: {
      name: '[e2e] Project dates',
      expectedStartDate: '2026-05-10',
      expectedEndDate: '2026-05-01',
    },
  });
  expect(reasonOf(dates)).toBe('ACCOUNTING_PROJECT_DATES');
  const id = await approvedJournal(w, '2026-05-10', [
    ['111', 1000, 0, { [DEPT]: a, project: project.body.data.id }],
    ['31', 0, 1000, { [DEPT]: a }],
  ]);
  const rows = await ledgerOf(app, id);
  expect(rows).toHaveLength(2);
  expect(rows.map((row) => row[DEPT])).toEqual([a, a]);
  expect(rows[0].project).toBe(project.body.data.id);
  expect(rows[1].project).toBeNull();
  // A dimension that is switched off is not copied.
  await connectionOf(app)
    .query.updateTable('accountingDimensions')
    .set({ active: false })
    .where('fieldname', '=', DEPT)
    .execute();
  const off = await approvedJournal(w, '2026-05-11', [
    ['111', 10, 0, { [DEPT]: a }],
    ['31', 0, 10, { [DEPT]: a }],
  ]);
  expect((await ledgerOf(app, off)).map((row) => row[DEPT])).toEqual([
    null,
    null,
  ]);
  await connectionOf(app)
    .query.updateTable('accountingDimensions')
    .set({ active: true })
    .where('fieldname', '=', DEPT)
    .execute();
  const cancelled = await approvedJournal(w, '2026-05-15', [
    ['111', 20, 0, { [DEPT]: a }],
    ['31', 0, 20, { [DEPT]: a }],
  ]);
  expect(
    (await transition(w, 'journalEntry', cancelled, 'cancel', { reason: 'x' }))
      .status,
  ).toBe(200);
  const all = (await (
    await knexOf(app)
  )('gl_entries').where({
    voucher_no: cancelled,
  })) as Record<string, any>[];
  expect(all).toHaveLength(4);
  expect(all.every((row) => row[DEPT] === a)).toBe(true);
});

test('a filter makes a dimension mandatory for an account and allows only some of its values', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await unit(w, '[e2e] Filter A');
  const b = await unit(w, '[e2e] Filter B');
  expect(
    reasonOf(
      await create(w, 'accountingDimensionFilter', {
        values: { name: '[e2e] not a dimension', accountingDimension: 'item' },
      }),
    ),
  ).toBe('ACCOUNTING_DIMENSION_FILTER_DIMENSION');
  const filter = await create(w, 'accountingDimensionFilter', {
    values: {
      name: '[e2e] Income needs a department',
      accountingDimension: 'uom',
      allowOrRestrict: 'allow',
    },
    lines: {
      accounts: [{ values: { account: w.acc['31'], isMandatory: true } }],
      dimensions: [{ values: { dimensionValue: a } }],
    },
  });
  expect(filter.status).toBe(201);
  expect(filter.body.data.fieldname).toBe(DEPT);
  // The same account in another filter of the same dimension.
  expect(
    reasonOf(
      await create(w, 'accountingDimensionFilter', {
        values: { name: '[e2e] second', accountingDimension: 'uom' },
        lines: { accounts: [{ values: { account: w.acc['31'] } }] },
      }),
    ),
  ).toBe('ACCOUNTING_DIMENSION_FILTER_ACCOUNT_USED');
  const draft = (cells?: Cells) =>
    journal(w, '2026-05-12', [
      ['111', 100, 0],
      ['31', 0, 100, cells],
    ]);
  const without = await draft();
  expect(without.status).toBe(201);
  const missing = await submitJournal(w, without.body.data.id);
  expect(reasonOf(missing)).toBe('ACCOUNTING_DIMENSION_MANDATORY_ACCOUNT');
  // The account '31' is the second line: the message goes to that line and the dimension's cell.
  expect(cellOf(missing)).toEqual({
    field: DEPT,
    line: 'accounts',
    row: 2,
  });
  const wrong = await draft({ [DEPT]: b });
  const refused = await submitJournal(w, wrong.body.data.id);
  expect(reasonOf(refused)).toBe('ACCOUNTING_DIMENSION_VALUE_NOT_ALLOWED');
  expect(cellOf(refused)).toEqual({
    field: DEPT,
    line: 'accounts',
    row: 2,
  });
  const right = await draft({ [DEPT]: a });
  expect((await submitJournal(w, right.body.data.id)).status).toBe(200);
  // Disabled, the filter holds nothing back.
  await connectionOf(app)
    .query.updateTable('accountingDimensionFilters')
    .set({ active: false })
    .allowAllRows()
    .execute();
  expect((await submitJournal(w, without.body.data.id)).status).toBe(200);
});

test('a mandatory dimension for profit and loss accounts is asked of every income and expense line', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await unit(w, '[e2e] Required A');
  const dimension = await connectionOf(app)
    .query.selectFrom('accountingDimensions')
    .select(['id'])
    .where('fieldname', '=', DEPT)
    .executeTakeFirstOrThrow<{ id: string }>();
  await connectionOf(app)
    .query.insertInto('accountingDimensionDefaults')
    .values({
      id: randomUUID(),
      documentId: dimension.id,
      sort: 0,
      mandatoryForPl: true,
      mandatoryForBs: false,
      automaticallyPostBalancingAccountingEntry: false,
    } as never)
    .execute();
  const made = await journal(w, '2026-05-13', [
    ['111', 50, 0, { [DEPT]: a }],
    ['31', 0, 50],
  ]);
  const required = await submitJournal(w, made.body.data.id);
  expect(reasonOf(required)).toBe('ACCOUNTING_DIMENSION_REQUIRED_PL');
  expect(cellOf(required)).toEqual({
    field: DEPT,
    line: 'accounts',
    row: 2,
  });
  const fixed = await journal(w, '2026-05-13', [
    ['111', 50, 0],
    ['31', 0, 50, { [DEPT]: a }],
  ]);
  expect((await submitJournal(w, fixed.body.data.id)).status).toBe(200);
  await connectionOf(app)
    .query.deleteFrom('accountingDimensionDefaults')
    .allowAllRows()
    .execute();
});

test('a voucher with two values of a dimension gets an offsetting line for every line, on the offsetting account', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await unit(w, '[e2e] Offset A');
  const b = await unit(w, '[e2e] Offset B');
  const dimension = await connectionOf(app)
    .query.selectFrom('accountingDimensions')
    .select(['id'])
    .where('fieldname', '=', DEPT)
    .executeTakeFirstOrThrow<{ id: string }>();
  await connectionOf(app)
    .query.insertInto('accountingDimensionDefaults')
    .values({
      id: randomUUID(),
      documentId: dimension.id,
      sort: 0,
      mandatoryForPl: false,
      mandatoryForBs: false,
      automaticallyPostBalancingAccountingEntry: true,
      offsettingAccount: w.acc['121'],
    } as never)
    .execute();
  // One value on the whole voucher: nothing to offset.
  const same = await approvedJournal(w, '2026-05-14', [
    ['111', 100, 0, { [DEPT]: a }],
    ['31', 0, 100, { [DEPT]: a }],
  ]);
  expect(await ledgerOf(app, same)).toHaveLength(2);
  const id = await approvedJournal(w, '2026-05-14', [
    ['111', 100, 0, { [DEPT]: a }],
    ['31', 0, 100, { [DEPT]: b }],
  ]);
  const rows = await ledgerOf(app, id);
  expect(rows).toHaveLength(4);
  const offsets = rows.filter((row) => row.account === w.acc['121']);
  expect(offsets).toHaveLength(2);
  // Each offsetting line has the sides of the line it offsets swapped, and that line's dimension value.
  const byValue = Object.fromEntries(
    offsets.map((row) => [row[DEPT], row]),
  );
  expect(Number(byValue[a].credit)).toBe(100);
  expect(Number(byValue[a].debit)).toBe(0);
  expect(Number(byValue[b].debit)).toBe(100);
  const sum = (key: string) =>
    rows.reduce((total, row) => total + Number(row[key]), 0);
  expect(sum('debit')).toBe(sum('credit'));
  // Each value of the dimension balances by itself.
  for (const value of [a, b]) {
    const own = rows.filter((row) => row[DEPT] === value);
    expect(
      own.reduce((t, r) => t + Number(r.debit) - Number(r.credit), 0),
    ).toBe(0);
  }
  await connectionOf(app)
    .query.deleteFrom('accountingDimensionDefaults')
    .allowAllRows()
    .execute();
});

test('a cost centre allocation splits the lines of its main cost centre from its date, and a cancelled one splits nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const root = await connectionOf(app)
    .query.selectFrom('costCenters')
    .select(['id'])
    .where('isGroup', '=', true)
    .executeTakeFirstOrThrow<{ id: string }>();
  const centre = async (name: string) => {
    const made = await create(w, 'costCenter', {
      values: { name, parentCostCenter: root.id, isGroup: false },
    });
    expect(made.status).toBe(201);
    return made.body.data.id as string;
  };
  const one = await centre('[e2e] Part 1');
  const two = await centre('[e2e] Part 2');
  const three = await centre('[e2e] Part 3');
  const allocation = (extra: Record<string, unknown> = {}, rows?: unknown[]) =>
    create(w, 'costCenterAllocation', {
      values: {
        mainCostCenter: w.costCenter,
        validFrom: '2026-07-01',
        ...extra,
      },
      lines: {
        allocationPercentages: rows ?? [
          { values: { costCenter: one, percentage: 33.33 } },
          { values: { costCenter: two, percentage: 33.33 } },
          { values: { costCenter: three, percentage: 33.34 } },
        ],
      },
    });
  expect(
    reasonOf(
      await allocation({}, [
        { values: { costCenter: one, percentage: 50 } },
        { values: { costCenter: two, percentage: 40 } },
      ]),
    ),
  ).toBe('ACCOUNTING_CCA_PERCENTAGE_TOTAL');
  expect(
    reasonOf(
      await allocation({}, [
        { values: { costCenter: w.costCenter, percentage: 100 } },
      ]),
    ),
  ).toBe('ACCOUNTING_CCA_MAIN_IN_CHILDREN');
  expect(
    reasonOf(
      await allocation({}, [{ values: { costCenter: one, percentage: 0 } }]),
    ),
  ).toBe('ACCOUNTING_CCA_PERCENTAGE');
  expect(
    reasonOf(
      await allocation({ mainCostCenter: root.id }, [
        { values: { costCenter: one, percentage: 100 } },
      ]),
    ),
  ).toBe('ACCOUNTING_CCA_COST_CENTER_GROUP');
  const lines: DLine[] = [
    ['111', 1000, 0],
    ['31', 0, 1000],
  ];
  // The main centre already has entries, dated up to May and one in June: the allocation must start after them.
  const june = await approvedJournal(w, '2026-06-20', lines);
  expect(reasonOf(await allocation({ validFrom: '2026-06-20' }))).toBe(
    'ACCOUNTING_CCA_VALID_FROM',
  );
  const made = await allocation();
  expect(made.status).toBe(201);
  // Two drafts of the same day pass the save; the second cannot be approved once the first is.
  const twin = await allocation();
  expect(twin.status).toBe(201);
  // A draft splits nothing.
  const beforeApproval = await approvedJournal(w, '2026-06-25', lines);
  expect(await ledgerOf(app, beforeApproval)).toHaveLength(2);
  expect(
    (await transition(w, 'costCenterAllocation', made.body.data.id, 'submit'))
      .status,
  ).toBe(200);
  expect(reasonOf(await allocation())).toBe('ACCOUNTING_CCA_DUPLICATE');
  expect(
    reasonOf(
      await transition(w, 'costCenterAllocation', twin.body.data.id, 'submit'),
    ),
  ).toBe('ACCOUNTING_CCA_DUPLICATE');
  const split = await approvedJournal(w, '2026-07-11', lines);
  const rows = await ledgerOf(app, split);
  // Both lines are on the main centre: each becomes three.
  expect(rows).toHaveLength(6);
  const income = rows.filter((row) => row.account === w.acc['31']);
  const shares = Object.fromEntries(
    income.map((row) => [row.cost_center, Number(row.credit)]),
  );
  expect(Object.keys(shares).sort()).toEqual([one, two, three].sort());
  // The running percentage keeps the shares adding up to the line exactly.
  expect(income.reduce((sum, row) => sum + Number(row.credit), 0)).toBeCloseTo(
    1000,
    6,
  );
  expect(
    rows.reduce((sum, row) => sum + Number(row.debit) - Number(row.credit), 0),
  ).toBeCloseTo(0, 6);
  // Before its date: not split.
  expect(await ledgerOf(app, june)).toHaveLength(2);
  expect(
    (
      await transition(w, 'costCenterAllocation', made.body.data.id, 'cancel', {
        reason: 'x',
      })
    ).status,
  ).toBe(200);
  // Cancelled, it splits nothing more; what it split stays split.
  const after = await approvedJournal(w, '2026-07-12', lines);
  expect(await ledgerOf(app, after)).toHaveLength(2);
  expect(await ledgerOf(app, split)).toHaveLength(6);
});

test('the reports filter on a project and on a dimension, and keep to the permission of the reports', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const projects = (await connectionOf(app)
    .query.selectFrom('projects')
    .select(['id'])
    .where('name', '=', '[e2e] Project A')
    .execute<{ id: string }>()) as { id: string }[];
  const project = projects[0]!.id;
  const dimension = (
    await connectionOf(app)
      .query.selectFrom('uoms')
      .select(['id'])
      .where('name', '=', '[e2e] Dim A')
      .executeTakeFirstOrThrow<{ id: string }>()
  ).id;
  const query = (extra: string) =>
    call(
      w.admin,
      `/accounting/reports/generalLedger?from=2026-05-01&to=2026-05-31&groupBy=none&${extra}`,
    );
  const all = await query('');
  expect(all.status).toBe(200);
  const byProject = await query(`projects=${project}`);
  expect(byProject.status).toBe(200);
  expect(byProject.body.data.rows).toHaveLength(1);
  expect(byProject.body.data.rows[0].project).toBe(project);
  const byDimension = await query(`${DEPT}=${dimension}`);
  expect(byDimension.body.data.rows.length).toBeGreaterThanOrEqual(2);
  expect(
    byDimension.body.data.rows.every(
      (row: any) => row.dimensions[DEPT] === dimension,
    ),
  ).toBe(true);
  const none = await query(`${DEPT}=nothing`);
  expect(none.body.data.rows).toHaveLength(0);
  const party = await call(
    w.admin,
    `/accounting/reports/partyLedger?partyType=customer&from=2026-05-01&to=2026-05-31&projects=${project}`,
  );
  expect(party.status).toBe(200);
  const trial = await call(
    w.admin,
    `/accounting/reports/trialBalance?from=2026-05-01&to=2026-05-31&projects=${project}&${DEPT}=${dimension}`,
  );
  expect(trial.status).toBe(200);
  const aging = await call(
    w.admin,
    `/accounting/reports/aging?accountType=receivable&reportDate=2026-05-31&projects=${project}`,
  );
  expect(aging.status).toBe(200);
  const tax = await call(
    w.admin,
    `/accounting/reports/taxStatement?kind=sales&from=2026-05-01&to=2026-05-31&${DEPT}=x`,
  );
  expect(tax.status).toBe(200);
  // The permission is the reports', not the dimension's.
  expect((await query(`projects=${project}`)).status).toBe(200);
  const denied = await call(
    w.stranger,
    `/accounting/reports/generalLedger?from=2026-05-01&to=2026-05-31&projects=${project}`,
  );
  expect(denied.status).toBe(403);
  expect(
    (
      await anonymous(
        testApp,
        `/accounting/reports/generalLedger?from=2026-05-01&to=2026-05-31&projects=${project}`,
      )
    ).status,
  ).toBe(401);
});

test('a dimension cell of a line must be a record of the dimension catalog, as the head of the voucher must', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const refused = await journal(w, '2026-05-20', [
    ['111', 10, 0, { [DEPT]: 'not-a-unit' }],
    ['31', 0, 10],
  ]);
  expect(reasonOf(refused)).toBe('ACCOUNTING_DIMENSION_VALUE_UNKNOWN');
  expect(refused.body.error?.message).toContain('not-a-unit');
  // An edit of a draft is checked the same way.
  const ok = await journal(w, '2026-05-20', [
    ['111', 10, 0],
    ['31', 0, 10],
  ]);
  expect(ok.status).toBe(201);
  const patched = await call(
    w.admin,
    `/documents/journalEntry/records/${ok.body.data.id}`,
    send(
      {
        lines: {
          accounts: [
            {
              values: {
                account: w.acc['111'],
                costCenter: w.costCenter,
                debitInAccountCurrency: 10,
                creditInAccountCurrency: 0,
                [DEPT]: 'not-a-unit',
              },
            },
          ],
        },
      },
      'PATCH',
    ),
  );
  expect(reasonOf(patched)).toBe('ACCOUNTING_DIMENSION_VALUE_UNKNOWN');
});

test('a copy of a voucher carries the dimension and the project of its head and lines (neither is `no_copy` in ERPNext), and a dimension of an approved voucher changes only for a type the repost settings allow', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await unit(w, '[e2e] Copy A');
  const b = await unit(w, '[e2e] Copy B');
  const project = await create(w, 'project', {
    values: { name: '[e2e] Copy project' },
  });
  const made = await journal(w, '2026-05-21', [
    ['111', 30, 0, { [DEPT]: a, project: project.body.data.id }],
    ['31', 0, 30, { [DEPT]: a }],
  ]);
  expect(made.status).toBe(201);
  const copy = await call(
    w.admin,
    `/documents/journalEntry/records/${made.body.data.id}/duplicate`,
    send({}),
  );
  expect(copy.status).toBe(201);
  const copied = (await (await knexOf(app))('journal_entry_accounts')
    .where('document_id', copy.body.data.id)
    .orderBy('sort')) as Record<string, any>[];
  expect(copied.map((row) => row[DEPT])).toEqual([a, a]);
  expect(copied[0].project).toBe(project.body.data.id);
  // After approval the cell may change (the journal entry is allowed by default); the ledger follows.
  const id = await approvedJournal(w, '2026-05-22', [
    ['111', 40, 0, { [DEPT]: a }],
    ['31', 0, 40, { [DEPT]: a }],
  ]);
  const lines = (await (await knexOf(app))('journal_entry_accounts')
    .where('document_id', id)
    .orderBy('sort')) as { id: string }[];
  const edit = (value: string) =>
    call(
      w.admin,
      `/documents/journalEntry/records/${id}`,
      send({ lines: { accounts: [{ values: { id: lines[0].id, [DEPT]: value } }] } }, 'PATCH'),
    );
  const changed = await edit(b);
  expect(changed.status).toBe(200);
  expect((await ledgerOf(app, id)).map((row) => row[DEPT])).toContain(b);
  expect(reasonOf(await edit('not-a-unit'))).toBe(
    'ACCOUNTING_DIMENSION_VALUE_UNKNOWN',
  );
  // A type taken off the list of allowed types keeps its dimensions.
  await (await knexOf(app))('account_settings')
    .where('id', 'main')
    .update({ repost_allowed_types: 'salesInvoice' });
  try {
    expect(reasonOf(await edit(a))).toBe('ACCOUNTING_REPOST_TYPE_NOT_ALLOWED');
  } finally {
    await (await knexOf(app))('account_settings')
      .where('id', 'main')
      .update({
        repost_allowed_types:
          'salesInvoice\npurchaseInvoice\njournalEntry\npaymentEntry',
      });
  }
});

test('the screens of the dimensions: the catalogs a dimension can be made of, and the warning of a later allocation, each for people who may view the type', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // The sources: a catalog that is not part of the books is offered, one that is, is not.
  expect((await anonymous(testApp, '/accounting/dimensions/sources')).status).toBe(401);
  const stranger = await call(w.stranger, '/accounting/dimensions/sources');
  expect(stranger.status).toBe(403);
  const sources = await call(w.admin, '/accounting/dimensions/sources');
  expect(sources.status).toBe(200);
  const offered = (sources.body.data as { type: string }[]).map((item) => item.type);
  expect(offered).toContain('uom');
  expect(offered).toContain('warehouse');
  for (const kept of ['account', 'costCenter', 'project', 'accountingDimension', 'costCenterAllocation'])
    expect(offered).not.toContain(kept);

  // The warning: an approved allocation of the same centre that starts on or after the day.
  const warnings = (query: string) =>
    call(w.admin, `/accounting/costCenterAllocations/warnings?${query}`);
  const root = await connectionOf(app)
    .query.selectFrom('costCenters')
    .select(['id'])
    .where('isGroup', '=', true)
    .executeTakeFirstOrThrow<{ id: string }>();
  const centre = async (name: string) => {
    const made = await create(w, 'costCenter', {
      values: { name, parentCostCenter: root.id, isGroup: false },
    });
    expect(made.status).toBe(201);
    return made.body.data.id as string;
  };
  const main = await centre('[e2e] Warn main');
  const part = await centre('[e2e] Warn part');
  const made = await create(w, 'costCenterAllocation', {
    values: { mainCostCenter: main, validFrom: '2026-09-01' },
    lines: { allocationPercentages: [{ values: { costCenter: part, percentage: 100 } }] },
  });
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  expect(
    (await transition(w, 'costCenterAllocation', id, 'submit')).status,
  ).toBe(200);
  const earlier = await warnings(`mainCostCenter=${main}&validFrom=2026-08-01`);
  expect(earlier.status).toBe(200);
  expect(earlier.body.data).toHaveLength(1);
  expect(earlier.body.data[0].reason).toBe('FUTURE_ALLOCATION');
  expect(earlier.body.data[0].metadata.validFrom).toBe('2026-09-01');
  // The allocation itself is left out when it is the one being edited, and a later day has nothing after it.
  expect(
    (await warnings(`mainCostCenter=${main}&validFrom=2026-09-01&exceptId=${id}`)).body.data,
  ).toEqual([]);
  expect((await warnings(`mainCostCenter=${main}&validFrom=2026-10-01`)).body.data).toEqual([]);
  expect((await warnings(`mainCostCenter=${main}&validFrom=not-a-day`)).status).toBe(400);
  expect(
    (
      await anonymous(
        testApp,
        `/accounting/costCenterAllocations/warnings?mainCostCenter=${main}&validFrom=2026-08-01`,
      )
    ).status,
  ).toBe(401);
  expect(
    (await call(w.stranger, `/accounting/costCenterAllocations/warnings?mainCostCenter=${main}&validFrom=2026-08-01`))
      .status,
  ).toBe(403);
  await transition(w, 'costCenterAllocation', id, 'cancel', { reason: 'x' });
});

test('the values of a dimension for a voucher form: the records of its catalog, for people who may view the voucher, and not once the dimension is off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const warehouse = await create(w, 'warehouse', { values: { name: '[e2e] Kho chiều' } });
  expect(warehouse.status).toBe(201);
  const made = await create(w, 'accountingDimension', {
    values: { name: '[e2e] Kho', documentType: 'warehouse' },
  });
  expect(made.status).toBe(201);
  const fieldname = String(made.body.data.fieldname);
  const url = (extra: string) =>
    `/accounting/dimensions/${fieldname}/options?forType=journalEntry${extra}`;
  expect((await anonymous(testApp, url(''))).status).toBe(401);
  expect((await call(w.stranger, url(''))).status).toBe(403);
  const found = await call(w.admin, url('&search=kho'));
  expect(found.status).toBe(200);
  expect((found.body.data as { name: string }[]).map((row) => row.name)).toContain('[e2e] Kho chiều');
  expect((await call(w.admin, url('&search=zzzznothing'))).body.data).toEqual([]);
  expect((await call(w.admin, `/accounting/dimensions/${fieldname}/options`)).status).toBe(400);
  // By catalog (the default of a dimension and the values of a filter, before any dimension exists): a source, the cost centres and the
  // projects; never a catalog of the books.
  const bySource = (type: string, extra = '') =>
    call(w.admin, `/accounting/dimensions/sources/${type}/options?forType=accountingDimension${extra}`);
  expect((await bySource('warehouse', '&search=kho')).body.data).toHaveLength(1);
  expect((await bySource('costCenter')).status).toBe(200);
  expect((await bySource('project')).status).toBe(200);
  expect((await bySource('account')).status).toBe(404);
  expect((await call(w.stranger, `/accounting/dimensions/sources/warehouse/options?forType=accountingDimension`)).status).toBe(403);
  expect((await anonymous(testApp, `/accounting/dimensions/sources/warehouse/options?forType=accountingDimension`)).status).toBe(401);
  // The Filter panel of the reports: the same values by cell name, for people who may view the reports.
  const forReport = (name: string, extra = '') =>
    call(w.admin, `/accounting/reports/dimensionOptions/${name}${extra}`);
  expect((await forReport(fieldname, '?search=kho')).body.data).toHaveLength(1);
  expect((await forReport('project')).status).toBe(200);
  expect((await forReport('nosuchdimension')).status).toBe(404);
  expect((await forReport('costCenter')).status).toBe(400);
  expect((await call(w.stranger, `/accounting/reports/dimensionOptions/project`)).status).toBe(403);
  expect((await anonymous(testApp, `/accounting/reports/dimensionOptions/project`)).status).toBe(401);
  // Off, the dimension has no cell on a form: its values are not offered, but the ones a form holds still read by id.
  expect(
    (
      await call(
        w.admin,
        `/documents/accountingDimension/records/${made.body.data.id}/active`,
        send({ active: false }, 'PUT'),
      )
    ).status,
  ).toBe(204);
  expect((await call(w.admin, url('&search=kho'))).status).toBe(404);
  const byId = await call(w.admin, url(`&ids=${warehouse.body.data.id}`));
  expect(byId.status).toBe(200);
  expect(byId.body.data).toHaveLength(1);
  // A report still reads the filter's own values by id, and offers none to search while the dimension is off.
  expect((await forReport(fieldname, '?search=kho')).status).toBe(404);
  expect(
    (await forReport(fieldname, `?ids=${warehouse.body.data.id}`)).body.data,
  ).toHaveLength(1);
});
