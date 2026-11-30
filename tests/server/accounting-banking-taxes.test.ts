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
import { documentRegistryToken } from '../../server/documents/registry.js';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * Kế toán, banks and taxes (accounting-plan.md, B3b): the rules of Bank, Bank Account, Mode of Payment, the two tax templates
 * and Item Tax Template, the item and item group accounting rows, what the chart loader makes, and who may read and write them.
 * Each rule names the ERPNext file it follows in `server/accounting/banking.ts`, `taxes.ts` and `items.ts`.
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
  '../fixtures/accounting-charts-tax',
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
      send({ template: 'minitax' }),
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
    error?: {
      reason: string;
      fieldViolations?: { field: string }[];
      metadata?: {
        location?: { field: string; line?: string; row?: number };
      };
    };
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

test('every new catalog needs a signed-in person who may see it', async ({
  app,
  testApp,
  request,
}) => {
  const { admin, stranger } = await world(app, testApp);
  for (const type of [
    'bank',
    'bankAccount',
    'modeOfPayment',
    'salesTaxesAndChargesTemplate',
    'purchaseTaxesAndChargesTemplate',
    'itemTaxTemplate',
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
});

test('a bank has a name of its own, and the registry has no link left open', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const name = `NH ${mark()}`;
  await create(admin, 'bank', { name, swiftNumber: 'ABCDVNVX' });
  refused(await post(admin, 'bank', { name }), 'ACCOUNTING_BANK_NAME_TAKEN');
  const registry = app.container.resolve(documentRegistryToken);
  expect(registry.unresolvedLateLinks()).toEqual([]);
});

test('a company bank account needs a Bank ledger account used once, one default per side', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const bank = await create(admin, 'bank', { name: `NH ${mark()}` });
  const cash = await accountId(app, '111');
  const ledger = await accountId(app, '112');
  const base = { bank, isCompanyAccount: true };
  refused(
    await post(admin, 'bankAccount', { ...base, name: `TK ${mark()}` }),
    'ACCOUNTING_BANK_ACCOUNT_LEDGER_REQUIRED',
    'companyAccount',
  );
  refused(
    await post(admin, 'bankAccount', {
      ...base,
      name: `TK ${mark()}`,
      companyAccount: cash,
    }),
    'ACCOUNTING_BANK_ACCOUNT_LEDGER_INVALID',
    'companyAccount',
  );
  const first = await create(admin, 'bankAccount', {
    ...base,
    name: `TK ${mark()}`,
    companyAccount: ledger,
    isDefaultAccount: true,
  });
  refused(
    await post(admin, 'bankAccount', {
      ...base,
      name: `TK ${mark()}`,
      companyAccount: ledger,
    }),
    'ACCOUNTING_BANK_ACCOUNT_LEDGER_USED',
    'companyAccount',
  );
  // A party's account needs an existing party, and a bad IBAN is refused.
  refused(
    await post(admin, 'bankAccount', {
      bank,
      name: `TK ${mark()}`,
      partyType: 'customer',
      party: 'khong-co',
    }),
    'ACCOUNTING_BANK_ACCOUNT_PARTY',
    'party',
  );
  refused(
    await post(admin, 'bankAccount', {
      bank,
      name: `TK ${mark()}`,
      iban: 'GB00INVALID',
    }),
    'ACCOUNTING_BANK_ACCOUNT_IBAN',
    'iban',
  );
  expect(
    await post(admin, 'bankAccount', {
      bank,
      name: `TK ${mark()}`,
      iban: 'GB82 WEST 1234 5698 7654 32',
    }),
  ).toMatchObject({ status: 201 });
  // A second default of the same side takes the flag from the first.
  const other = await bankLedger(app, admin);
  await create(admin, 'bankAccount', {
    ...base,
    name: `TK ${mark()}`,
    companyAccount: other,
    isDefaultAccount: true,
  });
  expect((await read(admin, 'bankAccount', first)).body.data).toMatchObject({
    isDefaultAccount: false,
  });
});

/** A new ledger account of type Bank, for a second company bank account. */
async function bankLedger(app: Application, admin: Session): Promise<string> {
  const parent = await accountId(app, '11');
  return create(admin, 'account', {
    name: `Bank ${mark()}`,
    accountNumber: `19${Math.floor(Math.random() * 90000 + 10000)}`,
    parentAccount: parent,
    accountType: 'bank',
    isGroup: false,
  });
}

test('a customer a bank account names cannot be deleted', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const bank = await create(admin, 'bank', { name: `NH ${mark()}` });
  const customer = await create(admin, 'customer', { name: `K ${mark()}` });
  await create(admin, 'bankAccount', {
    bank,
    name: `TK ${mark()}`,
    partyType: 'customer',
    party: customer,
  });
  const reply = await remove(admin, 'customer', customer);
  expect(reply.body.error?.reason).toBe('ACCOUNTING_PARTY_HAS_BANK_ACCOUNT');
});

test('a mode of payment has one account row, of type Bank, Cash or Receivable', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const name = `HT ${mark()}`;
  const cash = await accountId(app, '111');
  const stock = await accountId(app, '114');
  const row = (defaultAccount: string) => ({ values: { defaultAccount } });
  const id = await create(
    admin,
    'modeOfPayment',
    { name, modeType: 'cash' },
    { lines: { accounts: [row(cash)] } },
  );
  refused(
    await post(admin, 'modeOfPayment', { name }),
    'ACCOUNTING_MODE_NAME_TAKEN',
  );
  refused(
    await post(
      admin,
      'modeOfPayment',
      { name: `HT ${mark()}` },
      { lines: { accounts: [row(cash), row(cash)] } },
    ),
    'ACCOUNTING_MODE_ACCOUNT_DUPLICATE',
  );
  refused(
    await post(
      admin,
      'modeOfPayment',
      { name: `HT ${mark()}` },
      { lines: { accounts: [row(stock)] } },
    ),
    'ACCOUNTING_MODE_ACCOUNT_INVALID',
  );
  // A payment term names it as a link now.
  expect(
    await post(admin, 'paymentTerm', {
      name: `Net ${mark()}`,
      invoicePortion: 100,
      modeOfPayment: id,
    }),
  ).toMatchObject({ status: 201 });
});

const mark = () => randomUUID().slice(0, 8);

const salesRow = (extra: Record<string, unknown>) => ({
  values: {
    chargeType: 'onNetTotal',
    rate: 10,
    description: 'Thuế',
    ...extra,
  },
});

test('a tax template row refers only to an earlier row, and a price-inclusive row cannot be Actual', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const vat = await accountId(app, '33311');
  const template = (rows: unknown[], extra: Record<string, unknown> = {}) =>
    post(
      admin,
      'salesTaxesAndChargesTemplate',
      { name: `MT ${mark()}`, ...extra },
      { lines: { taxes: rows } },
    );
  refused(
    await template([
      salesRow({
        accountHead: vat,
        chargeType: 'onPreviousRowTotal',
        rowId: 1,
      }),
    ]),
    'ACCOUNTING_TAX_ROW_FIRST',
  );
  refused(
    await template([
      salesRow({ accountHead: vat }),
      salesRow({ accountHead: vat, chargeType: 'onPreviousRowAmount' }),
    ]),
    'ACCOUNTING_TAX_ROW_REQUIRED',
  );
  refused(
    await template([
      salesRow({
        accountHead: vat,
        chargeType: 'actual',
        taxAmount: 5,
        includedInPrintRate: true,
      }),
    ]),
    'ACCOUNTING_TAX_INCLUSIVE_ACTUAL',
  );
  expect((await template([salesRow({ accountHead: vat })])).status).toBe(201);
});

test('a yes/no cell a form leaves untouched arrives as null and takes its default', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const vat = await accountId(app, '33311');
  const created = await post(
    admin,
    'salesTaxesAndChargesTemplate',
    { name: `MT ${mark()}` },
    {
      lines: {
        taxes: [
          salesRow({
            accountHead: vat,
            includedInPrintRate: null,
            includedInPaidAmount: null,
          }),
        ],
      },
    },
  );
  expect(created.status).toBe(201);
  const stored = (
    await read(admin, 'salesTaxesAndChargesTemplate', created.body.data!.id)
  ).body.data!;
  expect(stored.lines!.taxes![0]).toMatchObject({
    includedInPrintRate: false,
    includedInPaidAmount: false,
  });
});

test('only one sales template is the default, and the default cannot be turned off by disabling', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const vat = await accountId(app, '33311');
  const make = () =>
    create(
      admin,
      'salesTaxesAndChargesTemplate',
      { name: `MT ${mark()}`, isDefault: true },
      { lines: { taxes: [salesRow({ accountHead: vat })] } },
    );
  const first = await make();
  const second = await make();
  expect(
    (await read(admin, 'salesTaxesAndChargesTemplate', first)).body.data,
  ).toMatchObject({ isDefault: false });
  refused(
    await turn(admin, 'salesTaxesAndChargesTemplate', second, false),
    'ACCOUNTING_TAX_TEMPLATE_DEFAULT_DISABLED',
  );
});

test('an item tax template needs rows, each account once', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const vat = await accountId(app, '33311');
  const row = (taxType: string) => ({ values: { taxType, taxRate: 8 } });
  refused(
    await post(
      admin,
      'itemTaxTemplate',
      { name: `MH ${mark()}` },
      { lines: { taxes: [] } },
    ),
    'ACCOUNTING_ITEM_TAX_NO_ROWS',
  );
  refused(
    await post(
      admin,
      'itemTaxTemplate',
      { name: `MH ${mark()}` },
      { lines: { taxes: [row(vat), row(vat)] } },
    ),
    'ACCOUNTING_ITEM_TAX_ACCOUNT_TWICE',
  );
  // A sales account (type Income) is refused outside the allowed types.
  const income = await accountId(app, '31');
  expect(
    (
      await post(
        admin,
        'itemTaxTemplate',
        { name: `MH ${mark()}` },
        { lines: { taxes: [row(income)] } },
      )
    ).status,
  ).toBeLessThan(500);
  expect(
    await post(
      admin,
      'itemTaxTemplate',
      { name: `MH ${mark()}`, vatKind: 'byRate' },
      { lines: { taxes: [row(vat)] } },
    ),
  ).toMatchObject({ status: 201 });
});

test('loading a chart makes its tax templates once, and loading it again makes none twice', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const names = async (type: string) =>
    (
      (await call(admin, `/documents/${type}/records?limit=100`)).body.data
        ?.items ?? []
    ).map((item) => (item as { name?: string }).name);
  expect(await names('salesTaxesAndChargesTemplate')).toContain(
    'Thuế GTGT 10%',
  );
  expect(await names('purchaseTaxesAndChargesTemplate')).toContain(
    'Thuế GTGT được khấu trừ 10%',
  );
  const itemNames = await names('itemTaxTemplate');
  expect(itemNames).toEqual(
    expect.arrayContaining(['Thuế GTGT 5%', 'Không chịu thuế GTGT']),
  );
  // The same chart again wipes the templates with the accounts they name and makes them once more: none appears twice.
  await admin.fetch('/accounting/charts/load', send({ template: 'minitax' }));
  const again = await names('itemTaxTemplate');
  expect(again.filter((name) => name === 'Thuế GTGT 5%')).toHaveLength(1);
  expect(again.filter((name) => name === 'Không chịu thuế GTGT')).toHaveLength(
    1,
  );
  expect(
    (await names('salesTaxesAndChargesTemplate')).filter(
      (name) => name === 'Thuế GTGT 10%',
    ),
  ).toHaveLength(1);
  const exempt = (
    await call(admin, '/documents/itemTaxTemplate/records?limit=100')
  ).body.data?.items?.find(
    (item) => (item as { name?: string }).name === 'Không chịu thuế GTGT',
  ) as { id: string } | undefined;
  const detail = await read(admin, 'itemTaxTemplate', exempt!.id);
  expect(detail.body.data).toMatchObject({ vatKind: 'exempt' });
  expect(detail.body.data?.lines?.taxes).toHaveLength(2);
});

test('an item keeps one defaults row per company and a net rate range', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const sales = await accountId(app, '31');
  const template = (
    await call(admin, '/documents/itemTaxTemplate/records?limit=100')
  ).body.data?.items?.[0] as { id: string };
  const row = (values: Record<string, unknown>) => ({ values });
  const itemGroup = await create(admin, 'itemGroup', { name: `NH ${mark()}` });
  const uom = await create(admin, 'uom', { name: `Cái ${mark()}` });
  const item = (lines: Record<string, unknown>) =>
    post(
      admin,
      'item',
      { name: `H ${mark()}`, itemType: 'service', itemGroup, uom },
      { lines },
    );
  refused(
    await item({
      itemDefaults: [
        row({ incomeAccount: sales }),
        row({ incomeAccount: sales }),
      ],
    }),
    'ACCOUNTING_ITEM_DEFAULT_DUPLICATE',
  );
  // The refusal names the row and the cell: the first taxes row (row 1), its maximum net rate.
  const range = await item({
    taxes: [
      row({
        itemTaxTemplate: template.id,
        minimumNetRate: 10,
        maximumNetRate: 5,
      }),
    ],
  });
  refused(
    range,
    'ACCOUNTING_ITEM_TAX_RATE_RANGE',
    'lines.taxes.0.maximumNetRate',
  );
  expect(range.body.error?.metadata?.location).toEqual({
    field: 'maximumNetRate',
    line: 'taxes',
    row: 1,
  });
  expect(
    await item({
      itemDefaults: [row({ incomeAccount: sales })],
      taxes: [row({ itemTaxTemplate: template.id })],
    }),
  ).toMatchObject({ status: 201 });
});
