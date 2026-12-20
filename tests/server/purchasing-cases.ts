import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import {
  call,
  connectionOf,
  create,
  glOf,
  rowOf,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';

/** The numbers of docs/design/mua-hang-fields/dot-1-don-va-nhan.md, sections 5.4 and 6, as the tests read them. */
export const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());

export interface World {
  admin: Session;
  uom: string;
  itemGroup: string;
  warehouse: string;
  supplier: string;
}

export async function buildWorld(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  chart: string,
): Promise<World> {
  await foreignCurrencyOn(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (await call(admin, '/accounting/charts/load', send({ template: chart })))
      .status,
  ).toBe(200);
  const year = Number(today.slice(0, 4));
  await create(admin, 'fiscalYear', {
    name: String(year),
    yearStartDate: `${year}-01-01`,
    yearEndDate: `${year}-12-31`,
  });
  const mark = randomUUID().slice(0, 6);
  const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
  const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
  const warehouse = await create(admin, 'warehouse', { name: `Kho ${mark}` });
  const supplier = await create(admin, 'supplier', {
    name: `Minh Phát ${mark}`,
  });
  return { admin, uom, itemGroup, warehouse, supplier };
}

export const newItem = (w: World) =>
  create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
  });

export interface Line {
  itemCode: string;
  qty: number;
  rate?: number;
  [field: string]: unknown;
}

const lines = (rows: Line[]) => ({ items: rows.map((values) => ({ values })) });

export async function makeOrder(
  w: World,
  rows: Line[],
  values: Row = {},
): Promise<string> {
  const made = await call(
    w.admin,
    '/documents/purchaseOrder/records',
    send({
      values: {
        supplier: w.supplier,
        transactionDate: today,
        scheduleDate: today,
        setWarehouse: w.warehouse,
        ...values,
      },
      lines: lines(rows),
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return made.body.data!.id;
}

export async function approve(w: World, type: string, id: string) {
  const done = await step(w.admin, type, id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return done;
}

export async function orderLines(app: Application, id: string): Promise<Row[]> {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('purchase_order_items')
    .where({ document_id: id })
    .orderBy('sort')) as Row[];
}

export interface ReceiptLine extends Partial<Line> {
  /** Index of the order line this one receives. */
  from?: number;
}

/** A receipt of an order: every line names its order line as a document made from the order does. */
export async function sendReceipt(
  app: Application,
  w: World,
  orderId: string,
  rows: ReceiptLine[],
  values: Row = {},
) {
  const ordered = await orderLines(app, orderId);
  return call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: { supplier: w.supplier, postingDate: today, ...values },
      sources: [{ type: 'purchaseOrder', id: orderId }],
      lines: {
        items: rows.map(({ from = 0, ...row }) => ({
          values: {
            itemCode: String(ordered[from].item_code),
            warehouse: w.warehouse,
            ...row,
          },
          source: {
            type: 'purchaseOrder',
            id: orderId,
            lineId: String(ordered[from].id),
          },
        })),
      },
    }),
  );
}

export async function makeReceipt(
  app: Application,
  w: World,
  orderId: string,
  rows: ReceiptLine[],
  values: Row = {},
): Promise<string> {
  const made = await sendReceipt(app, w, orderId, rows, values);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return made.body.data!.id;
}

/** `156 D 1000 / 331… C 1000` of one voucher, the live rows, amounts added by account and side. */
export async function entries(app: Application, id: string): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const sums = new Map<string, number>();
  let debit = 0;
  let credit = 0;
  for (const row of (await glOf(app, id)) as Row[]) {
    if (row.isCancelled === true || row.isCancelled === 1) continue;
    const account = await knex('accounts')
      .where({ id: String(row.account) })
      .first('account_number');
    for (const [side, value] of [
      ['D', Number(row.debit ?? 0)],
      ['C', Number(row.credit ?? 0)],
    ] as const) {
      if (!value) continue;
      const key = `${String(account?.account_number)} ${side}`;
      sums.set(key, (sums.get(key) ?? 0) + value);
      if (side === 'D') debit += value;
      else credit += value;
    }
  }
  expect(debit).toBeCloseTo(credit, 6);
  return [...sums].map(([key, value]) => `${key} ${value}`).sort();
}

export async function stockRows(
  app: Application,
  id: string,
): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('stock_ledger_entries')
    .where({ voucher_no: id, is_cancelled: false })
    .orderBy('seq')) as Row[];
  return rows
    .map((row) => `${Number(row.actual_qty)} x ${Number(row.incoming_rate)}`)
    .sort();
}

/** The balance of the stock ledger (value) and of the account of the goods, which must be one number. */
export async function stockValue(app: Application): Promise<number> {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('stock_ledger_entries')
    .where({ is_cancelled: false })
    .sum({ total: 'stock_value_difference' })
    .first();
  return Number(row?.total ?? 0);
}

export async function accountBalance(
  app: Application,
  number: string,
): Promise<number> {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('gl_entries')
    .join('accounts', 'accounts.id', 'gl_entries.account')
    .where('accounts.account_number', 'like', `${number}%`)
    .where('gl_entries.is_cancelled', false)
    .select(knex.raw('sum(gl_entries.debit - gl_entries.credit) as total'))
    .first();
  return Number((row as { total?: unknown } | undefined)?.total ?? 0);
}

export async function order(app: Application, id: string) {
  const row = await rowOf(app, 'purchaseOrders', id);
  return {
    status: String(row.status),
    grandTotal: Number(row.grandTotal),
    netTotal: Number(row.netTotal),
    row,
  };
}

/** The percentages of the parts, as the document page reads them. */
export async function percentages(w: World, id: string) {
  const reply = await call(
    w.admin,
    `/documents/purchaseOrder/records/${id}/process`,
  );
  expect(reply.status).toBe(200);
  return (reply.body.data as unknown as { progress: unknown }).progress;
}

export const books = async (app: Application, off: boolean, admin: Session) => {
  const state = (await call(admin, '/features/settings')).body
    .data as unknown as {
    version: number;
  };
  const saved = await call(
    admin,
    '/features/settings',
    send(
      { version: state.version, disabled: off ? ['accounting'] : [] },
      'PUT',
    ),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

export const periodic = async (app: Application, on: boolean) => {
  const knex = await connectionOf(app).client<Knex>();
  await knex('companies')
    .where({ id: 'main' })
    .update({ inventory_accounting_method: on ? 'periodic' : 'perpetual' });
};

export async function receiptLines(
  app: Application,
  id: string,
): Promise<Row[]> {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('purchase_receipt_items')
    .where({ document_id: id })
    .orderBy('sort')) as Row[];
}

/** A signed-in person with no role. */
export async function strangerOf(
  testApp: Parameters<typeof signIn>[0],
  w: World,
): Promise<Session & { userId: string }> {
  const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const password = 'Member-test-123!';
  const made = await call(
    w.admin,
    '/users',
    send({
      name: username,
      username,
      email: `${username}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  const session = await signIn(testApp, { username, password });
  return Object.assign(session, { userId: made.body.data!.id });
}

/** A supplier in dollars with its own payable account in dollars, and a cash account in dollars to pay from. */
export async function usdSupplier(app: Application, w: World) {
  const connection = connectionOf(app);
  await connection.query
    .updateTable('currencies')
    .set({ active: true })
    .where('name', '=', 'USD')
    .execute();
  const knex = await connection.client<Knex>();
  const tag = randomUUID().slice(0, 4);
  const beside = async (number: string, kind: string, suffix: string) => {
    const found = await knex('accounts')
      .where('account_number', 'like', `${number}%`)
      .where({ is_group: false })
      .first('parent_account');
    const made = await knex('accounts')
      .where({ account_number: `${number}${suffix}` })
      .first('id');
    if (made) return String(made.id);
    return create(w.admin, 'account', {
      name: `${number}${suffix} ${tag}`,
      accountNumber: `${number}${suffix}`,
      parentAccount: String(found.parent_account),
      accountType: kind,
      accountCurrency: 'USD',
    });
  };
  const payable = await beside('331', 'payable', 'U');
  const cash = await beside('111', 'cash', 'U');
  // A supplier cannot name a payable account in dollars yet (ngoai-te.md, decision 1): the receipt credits 331.
  const supplier = await create(w.admin, 'supplier', {
    name: `Overseas ${tag}`,
    defaultCurrency: 'USD',
  });
  return { supplier, payable, cash };
}

export async function partyBalance(app: Application, supplier: string) {
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('gl_entries').where({
    party: supplier,
    is_cancelled: false,
  })) as Row[];
  const sum = (credit: string, debit: string) =>
    rows.reduce(
      (total, row) => total + Number(row[credit]) - Number(row[debit]),
      0,
    );
  return {
    company: sum('credit', 'debit'),
    dollars: sum('credit_in_account_currency', 'debit_in_account_currency'),
  };
}
