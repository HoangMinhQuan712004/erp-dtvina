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
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B18 (docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 1): the budget, its check on the posting path (Stop, Warn, the exception
 * role, a parent cost centre, cancel, two vouchers at once), the revision and the report "Ngân sách và thực tế". The tests run in order
 * on one database; each makes the cost centres and the budgets it needs and leaves them cancelled.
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
const EXCEPTION_ROLE = 'budgetExceptionB18';
type Session = Awaited<ReturnType<typeof signIn>>;
interface Reply {
  status: number;
  body: {
    data?: any;
    error?: {
      reason: string;
      message?: string;
      metadata?: Record<string, any>;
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
const reasonOf = (reply: Reply) => reply.body.error?.reason;

interface World {
  admin: Session;
  /** An administrator who also holds the company's exception role. */
  exempt: Session;
  stranger: Session;
  acc: Record<string, string>;
  years: { 2025: string; 2026: string };
  groupRoot: string;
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
    const years = {} as World['years'];
    for (const year of [2025, 2026] as const) {
      const made = await call(
        admin,
        '/documents/fiscalYear/records',
        send({
          values: {
            name: String(year),
            yearStartDate: `${year}-01-01`,
            yearEndDate: `${year}-12-31`,
          },
        }),
      );
      expect(made.status).toBe(201);
      years[year] = made.body.data.id;
    }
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
    const groupRoot = (
      await connection.query
        .selectFrom('costCenters')
        .select(['id'])
        .where('isGroup', '=', true)
        .executeTakeFirstOrThrow<{ id: string }>()
    ).id;
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: EXCEPTION_ROLE,
      grants: [
        {
          resource: { type: 'settings', id: 'accounting.settings' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    const person = async (name: string, roles: string[]) => {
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
      for (const role of roles)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    return {
      admin,
      exempt: await person('exempt', ['root', EXCEPTION_ROLE]),
      stranger: await person('stranger', []),
      acc,
      years,
      groupRoot,
    };
  })();
  return built;
}

const create = async (
  w: World,
  type: string,
  body: unknown,
): Promise<Reply> =>
  call(w.admin, `/documents/${type}/records`, send(body));
const step = (
  session: Session,
  type: string,
  id: string,
  name: string,
  body: unknown = name === 'cancel' ? { reason: 'test' } : {},
) =>
  call(
    session,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
const centre = async (w: World, name: string, parent?: string, group = false) => {
  const made = await create(w, 'costCenter', {
    values: {
      name: `[e2e] ${name} ${randomUUID().slice(0, 6)}`,
      parentCostCenter: parent ?? w.groupRoot,
      isGroup: group,
    },
  });
  expect(made.status).toBe(201);
  return made.body.data.id as string;
};

interface BudgetOptions {
  account: string;
  costCenter: string;
  amount?: number;
  annual?: string;
  monthly?: string;
  from?: string;
  to?: string;
  extra?: Record<string, unknown>;
}
const budgetBody = (w: World, options: BudgetOptions) => ({
  values: {
    budgetAgainst: 'costCenter',
    costCenter: options.costCenter,
    account: options.account,
    budgetAmount: options.amount ?? 120_000_000,
    fromFiscalYear: options.from ?? w.years[2026],
    toFiscalYear: options.to ?? w.years[2026],
    applicableOnBookingActualExpenses: true,
    actionIfAnnualBudgetExceeded: options.annual ?? 'stop',
    actionIfAccumulatedMonthlyBudgetExceeded: options.monthly ?? 'stop',
    ...options.extra,
  },
});
async function approvedBudget(w: World, options: BudgetOptions): Promise<string> {
  const made = await create(w, 'budget', budgetBody(w, options));
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await step(w.admin, 'budget', made.body.data.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return made.body.data.id;
}
const setActions = (w: World, id: string, annual: string, monthly: string) =>
  call(
    w.admin,
    `/documents/budget/records/${id}`,
    send(
      {
        values: {
          actionIfAnnualBudgetExceeded: annual,
          actionIfAccumulatedMonthlyBudgetExceeded: monthly,
        },
      },
      'PATCH',
    ),
  );

/** A journal entry: `spend` debits the expense account at the cost centre, the cash account is credited. */
const spend = (
  w: World,
  date: string,
  account: string,
  costCenter: string,
  amount: number,
) =>
  create(w, 'journalEntry', {
    // A line on a Depreciation account needs the voucher type Depreciation Entry (B20-2, the ERPNext rule).
    values: {
      postingDate: date,
      ...(account === '42' ? { voucherType: 'depreciationEntry' } : {}),
    },
    lines: {
      accounts: [
        {
          values: {
            account: w.acc[account],
            costCenter,
            debitInAccountCurrency: amount,
            creditInAccountCurrency: 0,
          },
        },
        {
          values: {
            account: w.acc['111'],
            costCenter,
            debitInAccountCurrency: 0,
            creditInAccountCurrency: amount,
          },
        },
      ],
    },
  });
async function approvedSpend(
  w: World,
  date: string,
  account: string,
  costCenter: string,
  amount: number,
  session: Session = w.admin,
): Promise<Reply> {
  const made = await spend(w, date, account, costCenter, amount);
  expect(made.status).toBe(201);
  const done = await step(session, 'journalEntry', made.body.data.id, 'submit');
  return { ...done, body: { ...done.body, data: { id: made.body.data.id } } };
}
const company = (w: World, body: Record<string, unknown>) =>
  call(w.admin, '/accounting/company', send(body, 'PUT'));
const warningsOf = (w: World, id: string) =>
  call(
    w.admin,
    `/accounting/postingWarnings?voucherType=journalEntry&voucherId=${id}`,
  );
const ledgerOf = async (app: Application, voucher: string) => {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('gl_entries')
    .where({ voucher_no: voucher, is_cancelled: false })
    .orderBy('sort')) as Record<string, any>[];
};
const statusOf = async (app: Application, table: string, id: string) =>
  (
    await connectionOf(app)
      .query.selectFrom(table)
      .select('status')
      .where('id', '=', id)
      .executeTakeFirstOrThrow<{ status: string }>()
  ).status;

test('a budget is checked as ERPNext checks it, cut into periods, and only its actions change after it is approved', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cc = await centre(w, 'Validation');
  const bad = (options: Partial<BudgetOptions>, extra?: Record<string, unknown>) =>
    create(
      w,
      'budget',
      budgetBody(w, { account: w.acc['41']!, costCenter: cc, ...options, extra }),
    );
  // `validate_budget_amount`, the fiscal years, the account.
  expect(reasonOf(await bad({ amount: 0 }))).toBe(
    'ACCOUNTING_BUDGET_AMOUNT_NOT_POSITIVE',
  );
  expect(reasonOf(await bad({ from: w.years[2026], to: w.years[2025] }))).toBe(
    'ACCOUNTING_BUDGET_YEARS_ORDER',
  );
  expect(reasonOf(await bad({ account: w.acc['4']! }))).toBe(
    'ACCOUNTING_BUDGET_ACCOUNT_GROUP',
  );
  expect(reasonOf(await bad({ account: w.acc['111']! }))).toBe(
    'ACCOUNTING_BUDGET_ACCOUNT_NOT_PROFIT_LOSS',
  );
  expect(
    reasonOf(await bad({}, { applicableOnMaterialRequest: true })),
  ).toBe('ACCOUNTING_BUDGET_APPLICABLE_MATERIAL_REQUEST');
  expect(
    reasonOf(
      await bad(
        {},
        { applicableOnPurchaseOrder: true, applicableOnBookingActualExpenses: false },
      ),
    ),
  ).toBe('ACCOUNTING_BUDGET_APPLICABLE_PURCHASE_ORDER');
  const noValue = await create(w, 'budget', {
    values: {
      budgetAgainst: 'costCenter',
      account: w.acc['41'],
      budgetAmount: 10,
      fromFiscalYear: w.years[2026],
      toFiscalYear: w.years[2026],
    },
  });
  expect(reasonOf(noValue)).toBe('ACCOUNTING_BUDGET_AGAINST_REQUIRED');

  // 120,000,000 over 2026, monthly: twelve periods of 10,000,000.
  const made = await bad({});
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  const connection = connectionOf(app);
  const periods = await connection.query
    .selectFrom('budgetDistributions')
    .select(['startDate', 'endDate', 'amount', 'percent'])
    .where('documentId', '=', id)
    .orderBy('startDate')
    .execute<Record<string, any>>();
  expect(periods).toHaveLength(12);
  expect(Number(periods[0]!.amount)).toBe(10_000_000);
  expect(Number(periods[11]!.amount)).toBe(10_000_000);
  expect(String(periods[0]!.startDate).slice(0, 10)).toBe('2026-01-01');
  expect(String(periods[11]!.endDate).slice(0, 10)).toBe('2026-12-31');
  const head = await connection.query
    .selectFrom('budgets')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow<Record<string, any>>();
  expect(Number(head.budgetDistributionTotal)).toBeCloseTo(120_000_000, 2);
  expect(String(head.budgetStartDate).slice(0, 10)).toBe('2026-01-01');
  expect(String(head.budgetEndDate).slice(0, 10)).toBe('2026-12-31');

  // `validate_duplicate`: the same value and account over the same years.
  expect(reasonOf(await bad({}))).toBe('ACCOUNTING_BUDGET_DUPLICATE');

  // Quarterly: four periods.
  const other = await centre(w, 'Quarterly');
  const quarterly = await bad({ costCenter: other }, { distributionFrequency: 'quarterly' });
  expect(quarterly.status).toBe(201);
  expect(
    (
      await connection.query
        .selectFrom('budgetDistributions')
        .select('id')
        .where('documentId', '=', quarterly.body.data.id)
        .execute()
    ).length,
  ).toBe(4);

  // Approved: the amount is fixed, the six actions are not.
  expect((await step(w.admin, 'budget', id, 'submit')).status).toBe(200);
  const amount = await call(
    w.admin,
    `/documents/budget/records/${id}`,
    send({ values: { budgetAmount: 1 } }, 'PATCH'),
  );
  expect(amount.status).toBeGreaterThanOrEqual(400);
  expect((await setActions(w, id, 'warn', 'ignore')).status).toBe(200);
  expect(await statusOf(app, 'budgets', id)).toBe('approved');
  expect(await statusOf(app, 'budgets', quarterly.body.data.id)).toBe('draft');
  await step(w.admin, 'budget', id, 'cancel');
});

test('the spec example: the accumulated month refuses at Stop, warns at Warn, and passes for the exception role', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cc = await centre(w, 'Hành chính');
  // 28,000,000 already spent before the budget was approved: inside the year (120M) and the accumulated budget of March (30M).
  expect((await approvedSpend(w, '2026-02-01', '41', cc, 28_000_000)).status).toBe(200);
  const budget = await approvedBudget(w, {
    account: w.acc['41']!,
    costCenter: cc,
  });
  try {
    // 15 March: 28M + 4M = 32M against 30M accumulated: Stop refuses; the annual limit is not crossed.
    const refused = await spend(w, '2026-03-15', '41', cc, 4_000_000);
    expect(refused.status).toBe(201);
    const stopped = await step(w.admin, 'journalEntry', refused.body.data.id, 'submit');
    expect(stopped.status).toBeGreaterThanOrEqual(400);
    expect(reasonOf(stopped)).toBe('ACCOUNTING_BUDGET_EXCEEDED');
    expect(stopped.body.error?.message).toContain('Accumulated Monthly Budget');
    expect(stopped.body.error?.message).toContain('2,000,000');
    expect(stopped.body.error?.metadata).toMatchObject({
      kind: 'monthly',
      budget,
      account: w.acc['41'],
      exceededBy: 2_000_000,
    });
    expect(await statusOf(app, 'journalEntries', refused.body.data.id)).toBe('draft');
    expect(await ledgerOf(app, refused.body.data.id)).toHaveLength(0);

    // 2,000,000 more in the same month is exactly the accumulated budget: it passes.
    const fits = await approvedSpend(w, '2026-03-15', '41', cc, 2_000_000);
    expect(fits.status).toBe(200);
    expect((await warningsOf(w, fits.body.data.id)).body.data).toEqual([]);

    // Warn: the same voucher posts and says so; the warning stays with the voucher until it is cancelled.
    expect((await setActions(w, budget, 'warn', 'warn')).status).toBe(200);
    const warned = await approvedSpend(w, '2026-03-16', '41', cc, 4_000_000);
    expect(warned.status).toBe(200);
    expect(await ledgerOf(app, warned.body.data.id)).toHaveLength(2);
    const warnings = await warningsOf(w, warned.body.data.id);
    expect(warnings.status).toBe(200);
    expect(warnings.body.data).toHaveLength(1);
    expect(warnings.body.data[0]).toMatchObject({
      kind: 'budget',
      data: { kind: 'monthly', exceededBy: 4_000_000, action: 'warn' },
    });
    expect(
      (await step(w.admin, 'journalEntry', warned.body.data.id, 'cancel')).status,
    ).toBe(200);
    expect((await warningsOf(w, warned.body.data.id)).body.data).toEqual([]);

    // Stop again, and the person who holds the exception role posts the same voucher with a warning.
    expect((await setActions(w, budget, 'stop', 'stop')).status).toBe(200);
    expect(
      (await company(w, { exceptionBudgetApproverRole: EXCEPTION_ROLE })).status,
    ).toBe(200);
    try {
      const made = await spend(w, '2026-03-17', '41', cc, 4_000_000);
      const passed = await step(w.exempt, 'journalEntry', made.body.data.id, 'submit');
      expect({ status: passed.status, error: passed.body.error }).toEqual({
        status: 200,
        error: undefined,
      });
      expect((await warningsOf(w, made.body.data.id)).body.data).toHaveLength(1);
      // The administrator without the role is still refused.
      const again = await spend(w, '2026-03-18', '41', cc, 4_000_000);
      expect(
        reasonOf(await step(w.admin, 'journalEntry', again.body.data.id, 'submit')),
      ).toBe('ACCOUNTING_BUDGET_EXCEEDED');
    } finally {
      await company(w, { exceptionBudgetApproverRole: null });
    }
    expect(
      reasonOf(await company(w, { exceptionBudgetApproverRole: 'ghost' })),
    ).toBe('ACCOUNTING_COMPANY_ROLE_NOT_FOUND');

    // Ignore does nothing.
    expect((await setActions(w, budget, 'ignore', 'ignore')).status).toBe(200);
    const ignored = await approvedSpend(w, '2026-03-19', '41', cc, 4_000_000);
    expect(ignored.status).toBe(200);
    expect((await warningsOf(w, ignored.body.data.id)).body.data).toEqual([]);
  } finally {
    await step(w.admin, 'budget', budget, 'cancel');
  }
});

test('the annual amount stops a voucher, a cancelled voucher gives its room back, and a document with no budget posts as before', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cc = await centre(w, 'Annual');
  const free = await centre(w, 'No budget');
  const budget = await approvedBudget(w, {
    account: w.acc['42']!,
    costCenter: cc,
    amount: 12_000_000,
    // Only the annual limit: the monthly one is off so December's amount is the test.
    monthly: 'ignore',
  });
  try {
    const first = await approvedSpend(w, '2026-06-01', '42', cc, 9_000_000);
    expect(first.status).toBe(200);
    const over = await spend(w, '2026-06-02', '42', cc, 4_000_000);
    const refused = await step(w.admin, 'journalEntry', over.body.data.id, 'submit');
    expect(reasonOf(refused)).toBe('ACCOUNTING_BUDGET_EXCEEDED');
    expect(refused.body.error?.message).toContain('Annual Budget');
    expect(refused.body.error?.metadata).toMatchObject({
      kind: 'annual',
      budgetAmount: 12_000_000,
      exceededBy: 1_000_000,
    });
    // Cancelling the first voucher returns its room.
    expect(
      (await step(w.admin, 'journalEntry', first.body.data.id, 'cancel')).status,
    ).toBe(200);
    expect(
      (await step(w.admin, 'journalEntry', over.body.data.id, 'submit')).status,
    ).toBe(200);
    // A cost centre with no budget, and an account with none, post as ever.
    expect((await approvedSpend(w, '2026-06-03', '42', free, 99_000_000)).status).toBe(
      200,
    );
    expect((await approvedSpend(w, '2026-06-03', '43', cc, 99_000_000)).status).toBe(
      200,
    );
    // The cancel of a voucher is never checked.
    const last = await approvedSpend(w, '2026-06-04', '42', cc, 1_000_000);
    expect(last.status).toBe(200);
    expect(
      (await step(w.admin, 'journalEntry', last.body.data.id, 'cancel')).status,
    ).toBe(200);
  } finally {
    await step(w.admin, 'budget', budget, 'cancel');
  }
});

test('a budget on a parent cost centre is checked for each centre under it alone (build_budget_keys), and a budget in another year does not apply', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const parent = await centre(w, 'Parent', undefined, true);
  const childOne = await centre(w, 'Child 1', parent);
  const childTwo = await centre(w, 'Child 2', parent);
  const budget = await approvedBudget(w, {
    account: w.acc['43']!,
    costCenter: parent,
    amount: 12_000_000,
    monthly: 'ignore',
  });
  try {
    expect((await approvedSpend(w, '2026-07-01', '43', childOne, 7_000_000)).status).toBe(
      200,
    );
    // Each child is read alone against the whole 12M (`build_budget_keys`, `get_actual_expense` at exactly that value): 6M at the
    // second child does not meet the 7M of the first.
    expect((await approvedSpend(w, '2026-07-02', '43', childTwo, 6_000_000)).status).toBe(
      200,
    );
    // One child alone over the amount: 6M + 7M against 12M.
    const over = await spend(w, '2026-07-03', '43', childTwo, 7_000_000);
    expect(
      reasonOf(await step(w.admin, 'journalEntry', over.body.data.id, 'submit')),
    ).toBe('ACCOUNTING_BUDGET_EXCEEDED');
    // 2025 is outside the budget: not checked.
    expect((await approvedSpend(w, '2025-07-02', '43', childTwo, 60_000_000)).status).toBe(
      200,
    );
    expect((await approvedSpend(w, '2026-07-04', '43', childTwo, 5_000_000)).status).toBe(
      200,
    );
  } finally {
    await step(w.admin, 'budget', budget, 'cancel');
  }
});

test('two vouchers approved at once cannot both go over the budget', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cc = await centre(w, 'Race');
  const budget = await approvedBudget(w, {
    account: w.acc['44']!,
    costCenter: cc,
    amount: 10_000_000,
    monthly: 'ignore',
  });
  try {
    const a = await spend(w, '2026-08-01', '44', cc, 6_000_000);
    const b = await spend(w, '2026-08-01', '44', cc, 6_000_000);
    const [one, two] = await Promise.all([
      step(w.admin, 'journalEntry', a.body.data.id, 'submit'),
      step(w.admin, 'journalEntry', b.body.data.id, 'submit'),
    ]);
    const statuses = [one.status, two.status].sort();
    expect(statuses[0]).toBe(200);
    expect(statuses[1]).toBeGreaterThanOrEqual(400);
    expect([reasonOf(one), reasonOf(two)]).toContain('ACCOUNTING_BUDGET_EXCEEDED');
    const knex = await connectionOf(app).client<Knex>();
    const total = (await knex('gl_entries')
      .where({ account: w.acc['44'], cost_center: cc, is_cancelled: false })
      .sum({ debit: 'debit' })
      .first()) as { debit: unknown };
    expect(Number(total.debit)).toBe(6_000_000);
  } finally {
    await step(w.admin, 'budget', budget, 'cancel');
  }
});

test('a budget is revised: the approved one is cancelled and a draft copy names it, and the same key answers the same copy', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cc = await centre(w, 'Revise');
  const budget = await approvedBudget(w, {
    account: w.acc['41']!,
    costCenter: cc,
    amount: 60_000_000,
  });
  const url = `/accounting/budgets/${budget}/revise`;
  const key = `${Date.now()}.${randomUUID()}`;
  const headers = {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': key,
  };
  const first = await call(w.admin, url, { method: 'POST', headers, body: '{}' });
  expect({ status: first.status, error: first.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const copy = first.body.data.id as string;
  expect(first.body.data.revisionOf).toBe(budget);
  expect(await statusOf(app, 'budgets', budget)).toBe('cancelled');
  expect(await statusOf(app, 'budgets', copy)).toBe('draft');
  const row = await connectionOf(app)
    .query.selectFrom('budgets')
    .selectAll()
    .where('id', '=', copy)
    .executeTakeFirstOrThrow<Record<string, any>>();
  expect(row.revisionOf).toBe(budget);
  expect(Number(row.budgetAmount)).toBe(60_000_000);
  expect(
    (
      await connectionOf(app)
        .query.selectFrom('budgetDistributions')
        .select('id')
        .where('documentId', '=', copy)
        .execute()
    ).length,
  ).toBe(12);
  // The same key again: the same copy, nothing more made.
  const again = await call(w.admin, url, { method: 'POST', headers, body: '{}' });
  expect(again.status).toBe(200);
  expect(again.body.data.id).toBe(copy);
  // A new key on a budget already revised answers its revision too; a draft cannot be revised.
  expect((await call(w.admin, url, send({}))).body.data.id).toBe(copy);
  expect(reasonOf(await call(w.admin, `/accounting/budgets/${copy}/revise`, send({})))).toBe(
    'ACCOUNTING_BUDGET_REVISE_STATE',
  );
  // No key, no revision; a stranger may not.
  expect(
    (
      await call(w.admin, url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost' },
        body: '{}',
      })
    ).status,
  ).toBe(400);
  expect((await call(w.stranger, `/accounting/budgets/${copy}/revise`, send({}))).status).toBe(
    403,
  );
  // The revision, approved, is checked in place of the old one.
  expect((await step(w.admin, 'budget', copy, 'submit')).status).toBe(200);
  const over = await spend(w, '2026-09-01', '41', cc, 70_000_000);
  expect(
    reasonOf(await step(w.admin, 'journalEntry', over.body.data.id, 'submit')),
  ).toBe('ACCOUNTING_BUDGET_EXCEEDED');
  await step(w.admin, 'budget', copy, 'cancel');
});

test('the report sets the budget of each period against the actual, with the parent counting its children', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const parent = await centre(w, 'Report parent', undefined, true);
  const child = await centre(w, 'Report child', parent);
  const sibling = await centre(w, 'Report sibling', parent);
  const budget = await approvedBudget(w, {
    account: w.acc['42']!,
    costCenter: parent,
    amount: 120_000_000,
    monthly: 'ignore',
    annual: 'ignore',
  });
  try {
    await approvedSpend(w, '2026-01-10', '42', child, 3_000_000);
    await approvedSpend(w, '2026-02-10', '42', sibling, 1_000_000);
    await approvedSpend(w, '2026-04-10', '42', child, 2_000_000);
    const query = (extra: string) =>
      call(
        w.admin,
        `/accounting/budgetVariance?fromFiscalYear=${w.years[2026]}&toFiscalYear=${w.years[2026]}&budgetAgainst=costCenter&values=${parent}${extra}`,
      );
    const yearly = await query('&period=yearly');
    expect(yearly.status).toBe(200);
    expect(yearly.body.data.periods).toHaveLength(1);
    expect(yearly.body.data.rows).toHaveLength(1);
    expect(yearly.body.data.rows[0]).toMatchObject({
      value: parent,
      account: w.acc['42'],
      total: null,
      periods: [{ budget: 120_000_000, actual: 6_000_000, variance: 114_000_000 }],
    });
    const quarterly = await query('&period=quarterly');
    expect(quarterly.body.data.periods).toHaveLength(4);
    expect(quarterly.body.data.rows[0].periods).toEqual([
      { budget: 30_000_000, actual: 4_000_000, variance: 26_000_000 },
      { budget: 30_000_000, actual: 2_000_000, variance: 28_000_000 },
      { budget: 30_000_000, actual: 0, variance: 30_000_000 },
      { budget: 30_000_000, actual: 0, variance: 30_000_000 },
    ]);
    expect(quarterly.body.data.rows[0].total).toEqual({
      budget: 120_000_000,
      actual: 6_000_000,
      variance: 114_000_000,
    });
    const cumulative = await query('&period=quarterly&cumulative=true');
    expect(cumulative.body.data.rows[0].periods[1]).toEqual({
      budget: 60_000_000,
      actual: 6_000_000,
      variance: 54_000_000,
    });
    expect(cumulative.body.data.chart[3]).toEqual({
      budget: 120_000_000,
      actual: 6_000_000,
      variance: 114_000_000,
    });
    const monthly = await query('&period=monthly');
    expect(monthly.body.data.periods).toHaveLength(12);
    expect(monthly.body.data.rows[0].periods[0]).toEqual({
      budget: 10_000_000,
      actual: 3_000_000,
      variance: 7_000_000,
    });
    // Paging: the total counts every row, the page holds what was asked.
    const paged = await query('&period=yearly&limit=1&offset=5');
    expect(paged.body.data.total).toBe(1);
    expect(paged.body.data.rows).toEqual([]);
    // A dimension not in use and a year that does not exist.
    const dimension = await call(
      w.admin,
      `/accounting/budgetVariance?fromFiscalYear=${w.years[2026]}&toFiscalYear=${w.years[2026]}&budgetAgainst=dimension1`,
    );
    expect(reasonOf(dimension)).toBe('ACCOUNTING_BUDGET_REPORT_FILTER');
    const year = await call(
      w.admin,
      `/accounting/budgetVariance?fromFiscalYear=ghost&toFiscalYear=ghost`,
    );
    expect(reasonOf(year)).toBe('ACCOUNTING_BUDGET_REPORT_FILTER');
  } finally {
    await step(w.admin, 'budget', budget, 'cancel');
  }
});

test('a budget against dimension1 stops and warns on the lines that carry that dimension value, and not on another value', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // The first dimension takes the slot `dimension1` (the `uom` catalog stands for any catalog); a dimension that is off has no budget.
  const first = await create(w, 'accountingDimension', {
    values: { name: `[e2e] Budget dimension ${randomUUID().slice(0, 6)}`, documentType: 'uom' },
  });
  expect(first.status).toBe(201);
  expect(first.body.data.slot).toBe(1);
  const value = async (name: string) => {
    const made = await create(w, 'uom', { values: { name: `${name} ${randomUUID().slice(0, 6)}` } });
    expect(made.status).toBe(201);
    return made.body.data.id as string;
  };
  const north = await value('[e2e] North');
  const south = await value('[e2e] South');
  const cc = await centre(w, 'Dimension budget');
  const lines = (date: string, dimension: string, amount: number) =>
    create(w, 'journalEntry', {
      values: { postingDate: date },
      lines: {
        accounts: [
          { values: { account: w.acc['41'], costCenter: cc, dimension1: dimension, debitInAccountCurrency: amount, creditInAccountCurrency: 0 } },
          { values: { account: w.acc['111'], costCenter: cc, dimension1: dimension, debitInAccountCurrency: 0, creditInAccountCurrency: amount } },
        ],
      },
    });
  const approved = async (date: string, dimension: string, amount: number) => {
    const made = await lines(date, dimension, amount);
    expect(made.status).toBe(201);
    const done = await step(w.admin, 'journalEntry', made.body.data.id, 'submit');
    return { ...done, body: { ...done.body, data: { id: made.body.data.id } } };
  };
  // 12,000,000 for the year at North, an even 1,000,000 a month; the account 41 is the same one the other tests budget.
  const budget = await approvedBudget(w, {
    account: w.acc['41']!,
    costCenter: cc,
    amount: 12_000_000,
    extra: { budgetAgainst: 'dimension1', costCenter: null, dimension1: north },
  });
  try {
    // 15 March: the accumulated budget is 3M (January to March). 3M passes, one more VND over the line is refused at Stop.
    expect((await approved('2026-03-15', north, 3_000_000)).status).toBe(200);
    const refused = await approved('2026-03-16', north, 1);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(reasonOf(refused)).toBe('ACCOUNTING_BUDGET_EXCEEDED');
    expect(refused.body.error?.metadata).toMatchObject({ kind: 'monthly', budget, account: w.acc['41'], value: north, exceededBy: 1 });
    // Another value of the dimension has no budget: the same amount posts.
    expect((await approved('2026-03-16', south, 5_000_000)).status).toBe(200);
    // Warn: the voucher posts and the warning names the dimension value.
    expect((await setActions(w, budget, 'warn', 'warn')).status).toBe(200);
    const warned = await approved('2026-03-17', north, 500_000);
    expect(warned.status).toBe(200);
    const warnings = await warningsOf(w, warned.body.data.id);
    expect(warnings.body.data).toHaveLength(1);
    expect(warnings.body.data[0]).toMatchObject({ kind: 'budget', data: { kind: 'monthly', action: 'warn', value: north } });
  } finally {
    await step(w.admin, 'budget', budget, 'cancel');
  }
});

test('the routes need a session and their permission', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const report = `/accounting/budgetVariance?fromFiscalYear=${w.years[2026]}&toFiscalYear=${w.years[2026]}`;
  const anonymous = await testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api${report}`),
  );
  expect(anonymous.status).toBe(401);
  expect((await call(w.stranger, report)).status).toBe(403);
  expect((await call(w.admin, report)).status).toBe(200);
  const warnings = '/accounting/postingWarnings?voucherType=journalEntry&voucherId=none';
  expect(
    (
      await testApp.fetch(
        new Request(`http://localhost${testApp.publicBasePath}/api${warnings}`),
      )
    ).status,
  ).toBe(401);
  expect((await call(w.stranger, warnings)).status).toBe(403);
  const revise = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/accounting/budgets/none/revise`,
      { method: 'POST' },
    ),
  );
  expect(revise.status).toBe(401);
});
