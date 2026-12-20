import { randomUUID } from 'node:crypto';

import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { call, connectionOf, create, send, step, type Row, type Session } from './accounting-fx-world.js';

/**
 * K57b, price by lot and by serial (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, điều phối đã chốt 2; ERPNext `use_batchwise_valuation`,
 * `SerialNoValuation`): an item priced by "Specific Identification" leaves at the price its lot was bought at, and the serials of a lot are
 * bought at the lot's price (one lot, one price), so an issue of one serial of each lot takes each one's own price. The books follow: the
 * stock account is credited with the sum of those prices, on the TT99 chart and on the TT133 chart.
 */
type Fixture = Parameters<typeof signIn>[0];
type Runner = (name: string, body: (context: { app: Application; testApp: Fixture }) => Promise<void>) => void;

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

export function defineSerialValuationTests(test: Runner, chart: 'vn_tt99_2025' | 'vn_tt133_2016'): void {
  interface World {
    admin: Session;
    item: string;
    plain: string;
    warehouse: string;
    counter: string;
  }
  let built: Promise<World> | undefined;
  const world = (app: Application, testApp: Fixture): Promise<World> => {
    built ??= (async () => {
      const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
      expect((await call(admin, '/accounting/charts/load', send({ template: chart }))).status).toBe(200);
      const year = Number(today.slice(0, 4));
      await create(admin, 'fiscalYear', { name: String(year), yearStartDate: `${year}-01-01`, yearEndDate: `${year}-12-31` });
      const mark = randomUUID().slice(0, 6);
      const query = app.container.resolve(databaseManagerToken).connection().query;
      const values = { disabled: '[]', enabled: JSON.stringify(['serialNumbers', 'batchExpiry', 'traceability']), version: Date.now() % 1_000_000_000, updatedAt: new Date() };
      const row = await query.selectFrom('featureToggles').select(['id']).where('id', '=', 'main').execute();
      if (row.length) await query.updateTable('featureToggles').set(values).where('id', '=', 'main').execute();
      else await query.insertInto('featureToggles').values({ id: 'main', ...values }).execute();
      const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
      const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
      const base = { uom, itemGroup };
      const item = await create(admin, 'item', {
        name: `Đích danh ${mark}`,
        ...base,
        valuationMethod: 'Specific Identification',
        hasBatchNo: true,
        hasSerialNo: true,
      });
      const plain = await create(admin, 'item', { name: `Thường ${mark}`, ...base, valuationMethod: 'Moving Average', hasSerialNo: true });
      const warehouse = await create(admin, 'warehouse', { name: `Kho ${mark}` });
      const knex = await connectionOf(app).client<Knex>();
      const counter = String((await knex('accounts').where({ account_number: '3388', is_group: false }).first('id')).id);
      return { admin, item, plain, warehouse, counter };
    })();
    return built;
  };

  const submit = async (w: World, type: 'receipt' | 'issue', line: Row): Promise<string> => {
    const made = await call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: { stockEntryType: `stock-entry-type-${type}`, postingDate: today },
        lines: { items: [{ values: { expenseAccount: w.counter, ...line } }] },
      }),
    );
    if (made.status !== 201) throw new Error(`save ${type}: ${made.status} ${JSON.stringify(made.body.error)}`);
    const id = made.body.data!.id;
    const done = await step(w.admin, 'stockEntry', id, 'submit');
    if (done.status !== 200) throw new Error(`submit ${type}: ${done.status} ${JSON.stringify(done.body.error)}`);
    return id;
  };

  /** What the books say about a voucher: the credit on the stock accounts (15x) and the debit on every other account. */
  const books = async (app: Application, id: string): Promise<{ stockCredit: number; otherDebit: number }> => {
    const knex = await connectionOf(app).client<Knex>();
    const rows = (await knex('gl_entries')
      .join('accounts', 'accounts.id', 'gl_entries.account')
      .where('gl_entries.voucher_no', id)
      .where('gl_entries.is_cancelled', false)
      .select('accounts.account_number as number', 'gl_entries.debit as debit', 'gl_entries.credit as credit')) as Row[];
    const stock = (row: Row) => String(row.number).startsWith('15');
    return {
      stockCredit: rows.filter(stock).reduce((sum, row) => sum + Number(row.credit), 0),
      otherDebit: rows.filter((row) => !stock(row)).reduce((sum, row) => sum + Number(row.debit), 0),
    };
  };

  test(`two lots bought at 100 and 150: an issue takes the price of each lot and the serials in it (${chart})`, async ({ app, testApp }) => {
    const w = await world(app, testApp);
    await submit(w, 'receipt', { itemCode: w.item, qty: 2, tWarehouse: w.warehouse, basicRate: 100, batchNo: 'DD-A', serialNo: 'A1\nA2' });
    await submit(w, 'receipt', { itemCode: w.item, qty: 2, tWarehouse: w.warehouse, basicRate: 150, batchNo: 'DD-B', serialNo: 'B1\nB2' });
    const knex = await connectionOf(app).client<Knex>();
    // One lot, one price: the dearer receipt into the cheaper lot is refused.
    const refused = await call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: { stockEntryType: 'stock-entry-type-receipt', postingDate: today },
        lines: { items: [{ values: { itemCode: w.item, qty: 1, tWarehouse: w.warehouse, basicRate: 120, batchNo: 'DD-A', serialNo: 'A3', expenseAccount: w.counter } }] },
      }),
    );
    expect(refused.status).toBe(201);
    const refusedId = refused.body.data!.id;
    const refusedStep = await step(w.admin, 'stockEntry', refusedId, 'submit');
    expect(refusedStep.status).toBe(400);
    expect((refusedStep.body.error as { reason?: string } | undefined)?.reason).toBe('ACCOUNTING_STOCK_BATCH_RATE');

    // Issue one serial of the dear lot: it leaves at 150, and the books credit the stock with 150.
    const outB = await submit(w, 'issue', { itemCode: w.item, qty: 1, sWarehouse: w.warehouse, batchNo: 'DD-B', serialNo: 'B2' });
    const sleB = await knex('stock_ledger_entries').where({ voucher_no: outB, item_code: w.item }).first('stock_value_difference', 'outgoing_rate');
    expect(Number(sleB.stock_value_difference)).toBeCloseTo(-150, 2);
    expect(await books(app, outB)).toEqual({ stockCredit: 150, otherDebit: 150 });
    // The cheap lot's serial leaves at 100, whatever the lot sold before.
    const outA = await submit(w, 'issue', { itemCode: w.item, qty: 1, sWarehouse: w.warehouse, batchNo: 'DD-A', serialNo: 'A1' });
    const sleA = await knex('stock_ledger_entries').where({ voucher_no: outA, item_code: w.item }).first('stock_value_difference');
    expect(Number(sleA.stock_value_difference)).toBeCloseTo(-100, 2);
    expect(await books(app, outA)).toEqual({ stockCredit: 100, otherDebit: 100 });
    // Each serial still carries the price it was bought at, and the status says where it went.
    const serials = (await knex('serial_nos').where({ item_code: w.item }).select('name', 'status', 'purchase_rate')) as Row[];
    const byName = new Map(serials.map((row) => [String(row.name), row]));
    expect(Number(byName.get('A2')!.purchase_rate)).toBe(100);
    expect(Number(byName.get('B1')!.purchase_rate)).toBe(150);
    expect(byName.get('B2')!.status).toBe('Consumed');
    expect(byName.get('A1')!.status).toBe('Consumed');
    expect(byName.get('B1')!.status).toBe('Active');
  });

  test(`an item not priced by lot keeps the moving average whatever its serials cost (${chart})`, async ({ app, testApp }) => {
    const w = await world(app, testApp);
    await submit(w, 'receipt', { itemCode: w.plain, qty: 1, tWarehouse: w.warehouse, basicRate: 100, serialNo: 'P1' });
    await submit(w, 'receipt', { itemCode: w.plain, qty: 1, tWarehouse: w.warehouse, basicRate: 200, serialNo: 'P2' });
    const out = await submit(w, 'issue', { itemCode: w.plain, qty: 1, sWarehouse: w.warehouse, serialNo: 'P2' });
    const knex = await connectionOf(app).client<Knex>();
    const sle = await knex('stock_ledger_entries').where({ voucher_no: out, item_code: w.plain }).first('stock_value_difference');
    // The average of 100 and 200 is 150, not the 200 the serial cost: the serials only follow the stock (VAS 02, one method).
    expect(Number(sle.stock_value_difference)).toBeCloseTo(-150, 2);
    expect(await books(app, out)).toEqual({ stockCredit: 150, otherDebit: 150 });
  });
}
