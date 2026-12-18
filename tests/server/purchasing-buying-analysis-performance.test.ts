// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf } from './accounting-fx-world.js';
import { approve, buildWorld, newItem, today } from './purchasing-cases.js';

/**
 * The analysis and the item history of purchases at the size of a company that buys every day: 50 suppliers, 500 items,
 * 12 months, 6,000 invoices of 4 lines (24,000 lines), on PostgreSQL only (`NOCOBASE_TEST_DB_DIALECT=postgres`). Each way of
 * reading the analysis is one grouped statement, so the statements stay at a fixed number (the session check, the grouped
 * read and the names of the rows) however many rows there are. Elsewhere the test does nothing. The times and statements are
 * written to the file named by `REPORT_TIMINGS_OUT`, when set.
 */

const postgres =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

/** `count` copies of the row `where` picks, each with the expressions of `over` for the columns named; `n` is the copy number. */
async function clone(
  knex: Knex,
  table: string,
  where: string,
  count: number,
  over: Record<string, string>,
): Promise<void> {
  const columns = (
    await knex.raw(
      `select column_name from information_schema.columns where table_schema = current_schema() and table_name = ? order by ordinal_position`,
      [table],
    )
  ).rows.map((row: { column_name: string }) => row.column_name);
  const list = columns.map((name: string) => `"${name}"`).join(', ');
  const values = columns
    .map((name: string) => over[name] ?? `t."${name}"`)
    .join(', ');
  await knex.raw(
    `insert into "${table}" (${list}) select ${values} from "${table}" t, generate_series(1, ?) n where ${where}`,
    [count],
  );
}

test('timing of the analysis at 50 suppliers, 500 items and 12 months', async ({
  app,
  testApp,
}) => {
  if (!postgres) return;
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const knex = await connectionOf(app).client<Knex>();
  const made = await call(w.admin, '/documents/purchaseInvoice/records', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      values: {
        supplier: w.supplier,
        postingDate: today,
        billDate: today,
        billNo: 'HD-1',
        dueDate: today,
      },
      lines: {
        items: [{ values: { itemCode: item, qty: 2, rate: 1100 } }],
        taxes: [],
      },
    }),
  });
  const invoice = made.body.data!.id;
  await approve(w, 'purchaseInvoice', invoice);

  // 499 more items and 49 more suppliers, copies of the real ones.
  await clone(knex, 'items', `t.id = '${item}'`, 499, {
    id: `md5('it' || n::text)`,
    code: `'PERF-' || n::text`,
    name: `'Hàng hiệu năng ' || n::text`,
    search_text: `'|perf ' || n::text || '|'`,
  });
  await clone(knex, 'suppliers', `t.id = '${w.supplier}'`, 49, {
    id: `md5('sp' || n::text)`,
    code: `'NCC-' || n::text`,
    name: `'Nhà cung cấp ' || n::text`,
    search_text: `'|ncc ' || n::text || '|'`,
  });
  const supplierOf = (x: string) =>
    `(case when (${x}) = 0 then '${w.supplier}' else md5('sp' || (${x})::text) end)`;
  const itemOf = (x: string) =>
    `(case when (${x}) = 0 then '${item}' else md5('it' || (${x})::text) end)`;
  const heads = 6000;
  await clone(knex, 'purchase_invoices', `t.id = '${invoice}'`, heads, {
    id: `md5('pi' || n::text)`,
    number: `'PI-' || n::text`,
    bill_no: `'HD-' || n::text`,
    supplier: supplierOf('n % 50'),
    posting_date: `(date_trunc('month', date '${today}') - ((n % 12)::text || ' months')::interval + interval '14 days')::date`,
  });
  const columns = (
    await knex.raw(
      `select column_name from information_schema.columns where table_schema = current_schema() and table_name = 'purchase_invoice_items' order by ordinal_position`,
    )
  ).rows.map((row: { column_name: string }) => row.column_name);
  const list = columns.map((name: string) => `"${name}"`).join(', ');
  const values = columns
    .map((name: string) =>
      name === 'id'
        ? `md5('pil' || n::text || '-' || k::text)`
        : name === 'document_id'
          ? `md5('pi' || n::text)`
          : name === 'sort'
            ? 'k'
            : name === 'item_code'
              ? itemOf('(n * 7 + k) % 500')
              : `t."${name}"`,
    )
    .join(', ');
  await knex.raw(
    `insert into "purchase_invoice_items" (${list}) select ${values} from "purchase_invoice_items" t, generate_series(1, ?) n, generate_series(1, 4) k where t.document_id = '${invoice}'`,
    [heads],
  );
  await knex.raw('analyze');

  let statements = 0;
  knex.on('query', () => {
    statements += 1;
  });
  const lines: string[] = [];
  const measure = async (name: string, query: string) => {
    statements = 0;
    const started = performance.now();
    const reply = await call(w.admin, `/purchasing/reports/${name}${query}`);
    const ms = Math.round(performance.now() - started);
    expect(reply.status).toBe(200);
    const data = reply.body.data as unknown as {
      total: number;
      rows: unknown[];
      columns: string[];
    };
    lines.push(
      `${name}${query}: ${ms} ms, ${statements} statements (incl. the session check), ${data.rows.length} rows of ${data.total}, ${data.columns?.length ?? 0} columns`,
    );
    return { ms, statements, data };
  };
  await measure('analysis', '?by=supplier');
  const results = [
    await measure('analysis', '?by=supplier'),
    await measure('analysis', '?by=item'),
    await measure('analysis', '?by=item&period=quarter'),
    await measure('analysis', '?by=itemGroup'),
    await measure('analysis', '?by=supplierGroup'),
    await measure('analysis', '?by=item&measure=qty'),
    await measure('analysis', '?by=item&period=year&docType=purchaseOrder'),
    await measure('itemHistory', ''),
    await measure('itemHistory', '?limit=500'),
  ];
  expect(results[0]?.data.total).toBe(50);
  expect(results[1]?.data.total).toBe(500);
  expect(results[0]?.data.columns).toHaveLength(12);
  expect(results[7]?.data.total).toBe(500);
  if (process.env.REPORT_TIMINGS_OUT)
    writeFileSync(process.env.REPORT_TIMINGS_OUT, `${lines.join('\n')}\n`);
  for (const result of results) {
    expect(result.ms).toBeLessThan(3000);
    expect(result.statements).toBeLessThanOrEqual(24);
  }
});
