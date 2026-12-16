// @vitest-environment node
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { balanceReport, ledgerReport } from '../../server/stock/reports.js';
import { EVERYTHING } from '../../server/stock/reports-shared.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

/**
 * K3 on PostgreSQL (a few hundred rows on SQLite, where only the answers are checked): Sổ kho and Tồn kho on a stock ledger of 400.000
 * rows (2.000 items in 5 warehouses, 40 movements each). The page of Sổ kho over a month, the card of one pair, Tồn kho today by item and
 * by warehouse, and Tồn kho on a past day (read from the ledger). Every statement of one run is explained; a sequential scan of the
 * ledger is listed in the output. Run it with `NOCOBASE_TEST_DB_DIALECT=postgres` (accounting.md, "The ledger suite on PostgreSQL").
 */
const POSTGRES =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const ITEMS = POSTGRES ? 2000 : 20;
const WAREHOUSES = 5;
const PER_PAIR = POSTGRES ? 40 : 8;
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

test('Sổ kho and Tồn kho on a large stock ledger: time, statements, plans', async ({
  app,
  testApp,
}) => {
  void testApp;
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();
  const now = new Date();
  const day = POSTGRES
    ? "(date '" + YEAR + "-01-01' + (s * 8))"
    : `date('${YEAR}-01-01', '+' || (s * 8) || ' days')`;

  if (POSTGRES) {
    // Movement s of a pair: every fourth is an issue of 5, the others receive 10, all at the rate 100 (so the balance is closed-form).
    await knex.raw(
      `INSERT INTO stock_ledger_entries
         (id, item_code, warehouse, posting_date, posting_time, posting_datetime, voucher_type, voucher_no, voucher_number,
          actual_qty, incoming_rate, outgoing_rate, qty_after_transaction, valuation_rate, stock_value, stock_value_difference,
          is_cancelled, recalculate_rate, is_adjustment_entry, has_batch_no, has_serial_no, auto_created_serial_and_batch_bundle,
          seq, created_at, is_provisional_rate)
       SELECT 'perf-' || i || '-' || w || '-' || s,
              'item-' || lpad(i::text, 5, '0'), 'wh-' || w,
              ${day}, '09:00:00', ${day} + time '09:00', 'stockEntry', 'perf-' || (s * 2000 + (i % 2000)), 'PNK-' || (s * 2000 + (i % 2000)),
              CASE WHEN s % 4 = 0 THEN -5 ELSE 10 END, 100, 100,
              10 * (s - s / 4) - 5 * (s / 4), 100, (10 * (s - s / 4) - 5 * (s / 4)) * 100,
              CASE WHEN s % 4 = 0 THEN -500 ELSE 1000 END,
              false, false, false, false, false, false,
              s, ?, (s = ${PER_PAIR} AND i % 50 = 0)
         FROM generate_series(1, ${ITEMS}) i, generate_series(1, ${WAREHOUSES}) w, generate_series(1, ${PER_PAIR}) s`,
      [now],
    );
    await knex.raw(
      `INSERT INTO stock_bins (id, item_code, warehouse, actual_qty, projected_qty, valuation_rate, stock_value, last_seq, updated_at)
       SELECT 'bin-' || i || '-' || w, 'item-' || lpad(i::text, 5, '0'), 'wh-' || w,
              10 * (${PER_PAIR} - ${PER_PAIR} / 4) - 5 * (${PER_PAIR} / 4), 0, 100,
              (10 * (${PER_PAIR} - ${PER_PAIR} / 4) - 5 * (${PER_PAIR} / 4)) * 100, ${PER_PAIR}, ?
         FROM generate_series(1, ${ITEMS}) i, generate_series(1, ${WAREHOUSES}) w`,
      [now],
    );
    await knex.raw('ANALYZE stock_ledger_entries');
    await knex.raw('ANALYZE stock_bins');
  } else {
    const rows: Record<string, unknown>[] = [];
    const bins: Record<string, unknown>[] = [];
    for (let i = 1; i <= ITEMS; i += 1)
      for (let w = 1; w <= WAREHOUSES; w += 1) {
        let qty = 0;
        for (let s = 1; s <= PER_PAIR; s += 1) {
          const change = s % 4 === 0 ? -5 : 10;
          qty += change;
          const date = new Date(Date.UTC(YEAR, 0, 1 + s * 8))
            .toISOString()
            .slice(0, 10);
          rows.push({
            id: `perf-${i}-${w}-${s}`,
            item_code: `item-${String(i).padStart(5, '0')}`,
            warehouse: `wh-${w}`,
            posting_date: date,
            posting_time: '09:00:00',
            posting_datetime: `${date}T09:00:00.000Z`,
            voucher_type: 'stockEntry',
            voucher_no: `perf-${s * 2000 + i}`,
            voucher_number: `PNK-${s * 2000 + i}`,
            actual_qty: change,
            incoming_rate: 100,
            outgoing_rate: 100,
            qty_after_transaction: qty,
            valuation_rate: 100,
            stock_value: qty * 100,
            stock_value_difference: change * 100,
            is_cancelled: false,
            recalculate_rate: false,
            is_adjustment_entry: false,
            has_batch_no: false,
            has_serial_no: false,
            auto_created_serial_and_batch_bundle: false,
            seq: s,
            created_at: now,
            is_provisional_rate: false,
          });
        }
        bins.push({
          id: `bin-${i}-${w}`,
          item_code: `item-${String(i).padStart(5, '0')}`,
          warehouse: `wh-${w}`,
          actual_qty: qty,
          projected_qty: 0,
          valuation_rate: 100,
          stock_value: qty * 100,
          last_seq: PER_PAIR,
          updated_at: now,
        });
      }
    for (let at = 0; at < rows.length; at += 50)
      await knex('stock_ledger_entries').insert(rows.slice(at, at + 50));
    await knex('stock_bins').insert(bins);
  }

  const pairQty =
    10 * (PER_PAIR - Math.floor(PER_PAIR / 4)) - 5 * Math.floor(PER_PAIR / 4);
  const from = `${YEAR}-03-01`;
  const to = `${YEAR}-03-31`;
  const item = 'item-00007';
  const queries: { sql: string; bindings: unknown[] }[] = [];
  knex.on('query', (data: { sql: string; bindings?: unknown[] }) =>
    queries.push({ sql: data.sql, bindings: data.bindings ?? [] }),
  );
  const cases: Record<string, { limit: number; run: () => Promise<unknown> }> =
    {
      'K1 Sổ kho, all items, one month, page of 50': {
        limit: 300,
        run: () =>
          ledgerReport(connection, {
            from,
            to,
            offset: 0,
            limit: 50,
            reach: EVERYTHING,
          }),
      },
      'K2 Sổ kho, the card of one pair, the year': {
        limit: 150,
        run: () =>
          ledgerReport(connection, {
            from: `${YEAR}-01-01`,
            to: `${YEAR}-12-31`,
            item,
            warehouse: 'wh-2',
            offset: 0,
            limit: 50,
            reach: EVERYTHING,
          }),
      },
      'K3 Tồn kho today, by item, page of 50': {
        limit: 300,
        run: () =>
          balanceReport(connection, {
            view: 'item',
            offset: 0,
            limit: 50,
            reach: EVERYTHING,
          }),
      },
      'K4 Tồn kho today, by warehouse': {
        limit: 600,
        run: () =>
          balanceReport(connection, {
            view: 'warehouse',
            offset: 0,
            limit: 50,
            reach: EVERYTHING,
          }),
      },
      'K5 Tồn kho on a past day, by item, page of 50': {
        limit: 800,
        run: () =>
          balanceReport(connection, {
            view: 'item',
            asOf: `${YEAR}-04-30`,
            offset: 0,
            limit: 50,
            reach: EVERYTHING,
          }),
      },
    };
  const report: Record<string, unknown> = {
    ledgerRows: ITEMS * WAREHOUSES * PER_PAIR,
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
          plans[name].push(`${query.sql.slice(0, 200)}\n${text}`);
          if (/Seq Scan on stock_ledger_entries/u.test(text))
            seqScans[name] = (seqScans[name] ?? 0) + 1;
        }
      } finally {
        knex.client.releaseConnection(client);
      }
    }
  }

  // The answers: the figures worked out from the closed form of the data.
  const card = await ledgerReport(connection, {
    from: `${YEAR}-01-01`,
    to: `${YEAR}-12-31`,
    item,
    warehouse: 'wh-2',
    offset: 0,
    limit: 200,
    reach: EVERYTHING,
  });
  expect(card.mode).toBe('the');
  expect(card.card?.closingQty).toBe(pairQty);
  expect(card.card?.closingValue).toBe(pairQty * 100);
  const today = await balanceReport(connection, {
    view: 'item',
    offset: 0,
    limit: 50,
    reach: EVERYTHING,
  });
  expect(today.strip.value).toBe(ITEMS * WAREHOUSES * pairQty * 100);
  expect(today.strip.pairs).toBe(ITEMS * WAREHOUSES);
  // The ledger on the last day gives the bins' figure.
  const past = await balanceReport(connection, {
    view: 'item',
    asOf: `${YEAR + 1}-12-31`,
    offset: 0,
    limit: 50,
    reach: EVERYTHING,
  });
  expect(past.strip.value).toBe(today.strip.value);

  const out = process.env.STOCK_K3_PERF_OUT;
  if (out) {
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ report, plans }, null, 2));
  }
  report.seqScans = seqScans;
  console.log(JSON.stringify(report));
  expect(failures).toEqual([]);
});
