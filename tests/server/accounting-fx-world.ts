import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';

/**
 * Foreign currency (B17, docs/design/accounting-fields/gd3-ngoai-te.md): the rate of the day, an invoice in dollars, a payment at another
 * rate and the exchange gain or loss journal it makes, and what cancelling gives back. Company currency VND, one account in USD.
 */
export const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
export const FIXTURES = path.resolve(import.meta.dirname, '../fixtures/accounting-charts');
export const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
export const YEAR = Number(TODAY.slice(0, 4));
export type Session = Awaited<ReturnType<typeof signIn>>;
export interface Row {
  [key: string]: unknown;
}

export const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
export interface Reply {
  status: number;
  body: {
    data?: Record<string, unknown> & { id: string };
    error?: { reason: string; message?: string; fieldViolations?: { field: string }[] };
  };
}
export async function call(
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Reply['body']) : {} };
}
export const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
export const amount = (value: unknown) => Number(value ?? 0);
/**
 * An item takes no valuation method of its own any more (owner order 20/12/2026): the API answers 400, and only an older item that already
 * has stock rows still carries one. A test that needs items valued by different methods makes the item, then gives it the method straight in
 * the table, the way such an older item stands. `enableLegacyMethods(app)` (a `beforeEach`) tells `create` which database to write to.
 */
let legacyApp: Application | undefined;
export const enableLegacyMethods = (app: Application): void => {
  legacyApp = app;
};
export const create = async (admin: Session, type: string, values: Row, extra: Row = {}): Promise<string> => {
  // An item gets a typed code ("Cho nhập tay" is on for catalogs), so its code is known to a test that does not care.
  const typed = type === 'item' && extra.code === undefined ? { code: `T-${randomUUID().slice(0, 12)}` } : {};
  const legacy = type === 'item' && typeof values.valuationMethod === 'string' ? values.valuationMethod : undefined;
  if (legacy !== undefined) {
    const { valuationMethod: _own, ...rest } = values;
    void _own;
    if (!legacyApp) throw new Error('Call enableLegacyMethods(app) in a beforeEach to create an item with a method of its own.');
    const id = await create(admin, type, rest, extra);
    const knex = await connectionOf(legacyApp).client<import('knex').Knex>();
    await knex('items').where('id', id).update({ valuation_method: legacy });
    return id;
  }
  const reply = await call(admin, `/documents/${type}/records`, send({ values, ...typed, ...extra }));
  if (reply.status !== 201)
    throw new Error(`${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`);
  return reply.body.data!.id;
};
export const step = (admin: Session, type: string, id: string, name: string) =>
  call(
    admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(name === 'cancel' ? { reason: 'test' } : {}),
  );
export const rowOf = (app: Application, table: string, id: string): Promise<Row> =>
  connectionOf(app).query.selectFrom(table).selectAll().where('id', '=', id).executeTakeFirstOrThrow<Row>();
export const glOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .orderBy('sort')
    .execute<Row>();
/** The exchange gain or loss journals that name a payment, by the line the payment holds. */
export const gainLossJournals = async (app: Application, paymentId: string): Promise<Row[]> => {
  const lines = await connectionOf(app)
    .query.selectFrom('journalEntryAccounts')
    .select(['documentId'])
    .where('referenceName', '=', paymentId)
    .execute<Row>();
  const out: Row[] = [];
  for (const line of lines)
    out.push(await rowOf(app, 'journalEntries', String(line.documentId)));
  return out;
};
/** The booking and the cancelling of the journal come after the commit of the step: wait for them. */
export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  let value = await read();
  for (let attempt = 0; attempt < 60 && !done(value); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    value = await read();
  }
  return value;
}

export interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  customer: string;
  item: string;
  receivable: string;
  cash: string;
}
let built: Promise<World> | undefined;
export function world(app: Application, testApp: Parameters<typeof signIn>[0]): Promise<World> {
  built ??= (async () => {
    await foreignCurrencyOn(app);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect((await call(admin, '/accounting/charts/load', send({ template: 'mini' }))).status).toBe(200);
    for (const year of [YEAR - 1, YEAR])
      await create(admin, 'fiscalYear', {
        name: String(year),
        yearStartDate: `${year}-01-01`,
        yearEndDate: `${year}-12-31`,
      });
    const connection = connectionOf(app);
    const rows = await connection.query
      .selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) => (row.accountNumber ? [[row.accountNumber, row.id]] : [])),
    );
    // The dollar is switched on (the migration seeds it off), then the accounts in dollars and the two exchange accounts.
    await connection.query.updateTable('currencies').set({ active: true }).where('name', '=', 'USD').execute();
    const receivable = await create(admin, 'account', {
      name: 'Phải thu USD',
      accountNumber: '1131',
      parentAccount: acc['11'],
      accountType: 'receivable',
      accountCurrency: 'USD',
    });
    const cash = await create(admin, 'account', {
      name: 'Tiền mặt USD',
      accountNumber: '1111',
      parentAccount: acc['11'],
      accountType: 'cash',
      accountCurrency: 'USD',
    });
    const gain = await create(admin, 'account', { name: 'Lãi tỷ giá', accountNumber: '32', parentAccount: acc['3'] });
    const loss = await create(admin, 'account', { name: 'Lỗ tỷ giá', accountNumber: '45', parentAccount: acc['4'] });
    await connection.query
      .updateTable('companies')
      .set({ exchangeGainAccount: gain, exchangeLossAccount: loss })
      .where('id', '=', 'main')
      .execute();
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({ name: 'stranger', username, email: `${username}@example.test`, password: 'Member-test-123!' }),
        )
      ).status,
    ).toBe(201);
    const stranger = await signIn(testApp, { username, password: 'Member-test-123!' });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
    const item = await create(admin, 'item', {
      name: `Bút ${mark}`,
      uom,
      itemGroup,
      // About the books, not stock: a stock item billed with no warehouse would be goods on their way.
      isStockItem: false,
    });
    const customer = await create(admin, 'customer', { name: 'Khách USD' });
    return { admin, stranger, acc: { ...acc, '1131': receivable, '1111': cash, '32': gain, '45': loss }, customer, item, receivable, cash };
  })();
  return built;
}

export const saveRate = (w: World, date: string, rate: number, extra: Row = {}) =>
  call(
    w.admin,
    '/documents/currencyExchange/records',
    send({ values: { date, fromCurrency: 'USD', toCurrency: 'VND', exchangeRate: rate, ...extra } }),
  );

export async function usdInvoice(w: World, day: string, price: number, values: Row = {}): Promise<string> {
  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: { postingDate: day, customer: w.customer, currency: 'USD', debitTo: w.receivable, ...values },
      lines: { items: [{ values: { itemCode: w.item, qty: 1, rate: price } }] },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({ status: 201, error: undefined });
  const done = await step(w.admin, 'salesInvoice', made.body.data!.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({ status: 200, error: undefined });
  return made.body.data!.id;
}


export const anonymous = (testApp: Parameters<typeof signIn>[0], url: string) =>
  testApp.fetch(new Request(`http://localhost${testApp.publicBasePath}/api${url}`));
