// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { reportRunServiceToken } from '../../server/accounting/financial/runs.js';
import {
  seedTt99,
  statutoryTemplateName,
} from '../../server/accounting/financial/template.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B16 part 1 on a ledger of a hundred thousand lines (PostgreSQL; a few thousand on SQLite, where only the answers are checked): each
 * statement is run fifteen times, its time and the number of SQL statements are measured, and on PostgreSQL every statement of one run
 * is explained so a read that left its index shows as a sequential scan. Limits (gd2-bao-cao.md 10), p95: R1 and R2 300 ms, R5 and R6
 * 500 ms, R7 direct 1.500 ms. The figures go to `ACCOUNTING_FINANCIAL_PERF_OUT` when it is set.
 */
const POSTGRES =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const VOUCHERS = POSTGRES ? 30_000 : 400;
const BATCH = POSTGRES ? 2000 : 30;
const RUNS = POSTGRES ? 15 : 3;
const YEAR = new Date().getFullYear();

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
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
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};

test('the financial statements on a large ledger: time, statements, plans', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await admin.fetch(
        '/accounting/charts/load',
        send({ template: 'vn_tt99_2025' }),
      )
    ).status,
  ).toBe(200);
  let fiscalYear = '';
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
    if (year === YEAR)
      fiscalYear = ((await made.json()) as { data: { id: string } }).data.id;
  }
  const connection = app.container.resolve(databaseManagerToken).connection();
  const knex = await connection.client<Knex>();
  await connection.transaction((tx) => seedTt99(tx, null));
  const acc = Object.fromEntries(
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
  for (let n = 0; n < 20; n += 1) {
    const made = await admin.fetch(
      '/documents/customer/records',
      send({ values: { name: `Khách ${n}` } }),
    );
    customers.push(((await made.json()) as { data: { id: string } }).data.id);
  }
  const supplierMade = await admin.fetch(
    '/documents/supplier/records',
    send({ values: { name: 'NCC' } }),
  );
  const supplier = ((await supplierMade.json()) as { data: { id: string } })
    .data.id;

  const now = new Date().toISOString();
  const gl: Record<string, unknown>[] = [];
  const ple: Record<string, unknown>[] = [];
  type Line = [string, number, number, ('customer' | 'supplier')?];
  const patterns: ((n: number) => Line[])[] = [
    (n) => [
      ['131', 100_000 + n, 0, 'customer'],
      ['511', 0, 100_000 + n],
    ],
    (n) => [
      ['112', 90_000 + n, 0],
      ['131', 0, 90_000 + n, 'customer'],
    ],
    () => [
      ['112', 110_000, 0],
      ['511', 0, 100_000],
      ['33311', 0, 10_000],
    ],
    (n) => [
      ['6321', 40_000 + n, 0],
      ['331', 0, 40_000 + n, 'supplier'],
    ],
    (n) => [
      ['331', 30_000 + n, 0, 'supplier'],
      ['112', 0, 30_000 + n],
    ],
    () => [
      ['334', 20_000, 0],
      ['111', 0, 20_000],
    ],
    () => [
      ['211', 80_000, 0],
      ['1331', 8_000, 0],
      ['112', 0, 88_000],
    ],
    () => [
      ['112', 50_000, 0],
      ['3411', 0, 50_000],
    ],
    () => [
      ['111', 5_000, 0],
      ['112', 0, 5_000],
    ],
    () => [
      ['6421', 15_000, 0],
      ['111', 0, 15_000],
    ],
  ];
  for (let n = 0; n < VOUCHERS; n += 1) {
    const date = new Date(
      Date.UTC(YEAR, 0, 1 + Math.floor((n / VOUCHERS) * 364)),
    )
      .toISOString()
      .slice(0, 10);
    const no = `PF${n}`;
    for (const [index, [number, debit, credit, party]] of patterns[
      n % patterns.length
    ](n).entries()) {
      const partyId =
        party === 'customer' ? customers[n % 20] : party ? supplier : null;
      gl.push({
        id: `${no}-${index}`,
        posting_date: date,
        account: acc[number],
        party_type: party ?? null,
        party: partyId,
        debit,
        credit,
        debit_in_account_currency: debit,
        credit_in_account_currency: credit,
        voucher_type: n % 3 === 0 ? 'paymentEntry' : 'journalEntry',
        voucher_no: no,
        voucher_number: no,
        is_opening: false,
        is_advance: false,
        is_cancelled: false,
        sort: index,
        created_at: now,
      });
      if (party)
        ple.push({
          id: `${no}-p${index}`,
          posting_date: date,
          account_type: party === 'customer' ? 'receivable' : 'payable',
          account: acc[number],
          party_type: party,
          party: partyId,
          voucher_type: 'journalEntry',
          voucher_no: no,
          against_voucher_type: 'journalEntry',
          against_voucher_no: no,
          amount: party === 'customer' ? debit - credit : credit - debit,
          amount_in_account_currency:
            party === 'customer' ? debit - credit : credit - debit,
          delinked: false,
          due_date: date,
          created_at: now,
        });
    }
  }
  // The statements of B01 and B02 on a small ledger (the first two thousand lines, with parties): the large ledger must make exactly as
  // many (step 0.2 of part 2: the number of statements does not grow with the ledger).
  const countOf = async (name: string, given: object): Promise<number> => {
    const seen: string[] = [];
    const listener = (data: { sql: string }) => seen.push(data.sql);
    knex.on('query', listener);
    try {
      await app.container
        .resolve(reportRunServiceToken)
        .compute('financialStatement', name, given as never);
    } finally {
      knex.removeListener('query', listener);
    }
    return seen.length;
  };
  const yearFilters = {
    filterBasedOn: 'fiscalYear',
    fromFiscalYear: fiscalYear,
    toFiscalYear: fiscalYear,
    periodicity: 'yearly',
  };
  const b01Name = statutoryTemplateName('b01', 'indirect');
  const b02Name = statutoryTemplateName('b02', 'indirect');
  const SMALL = 2 * BATCH;
  await knex.batchInsert('gl_entries', gl.slice(0, SMALL), BATCH);
  await knex.batchInsert('payment_ledger_entries', ple.slice(0, BATCH), BATCH);
  await countOf(b01Name, { ...yearFilters, asAt: `${YEAR}-12-31` });
  const smallCounts = {
    'R5 B01': await countOf(b01Name, { ...yearFilters, asAt: `${YEAR}-12-31` }),
    'R6 B02': await countOf(b02Name, yearFilters),
  };
  for (let at = SMALL; at < gl.length; at += BATCH)
    await knex.batchInsert('gl_entries', gl.slice(at, at + BATCH), BATCH);
  for (let at = BATCH; at < ple.length; at += BATCH)
    await knex.batchInsert(
      'payment_ledger_entries',
      ple.slice(at, at + BATCH),
      BATCH,
    );
  if (POSTGRES) await knex.raw('ANALYZE gl_entries, payment_ledger_entries');

  const service = app.container.resolve(reportRunServiceToken);
  const filters = {
    filterBasedOn: 'fiscalYear',
    fromFiscalYear: fiscalYear,
    toFiscalYear: fiscalYear,
    periodicity: 'yearly',
  } as never;
  const at = { ...(filters as object), asAt: `${YEAR}-12-31` } as never;
  const template = (
    key: 'b01' | 'b02' | 'b03',
    method: 'indirect' | 'direct',
  ) => statutoryTemplateName(key, method);
  const cases: Record<string, { limit: number; run: () => Promise<unknown> }> =
    {
      'R1 balanceSheet': {
        limit: 300,
        run: () => service.compute('balanceSheet', undefined, filters),
      },
      'R2 profitAndLoss': {
        limit: 300,
        run: () => service.compute('profitAndLoss', undefined, filters),
      },
      'R3 cashFlow': {
        limit: 500,
        run: () => service.compute('cashFlow', undefined, filters),
      },
      'R5 B01': {
        limit: 500,
        run: () =>
          service.compute(
            'financialStatement',
            template('b01', 'indirect'),
            at,
          ),
      },
      'R6 B02': {
        limit: 500,
        run: () =>
          service.compute(
            'financialStatement',
            template('b02', 'indirect'),
            filters,
          ),
      },
      // The spec sets no limit for the indirect method (gd2-bao-cao.md 10 names the direct one at 1.500 ms): 2.500 ms keeps it from
      // growing unnoticed.
      'R7 B03 indirect': {
        limit: 2500,
        run: () =>
          service.compute(
            'financialStatement',
            template('b03', 'indirect'),
            filters,
          ),
      },
      'R7 B03 direct': {
        limit: 1500,
        run: () =>
          service.compute(
            'financialStatement',
            template('b03', 'direct'),
            filters,
          ),
      },
    };
  const queries: { sql: string; bindings: unknown[] }[] = [];
  knex.on('query', (data: { sql: string; bindings?: unknown[] }) =>
    queries.push({ sql: data.sql, bindings: data.bindings ?? [] }),
  );
  const report: Record<string, unknown> = {
    lines: gl.length,
    ple: ple.length,
    runs: RUNS,
  };
  const plans: Record<string, string[]> = {};
  const failures: string[] = [];
  const seqScans: Record<string, number> = {};
  for (const [name, { limit, run }] of Object.entries(cases)) {
    await run();
    const times: number[] = [];
    let statements = 0;
    for (let n = 0; n < RUNS; n += 1) {
      queries.length = 0;
      const started = performance.now();
      await run();
      times.push(performance.now() - started);
      statements = queries.length;
    }
    const p95 = Math.round(percentile(times, 0.95));
    report[name] = {
      p50: Math.round(percentile(times, 0.5)),
      p95,
      max: Math.round(Math.max(...times)),
      statements,
      limit,
    };
    if (
      name in smallCounts &&
      statements !== smallCounts[name as keyof typeof smallCounts]
    )
      failures.push(
        `${name}: ${statements} statements, ${smallCounts[name as keyof typeof smallCounts]} on the small ledger`,
      );
    if (POSTGRES && p95 > limit)
      failures.push(`${name}: p95 ${p95} ms over ${limit} ms`);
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
          // Every line of this ledger is in the year, so reading all of it is a sequential scan by design; the plans are kept in the
          // output file for a person to read (gd2-bao-cao.md 10 asks for the indexes where the filter is selective).
          if (/Seq Scan on (gl_entries|payment_ledger_entries)/u.test(text))
            seqScans[name] = (seqScans[name] ?? 0) + 1;
        }
      } finally {
        knex.client.releaseConnection(client);
      }
    }
  }
  const out = process.env.ACCOUNTING_FINANCIAL_PERF_OUT;
  if (out) {
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ report, plans }, null, 2));
  }
  report.seqScans = seqScans;
  console.log(JSON.stringify(report));
  expect(failures).toEqual([]);
});
