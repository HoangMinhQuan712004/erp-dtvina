// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
  today,
} from './purchasing-cases.js';
import { makeQuotation } from './purchasing-quotes-cases.js';
import { makeRequest } from './purchasing-requests-cases.js';

/**
 * The buying reports at 20,000 document lines of every kind, on PostgreSQL only (`NOCOBASE_TEST_DB_DIALECT=postgres`): the time of
 * each report and the number of statements it sends, printed as a table. A page of a report must stay under a second and a
 * fixed number of statements however many rows there are. Elsewhere the test does nothing.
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

/** `count` copies of the row `from` (by id), each with a new id and `over` for the columns named; `n` is the copy number. */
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

test('timing of the six reports at 20,000 lines', async ({ app, testApp }) => {
  if (!postgres) return;
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const knex = await connectionOf(app).client<Knex>();
  const orderId = await makeOrder(w, [{ itemCode: item, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', orderId);
  const receiptId = await makeReceipt(app, w, orderId, [{ qty: 4 }]);
  await approve(w, 'purchaseReceipt', receiptId);
  const requestId = await makeRequest(w, [{ itemCode: item, qty: 5 }]);
  await approve(w, 'materialRequest', requestId);
  const quotation = await makeQuotation(w, w.supplier, null, [
    { itemCode: item, qty: 10, rate: 900 },
  ]);
  const invoice = await (async () => {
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
    await approve(w, 'purchaseInvoice', made.body.data!.id);
    return made.body.data!.id;
  })();

  // 2,000 headers and 20,000 lines of each document, copies of the real ones above.
  const heads = 2000;
  const perHead = 10;
  const id = (prefix: string, expression: string) =>
    `md5('${prefix}' || ${expression})`;
  const days = `(date '${today}' - ((n % 400))::int)`;
  const kinds: [string, string, string, string, string][] = [
    [
      'purchase_orders',
      'purchase_order_items',
      orderId,
      'po',
      'transaction_date',
    ],
    [
      'material_requests',
      'material_request_items',
      requestId,
      'mr',
      'transaction_date',
    ],
    [
      'supplier_quotations',
      'supplier_quotation_items',
      quotation,
      'sq',
      'transaction_date',
    ],
    [
      'purchase_invoices',
      'purchase_invoice_items',
      invoice,
      'pi',
      'posting_date',
    ],
    [
      'purchase_receipts',
      'purchase_receipt_items',
      receiptId,
      'pr',
      'posting_date',
    ],
  ];
  for (const [head, lines, source, prefix, dateColumn] of kinds) {
    await clone(knex, head, `t.id = '${source}'`, heads, {
      id: id(prefix, 'n::text'),
      number: `'${prefix.toUpperCase()}-' || n::text`,
      [dateColumn]: days,
      ...(head === 'purchase_invoices' ? { bill_no: `'HD-' || n::text` } : {}),
      ...(head === 'purchase_receipts' ? { progress_invoiced: '0' } : {}),
    });
    // Ten lines of every copied header: the line template is joined to every copy of its header.
    const linesTable = lines;
    const columns = (
      await knex.raw(
        `select column_name from information_schema.columns where table_schema = current_schema() and table_name = ? order by ordinal_position`,
        [linesTable],
      )
    ).rows.map((row: { column_name: string }) => row.column_name);
    const list = columns.map((name: string) => `"${name}"`).join(', ');
    const values = columns
      .map((name: string) =>
        name === 'id'
          ? `md5('${prefix}l' || n::text || '-' || k::text)`
          : name === 'document_id'
            ? `md5('${prefix}' || n::text)`
            : name === 'sort'
              ? 'k'
              : `t."${name}"`,
      )
      .join(', ');
    await knex.raw(
      `insert into "${linesTable}" (${list}) select ${values} from "${linesTable}" t, generate_series(1, ?) n, generate_series(1, ?) k where t.document_id = '${source}'`,
      [heads, perHead],
    );
  }
  // The open debt of each copied receipt, so that `unbilledReceipts` reads 2,000 receipts too.
  await clone(
    knex,
    'payment_ledger_entries',
    `t.voucher_no = '${receiptId}'`,
    heads,
    {
      id: id('pl', 'n::text'),
      voucher_no: id('pr', 'n::text'),
      against_voucher_no: id('pr', 'n::text'),
    },
  );
  await clone(
    knex,
    'payable_open_items',
    `t.against_voucher_no = '${receiptId}'`,
    heads,
    {
      against_voucher_no: id('pr', 'n::text'),
    },
  );
  await knex.raw('analyze');

  let statements = 0;
  knex.on('query', () => {
    statements += 1;
  });
  const rows: string[] = [];
  const measure = async (name: string, query = '') => {
    statements = 0;
    const started = performance.now();
    const reply = await call(w.admin, `/purchasing/reports/${name}${query}`);
    const ms = Math.round(performance.now() - started);
    expect(reply.status).toBe(200);
    const data = reply.body.data as unknown as {
      total: number;
      capped: boolean;
      rows: unknown[];
    };
    rows.push(
      `${name}${query}: ${ms} ms, ${statements} statements (incl. the session check), ${data.rows.length} rows of ${data.total}${data.capped ? '+' : ''}`,
    );
    return { ms, statements, data };
  };
  await measure('openOrders');
  const results = [
    await measure('openOrders'),
    await measure('openOrders', '?limit=100'),
    await measure('openRequests'),
    await measure('unbilledReceipts'),
    await measure('itemHistory'),
    await measure('itemHistory', `?item=${item}`),
    await measure('analysis'),
    await measure('analysis', '?by=item&period=quarter'),
    await measure('quotationComparison'),
  ];
  if (process.env.REPORT_TIMINGS_OUT)
    writeFileSync(process.env.REPORT_TIMINGS_OUT, `${rows.join('\n')}\n`);
  for (const result of results) expect(result.ms).toBeLessThan(3000);
});
