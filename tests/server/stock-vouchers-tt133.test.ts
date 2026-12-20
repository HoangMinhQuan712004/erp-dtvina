// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  glOf,
  send,
  step,
  type Row,
  type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * The stock vouchers (K2s) on a TT133 chart: the entry (receipt, issue, transfer in one and two steps), the count and the opening stock;
 * the ledger rows and the entries they make, the cancellation, the refusals and the routes of the figures.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

interface World {
  admin: Session;
  uom: string;
  itemGroup: string;
  warehouse: string;
  other: string;
  transit: string;
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
let built: Promise<World> | undefined;
const mark = randomUUID().slice(0, 6);

function world(testApp: Parameters<typeof signIn>[0]): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'vn_tt133_2016' }))).status,
    ).toBe(200);
    const year = Number(today.slice(0, 4));
    await create(admin, 'fiscalYear', {
      name: String(year),
      yearStartDate: `${year}-01-01`,
      yearEndDate: `${year}-12-31`,
    });
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
    const warehouse = await create(admin, 'warehouse', { name: `Kho A ${mark}` });
    const other = await create(admin, 'warehouse', { name: `Kho B ${mark}` });
    const transit = await create(admin, 'warehouse', {
      name: `Đang đi đường ${mark}`,
      warehouseType: 'Kho đang đi đường',
    });
    return { admin, uom, itemGroup, warehouse, other, transit };
  })();
  return built;
}

const newItem = (w: World, method = 'Moving Average') =>
  create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: method,
  });

async function accountId(app: Application, number: string): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts').where({ account_number: number, is_group: false }).first('id');
  if (!row) throw new Error(`No account ${number}`);
  return String(row.id);
}

/** The entries of a voucher as `number D amount` / `number C amount`, in the order written. */
async function entries(app: Application, id: string): Promise<string[]> {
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

interface EntryLine {
  itemCode: string;
  qty: number;
  sWarehouse?: string;
  tWarehouse?: string;
  basicRate?: number;
  expenseAccount?: string;
}

function entry(
  w: World,
  type: 'receipt' | 'issue' | 'transfer' | 'transit',
  items: EntryLine[],
  extra: Row = {},
  costs: Row[] = [],
) {
  return call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: { stockEntryType: `stock-entry-type-${type}`, postingDate: today, ...extra },
      lines: {
        items: items.map((values) => ({ values })),
        ...(costs.length ? { additionalCosts: costs.map((values) => ({ values })) } : {}),
      },
    }),
  );
}

async function approved(w: World, ...args: Parameters<typeof entry> extends [unknown, ...infer R] ? R : never) {
  const made = await entry(w, ...args);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  const done = await step(w.admin, 'stockEntry', id, 'submit');
  expect(done.status).toBe(200);
  return id;
}

test('TT133: a receipt, an issue and a count make their entries on the TT133 chart', async ({ app, testApp }) => {
  const w = await world(testApp);
  const item = await newItem(w);
  const counter = await accountId(app, '3388');
  const receipt = await approved(w, 'receipt', [
    { itemCode: item, qty: 10, tWarehouse: w.warehouse, basicRate: 100, expenseAccount: counter },
  ]);
  expect(await entries(app, receipt)).toEqual(['156 D 1000', '3388 C 1000']);
  const issue = await approved(w, 'issue', [{ itemCode: item, qty: 4, sWarehouse: w.warehouse }]);
  expect(await entries(app, issue)).toEqual(['156 C 400', '632 D 400']);
  const made = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: { purpose: 'stockReconciliation', postingDate: today },
      lines: { items: [{ values: { itemCode: item, warehouse: w.warehouse, qty: 7 } }] },
    }),
  );
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  expect((await step(w.admin, 'stockReconciliation', id, 'submit')).status).toBe(200);
  expect(await entries(app, id)).toEqual(['156 D 100', '3381 C 100']);
  const opening = await call(
    w.admin,
    '/documents/stockReconciliation/records',
    send({
      values: { purpose: 'openingStock', postingDate: today },
      lines: { items: [{ values: { itemCode: await newItem(w), warehouse: w.warehouse, qty: 2, valuationRate: 50 } }] },
    }),
  );
  expect(opening.status).toBe(201);
  expect((await step(w.admin, 'stockReconciliation', opening.body.data!.id, 'submit')).status).toBe(200);
  expect(await entries(app, opening.body.data!.id)).toEqual(['156 D 100', '3388 C 100']);
});
