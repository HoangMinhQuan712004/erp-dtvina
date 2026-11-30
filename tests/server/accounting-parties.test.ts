// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * Kế toán, stage 1 parties (accounting-plan.md, B3a): the rules of Supplier, Supplier Group, Customer, Customer Group, Payment
 * Term, Payment Terms Template and Price List, the credit limit and account tables, the company's payment terms and default
 * expense account, and who may read and write them. Each rule names the ERPNext file it follows in `server/accounting/party.ts`.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

interface World {
  admin: Session;
  /** Holds no role. */
  stranger: Session;
}
let built: Promise<World> | undefined;
function world(app: Application, testApp: Parameters<typeof signIn>[0]) {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const response = await admin.fetch(
      '/users',
      send({
        name: 'stranger',
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(response.status).toBe(201);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    const loaded = await admin.fetch(
      '/accounting/charts/load',
      send({ template: 'mini' }),
    );
    expect(loaded.status).toBe(200);
    return {
      admin,
      stranger: await signIn(testApp, { username, password: PASSWORD }),
    };
  })();
  return built;
}

interface Reply {
  status: number;
  body: {
    data?: Record<string, unknown> & {
      id: string;
      items?: { id: string }[];
      lines?: Record<string, Record<string, unknown>[]>;
    };
    error?: { reason: string; fieldViolations?: { field: string }[] };
  };
}
async function call(
  session: Session,
  route: string,
  init?: ReturnType<typeof send>,
): Promise<Reply> {
  const response = await session.fetch(route, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
const post = (
  session: Session,
  type: string,
  values: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => call(session, `/documents/${type}/records`, send({ values, ...withItemCode(type, extra) }));
const patch = (
  session: Session,
  type: string,
  id: string,
  body: Record<string, unknown>,
) => call(session, `/documents/${type}/records/${id}`, send(body, 'PATCH'));
const read = (session: Session, type: string, id: string) =>
  call(session, `/documents/${type}/records/${id}`);
const remove = (session: Session, type: string, id: string) =>
  call(session, `/documents/${type}/records/${id}`, send(undefined, 'DELETE'));
const turn = (session: Session, type: string, id: string, active: boolean) =>
  call(
    session,
    `/documents/${type}/records/${id}/active`,
    send({ active }, 'PUT'),
  );
async function create(
  session: Session,
  type: string,
  values: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const reply = await post(session, type, values, extra);
  expect(reply).toMatchObject({ status: 201 });
  return reply.body.data!.id;
}
const refused = (reply: Reply, reason: string, field?: string) => {
  expect(reply.status).toBe(400);
  expect(reply.body.error?.reason).toBe(reason);
  if (field) expect(reply.body.error?.fieldViolations?.[0]?.field).toBe(field);
};

const connectionOf = (app: Application) =>
  app.container.resolve(databaseManagerToken).connection();
async function accountId(app: Application, number: string): Promise<string> {
  const row = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', number)
    .executeTakeFirstOrThrow<{ id: string }>();
  return row.id;
}
async function rootOf(
  app: Application,
  table: string,
  parentField: string,
): Promise<string> {
  const row = await connectionOf(app)
    .query.selectFrom(table)
    .select(['id'])
    .where(parentField, 'is', null)
    .executeTakeFirstOrThrow<{ id: string }>();
  return row.id;
}
const mark = () => randomUUID().slice(0, 8);

/** A template of one term, 100 % in `days` days, by the term's own fields. */
const oneTerm = (extra: Record<string, unknown> = {}) => ({
  lines: {
    terms: [
      {
        values: {
          invoicePortion: 100,
          dueDateBasedOn: 'daysAfterInvoiceDate',
          creditDays: 30,
          ...extra,
        },
      },
    ],
  },
});

test('every new catalog needs a signed-in person who may see it', async ({
  app,
  testApp,
  request,
}) => {
  const { admin, stranger } = await world(app, testApp);
  for (const type of [
    'supplier',
    'supplierGroup',
    'paymentTerm',
    'paymentTermsTemplate',
  ]) {
    expect((await request(`/documents/${type}/records`)).status).toBe(401);
    expect((await call(stranger, `/documents/${type}/records`)).status).toBe(
      403,
    );
    expect((await call(admin, `/documents/${type}/records`)).status).toBe(200);
    expect((await post(stranger, type, { name: `x${mark()}` })).status).toBe(
      403,
    );
  }
  expect(
    (await request('/accounting/options/paymentTermsTemplate')).status,
  ).toBe(401);
  expect(
    (await call(stranger, '/accounting/options/paymentTermsTemplate')).status,
  ).toBe(403);
  expect(
    (await call(admin, '/accounting/options/paymentTermsTemplate')).status,
  ).toBe(200);
});

test('a payment term keeps a name of its own, and a discount says how long it holds', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const name = `Net ${mark()}`;
  const id = await create(admin, 'paymentTerm', {
    name,
    invoicePortion: 100,
    dueDateBasedOn: 'daysAfterInvoiceDate',
    creditDays: 15,
  });
  refused(
    await post(admin, 'paymentTerm', { name, invoicePortion: 100 }),
    'ACCOUNTING_PAYMENT_TERM_NAME_TAKEN',
    'name',
  );
  refused(
    await post(admin, 'paymentTerm', {
      name: `D ${mark()}`,
      invoicePortion: 100,
      discount: 2,
    }),
    'ACCOUNTING_PAYMENT_TERM_DISCOUNT_VALIDITY',
    'discountValidity',
  );
  expect(
    await post(admin, 'paymentTerm', {
      name: `D ${mark()}`,
      invoicePortion: 100,
      discount: 2,
      discountValidity: 7,
    }),
  ).toMatchObject({ status: 201 });
  // The portion is a percentage: 0 to 100.
  for (const invoicePortion of [-1, 100.5])
    expect(
      (
        await post(admin, 'paymentTerm', {
          name: `P ${mark()}`,
          invoicePortion,
        })
      ).status,
    ).toBe(400);
  expect(
    (await patch(admin, 'paymentTerm', id, { values: { creditDays: 20 } }))
      .status,
  ).toBe(200);
});

test('a template needs terms that add to 100 %, takes its rows from their terms and refuses a repeated row', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const termId = await create(admin, 'paymentTerm', {
    name: `Net ${mark()}`,
    invoicePortion: 40,
    dueDateBasedOn: 'daysAfterEndOfInvoiceMonth',
    creditDays: 10,
    description: 'Đợt một',
  });
  const name = `Mẫu ${mark()}`;
  refused(
    await post(admin, 'paymentTermsTemplate', { name }),
    'ACCOUNTING_TEMPLATE_NO_TERMS',
    'lines.terms',
  );
  refused(
    await post(
      admin,
      'paymentTermsTemplate',
      { name },
      oneTerm({ invoicePortion: 90 }),
    ),
    'ACCOUNTING_TEMPLATE_PORTION',
    'lines.terms',
  );
  // Two rows from one term, the second the rest: the term's fields come in from the term.
  const other = await create(admin, 'paymentTerm', {
    name: `Net ${mark()}`,
    invoicePortion: 60,
    dueDateBasedOn: 'daysAfterInvoiceDate',
    creditDays: 45,
  });
  const id = await create(
    admin,
    'paymentTermsTemplate',
    { name },
    {
      lines: {
        terms: [
          { values: { paymentTerm: termId } },
          { values: { paymentTerm: other } },
        ],
      },
    },
  );
  const stored = (await read(admin, 'paymentTermsTemplate', id)).body.data!;
  expect(stored.lines!.terms).toHaveLength(2);
  expect(stored.lines!.terms![0]).toMatchObject({
    paymentTerm: termId,
    dueDateBasedOn: 'daysAfterEndOfInvoiceMonth',
    creditDays: 10,
    creditMonths: 0,
    description: 'Đợt một',
  });
  // PostgreSQL answers a decimal with its scale ('40.0000'), SQLite as it was written ('40'): compare the number.
  expect(Number(stored.lines!.terms![0]!.invoicePortion)).toBe(40);
  // `fetch_if_empty`: a share or a day count the row already holds stays; the description comes from the term.
  const kept = await create(
    admin,
    'paymentTermsTemplate',
    { name: `Mẫu ${mark()}` },
    {
      lines: {
        terms: [
          {
            values: {
              paymentTerm: termId,
              invoicePortion: 100,
              creditDays: 12,
            },
          },
        ],
      },
    },
  );
  const keptTerm = (await read(admin, 'paymentTermsTemplate', kept)).body.data!
    .lines!.terms![0]!;
  expect(keptTerm).toMatchObject({
    creditDays: 12,
    description: 'Đợt một',
    dueDateBasedOn: 'daysAfterEndOfInvoiceMonth',
  });
  expect(Number(keptTerm.invoicePortion)).toBe(100);
  const half = await create(admin, 'paymentTerm', {
    name: `Net ${mark()}`,
    invoicePortion: 50,
    dueDateBasedOn: 'daysAfterInvoiceDate',
    creditDays: 5,
  });
  refused(
    await post(
      admin,
      'paymentTermsTemplate',
      { name: `Mẫu ${mark()}` },
      {
        lines: {
          terms: [
            { values: { paymentTerm: half } },
            { values: { paymentTerm: half } },
          ],
        },
      },
    ),
    'ACCOUNTING_TEMPLATE_DUPLICATE_TERM',
    'lines.terms.1',
  );
  refused(
    await post(admin, 'paymentTermsTemplate', { name }, oneTerm()),
    'ACCOUNTING_TEMPLATE_NAME_TAKEN',
    'name',
  );
  // Allocating by term needs every row to name its term; a row typed by hand is refused.
  refused(
    await post(
      admin,
      'paymentTermsTemplate',
      { name: `Mẫu ${mark()}`, allocatePaymentBasedOnPaymentTerms: true },
      oneTerm(),
    ),
    'ACCOUNTING_TEMPLATE_TERM_REQUIRED',
    'lines.terms.0.paymentTerm',
  );
  // Replacing the rows with none is refused too.
  refused(
    await patch(admin, 'paymentTermsTemplate', id, { lines: { terms: [] } }),
    'ACCOUNTING_TEMPLATE_NO_TERMS',
    'lines.terms',
  );
});

test('the company names a payment terms template and a default expense account; the template then stays', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  // The mini chart's defaults file names account 41 as the default expense account.
  const view = await call(admin, '/accounting/company');
  expect(view.body.data).toMatchObject({
    defaultExpenseAccount: await accountId(app, '41'),
  });
  const template = await create(
    admin,
    'paymentTermsTemplate',
    { name: `Mẫu ${mark()}` },
    oneTerm(),
  );
  const put = (body: Record<string, unknown>) =>
    call(admin, '/accounting/company', send(body, 'PUT'));
  expect((await put({ paymentTerms: 'khong-co' })).status).toBe(400);
  expect((await put({ paymentTerms: template })).status).toBe(200);
  refused(
    await remove(admin, 'paymentTermsTemplate', template),
    'ACCOUNTING_TEMPLATE_IS_COMPANY_DEFAULT',
  );
  // Payment Terms Template has no `disabled` box, so there is no turning it off to refuse or allow.
  refused(
    await turn(admin, 'paymentTermsTemplate', template, false),
    'FIELD_NOT_ALLOWED',
  );
  expect((await put({ paymentTerms: null })).status).toBe(200);
  // The expense account is a ledger account; a group is refused as the other defaults are.
  expect(
    (await put({ defaultExpenseAccount: await accountId(app, '4') })).status,
  ).toBe(400);
  expect(
    (await put({ defaultExpenseAccount: await accountId(app, '41') })).status,
  ).toBe(200);
});

test('a price list applies to buying or selling, and a side a party names as default stays on', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  refused(
    await post(admin, 'priceList', {
      name: `Giá ${mark()}`,
      buying: false,
      selling: false,
    }),
    'ACCOUNTING_PRICE_LIST_NO_SIDE',
  );
  // Left out, a list is for selling and not for buying.
  const selling = await create(admin, 'priceList', {
    name: `Bán ${mark()}`,
  });
  expect((await read(admin, 'priceList', selling)).body.data).toMatchObject({
    selling: true,
    buying: false,
  });
  const buying = await create(admin, 'priceList', {
    name: `Mua ${mark()}`,
    buying: true,
    selling: false,
  });
  // A customer takes a selling list; a supplier a buying one.
  refused(
    await post(admin, 'customer', {
      name: `K ${mark()}`,
      defaultPriceList: buying,
    }),
    'ACCOUNTING_PRICE_LIST_SIDE',
    'defaultPriceList',
  );
  refused(
    await post(admin, 'supplier', {
      name: `N ${mark()}`,
      defaultPriceList: selling,
    }),
    'ACCOUNTING_PRICE_LIST_SIDE',
    'defaultPriceList',
  );
  const customer = await create(admin, 'customer', {
    name: `K ${mark()}`,
    defaultPriceList: selling,
  });
  const supplier = await create(admin, 'supplier', {
    name: `N ${mark()}`,
    defaultPriceList: buying,
  });
  refused(
    await patch(admin, 'priceList', selling, {
      values: { selling: false, buying: true },
    }),
    'ACCOUNTING_PRICE_LIST_SIDE_IN_USE',
    'selling',
  );
  refused(
    await patch(admin, 'priceList', buying, {
      values: { selling: true, buying: false },
    }),
    'ACCOUNTING_PRICE_LIST_SIDE_IN_USE',
    'buying',
  );
  // Once nobody names it, the side can go.
  expect(
    (
      await patch(admin, 'customer', customer, {
        values: { defaultPriceList: null },
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await patch(admin, 'priceList', selling, {
        values: { selling: false, buying: true },
      })
    ).status,
  ).toBe(200);
  expect(supplier).toBeTruthy();
});

test('a supplier takes a leaf group, keeps a hold that makes sense and shows only buying lists in its picker', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const root = await rootOf(app, 'supplierGroups', 'parentSupplierGroup');
  const parent = await create(admin, 'supplierGroup', {
    name: `Nhóm cha ${mark()}`,
    isGroup: true,
    parentSupplierGroup: root,
  });
  const leaf = await create(admin, 'supplierGroup', {
    name: `Nhóm lá ${mark()}`,
    parentSupplierGroup: parent,
  });
  refused(
    await post(admin, 'supplier', {
      name: `N ${mark()}`,
      supplierGroup: parent,
    }),
    'ACCOUNTING_PARTY_GROUP_IS_GROUP',
    'supplierGroup',
  );
  const id = await create(admin, 'supplier', {
    name: `N ${mark()}`,
    supplierGroup: leaf,
  });
  expect((await read(admin, 'supplier', id)).body.data).toMatchObject({
    supplierType: 'company',
    onHold: false,
  });
  // A hold with no type holds everything; releasing the hold forgets the release date (supplier.py 98 to 102).
  const held = await patch(admin, 'supplier', id, {
    values: { onHold: true, holdType: null, releaseDate: '2027-01-31' },
  });
  expect(held.status).toBe(200);
  expect((await read(admin, 'supplier', id)).body.data).toMatchObject({
    onHold: true,
    holdType: 'all',
    releaseDate: '2027-01-31',
  });
  await patch(admin, 'supplier', id, { values: { onHold: false } });
  expect((await read(admin, 'supplier', id)).body.data).toMatchObject({
    onHold: false,
    releaseDate: null,
  });
  // The group picker lists leaf groups only.
  const options = await call(
    admin,
    `/documents/supplier/options/supplierGroup?search=${encodeURIComponent('Nhóm')}`,
  );
  expect(options.status).toBe(200);
  const ids = JSON.stringify(options.body);
  expect(ids).toContain(leaf);
  expect(ids).not.toContain(parent);
  // The price list picker lists buying lists only (supplier.js 15).
  const buying = await create(admin, 'priceList', {
    name: `Mua ${mark()}`,
    buying: true,
    selling: false,
  });
  const selling = await create(admin, 'priceList', {
    name: `Bán ${mark()}`,
  });
  const lists = JSON.stringify(
    (await call(admin, '/documents/supplier/options/defaultPriceList')).body,
  );
  expect(lists).toContain(buying);
  expect(lists).not.toContain(selling);
});

test('a party keeps one account row of the right kind and a customer one credit limit row', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const receivable = await accountId(app, '113');
  const payable = await accountId(app, '21');
  const group = await accountId(app, '11');
  const asRow = (account: string) => ({
    lines: { accounts: [{ values: { account } }] },
  });
  const customer = { name: `K ${mark()}` };
  refused(
    await post(admin, 'customer', customer, asRow(payable)),
    'ACCOUNTING_PARTY_ACCOUNT_TYPE',
    'lines.accounts.0.account',
  );
  refused(
    await post(admin, 'customer', customer, asRow(group)),
    'ACCOUNTING_PARTY_ACCOUNT_INVALID',
    'lines.accounts.0.account',
  );
  refused(
    await post(admin, 'supplier', { name: `N ${mark()}` }, asRow(receivable)),
    'ACCOUNTING_PARTY_ACCOUNT_TYPE',
    'lines.accounts.0.account',
  );
  refused(
    await post(admin, 'customer', customer, {
      lines: {
        accounts: [
          { values: { account: receivable } },
          { values: { account: receivable } },
        ],
      },
    }),
    'ACCOUNTING_PARTY_ACCOUNT_DUPLICATE',
    'lines.accounts.1',
  );
  // The right account goes in, with the advance account of the same side.
  const id = await create(admin, 'customer', customer, {
    lines: {
      accounts: [
        { values: { account: receivable, advanceAccount: receivable } },
      ],
      creditLimits: [
        { values: { creditLimit: 5000000, overdueBillingThreshold: 10 } },
      ],
    },
  });
  const customerLines = (await read(admin, 'customer', id)).body.data!.lines!;
  expect(customerLines).toMatchObject({ accounts: [{ account: receivable }] });
  // A decimal comes back as '5000000.00' on PostgreSQL and '5000000' on SQLite: compare the number.
  expect(customerLines.creditLimits).toHaveLength(1);
  expect(Number(customerLines.creditLimits![0]!.creditLimit)).toBe(5000000);
  refused(
    await patch(admin, 'customer', id, {
      lines: {
        creditLimits: [
          { values: { creditLimit: 1 } },
          { values: { creditLimit: 2 } },
        ],
      },
    }),
    'ACCOUNTING_CREDIT_LIMIT_DUPLICATE',
    'lines.creditLimits.1',
  );
  // A supplier has account rows but no credit limit table.
  expect(
    await post(
      admin,
      'supplier',
      { name: `N ${mark()}` },
      { lines: { creditLimits: [{ values: { creditLimit: 1 } }] } },
    ),
  ).toMatchObject({ status: 400 });
});

test('a customer is not named like a customer group, and takes a leaf group', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const root = await rootOf(app, 'customerGroups', 'parentCustomerGroup');
  const name = `Nhóm ${mark()}`;
  await create(admin, 'customerGroup', {
    name,
    parentCustomerGroup: root,
  });
  refused(
    await post(admin, 'customer', { name }),
    'ACCOUNTING_PARTY_NAME_IS_GROUP',
    'name',
  );
  refused(
    await post(admin, 'customer', { name: `K ${mark()}`, customerGroup: root }),
    'ACCOUNTING_PARTY_GROUP_IS_GROUP',
    'customerGroup',
  );
  const customer = `K ${mark()}`;
  await create(admin, 'customer', { name: customer });
  refused(
    await post(admin, 'customerGroup', {
      name: customer,
      parentCustomerGroup: root,
    }),
    'ACCOUNTING_PARTY_NAME_IS_GROUP',
    'name',
  );
});

test('the payment terms of a customer, a customer group and a supplier must be a template', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const template = await create(
    admin,
    'paymentTermsTemplate',
    { name: `Mẫu ${mark()}` },
    oneTerm(),
  );
  const customer = await create(admin, 'customer', {
    name: `K ${mark()}`,
    paymentTerms: template,
  });
  expect((await read(admin, 'customer', customer)).body.data).toMatchObject({
    paymentTerms: template,
  });
  const reply = await post(admin, 'customer', {
    name: `K ${mark()}`,
    paymentTerms: 'khong-co',
  });
  expect(reply.status).toBe(400);
  // A template a customer names cannot be deleted.
  expect((await remove(admin, 'paymentTermsTemplate', template)).status).toBe(
    409,
  );
});
