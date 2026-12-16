import { randomUUID } from 'node:crypto';

import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { stockPeriodClosingServiceToken } from '../../server/stock/services.js';
import { call, connectionOf, create, glOf, send, step, type Row, type Session } from './accounting-fx-world.js';

/**
 * The closing of the period of a company that counts stock at the end of it (K1c), as one scenario both circulars run: an opening stock, a purchase, an
 * issue to account 642, a count at the end of March with 2 short, and the closing worked out by hand:
 *
 *   FIFO layers 10 at 100 (opening) and 20 at 120 (purchase); the issue of 25 takes 10 at 100 and 15 at 120; the count of 3 against 5 takes 2 at 120.
 *   closing 3 at 120 = 360; issued value = 1000 + 2400 − 360 = 3040 for 27 units; the issue voucher shows 25 of them = 25 × 3040 / 27 = 2814.81 → 2815 to 642;
 *   the 225 that no voucher shows goes to the account of the kind of stock (632 for goods).
 */
export interface Scenario {
  admin: Session;
  app: Application;
  year: number;
  first: string;
  last: string;
  item: string;
  warehouse: string;
  /** The number of the account the issue voucher names (642 or a child of it). */
  use: string;
  closing: string;
  receipt: string;
  issue: string;
  count: string;
}

const accountId = async (app: Application, number: string): Promise<string> => {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts').where({ is_group: false }).where('account_number', 'like', `${number}%`).orderBy('account_number').first('id');
  if (!row) throw new Error(`No account ${number}`);
  return String(row.id);
};

const numberOfAccount = async (app: Application, id: string): Promise<string> => {
  const knex = await connectionOf(app).client<Knex>();
  return String((await knex('accounts').where({ id }).first('account_number'))!.account_number);
};

/** The entries of a voucher as `number D amount` / `number C amount`, sorted; cancelled rows left out. */
export async function entriesOf(app: Application, id: string): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const out: string[] = [];
  for (const row of (await glOf(app, id)) as Row[]) {
    if (row.isCancelled === true || row.isCancelled === 1) continue;
    const account = await knex('accounts').where({ id: String(row.account) }).first('account_number');
    const debit = Number(row.debit ?? 0);
    const credit = Number(row.credit ?? 0);
    out.push(`${String(account?.account_number)} ${debit ? `D ${debit}` : `C ${credit}`}`);
  }
  return out.sort();
}

export async function runClosing(app: Application, id: string): Promise<void> {
  const knex = await connectionOf(app).client<Knex>();
  const service = app.container.resolve(stockPeriodClosingServiceToken);
  const state = await knex('stock_period_closings').where({ id }).first('run_status');
  if (state?.run_status === 'Draft' || state?.run_status === 'Failed') await service.request(id, null);
  for (let turn = 0; turn < 100; turn += 1) {
    await service.runPending();
    const row = await knex('stock_period_closings').where({ id }).first('run_status');
    if (row?.run_status === 'Completed' || row?.run_status === 'Failed') return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The closing did not finish.');
}

export async function buildScenario(app: Application, testApp: Parameters<typeof signIn>[0], chart: string): Promise<Scenario> {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect((await call(admin, '/accounting/charts/load', send({ template: chart }))).status).toBe(200);
  const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()).slice(0, 4)) - 1;
  await create(admin, 'fiscalYear', { name: String(year), yearStartDate: `${year}-01-01`, yearEndDate: `${year}-12-31` });
  const knex = await connectionOf(app).client<Knex>();
  await knex('companies').where({ id: 'main' }).update({ inventory_accounting_method: 'periodic' });
  const mark = randomUUID().slice(0, 6);
  const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
  const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
  const warehouse = await create(admin, 'warehouse', { name: `Kho ${mark}` });
  const item = await create(admin, 'item', { name: `Hàng ${mark}`, uom, itemGroup, valuationMethod: 'FIFO' });
  const first = `${year}-03-01`;
  const last = `${year}-03-31`;
  const at = (postingDate: string, postingTime: string) => ({ postingDate, postingTime, setPostingTime: true });
  const useAccount = await accountId(app, '642');
  const submitted = async (type: string, body: Row): Promise<string> => {
    const made = await call(admin, `/documents/${type}/records`, send(body));
    expect(made.status).toBe(201);
    const id = made.body.data!.id;
    expect((await step(admin, type, id, 'submit')).status).toBe(200);
    return id;
  };
  // A company that counts at the end of the period carries the stock it opens with in the books by the balance of its stock account (an opening
  // journal; the opening stock voucher writes no entry): without it 156 would go below zero when the closing takes the opening out of it.
  await submitted('journalEntry', {
    values: { postingDate: `${year}-02-28` },
    lines: {
      accounts: [
        { values: { account: await accountId(app, '156'), debitInAccountCurrency: 1000, creditInAccountCurrency: 0 } },
        { values: { account: await accountId(app, '3388'), debitInAccountCurrency: 0, creditInAccountCurrency: 1000 } },
      ],
    },
  });
  await submitted('stockReconciliation', {
    values: { purpose: 'openingStock', ...at(first, '00:30:00') },
    lines: { items: [{ values: { itemCode: item, warehouse, qty: 10, valuationRate: 100 } }] },
  });
  const receipt = await submitted('stockEntry', {
    values: { stockEntryType: 'stock-entry-type-receipt', ...at(`${year}-03-10`, '10:00:00') },
    lines: { items: [{ values: { itemCode: item, qty: 20, tWarehouse: warehouse, basicRate: 120, expenseAccount: await accountId(app, '3388') } }] },
  });
  const issue = await submitted('stockEntry', {
    values: { stockEntryType: 'stock-entry-type-issue', ...at(`${year}-03-15`, '10:00:00') },
    lines: { items: [{ values: { itemCode: item, qty: 25, sWarehouse: warehouse, expenseAccount: useAccount } }] },
  });
  const count = await submitted('stockReconciliation', {
    values: { purpose: 'stockReconciliation', ...at(last, '23:00:00') },
    lines: { items: [{ values: { itemCode: item, warehouse, qty: 3 } }] },
  });
  const made = await call(admin, '/documents/stockPeriodClosing/records', send({ values: { periodKind: 'month', startDate: first, endDate: last } }));
  expect(made.status).toBe(201);
  return { admin, app, year, first, last, item, warehouse, use: await numberOfAccount(app, useAccount), closing: made.body.data!.id, receipt, issue, count };
}
