// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { printServiceToken } from '../../server/print/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B18, the cost of the budget check (architecture.md section 3: an ordinary action under 300 ms p95; 1 million rows). On PostgreSQL the
 * ledger holds 1.000.000 live lines and 300 approved budgets cover the account the voucher is posted to; a voucher is approved 20
 * times against a budget at one cost centre and 20 times against an account with no budget, and the difference is the cost of the
 * check (the two plans are printed). On SQLite a few hundred rows, where only the answers are checked.
 */
const POSTGRES =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const LEDGER = POSTGRES ? 1_000_000 : 600;
const FAKE_BUDGETS = POSTGRES ? 300 : 20;
const RUNS = POSTGRES ? 20 : 3;
const CENTRES = 20;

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
const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const percentile = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
};

test('the budget check on a ledger of a million lines: time, statements, plans', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
  const post = async (url: string, body: unknown) => {
    const response = await admin.fetch(url, send(body));
    const text = await response.text();
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as any) : {},
    };
  };
  expect((await post('/accounting/charts/load', { template: 'mini' })).status).toBe(
    200,
  );
  const year = await post('/documents/fiscalYear/records', {
    values: {
      name: '2026',
      yearStartDate: '2026-01-01',
      yearEndDate: '2026-12-31',
    },
  });
  expect(year.status).toBe(201);
  const connection = app.container.resolve(databaseManagerToken).connection();
  const knex = await connection.client<Knex>();
  const accounts = Object.fromEntries(
    (
      await connection.query
        .selectFrom('accounts')
        .select(['id', 'accountNumber'])
        .execute<{ id: string; accountNumber: string | null }>()
    ).flatMap((row) => (row.accountNumber ? [[row.accountNumber, row.id]] : [])),
  );
  const root = (
    await connection.query
      .selectFrom('costCenters')
      .select('id')
      .where('isGroup', '=', true)
      .executeTakeFirstOrThrow<{ id: string }>()
  ).id;
  const centres: string[] = [];
  for (let n = 0; n < CENTRES; n += 1) {
    const made = await post('/documents/costCenter/records', {
      values: { name: `[e2e] perf ${n} ${randomUUID().slice(0, 6)}`, parentCostCenter: root, isGroup: false },
    });
    expect(made.status).toBe(201);
    centres.push(made.body.data.id);
  }

  // The ledger: LEDGER live lines over 4 expense accounts, 20 cost centres and 330 days.
  const expense = ['41', '42', '43', '44'].map((number) => accounts[number]!);
  const now = new Date();
  if (POSTGRES) {
    await knex.raw(
      `INSERT INTO gl_entries (id, posting_date, account, cost_center, debit, credit, voucher_type, voucher_no, fiscal_year, is_cancelled, sort, created_at)
       SELECT 'perf-' || g, DATE '2026-01-01' + (g % 330), (?::text[])[1 + g % 4], (?::text[])[1 + g % ${CENTRES}], 1000 + g % 97, 0,
              'journalEntry', 'perf-' || (g / 2), ?, false, g % 2, ?
       FROM generate_series(1, ?) AS g`,
      [`{${expense.join(',')}}`, `{${centres.join(',')}}`, year.body.data.id, now, LEDGER],
    );
    // What autovacuum does on a live database: the visibility map an index-only scan needs, and the statistics.
    await knex.raw('VACUUM (ANALYZE) gl_entries');
  } else {
    const rows = [];
    for (let g = 1; g <= LEDGER; g += 1)
      rows.push({
        id: `perf-${g}`,
        posting_date: `2026-${String((g % 12) + 1).padStart(2, '0')}-10`,
        account: expense[g % 4],
        cost_center: centres[g % CENTRES],
        debit: 1000 + (g % 97),
        credit: 0,
        voucher_type: 'journalEntry',
        voucher_no: `perf-${Math.floor(g / 2)}`,
        fiscal_year: year.body.data.id,
        is_cancelled: false,
        sort: g % 2,
        created_at: now,
      });
    await knex.batchInsert('gl_entries', rows, 100);
  }

  // 300 approved budgets over the same account at cost centres that do not exist (the fan-out of the first query), then the real one.
  const stamp = now.toISOString();
  const bulk = [];
  for (let n = 0; n < FAKE_BUDGETS; n += 1)
    bulk.push({
      id: `perf-budget-${n}`,
      status: 'approved',
      budget_against: 'costCenter',
      cost_center: `ghost-${n}`,
      account: accounts['41'],
      budget_amount: 1_000_000_000,
      from_fiscal_year: year.body.data.id,
      to_fiscal_year: year.body.data.id,
      budget_start_date: '2026-01-01',
      budget_end_date: '2026-12-31',
      applicable_on_booking_actual_expenses: true,
      action_if_annual_budget_exceeded: 'stop',
      action_if_accumulated_monthly_budget_exceeded: 'stop',
      created_at: stamp,
      updated_at: stamp,
    });
  await knex.batchInsert('budgets', bulk, 100);
  const budget = await post('/documents/budget/records', {
    values: {
      budgetAgainst: 'costCenter',
      costCenter: centres[0],
      account: accounts['41'],
      budgetAmount: 10_000_000_000,
      fromFiscalYear: year.body.data.id,
      toFiscalYear: year.body.data.id,
      applicableOnBookingActualExpenses: true,
      actionIfAnnualBudgetExceeded: 'stop',
      actionIfAccumulatedMonthlyBudgetExceeded: 'stop',
    },
  });
  expect(budget.status).toBe(201);
  expect(
    (
      await post(
        `/documents/budget/records/${budget.body.data.id}/transitions/submit`,
        {},
      )
    ).status,
  ).toBe(200);

  // The print templates the application ships are added by a task that starts with the server; it must be over before the
  // statements are counted, or its inserts are counted as the cost of the check.
  await app.container.resolve(printServiceToken).seed();

  // Statements counted through the connection's query events.
  let statements = 0;
  const started = new Map<string, number>();
  let profile: { sql: string; ms: number }[] = [];
  knex.on('query', (data: { __knexQueryUid: string }) => {
    statements += 1;
    started.set(data.__knexQueryUid, performance.now());
  });
  knex.on('query-response', (_response: unknown, data: { __knexQueryUid: string; sql: string }) => {
    const at = started.get(data.__knexQueryUid);
    if (at !== undefined) profile.push({ sql: data.sql, ms: performance.now() - at });
  });

  const approve = async (account: string, centre: string) => {
    const made = await post('/documents/journalEntry/records', {
      values: { postingDate: '2026-03-10' },
      lines: {
        accounts: [
          {
            values: {
              account,
              costCenter: centre,
              debitInAccountCurrency: 1000,
              creditInAccountCurrency: 0,
            },
          },
          {
            values: {
              account: accounts['111'],
              costCenter: centre,
              debitInAccountCurrency: 0,
              creditInAccountCurrency: 1000,
            },
          },
        ],
      },
    });
    expect(made.status).toBe(201);
    const before = statements;
    const started = performance.now();
    const done = await post(
      `/documents/journalEntry/records/${made.body.data.id}/transitions/submit`,
      {},
    );
    const elapsed = performance.now() - started;
    expect(done.status).toBe(200);
    return { elapsed, statements: statements - before };
  };
  const withBudget: number[] = [];
  const without: number[] = [];
  let profileWith: { sql: string; ms: number }[] = [];
  let statementsWith = 0;
  let statementsWithout = 0;
  // One of each first, to warm the caches and the plans.
  await approve(accounts['41']!, centres[0]!);
  await approve(accounts['43']!, centres[0]!);
  for (let run = 0; run < RUNS; run += 1) {
    profile = [];
    const a = await approve(accounts['41']!, centres[0]!);
    withBudget.push(a.elapsed);
    if (run === RUNS - 1) profileWith = [...profile];
    statementsWith = a.statements;
    const b = await approve(accounts['43']!, centres[0]!);
    without.push(b.elapsed);
    statementsWithout = b.statements;
  }
  const delta = percentile(withBudget, 0.95) - percentile(without, 0.95);
  const lines = [
    `PERF budget check ledger=${LEDGER} budgetsOnAccount=${FAKE_BUDGETS + 1} runs=${RUNS}`,
    `PERF approve with a budget   p50=${percentile(withBudget, 0.5).toFixed(1)} ms p95=${percentile(withBudget, 0.95).toFixed(1)} ms statements=${statementsWith}`,
    `PERF approve without a budget p50=${percentile(without, 0.5).toFixed(1)} ms p95=${percentile(without, 0.95).toFixed(1)} ms statements=${statementsWithout}`,
    `PERF cost of the check p95 delta=${delta.toFixed(1)} ms; extra statements=${statementsWith - statementsWithout}`,
  ];

  // The slowest statements of one approval with a budget (what the voucher costs besides the check is in the other run).
  lines.push('PERF slowest statements of the last approval with a budget');
  for (const item of [...profileWith].sort((x, y) => y.ms - x.ms).slice(0, 8))
    lines.push(`PERF   ${item.ms.toFixed(1)} ms  ${item.sql.replace(/\s+/gu, ' ').slice(0, 150)}`);
  lines.push(`PERF   sum of the statements: ${profileWith.reduce((sum, item) => sum + item.ms, 0).toFixed(1)} ms in ${profileWith.length} statements`);

  if (POSTGRES) {
    const explain = async (label: string, sql: string, bindings: string[]) => {
      const result = (await knex.raw(`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) ${sql}`, bindings)) as {
        rows: Record<string, string>[];
      };
      lines.push(`PERF plan ${label}`);
      for (const row of result.rows) lines.push(`PERF   ${row['QUERY PLAN']}`);
      return result.rows.map((row) => row['QUERY PLAN']).join('\n');
    };
    await explain(
      'budgets of the voucher accounts',
      `SELECT id FROM budgets WHERE account IN (?) AND status = 'approved' AND budget_start_date <= ? AND budget_end_date >= ?`,
      [accounts['41']!, '2026-03-10', '2026-03-10'],
    );
    const plan = await explain(
      'actual expense of one account and cost centre',
      `SELECT SUM(debit) AS debit, SUM(credit) AS credit FROM gl_entries WHERE account = ? AND is_cancelled = false AND posting_date BETWEEN ? AND ? AND cost_center = ?`,
      [accounts['41']!, '2026-01-01', '2026-12-31', centres[0]!],
    );
    // `BUDGET_PERF_OUT` names a file for the numbers (vitest keeps the output of a passing test from the terminal).
    if (process.env.BUDGET_PERF_OUT) writeFileSync(process.env.BUDGET_PERF_OUT, `${lines.join('\n')}\n`);
    // An index, never a sequential scan of the ledger.
    expect(plan).not.toContain('Seq Scan on gl_entries');
    expect(delta).toBeLessThan(100);
    expect(percentile(withBudget, 0.95)).toBeLessThan(300);
  }
  for (const line of lines) console.log(line);
  // A fixed number of statements: the check does not grow with the ledger.
  expect(statementsWith - statementsWithout).toBeLessThan(12);
  void expect;
});
