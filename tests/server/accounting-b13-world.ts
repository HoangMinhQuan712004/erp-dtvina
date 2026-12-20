// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * The world the B13 tests share: the mini chart, two fiscal years, a customer, a supplier, an item, a 50/50 payment terms
 * template (15 and 45 days), an administrator and a user with no role. One database per test file, built once.
 */
export const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
export const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
export const PASSWORD = 'Member-test-123!';
export const TODAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
export const YEAR = Number(TODAY.slice(0, 4));
export type Session = Awaited<ReturnType<typeof signIn>>;
export type Row = Record<string, any>;
export interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string; message?: string } };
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
export async function call(
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
export const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
export const knexOf = (app: Application) => connectionOf(app).client<Knex>();
export const reasonOf = (reply: Reply) => reply.body.error?.reason;
export const anonymous = (testApp: Parameters<typeof signIn>[0], url: string) =>
  testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api${url}`),
  );

export interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  /** A ledger account of the income kind. */
  income: string;
  customer: string;
  supplier: string;
  item: string;
  /** A payment terms template: half after 15 days, half after 45. */
  half: string;
}
let built: Promise<World> | undefined;

export const create = async (
  admin: Session,
  type: string,
  values: Row,
  extra: Row = {},
): Promise<string> => {
  const reply = await call(
    admin,
    `/documents/${type}/records`,
    send({ values, ...withItemCode(type, extra) }),
  );
  if (reply.status !== 201)
    throw new Error(
      `${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`,
    );
  return reply.body.data!.id;
};

export function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    await foreignCurrencyOn(app);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
        .status,
    ).toBe(200);
    for (const year of [YEAR - 1, YEAR])
      await create(admin, 'fiscalYear', {
        name: String(year),
        yearStartDate: `${year}-01-01`,
        yearEndDate: `${year}-12-31`,
      });
    const rows = await connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    const incomeRow = await connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id'])
      .where('rootType', '=', 'income')
      .where('isGroup', '=', false)
      .executeTakeFirstOrThrow<{ id: string }>();
    const customer = await create(admin, 'customer', { name: '[e2e] Khách A' });
    const supplier = await create(admin, 'supplier', {
      name: '[e2e] Nhà cung cấp B',
    });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
    const item = await create(admin, 'item', {
      name: `Bút ${mark}`,
      uom,
      itemGroup,
    });
    const first = await create(admin, 'paymentTerm', {
      name: `Một nửa ${mark}`,
      invoicePortion: 50,
      dueDateBasedOn: 'daysAfterInvoiceDate',
      creditDays: 15,
    });
    const second = await create(admin, 'paymentTerm', {
      name: `Nửa sau ${mark}`,
      invoicePortion: 50,
      dueDateBasedOn: 'daysAfterInvoiceDate',
      creditDays: 45,
    });
    const half = await create(
      admin,
      'paymentTermsTemplate',
      { name: `50/50 ${mark}`, allocatePaymentBasedOnPaymentTerms: true },
      {
        lines: {
          terms: [
            { values: { paymentTerm: first } },
            { values: { paymentTerm: second } },
          ],
        },
      },
    );
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({
            name: 'stranger',
            username,
            email: `${username}@example.test`,
            password: PASSWORD,
          }),
        )
      ).status,
    ).toBe(201);
    return {
      admin,
      stranger: await signIn(testApp, { username, password: PASSWORD }),
      acc,
      income: incomeRow.id,
      customer,
      supplier,
      item,
      half,
    };
  })();
  return built;
}

export const step = (
  w: World,
  type: string,
  id: string,
  name: string,
  body: unknown = name === 'cancel' ? { reason: 'test' } : {},
) =>
  call(
    w.admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
export const row = (app: Application, table: string, id: string): Promise<Row> =>
  connectionOf(app)
    .query.selectFrom(table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow<Row>();
export const linesOf = (app: Application, table: string, id: string) =>
  connectionOf(app)
    .query.selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
export const glOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .orderBy('createdAt')
    .orderBy('sort')
    .execute<Row>();
export const ok = (reply: Reply) =>
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: reply.status < 300 ? reply.status : 200,
    error: undefined,
  });

export type Kind = 'salesInvoice' | 'purchaseInvoice';
/** A saved and approved invoice of one line; its id. */
export async function invoice(
  w: World,
  kind: Kind,
  total: number,
  values: Row = {},
  lines: Row = {},
): Promise<string> {
  const party =
    kind === 'salesInvoice'
      ? { customer: w.customer }
      : { supplier: w.supplier };
  const made = await call(
    w.admin,
    `/documents/${kind}/records`,
    send({
      values: { postingDate: `${YEAR}-06-15`, ...party, ...values },
      lines: {
        items: [{ values: { itemCode: w.item, qty: 1, rate: total } }],
        ...lines,
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await step(w, kind, made.body.data!.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return made.body.data!.id;
}

export interface PaymentSpec {
  paymentType: 'receive' | 'pay';
  amount: number;
  refs?: Row[];
  deductions?: Row[];
  values?: Row;
  party?: string;
}
/** Saves a payment from or to the cash account; `refs` are `{ referenceDoctype, referenceName, allocatedAmount }`. */
export function savePayment(w: World, spec: PaymentSpec): Promise<Reply> {
  const receive = spec.paymentType === 'receive';
  const party = receive
    ? { partyType: 'customer', party: spec.party ?? w.customer, paidTo: w.acc['111'] }
    : { partyType: 'supplier', party: spec.party ?? w.supplier, paidFrom: w.acc['111'] };
  return call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: spec.paymentType,
        postingDate: `${YEAR}-06-20`,
        paidAmount: spec.amount,
        ...party,
        ...spec.values,
      },
      lines: {
        references: (spec.refs ?? []).map((values) => ({ values })),
        deductions: (spec.deductions ?? []).map((values) => ({ values })),
      },
    }),
  );
}
export async function payment(w: World, spec: PaymentSpec): Promise<string> {
  const made = await savePayment(w, spec);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await step(w, 'paymentEntry', made.body.data!.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return made.body.data!.id;
}
