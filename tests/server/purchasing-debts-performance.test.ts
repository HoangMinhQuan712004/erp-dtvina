// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { insertPle } from '../../server/accounting/ledger-sql.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf } from './accounting-fx-world.js';
import { buildWorld, today } from './purchasing-cases.js';

/**
 * Payables of 50,000 invoices (.agents/rules/performance.md). The figures that count are PostgreSQL's
 * (`NOCOBASE_TEST_DB_DIALECT=postgres`); on SQLite the test only checks the sums.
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

const INVOICES = 50_000;
const SUPPLIERS = 500;

test('the payables screens of 50,000 invoices answer in time', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const knex = await connectionOf(app).client<Knex>();
  const [template] = (await knex('suppliers')
    .where({ id: w.supplier })
    .select('*')) as Record<string, unknown>[];
  const [account] = (await knex('accounts')
    .where({ account_number: '331' })
    .select('id')) as { id: string }[];
  const suppliers = Array.from({ length: SUPPLIERS }, (_, at) => ({
    ...template,
    id: `perf-s${at}`,
    name: `Nhà bán ${at}`,
    ...(template.code ? { code: `PERF${at}` } : {}),
  }));
  for (let at = 0; at < suppliers.length; at += 100)
    await knex('suppliers').insert(suppliers.slice(at, at + 100));
  const day = (offset: number) =>
    new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000)
      .toISOString()
      .slice(0, 10);
  const line = (at: number, voucher: string, type: string, amount: number) => ({
    id: `perf-${type}-${at}`,
    posting_date: day(-(at % 200)),
    account_type: 'payable',
    account: account.id,
    party_type: 'supplier',
    party: `perf-s${at % SUPPLIERS}`,
    due_date: day((at % 60) - 30),
    voucher_type: type,
    voucher_no: voucher,
    against_voucher_type: 'purchaseInvoice',
    against_voucher_no: `perf-i${at}`,
    amount,
    account_currency: 'VND',
    amount_in_account_currency: amount,
    delinked: false,
    is_provisional: false,
    outside_gl: false,
    created_at: new Date(),
  });
  const rows: Record<string, unknown>[] = [];
  for (let at = 0; at < INVOICES; at += 1) {
    rows.push(line(at, `perf-i${at}`, 'purchaseInvoice', 1_000_000));
    // Nine in ten are paid, as in a ledger that has been in use for a while.
    if (at % 10) rows.push(line(at, `perf-p${at}`, 'paymentEntry', -1_000_000));
  }
  const info = await knex('payment_ledger_entries').columnInfo();
  const known = (row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(row).filter(([key]) => key in info));
  for (let at = 0; at < rows.length; at += 500)
    await insertPle(connectionOf(app), rows.slice(at, at + 500).map(known));
  if (postgres) await knex.raw('ANALYZE');

  const measure = async (path: string) => {
    const times: number[] = [];
    let data: Record<string, unknown> = {};
    for (let run = 0; run < 5; run += 1) {
      const started = performance.now();
      const reply = await call(w.admin, path);
      times.push(performance.now() - started);
      expect(reply.status).toBe(200);
      data = reply.body.data as unknown as Record<string, unknown>;
    }
    times.sort((a, b) => a - b);
    process.stdout.write(
      `PERF ${path}: median ${Math.round(times[2])} ms, worst ${Math.round(times[4])} ms\n`,
    );
    if (postgres) expect(times[2]).toBeLessThan(300);
    return data;
  };
  const measureAll = async () => {
    const by = await measure('/purchasing/payables');
    await measure('/purchasing/payables?view=invoice&page=3');
    await measure('/purchasing/payables?search=nhà bán 12');
    await measure('/purchasing/suppliers/perf-s1/overview');
    await measure('/purchasing/home');
    return by;
  };
  const mostlyPaid = await measureAll();
  expect((mostlyPaid.totals as { debt: number }).debt).toBe(5_000 * 1_000_000);
  expect(mostlyPaid.total).toBe(SUPPLIERS / 10);
});
