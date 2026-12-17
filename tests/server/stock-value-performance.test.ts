// @vitest-environment node
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { spreadValueChange } from '../../server/stock/spread.js';
import { connectionOf } from './accounting-fx-world.js';
import { newItem, test, world } from './stock-value-world.js';

/**
 * One call of `spreadValueChange` for an item with 50.000 ledger rows (a few hundred on SQLite, where only the answers are checked):
 * the oldest receipt (long gone, every later row is read for who took it), the newest (still there), and once for rows written before
 * the layers carried their receipt. Every run is rolled back. Run it with `NOCOBASE_TEST_DB_DIALECT=postgres`.
 */
const POSTGRES =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const ROWS = POSTGRES ? 50_000 : 200;
const RUNS = POSTGRES ? 9 : 2;
const ROLLBACK = 'rolled back after measuring';

test('a value change of an item with a long ledger is shared fast', async ({
  app,
  testApp,
}) => {
  const w = await world(testApp, app);
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();
  const service = app.container.resolve(stockLedgerServiceToken);
  const perPair = ROWS / 2;
  const start = Date.UTC(2026, 0, 1);

  /** Receipts of 10 at 100, each taken whole by the next row, except the last one. */
  async function seed(method: string, tagged: boolean): Promise<string> {
    const item = await newItem(app, w, method);
    for (const [index, warehouse] of [w.a, w.b].entries()) {
      const rows: Record<string, unknown>[] = [];
      for (let s = 1; s <= perPair - 1; s += 1) {
        const incoming = s % 2 === 1;
        const id = `${item.slice(0, 20)}-${index}-${s}`;
        const source = `${item.slice(0, 20)}-${index}-${s - 1}`;
        const at = new Date(start + s * 600_000);
        rows.push({
          id,
          item_code: item,
          warehouse,
          posting_date: at.toISOString().slice(0, 10),
          posting_time: at.toISOString().slice(11, 19),
          posting_datetime: at,
          voucher_type: 'stockEntry',
          voucher_no: `${item.slice(0, 20)}-${index}-v${s}`,
          voucher_detail_no: 'd',
          actual_qty: incoming ? 10 : -10,
          incoming_rate: incoming ? 100 : 0,
          outgoing_rate: incoming ? 0 : 100,
          qty_after_transaction: incoming ? 10 : 0,
          valuation_rate: 100,
          stock_value: incoming ? 1000 : 0,
          stock_value_difference: incoming ? 1000 : -1000,
          stock_queue:
            method === 'FIFO'
              ? JSON.stringify(
                  incoming ? [tagged ? [10, 100, id] : [10, 100]] : [],
                )
              : null,
          consumed_layers:
            method === 'FIFO' && tagged && !incoming
              ? JSON.stringify([[source, 10]])
              : null,
          is_cancelled: false,
          recalculate_rate: false,
          is_adjustment_entry: false,
          has_batch_no: false,
          has_serial_no: false,
          auto_created_serial_and_batch_bundle: false,
          seq: s,
          created_at: at,
          is_provisional_rate: false,
        });
      }
      for (let at = 0; at < rows.length; at += POSTGRES ? 1000 : 25)
        await knex('stock_ledger_entries').insert(
          rows.slice(at, at + (POSTGRES ? 1000 : 25)),
        );
      await knex('stock_bins').insert({
        id: `${item.slice(0, 20)}-bin${index}`,
        item_code: item,
        warehouse,
        actual_qty: 10,
        projected_qty: 0,
        valuation_rate: 100,
        stock_value: 1000,
        last_seq: perPair - 1,
        updated_at: new Date(),
      });
    }
    if (POSTGRES) await knex.raw('ANALYZE stock_ledger_entries');
    return item;
  }

  async function measure(
    item: string,
    receipt: number,
    runs: number,
  ): Promise<number> {
    const times: number[] = [];
    for (let run = 0; run < runs; run += 1) {
      const begun = performance.now();
      await expect(
        connection.transaction(async (tx) => {
          const result = await spreadValueChange(tx, service, {
            voucher: { voucherType: 'changeTest', voucherId: 'perf' },
            postingDate: '2026-12-01',
            lines: [
              {
                receipt: {
                  voucherType: 'stockEntry',
                  voucherId: `${item.slice(0, 20)}-0-v${receipt}`,
                  detailNo: 'd',
                },
                amount: 500,
              },
            ],
          });
          expect(result.lines[0].toStock + result.lines[0].toIssued).toBe(500);
          throw new Error(ROLLBACK);
        }),
      ).rejects.toThrow(ROLLBACK);
      times.push(performance.now() - begun);
    }
    return times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!;
  }

  const report: Record<string, number> = {};
  for (const method of ['FIFO', 'Moving Average']) {
    const item = await seed(method, true);
    report[`${method}, oldest receipt`] = await measure(item, 1, RUNS);
    report[`${method}, newest receipt`] = await measure(
      item,
      perPair - 1,
      RUNS,
    );
  }
  const old = await seed('FIFO', false);
  const once = await measure(old, perPair - 1, 1);
  process.stdout.write(
    `\n${ROWS} rows, median ms: ${JSON.stringify(report)}\nfirst change of rows without receipt tags: ${once.toFixed(0)} ms\n`,
  );
  if (POSTGRES)
    for (const [name, ms] of Object.entries(report))
      expect([name, ms < 300]).toEqual([name, true]);
});
