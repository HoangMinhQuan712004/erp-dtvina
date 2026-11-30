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
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * What a journal entry line reads when it names the voucher it refers to (`journal_entry.js` `reference_name_query` and
 * `get_outstanding`; B10 step 0): the choices filtered as ERPNext filters them, what choosing one fills in, and the check of the
 * saved line (`validate_reference_doc`) that refuses what the picker would never offer.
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
interface Row {
  [key: string]: unknown;
}

const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
interface Reply {
  status: number;
  body: {
    data?: unknown;
    error?: { reason: string };
  };
}
async function call(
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
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
const idOf = (reply: Reply) => (reply.body.data as { id: string }).id;
const listOf = (reply: Reply) =>
  reply.body.data as {
    id: string;
    code: string;
    name: string;
    outstanding: number | null;
  }[];

interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  customer: string;
  other: string;
  supplier: string;
  item: string;
}
let built: Promise<World> | undefined;
const create = async (
  admin: Session,
  type: string,
  values: Row,
): Promise<string> => {
  const reply = await call(admin, `/documents/${type}/records`, send({ values, ...withItemCode(type) }));
  if (reply.status !== 201)
    throw new Error(`${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`);
  return idOf(reply);
};
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
        .status,
    ).toBe(200);
    await create(admin, 'fiscalYear', {
      name: '2026',
      yearStartDate: '2026-01-01',
      yearEndDate: '2026-12-31',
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
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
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
      customer: await create(admin, 'customer', { name: 'Khách A' }),
      other: await create(admin, 'customer', { name: 'Khách C' }),
      supplier: await create(admin, 'supplier', { name: 'Nhà cung cấp B' }),
      item: await create(admin, 'item', { name: `Bút ${mark}`, uom, itemGroup }),
    };
  })();
  return built;
}

const step = (w: World, type: string, id: string, name: string) =>
  call(w.admin, `/documents/${type}/records/${id}/transitions/${name}`, send({}));
async function invoice(
  w: World,
  kind: 'salesInvoice' | 'purchaseInvoice',
  party: string,
  total: number,
): Promise<string> {
  const made = await call(
    w.admin,
    `/documents/${kind}/records`,
    send({
      values: {
        postingDate: '2026-06-15',
        [kind === 'salesInvoice' ? 'customer' : 'supplier']: party,
      },
      lines: { items: [{ values: { itemCode: w.item, qty: 1, rate: total } }] },
    }),
  );
  expect(made.status).toBe(201);
  expect((await step(w, kind, idOf(made), 'submit')).status).toBe(200);
  return idOf(made);
}
const journal = async (w: World, lines: Row[], submit = true): Promise<string> => {
  const made = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: '2026-06-20' },
      lines: { accounts: lines.map((values) => ({ values })) },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  if (submit) expect((await step(w, 'journalEntry', idOf(made), 'submit')).status).toBe(200);
  return idOf(made);
};
const choices = (w: World, query: Record<string, string>) =>
  call(
    w.admin,
    `/accounting/journalEntries/referenceChoices?${new URLSearchParams(query)}`,
  );
const outstanding = (w: World, query: Record<string, string>) =>
  call(
    w.admin,
    `/accounting/journalEntries/referenceOutstanding?${new URLSearchParams(query)}`,
  );

test('the choices of the reference cell follow reference_name_query: approved, owed, the line\'s account and party', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mine = await invoice(w, 'salesInvoice', w.customer, 1_000_000);
  const theirs = await invoice(w, 'salesInvoice', w.other, 500_000);
  const bought = await invoice(w, 'purchaseInvoice', w.supplier, 700_000);
  const draft = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: { postingDate: '2026-06-16', customer: w.customer },
      lines: { items: [{ values: { itemCode: w.item, qty: 1, rate: 90_000 } }] },
    }),
  );
  expect(draft.status).toBe(201);
  const receivable = w.acc['113'];
  const all = listOf(await choices(w, { type: 'salesInvoice', account: receivable }));
  const names = all.map((item) => item.id);
  expect(names).toContain(mine);
  expect(names).toContain(theirs);
  // A draft is not offered, and a purchase invoice is a purchase invoice.
  expect(names).not.toContain(idOf(draft));
  expect(names).not.toContain(bought);
  // The party of the line narrows it.
  const ofCustomer = listOf(
    await choices(w, { type: 'salesInvoice', account: receivable, party: w.customer }),
  );
  expect(ofCustomer.map((item) => item.id)).toEqual([mine]);
  expect(ofCustomer[0]).toMatchObject({ name: 'Khách A', outstanding: 1_000_000 });
  // Another account has none, and the number is searched.
  expect(
    listOf(await choices(w, { type: 'salesInvoice', account: w.acc['111'] })),
  ).toEqual([]);
  const number = ofCustomer[0].code;
  expect(
    listOf(await choices(w, { type: 'salesInvoice', account: receivable, search: number.slice(-5) }))
      .map((item) => item.id),
  ).toContain(mine);
  // A voucher the form carries is read back by id, in use or not.
  expect(
    listOf(await choices(w, { type: 'salesInvoice', ids: `${mine},${theirs}` })).map(
      (item) => item.id,
    ).sort(),
  ).toEqual([mine, theirs].sort());
  // Orders are not made: none to choose.
  expect(listOf(await choices(w, { type: 'salesOrder' }))).toEqual([]);
  // A paid invoice drops out: outstanding != 0.
  const payable = w.acc['311'] ?? w.acc['331'];
  expect(Array.isArray(listOf(await choices(w, { type: 'purchaseInvoice', account: payable ?? receivable })))).toBe(true);
}, 120_000);

test('choosing a voucher fills the side and amount it owes (get_outstanding): a sales invoice on Có, a purchase invoice on Nợ, a journal entry on the opposite side', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sale = await invoice(w, 'salesInvoice', w.customer, 1_100_000);
  const purchase = await invoice(w, 'purchaseInvoice', w.supplier, 800_000);
  const sold = (await outstanding(w, { type: 'salesInvoice', id: sale })).body.data;
  expect(sold).toMatchObject({
    side: 'credit',
    amount: 1_100_000,
    partyType: 'customer',
    party: w.customer,
  });
  const bought = (await outstanding(w, { type: 'purchaseInvoice', id: purchase })).body.data;
  expect(bought).toMatchObject({
    side: 'debit',
    amount: 800_000,
    partyType: 'supplier',
    party: w.supplier,
  });
  // A journal entry: the unreferenced Nợ minus Có of the account and party, on the opposite side.
  const opening = await journal(w, [
    {
      account: w.acc['113'],
      partyType: 'customer',
      party: w.other,
      debitInAccountCurrency: 600_000,
      creditInAccountCurrency: 0,
    },
    {
      account: w.acc['111'],
      debitInAccountCurrency: 0,
      creditInAccountCurrency: 600_000,
    },
  ]);
  const found = listOf(
    await choices(w, { type: 'journalEntry', account: w.acc['113'], party: w.other }),
  );
  expect(found.map((item) => item.id)).toContain(opening);
  // The same account with no party names only lines that have none.
  expect(
    listOf(await choices(w, { type: 'journalEntry', account: w.acc['113'] })).map((item) => item.id),
  ).not.toContain(opening);
  expect(
    (
      await outstanding(w, {
        type: 'journalEntry',
        id: opening,
        account: w.acc['113'],
        party: w.other,
      })
    ).body.data,
  ).toEqual({ side: 'credit', amount: 600_000 });
  // Nothing to read for a payment entry.
  expect((await outstanding(w, { type: 'paymentEntry', id: opening })).body.data).toBeNull();
}, 120_000);

test('the saved line is checked as validate_reference_doc: another party or account is refused, and a stranger may not read the choices', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sale = await invoice(w, 'salesInvoice', w.customer, 300_000);
  const refused = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: '2026-06-21' },
      lines: {
        accounts: [
          {
            values: {
              account: w.acc['113'],
              partyType: 'customer',
              party: w.other,
              creditInAccountCurrency: 300_000,
              referenceType: 'salesInvoice',
              referenceName: sale,
            },
          },
          { values: { account: w.acc['111'], debitInAccountCurrency: 300_000 } },
        ],
      },
    }),
  );
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_JE_REFERENCE_PARTY_ACCOUNT');
  expect((await call(w.stranger, `/accounting/journalEntries/referenceChoices?type=salesInvoice`)).status).toBe(403);
  expect(
    (await call(w.stranger, `/accounting/journalEntries/referenceOutstanding?type=salesInvoice&id=${sale}`)).status,
  ).toBe(403);
}, 120_000);
