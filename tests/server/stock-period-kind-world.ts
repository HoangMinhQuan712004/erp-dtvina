import { randomUUID } from 'node:crypto';

import { DEFAULT_ADMIN_CREDENTIALS, signIn } from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { stockLedgerServiceToken } from '../../server/stock/ledger.js';
import { RepostService } from '../../server/stock/repost.js';
import { stockPeriodServiceToken } from '../../server/stock/services.js';
import { call, connectionOf, create, send, type Session } from './accounting-fx-world.js';

/**
 * Loại công ty, đợt 3: the world of the tests of the period of the average price. One item kept by `Weighted Average (Period)`, one warehouse, the
 * example B9 of docs/design/kho-fields/k7-chat-luong-chot-ky-tai-san.md (100 in at 10.000, 200 in at 11.000, 100 in at 13.000, 150 out, 120 out)
 * written on the days of April and May 2026, so a fiscal year that starts on 01/04 puts both months into its first quarter.
 */
export interface KindWorld {
  admin: Session;
  warehouse: string;
  item: string;
}

export async function kindWorld(
  testApp: Parameters<typeof signIn>[0],
  app: Application,
  fiscalYears: readonly { name: string; start: string; end: string }[] = [],
): Promise<KindWorld> {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (await call(admin, '/accounting/charts/load', send({ template: 'vn_tt99_2025' }))).status,
  ).toBe(200);
  const knex = await connectionOf(app).client<Knex>();
  const stock = await knex('accounts').where('account_number', '155').first('id');
  if (stock) await knex('companies').where('id', 'main').update({ default_inventory_account: stock.id });
  for (const year of fiscalYears)
    await create(admin, 'fiscalYear', {
      name: year.name,
      yearStartDate: year.start,
      yearEndDate: year.end,
    });
  const mark = randomUUID().slice(0, 6);
  const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
  const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
  return {
    admin,
    warehouse: await create(admin, 'warehouse', { name: `Kho ${mark}` }),
    item: await create(admin, 'item', {
      name: `Bình quân kỳ ${mark}`,
      uom,
      itemGroup,
      valuationMethod: 'Weighted Average (Period)',
    }),
  };
}

export async function post(
  app: Application,
  world: KindWorld,
  id: string,
  postingDate: string,
  qty: number,
  rate = 0,
  time = '10:00:00',
) {
  const service = app.container.resolve(stockLedgerServiceToken);
  return connectionOf(app).transaction((tx) =>
    service.post(tx, {
      voucherType: 'stockTest',
      voucherId: id,
      postingDate,
      postingTime: time,
      entries: [{ itemCode: world.item, warehouse: world.warehouse, actualQty: qty, incomingRate: rate }],
    }),
  );
}

export async function settle(app: Application) {
  const repost = new RepostService({ database: () => connectionOf(app) });
  const knex = await connectionOf(app).client<Knex>();
  for (let turn = 0; turn < 200; turn += 1) {
    await repost.runPending();
    const open = await knex('repost_item_valuations').whereIn('status', ['Queued', 'In Progress']).first('id');
    if (!open) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The repost orders did not finish.');
}

export const rowsOf = async (app: Application, item: string) =>
  (await connectionOf(app).client<Knex>())('stock_ledger_entries')
    .where({ item_code: item, is_cancelled: false })
    .orderBy('posting_datetime')
    .orderBy('seq');

export async function close(app: Application, period: string) {
  const service = app.container.resolve(stockPeriodServiceToken);
  // A close waits for the repost orders of the days it covers: let the ones the writes made finish first.
  await settle(app);
  await service.request(period, null);
  for (let turn = 0; turn < 400; turn += 1) {
    await service.runPending();
    const view = await service.get(period);
    if (view.status === 'Closed' || view.status === 'Failed') break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await settle(app);
  const view = await service.get(period);
  if (view.status !== 'Closed') throw new Error(`period ${period}: ${JSON.stringify(view)}`);
  return view;
}

/** The example B9: the receipts and issues, on days of April (T1) and May (T2) 2026. */
export async function postB9(app: Application, world: KindWorld) {
  await post(app, world, 'b9-open', '2026-04-01', 100, 10_000, '09:00:00');
  await post(app, world, 'b9-in1', '2026-04-05', 200, 11_000);
  await post(app, world, 'b9-out1', '2026-04-10', -150);
  await post(app, world, 'b9-in2', '2026-05-05', 100, 13_000);
  await post(app, world, 'b9-out2', '2026-05-20', -120);
}

/** What the example is worth after the close: the value of the issues, the stock left, and the quantity left. */
export async function b9Figures(app: Application, world: KindWorld) {
  const rows = await rowsOf(app, world.item);
  const issued = rows
    .filter((row) => Number(row.actual_qty) < 0)
    .reduce((sum, row) => sum + Math.abs(Number(row.stock_value_difference)), 0);
  const last = rows.at(-1)!;
  return {
    issued: Math.round(issued),
    stock: Math.round(Number(last.stock_value)),
    qty: Number(last.qty_after_transaction),
  };
}
