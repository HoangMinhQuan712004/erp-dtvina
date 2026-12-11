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

import { dayBook } from '../../server/accounting/reports/audit-books.js';
import { reportContext } from '../../server/accounting/reports/shared.js';
import { taxStatement } from '../../server/accounting/reports/tax-statement.js';
import { computeVatReturn } from '../../server/accounting/reports/vat-return.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B16 part 2 on PostgreSQL (a few hundred rows on SQLite, where only the answers are checked): the VAT return of a month with 20.000
 * invoices (p95 under 400 ms, a fixed number of statements) and one page of the Day Book on a ledger of 60.000 lines (p95 under
 * 300 ms). Every statement of one run is explained and a sequential scan of a ledger table is listed in the output.
 */
const POSTGRES =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const INVOICES = POSTGRES ? 20_000 : 200;
const LEDGER = POSTGRES ? 60_000 : 600;
const BATCH = POSTGRES ? 2000 : 100;
const RUNS = POSTGRES ? 15 : 3;
const YEAR = new Date().getFullYear();

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const percentile = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
};

test('the VAT return and the Day Book on a large ledger: time, statements, plans', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const loaded = await admin.fetch('/accounting/charts/load', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({ template: 'vn_tt99_2025' }),
  });
  expect(loaded.status).toBe(200);
  const connection = app.container.resolve(databaseManagerToken).connection();
  const knex = await connection.client<Knex>();
  const ctx = await reportContext(connection);
  const now = new Date().toISOString();
  const rateOf = (n: number): number => [10, 5, 0, 8][n % 4]!;

  const insert = async (table: string, rows: Row[]): Promise<void> => {
    for (let at = 0; at < rows.length; at += BATCH)
      await knex.batchInsert(table, rows.slice(at, at + BATCH), BATCH);
  };
  type Row = Record<string, unknown>;
  for (const side of ['sales', 'purchase'] as const) {
    const t =
      side === 'sales'
        ? [
            'sales_invoices',
            'sales_invoice_items',
            'sales_invoice_item_wise_tax_details',
            'sales_invoice_taxes',
          ]
        : [
            'purchase_invoices',
            'purchase_invoice_items',
            'purchase_invoice_item_wise_tax_details',
            'purchase_invoice_taxes',
          ];
    const headers: Row[] = [];
    const items: Row[] = [];
    const details: Row[] = [];
    const taxes: Row[] = [];
    const half = Math.floor(INVOICES / 2);
    for (let n = 0; n < half; n += 1) {
      const id = `${side}-${n}`;
      headers.push({
        id,
        number: id,
        status: 'approved',
        posting_date: `${YEAR}-07-${String((n % 28) + 1).padStart(2, '0')}`,
        is_opening: false,
        is_return: false,
        // One purchase in ten is of imported goods, its import VAT paid the same day.
        ...(side === 'purchase'
          ? {
              is_import: n % 10 === 0,
              import_vat_paid_date:
                n % 10 === 0
                  ? `${YEAR}-07-${String((n % 28) + 1).padStart(2, '0')}`
                  : null,
            }
          : {}),
        created_at: now,
        updated_at: now,
      });
      for (let line = 0; line < 2; line += 1) {
        const rate = rateOf(n + line);
        const taxable = 1_000_000 + n;
        items.push({
          id: `${id}-i${line}`,
          document_id: id,
          sort: line,
          base_net_amount: taxable,
          item_tax_template: null,
          ...(side === 'purchase' && n % 10 === 0
            ? {
                customs_value: taxable,
                import_vat_rate: rate,
                import_vat_amount: (taxable * rate) / 100,
              }
            : {}),
        });
        taxes.push({
          id: `${id}-x${line}`,
          document_id: id,
          sort: line,
          tax_amount: (taxable * rate) / 100,
          ...(side === 'purchase' ? { vat_deductible: n % 7 !== 0 } : {}),
        });
        details.push({
          id: `${id}-d${line}`,
          document_id: id,
          item_row: String(line + 1),
          tax_row: String(line + 1),
          rate,
          amount: (taxable * rate) / 100,
          taxable_amount: taxable,
        });
      }
    }
    await insert(t[0]!, headers);
    await insert(t[1]!, items);
    await insert(t[2]!, details);
    await insert(t[3]!, taxes);
  }
  const accounts = (await knex('accounts')
    .select('id', 'account_number')
    .whereIn('account_number', ['111', '112', '131', '511', '331'])) as {
    id: string;
    account_number: string;
  }[];
  const acc = Object.fromEntries(accounts.map((a) => [a.account_number, a.id]));
  const gl: Row[] = [];
  for (let n = 0; n < LEDGER / 2; n += 1)
    for (const [side, account] of [
      ['debit', acc['131']!],
      ['credit', acc['511']!],
    ] as const)
      gl.push({
        id: `perf-${n}-${side}`,
        posting_date: `${YEAR}-07-${String((n % 28) + 1).padStart(2, '0')}`,
        account,
        debit: side === 'debit' ? 1000 : 0,
        credit: side === 'credit' ? 1000 : 0,
        debit_in_account_currency: side === 'debit' ? 1000 : 0,
        credit_in_account_currency: side === 'credit' ? 1000 : 0,
        voucher_type: 'journalEntry',
        voucher_no: `perf-${n}`,
        voucher_number: `perf-${n}`,
        is_opening: false,
        is_advance: false,
        is_cancelled: false,
        sort: side === 'debit' ? 0 : 1,
        created_at: now,
      });
  await insert('gl_entries', gl);
  if (POSTGRES) await knex.raw('ANALYZE');

  const queries: { sql: string; bindings: unknown[] }[] = [];
  knex.on('query', (data: { sql: string; bindings?: unknown[] }) =>
    queries.push({ sql: data.sql, bindings: data.bindings ?? [] }),
  );
  const cases: Record<string, { limit: number; run: () => Promise<unknown> }> =
    {
      'R8 VAT return': {
        limit: 400,
        run: () =>
          computeVatReturn(ctx, {
            periodKind: 'month',
            year: YEAR,
            period: 7,
          }),
      },
      'R9 Day Book page': {
        limit: 300,
        run: () =>
          dayBook(ctx, {
            from: `${YEAR}-07-01`,
            to: `${YEAR}-07-31`,
            limit: 100,
          }),
      },
    };
  const report: Record<string, unknown> = {
    invoices: INVOICES,
    lines: gl.length,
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
      statements,
      limit,
    };
    if (POSTGRES && p95 > limit)
      failures.push(`${name}: p95 ${p95} ms over ${limit} ms`);
    if (POSTGRES) {
      queries.length = 0;
      await run();
      const captured = queries.filter((q) => /^\s*(select|with)/iu.test(q.sql));
      plans[name] = [];
      const client = await knex.client.acquireConnection();
      try {
        for (const query of captured) {
          const result = await client.query(
            `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) ${query.sql}`,
            query.bindings,
          );
          const text = (result.rows as { 'QUERY PLAN': string }[])
            .map((row) => row['QUERY PLAN'])
            .join('\n');
          plans[name].push(`${query.sql.slice(0, 160)}\n${text}`);
          if (/Seq Scan on (gl_entries|payment_ledger_entries)/u.test(text))
            seqScans[name] = (seqScans[name] ?? 0) + 1;
        }
      } finally {
        knex.client.releaseConnection(client);
      }
    }
  }
  // The groups of the aggregate are those of the invoice list (the invoice list is slower: it reads each invoice).
  const result = (await cases['R8 VAT return']!.run()) as Awaited<
    ReturnType<typeof computeVatReturn>
  >;
  const list = await taxStatement(
    ctx,
    { kind: 'sales', from: `${YEAR}-07-01`, to: `${YEAR}-07-31` },
    { unlimited: true, limit: 1 },
  );
  for (const group of list.groups)
    expect(result.sales.groups[group.group]).toMatchObject({
      invoices: group.invoices,
      taxable: group.taxable,
      tax: group.tax,
    });
  const out = process.env.ACCOUNTING_B16_PERF_OUT;
  if (out) {
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ report, plans }, null, 2));
  }
  report.seqScans = seqScans;
  console.log(JSON.stringify(report));
  expect(failures).toEqual([]);
});
