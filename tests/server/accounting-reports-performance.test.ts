// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { accountingReportServiceToken } from '../../server/accounting/reports/service.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The reports on a ledger of a hundred thousand lines (accounting-plan.md, B9): each report is run fifteen times, its time
 * and the number of statements it sends are measured, and on PostgreSQL the statements of one run are explained, so a read that
 * left its index shows as a sequential scan. The figures go to `ACCOUNTING_REPORTS_PERF_OUT` (a JSON file) when it is set.
 * On SQLite the ledger is smaller and only the answers are checked.
 */
const POSTGRES =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const INVOICES = POSTGRES ? 25_000 : 600;
const PAYMENTS = POSTGRES ? 15_000 : 400;
const JOURNALS = POSTGRES ? 10_000 : 200;
const CUSTOMERS = 20;
// SQLite takes at most 500 terms in one insert and 999 values.
const BATCH = POSTGRES ? 2000 : 30;
const RUNS = POSTGRES ? 15 : 3;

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
const YEAR = new Date().getFullYear();

const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

const WHOLE_BOOK = /^(aging summary|ledgerCheck)/u;

const day = (index: number, total: number): string => {
  // Spread over two years, oldest first.
  const offset = Math.floor((index / total) * 730);
  const date = new Date(Date.UTC(YEAR - 1, 0, 1 + offset));
  return date.toISOString().slice(0, 10);
};

const percentile = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};

test('the reports on a ledger of a hundred thousand lines: time, statements, plans', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
  expect(
    (await admin.fetch('/accounting/charts/load', send({ template: 'mini' })))
      .status,
  ).toBe(200);
  for (const year of [YEAR - 1, YEAR]) {
    const made = await admin.fetch(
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
  }
  const connection: DatabaseConnection = app.container
    .resolve(databaseManagerToken)
    .connection();
  const knex = await connection.client<Knex>();
  const accounts = Object.fromEntries(
    (
      (await knex('accounts').select('id', 'account_number')) as {
        id: string;
        account_number: string | null;
      }[]
    ).flatMap((row) =>
      row.account_number ? [[row.account_number, row.id]] : [],
    ),
  );
  const customers: string[] = [];
  for (let n = 0; n < CUSTOMERS; n += 1) {
    const made = await admin.fetch(
      '/documents/customer/records',
      send({ values: { name: `Khách ${n}` } }),
    );
    expect(made.status).toBe(201);
    customers.push(((await made.json()) as { data: { id: string } }).data.id);
  }

  // The ledger, written straight into the two tables.
  const now = new Date().toISOString();
  const gl: Record<string, unknown>[] = [];
  const ple: Record<string, unknown>[] = [];
  const line = (
    id: string,
    date: string,
    account: string,
    voucherType: string,
    voucherNo: string,
    number: string,
    debit: number,
    credit: number,
    party: string | null,
    sort: number,
  ) =>
    gl.push({
      id,
      posting_date: date,
      account,
      party_type: party ? 'customer' : null,
      party,
      debit,
      credit,
      debit_in_account_currency: debit,
      credit_in_account_currency: credit,
      voucher_type: voucherType,
      voucher_no: voucherNo,
      voucher_number: number,
      is_opening: false,
      is_advance: false,
      is_cancelled: false,
      sort,
      created_at: now,
    });
  const invoiceIds: { id: string; customer: string; amount: number }[] = [];
  for (let n = 0; n < INVOICES; n += 1) {
    const customer = customers[n % CUSTOMERS];
    const amount = 100_000 + (n % 97) * 1000;
    const id = `perf-si-${n}`;
    const date = day(n, INVOICES);
    line(
      `${id}-1`,
      date,
      accounts['113'],
      'salesInvoice',
      id,
      `HD-${n}`,
      amount,
      0,
      customer,
      0,
    );
    line(
      `${id}-2`,
      date,
      accounts['31'],
      'salesInvoice',
      id,
      `HD-${n}`,
      0,
      amount,
      null,
      1,
    );
    ple.push({
      id: `${id}-p`,
      posting_date: date,
      account_type: 'receivable',
      account: accounts['113'],
      party_type: 'customer',
      party: customer,
      voucher_type: 'salesInvoice',
      voucher_no: id,
      against_voucher_type: 'salesInvoice',
      against_voucher_no: id,
      amount,
      amount_in_account_currency: amount,
      delinked: false,
      due_date: date,
      created_at: now,
    });
    invoiceIds.push({ id, customer, amount });
  }
  for (let n = 0; n < PAYMENTS; n += 1) {
    const target = invoiceIds[(n * 7) % invoiceIds.length];
    const id = `perf-pe-${n}`;
    const date = day(
      Math.min(INVOICES - 1, ((n * 7) % INVOICES) + 3),
      INVOICES,
    );
    const amount = Math.floor(target.amount / 2);
    line(
      `${id}-1`,
      date,
      accounts['111'],
      'paymentEntry',
      id,
      `PT-${n}`,
      amount,
      0,
      null,
      0,
    );
    line(
      `${id}-2`,
      date,
      accounts['113'],
      'paymentEntry',
      id,
      `PT-${n}`,
      0,
      amount,
      target.customer,
      1,
    );
    ple.push({
      id: `${id}-p`,
      posting_date: date,
      account_type: 'receivable',
      account: accounts['113'],
      party_type: 'customer',
      party: target.customer,
      voucher_type: 'paymentEntry',
      voucher_no: id,
      against_voucher_type: 'salesInvoice',
      against_voucher_no: target.id,
      amount: -amount,
      amount_in_account_currency: -amount,
      delinked: false,
      due_date: null,
      created_at: now,
    });
  }
  for (let n = 0; n < JOURNALS; n += 1) {
    const id = `perf-je-${n}`;
    const date = day(n, JOURNALS);
    const amount = 5000 + (n % 13) * 100;
    line(
      `${id}-1`,
      date,
      accounts['41'],
      'journalEntry',
      id,
      `BT-${n}`,
      amount,
      0,
      null,
      0,
    );
    line(
      `${id}-2`,
      date,
      accounts['111'],
      'journalEntry',
      id,
      `BT-${n}`,
      0,
      amount,
      null,
      1,
    );
  }
  for (let at = 0; at < gl.length; at += BATCH)
    await knex.batchInsert('gl_entries', gl.slice(at, at + BATCH), BATCH);
  for (let at = 0; at < ple.length; at += BATCH)
    await knex.batchInsert(
      'payment_ledger_entries',
      ple.slice(at, at + BATCH),
      BATCH,
    );
  if (POSTGRES) await knex.raw('ANALYZE gl_entries, payment_ledger_entries');
  const lines = gl.length;

  const service = app.container.resolve(accountingReportServiceToken);
  const from = `${YEAR}-01-01`;
  const to = `${YEAR}-12-31`;
  const receivable = accounts['113'];
  const cases: Record<string, () => Promise<unknown>> = {
    'generalLedger: account, first page of 200': () =>
      service.generalLedger({
        filters: { from, to, accounts: [receivable] },
        limit: 200,
      }),
    'generalLedger: account, a page deep in the year': async () => {
      const first = await service.generalLedger({
        filters: { from, to, accounts: [receivable] },
        limit: 1000,
      });
      return service.generalLedger({
        filters: { from, to, accounts: [receivable] },
        limit: 200,
        cursor: first.nextCursor ?? undefined,
      });
    },
    // The pages by number (docs/design/accounting-ui.md, "Phân trang báo cáo bằng số trang"): a person who asks for page 190
    // gets it with no cursor, so the server finds where the page starts with one indexed OFFSET on the key, and the
    // answer must not need a sequential scan nor more than 300 ms at p95 ("deep").
    'generalLedger deep: no filter, page 190 of 100': () =>
      service.generalLedger({
        filters: { from, to },
        limit: 100,
        page: 190,
      }),
    'generalLedger deep: account, page 120 of 100': () =>
      service.generalLedger({
        filters: { from, to, accounts: [receivable] },
        limit: 100,
        page: 120,
      }),
    'generalLedger deep: a party, sorted by debit, page 40 of 50': () =>
      service.generalLedger({
        filters: { from, to, partyType: 'customer', parties: [customers[0]] },
        limit: 50,
        page: 40,
        sort: { by: 'debit', dir: 'desc' },
      }),
    'generalLedger deep: grouped by account, page 3 of 100': () =>
      service.generalLedger({
        filters: { from, to, groupBy: 'account' },
        limit: 100,
        page: 3,
      }),
    'generalLedger: no filter, first page of 200': () =>
      service.generalLedger({ filters: { from, to }, limit: 200 }),
    'generalLedger: party, first page of 200': () =>
      service.generalLedger({
        filters: { from, to, partyType: 'customer', parties: [customers[0]] },
        limit: 200,
      }),
    'generalLedger: grouped by account': () =>
      service.generalLedger({
        filters: { from, to, groupBy: 'account' },
        limit: 200,
      }),
    'partyLedger: customer, first page of 200': () =>
      service.partyLedger({ partyType: 'customer', from, to }, { limit: 200 }),
    'trialBalance: the year': () => service.trialBalance({ from, to }),
    'aging summary: receivable': () =>
      service.agingSummary({ accountType: 'receivable', reportDate: to }),
    'aging detail: one customer': () =>
      service.agingDetail({
        accountType: 'receivable',
        reportDate: to,
        parties: [customers[0]],
      }),
    'ledgerCheck: all': () => service.ledgerCheck({}),
  };

  const queries: { sql: string; bindings: unknown[] }[] = [];
  const listener = (data: { sql: string; bindings?: unknown[] }) =>
    queries.push({ sql: data.sql, bindings: data.bindings ?? [] });
  knex.on('query', listener);
  const report: Record<string, unknown> = {
    lines,
    ple: ple.length,
    runs: RUNS,
  };
  const plans: Record<string, string[]> = {};
  const failures: string[] = [];
  for (const [name, run] of Object.entries(cases)) {
    await run(); // warm up
    const times: number[] = [];
    let statements = 0;
    for (let n = 0; n < RUNS; n += 1) {
      queries.length = 0;
      const started = performance.now();
      await run();
      times.push(performance.now() - started);
      statements = queries.length;
    }
    report[name] = {
      p50: Math.round(percentile(times, 0.5)),
      p95: Math.round(percentile(times, 0.95)),
      max: Math.round(Math.max(...times)),
      statements,
    };
    if (POSTGRES) {
      queries.length = 0;
      await run();
      const captured = queries.filter((query) =>
        /^\s*(select|with)/iu.test(query.sql),
      );
      plans[name] = [];
      const client = await knex.client.acquireConnection();
      try {
        for (const query of captured) {
          const result = await client.query(
            `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) ${query.sql}`,
            query.bindings,
          );
          const text = (result.rows as { 'QUERY PLAN': string }[])
            .map((row) => row['QUERY PLAN'])
            .join('\n');
          plans[name].push(`${query.sql.slice(0, 160)}\n${text}`);
          // A report over every party of an account reads the whole account, and a sequential scan is its plan; the others read by index.
          if (
            !WHOLE_BOOK.test(name) &&
            /Seq Scan on (gl_entries|payment_ledger_entries)/u.test(text)
          )
            failures.push(`${name}: Seq Scan\n${query.sql.slice(0, 200)}`);
        }
      } finally {
        knex.client.releaseConnection(client);
      }
    }
  }
  knex.off('query', listener);
  const out = process.env.ACCOUNTING_REPORTS_PERF_OUT;
  if (out) {
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(report, null, 2));
    writeFileSync(
      `${out}.plans.txt`,
      Object.entries(plans)
        .map(([name, list]) => `### ${name}\n${list.join('\n\n')}`)
        .join('\n\n'),
    );
  }
  console.info(JSON.stringify(report, null, 2));
  expect(failures).toEqual([]);
  if (POSTGRES)
    for (const [name, value] of Object.entries(report)) {
      if (!name.includes(' deep: ')) continue;
      expect(
        (value as { p95: number }).p95,
        `${name}: p95 in milliseconds`,
      ).toBeLessThan(300);
    }
  if (POSTGRES)
    for (const [name, value] of Object.entries(report)) {
      if (typeof value !== 'object' || !value) continue;
      expect(
        (value as { p95: number }).p95,
        `${name}: p95 in milliseconds`,
      ).toBeLessThan(3000);
    }
}, 900_000);
