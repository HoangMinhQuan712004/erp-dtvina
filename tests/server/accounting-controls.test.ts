// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { mutationDigest } from '@nocobase/app-server/router';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { expect } from 'vitest';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B8 of the accounting plan on the real types: the frozen date of the books, the credit and overdue limits of a customer, and the
 * opening invoice tool.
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
const TODAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
const YEAR = Number(TODAY.slice(0, 4));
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
    data?: Record<string, any> & { id: string };
    error?: {
      reason: string;
      message?: string;
      fieldViolations?: { field: string }[];
      metadata?: Record<string, any>;
    };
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
const amount = (value: unknown) => Number(value ?? 0);
const reasonOf = (reply: Reply) => reply.body.error?.reason;
const ok = (reply: Reply) =>
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: reply.status < 300 ? reply.status : 200,
    error: undefined,
  });

interface World {
  admin: Session;
  /** The role the company names for frozen entries, and a person who holds it besides being an administrator. */
  exempt: Session;
  /** A person who holds the credit controller role, and the role that bypasses the overdue limit (the same role). */
  controller: Session;
  stranger: Session;
  acc: Record<string, string>;
  item: string;
  temp: string;
  groupRoot: string;
}
let built: Promise<World> | undefined;
const create = async (
  admin: Session,
  type: string,
  values: Row,
  extra: Row = {},
): Promise<string> => {
  const reply = await call(
    admin,
    `/documents/${type}/records`,
    send({ values, ...extra }),
  );
  if (reply.status !== 201)
    throw new Error(
      `${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`,
    );
  return reply.body.data!.id;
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
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    // The chart has no temporary account: the opening invoices need one.
    const temp = await create(admin, 'account', {
      name: 'Tài khoản tạm đầu kỳ',
      accountNumber: '52',
      parentAccount: acc['5'],
      accountType: 'temporary',
    });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const item = await create(admin, 'item', {
      name: `Bút ${mark}`,
      uom,
      itemGroup,
    });
    const groupRoot = (
      await connection.query
        .selectFrom('customerGroups')
        .select(['id'])
        .where('parentCustomerGroup', 'is', null)
        .executeTakeFirstOrThrow<{ id: string }>()
    ).id;
    const authz = app.container.resolve(authorizationToken);
    for (const key of ['frozenOkB8', 'creditControllerB8'])
      await authz.permissionSets.create({
        key,
        grants: [
          {
            resource: { type: 'settings', id: 'accounting.settings' },
            actions: [{ action: 'read' }],
          },
        ] as never,
      });
    const person = async (name: string, roles: string[]) => {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      const { data } = (await response.json()) as { data: { id: string } };
      for (const role of roles)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    return {
      admin,
      exempt: await person('exempt', ['root', 'frozenOkB8']),
      controller: await person('controller', ['root', 'creditControllerB8']),
      stranger: await person('stranger', []),
      acc,
      item,
      temp,
      groupRoot,
    };
  })();
  return built;
}

const company = (w: World, body: Row) =>
  call(w.admin, '/accounting/company', send(body, 'PUT'));
const settings = (w: World, body: Row) =>
  call(w.admin, '/accounting/settings', send(body, 'PUT'));
const step = (
  session: Session,
  type: string,
  id: string,
  name: string,
  body: unknown = name === 'cancel' ? { reason: 'test' } : {},
) =>
  call(
    session,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
const row = (app: Application, table: string, id: string): Promise<Row> =>
  connectionOf(app)
    .query.selectFrom(table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow<Row>();
const glOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .where('isCancelled', '=', false)
    .execute<Row>();
const mark = () => randomUUID().slice(0, 6);
const customer = (
  w: World,
  values: Row = {},
  creditLimits: Row[] = [],
): Promise<string> =>
  create(
    w.admin,
    'customer',
    { name: `Khách ${mark()}`, ...values },
    creditLimits.length
      ? { lines: { creditLimits: creditLimits.map((v) => ({ values: v })) } }
      : {},
  );

/** A saved invoice of one line; its id. Not approved. */
async function draft(
  w: World,
  party: string,
  total: number,
  values: Row = {},
  lines: Row = {},
  kind = 'salesInvoice',
): Promise<string> {
  const made = await call(
    w.admin,
    `/documents/${kind}/records`,
    send({
      values: {
        postingDate: `${YEAR}-06-15`,
        [kind === 'salesInvoice' ? 'customer' : 'supplier']: party,
        ...values,
      },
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
  return made.body.data!.id;
}
async function approved(
  w: World,
  party: string,
  total: number,
  values: Row = {},
  by: Session = w.admin,
): Promise<string> {
  const id = await draft(w, party, total, values);
  ok(await step(by, 'salesInvoice', id, 'submit'));
  return id;
}

test('the frozen date stops an approval and a cancellation, of every voucher that posts, but not a person holding the role', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const party = await customer(w);
  // Before the books are frozen: one approved invoice (to cancel later), one draft (to approve later), one at a free date.
  const old = await approved(w, party, 1_000_000, {
    postingDate: `${YEAR}-03-01`,
  });
  const late = await draft(w, party, 500_000, { postingDate: `${YEAR}-03-10` });
  const free = await draft(w, party, 700_000, { postingDate: `${YEAR}-06-15` });
  const journal = (postingDate: string) =>
    call(
      w.admin,
      '/documents/journalEntry/records',
      send({
        values: { voucherType: 'journalEntry', postingDate },
        lines: {
          accounts: [
            {
              values: {
                account: w.acc['111'],
                debitInAccountCurrency: 100_000,
                creditInAccountCurrency: 0,
              },
            },
            {
              values: {
                account: w.acc['51'],
                debitInAccountCurrency: 0,
                creditInAccountCurrency: 100_000,
              },
            },
          ],
        },
      }),
    );
  const receipt = (postingDate: string) =>
    call(
      w.admin,
      '/documents/paymentEntry/records',
      send({
        values: {
          paymentType: 'receive',
          postingDate,
          paidAmount: 100_000,
          partyType: 'customer',
          party,
          paidTo: w.acc['111'],
        },
      }),
    );
  const journalFrozen = (await journal(`${YEAR}-04-30`)).body.data!.id;
  const journalFree = (await journal(`${YEAR}-05-01`)).body.data!.id;
  const receiptFrozen = (await receipt(`${YEAR}-04-30`)).body.data!.id;
  const receiptFree = (await receipt(`${YEAR}-05-01`)).body.data!.id;

  // The company names the role and the day.
  const named = await company(w, {
    accountsFrozenTillDate: `${YEAR}-04-30`,
    roleAllowedForFrozenEntries: 'frozenOkB8',
  });
  expect(named.status).toBe(200);
  try {
    // An invoice dated on or before the day is refused when approved, with the day in the message and the cell it is about.
    const refused = await step(w.admin, 'salesInvoice', late, 'submit');
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(reasonOf(refused)).toBe('ACCOUNTING_FROZEN_POSTING');
    expect(refused.body.error?.message).toContain(`${YEAR}-04-30`);
    expect(refused.body.error?.metadata).toMatchObject({
      frozenTillDate: `${YEAR}-04-30`,
      postingDate: `${YEAR}-03-10`,
      location: { field: 'postingDate' },
    });
    expect((await row(app, 'salesInvoices', late)).status).toBe('draft');
    expect(await glOf(app, late)).toHaveLength(0);
    // A later day is free; saving a draft in the frozen period was never stopped (ERPNext checks the ledger only).
    ok(await step(w.admin, 'salesInvoice', free, 'submit'));
    // Cancelling an invoice of the frozen period is refused too, and it stays approved.
    const cancelRefused = await step(w.admin, 'salesInvoice', old, 'cancel');
    expect(reasonOf(cancelRefused)).toBe('ACCOUNTING_FROZEN_CANCEL');
    expect((await row(app, 'salesInvoices', old)).status).toBe('approved');
    expect((await glOf(app, old)).length).toBeGreaterThan(0);
    // A journal entry and a payment entry are held to the day as well, on the day itself and not the day after.
    expect(reasonOf(await step(w.admin, 'journalEntry', journalFrozen, 'submit'))).toBe(
      'ACCOUNTING_FROZEN_POSTING',
    );
    ok(await step(w.admin, 'journalEntry', journalFree, 'submit'));
    expect(reasonOf(await step(w.admin, 'paymentEntry', receiptFrozen, 'submit'))).toBe(
      'ACCOUNTING_FROZEN_POSTING',
    );
    ok(await step(w.admin, 'paymentEntry', receiptFree, 'submit'));
    // A person who holds the role writes in the frozen period, and cancels in it.
    ok(await step(w.exempt, 'salesInvoice', late, 'submit'));
    expect((await glOf(app, late)).length).toBeGreaterThan(0);
    ok(await step(w.exempt, 'salesInvoice', old, 'cancel'));
    ok(await step(w.exempt, 'journalEntry', journalFrozen, 'submit'));
    ok(await step(w.exempt, 'paymentEntry', receiptFrozen, 'submit'));
    // A cancelled voucher of a frozen day, cancelled by the administrator without the role: refused.
    expect(reasonOf(await step(w.admin, 'journalEntry', journalFrozen, 'cancel'))).toBe(
      'ACCOUNTING_FROZEN_CANCEL',
    );
    // The preview of the ledger tells the same story, in the person's own terms.
    const again = await draft(w, party, 100_000, {
      postingDate: `${YEAR}-04-01`,
    });
    const preview = await call(
      w.admin,
      `/accounting/ledger/preview/salesInvoice/${again}`,
    );
    expect(JSON.stringify(preview.body)).toContain('ACCOUNTING_FROZEN_POSTING');
  } finally {
    expect(
      (
        await company(w, {
          accountsFrozenTillDate: null,
          roleAllowedForFrozenEntries: null,
        })
      ).status,
    ).toBe(200);
  }
  // Frozen with no role named: nobody writes, an administrator included.
  expect(
    (await company(w, { accountsFrozenTillDate: `${YEAR}-12-31` })).status,
  ).toBe(200);
  try {
    const none = await draft(w, party, 100_000, { postingDate: `${YEAR}-07-01` });
    expect(reasonOf(await step(w.admin, 'salesInvoice', none, 'submit'))).toBe(
      'ACCOUNTING_FROZEN_POSTING',
    );
    expect(reasonOf(await step(w.exempt, 'salesInvoice', none, 'submit'))).toBe(
      'ACCOUNTING_FROZEN_POSTING',
    );
  } finally {
    await company(w, { accountsFrozenTillDate: null });
  }
});

test('the credit limit is the customer\'s, else the group\'s, else the company\'s; it stops an approval, and warns when saving', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const refusedReason = async (id: string, by: Session = w.admin) => {
    const reply = await step(by, 'salesInvoice', id, 'submit');
    return { reply, reason: reasonOf(reply) };
  };

  // The customer's own limit: 5,000,000. The second invoice would take the debt to 6,000,000.
  const own = await customer(w, {}, [{ creditLimit: 5_000_000 }]);
  await approved(w, own, 3_000_000);
  const second = await draft(w, own, 3_000_000);
  const over = await refusedReason(second);
  expect(over.reason).toBe('ACCOUNTING_CREDIT_LIMIT_EXCEEDED');
  expect(over.reply.body.error?.metadata).toMatchObject({
    customer: own,
    outstanding: 6_000_000,
    limit: 5_000_000,
  });
  // The refusal undid the approval: still a draft, nothing in the ledger.
  expect((await row(app, 'salesInvoices', second)).status).toBe('draft');
  expect(await glOf(app, second)).toHaveLength(0);
  // Exactly at the limit is not over it.
  const atLimit = await draft(w, own, 2_000_000);
  ok(await step(w.admin, 'salesInvoice', atLimit, 'submit'));

  // The group's limit applies when the customer has none of its own, and the customer's own wins when it has one.
  const group = await create(
    w.admin,
    'customerGroup',
    { name: `Nhóm khách ${mark()}`, parentCustomerGroup: w.groupRoot },
    { lines: { creditLimits: [{ values: { creditLimit: 1_000_000 } }] } },
  );
  const grouped = await customer(w, { customerGroup: group });
  const groupOver = await draft(w, grouped, 1_500_000);
  expect((await refusedReason(groupOver)).reason).toBe(
    'ACCOUNTING_CREDIT_LIMIT_EXCEEDED',
  );
  const groupedOwn = await customer(w, { customerGroup: group }, [
    { creditLimit: 4_000_000 },
  ]);
  ok(
    await step(
      w.admin,
      'salesInvoice',
      await draft(w, groupedOwn, 1_500_000),
      'submit',
    ),
  );

  // The company's limit applies when neither has one; 0 anywhere is no limit.
  const plain = await customer(w);
  const bigPlain = await draft(w, plain, 9_000_000);
  ok(await step(w.admin, 'salesInvoice', bigPlain, 'submit'));
  expect((await company(w, { creditLimit: 2_000_000 })).status).toBe(200);
  try {
    const fallback = await customer(w);
    expect(
      (await refusedReason(await draft(w, fallback, 2_500_000))).reason,
    ).toBe('ACCOUNTING_CREDIT_LIMIT_EXCEEDED');
    ok(await step(w.admin, 'salesInvoice', await draft(w, fallback, 1_900_000), 'submit'));
    // The customer's own limit is above the company's: the own one decides.
    const richer = await customer(w, {}, [{ creditLimit: 8_000_000 }]);
    ok(await step(w.admin, 'salesInvoice', await draft(w, richer, 7_000_000), 'submit'));

    // Saving only warns, and only when the setting is on (previewMode).
    const warned = await draft(w, fallback, 500_000);
    const quiet = await call(
      w.admin,
      `/accounting/invoices/salesInvoice/${warned}/warnings`,
    );
    ok(quiet);
    expect(quiet.body.data?.warnings).toEqual([]);
    expect((await settings(w, { previewMode: true })).status).toBe(200);
    try {
      const loud = await call(
        w.admin,
        `/accounting/invoices/salesInvoice/${warned}/warnings`,
      );
      ok(loud);
      expect(loud.body.data?.warnings).toHaveLength(1);
      expect(loud.body.data?.warnings[0]).toMatchObject({
        reason: 'ACCOUNTING_CREDIT_LIMIT_EXCEEDED',
        metadata: { customer: fallback, outstanding: 2_400_000, limit: 2_000_000 },
      });
      // A return invoice is not warned about; the controller is not either.
      const within = await draft(w, richer, 100_000);
      expect(
        (
          await call(
            w.admin,
            `/accounting/invoices/salesInvoice/${within}/warnings`,
          )
        ).body.data?.warnings,
      ).toEqual([]);
    } finally {
      await settings(w, { previewMode: false });
    }
  } finally {
    await company(w, { creditLimit: null });
  }

  // Raising the debt past the limit is possible for the credit controller role only.
  expect(
    (await settings(w, { creditController: 'creditControllerB8' })).status,
  ).toBe(200);
  try {
    const capped = await customer(w, {}, [{ creditLimit: 1_000_000 }]);
    const big = await draft(w, capped, 1_800_000);
    expect((await refusedReason(big)).reason).toBe(
      'ACCOUNTING_CREDIT_LIMIT_EXCEEDED',
    );
    expect((await refusedReason(big, w.exempt)).reason).toBe(
      'ACCOUNTING_CREDIT_LIMIT_EXCEEDED',
    );
    ok(await step(w.controller, 'salesInvoice', big, 'submit'));
    expect(amount((await row(app, 'salesInvoices', big)).outstandingAmount)).toBe(
      1_800_000,
    );

    // A return invoice is not held to the limit, over it or not: it only lowers the debt.
    const returned = await draft(
      w,
      capped,
      0,
      { isReturn: true, returnAgainst: big },
      { items: [{ values: { itemCode: w.item, qty: -1, rate: 300_000 } }] },
    );
    ok(await step(w.admin, 'salesInvoice', returned, 'submit'));
    // An opening invoice is not held to it either (it is the debt the books start with).
    const opening = await call(
      w.admin,
      '/accounting/openingInvoices',
      send({
        invoiceType: 'sales',
        invoices: [{ party: capped, outstandingAmount: 5_000_000 }],
      }),
    );
    ok(opening);
    expect(opening.body.data).toMatchObject({ created: 1, failed: 0 });
  } finally {
    await settings(w, { creditController: null });
  }

  // A new limit below what the customer already owes is refused when the customer is saved, and not when it is left alone.
  const owing = await customer(w, {}, [{ creditLimit: 9_000_000 }]);
  await approved(w, owing, 3_000_000);
  const below = await call(
    w.admin,
    `/documents/customer/records/${owing}`,
    send(
      { values: {}, lines: { creditLimits: [{ values: { creditLimit: 2_000_000 } }] } },
      'PATCH',
    ),
  );
  expect(reasonOf(below)).toBe('ACCOUNTING_CREDIT_LIMIT_BELOW_OUTSTANDING');
  expect(below.body.error?.fieldViolations?.[0]?.field).toBe(
    'lines.creditLimits.0.creditLimit',
  );
  ok(
    await call(
      w.admin,
      `/documents/customer/records/${owing}`,
      send(
        { values: {}, lines: { creditLimits: [{ values: { creditLimit: 3_000_000 } }] } },
        'PATCH',
      ),
    ),
  );
});

test('the overdue limit stops an approval when the setting is on, unless the person holds the bypass role', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(
    (
      await settings(w, {
        enableOverdueBillingThreshold: true,
        roleAllowedToBypassOverdueBilling: 'creditControllerB8',
      })
    ).status,
  ).toBe(200);
  try {
    const late = await customer(w, {}, [
      { creditLimit: 0, overdueBillingThreshold: 1_000_000 },
    ]);
    // 2,000,000 that fell due last year: over the threshold from the day it is approved, so only the bypass role approves it.
    const overdue = await draft(w, late, 2_000_000, {
      postingDate: `${YEAR - 1}-03-01`,
      dueDate: `${YEAR - 1}-03-15`,
    });
    const refused = await step(w.admin, 'salesInvoice', overdue, 'submit');
    expect(reasonOf(refused)).toBe('ACCOUNTING_OVERDUE_LIMIT_EXCEEDED');
    expect(refused.body.error?.metadata).toMatchObject({
      overdue: 2_000_000,
      threshold: 1_000_000,
    });
    ok(await step(w.controller, 'salesInvoice', overdue, 'submit'));
    // The next invoice is refused for the debt already overdue, though it is small and not due.
    const next = await draft(w, late, 10_000, {
      postingDate: `${YEAR}-06-15`,
      dueDate: `${YEAR + 1}-06-15`,
    });
    expect(reasonOf(await step(w.admin, 'salesInvoice', next, 'submit'))).toBe(
      'ACCOUNTING_OVERDUE_LIMIT_EXCEEDED',
    );
    ok(await step(w.controller, 'salesInvoice', next, 'submit'));
    // A customer with no threshold, or the setting off, is not held.
    const free = await customer(w);
    ok(
      await step(
        w.admin,
        'salesInvoice',
        await draft(w, free, 10_000, { dueDate: `${YEAR - 1}-01-01`, postingDate: `${YEAR - 1}-01-01` }),
        'submit',
      ),
    );
    expect((await settings(w, { enableOverdueBillingThreshold: false })).status).toBe(200);
    ok(
      await step(
        w.admin,
        'salesInvoice',
        await draft(w, late, 10_000, { dueDate: `${YEAR + 1}-06-15` }),
        'submit',
      ),
    );
  } finally {
    await settings(w, {
      enableOverdueBillingThreshold: false,
      roleAllowedToBypassOverdueBilling: null,
    });
  }
});

interface OpeningRow {
  row: number;
  ok: boolean;
  id?: string;
  number?: string | null;
  reason?: string;
  message?: string;
  location?: { field: string };
}
const OPENING = '/accounting/openingInvoices';
const opening = (w: World, body: Row, session: Session = w.admin) =>
  call(session, OPENING, send(body));
const resultsOf = (reply: Reply) =>
  reply.body.data!.results as unknown as OpeningRow[];

test('opening invoices: sales and purchase, posted against the temporary account; a bad row does not spoil the others', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const buyer = await customer(w);
  const buyer2 = await customer(w);
  const supplier = await create(w.admin, 'supplier', { name: `NCC ${mark()}` });

  // What the tool shows when it opens: the account it will use.
  const summary = await call(w.admin, `${OPENING}/summary`);
  ok(summary);
  expect(summary.body.data?.temporaryOpeningAccount).toMatchObject({
    id: w.temp,
    number: '52',
  });

  // Sales: one row per invoice, approved, posted Nợ phải thu / Có tài khoản tạm.
  const sales = await opening(w, {
    invoiceType: 'sales',
    invoices: [
      {
        party: buyer,
        outstandingAmount: 4_000_000,
        postingDate: `${YEAR - 1}-12-31`,
        dueDate: `${YEAR}-01-30`,
        invoiceNumber: 'OLD-001',
      },
      { party: buyer2, outstandingAmount: 900_000, qty: 3 },
    ],
  });
  ok(sales);
  expect(sales.body.data).toMatchObject({
    mode: 'now',
    total: 2,
    created: 2,
    failed: 0,
  });
  const [first, second] = resultsOf(sales);
  expect(first).toMatchObject({ row: 1, ok: true });
  const invoice = await row(app, 'salesInvoices', first!.id!);
  expect(invoice).toMatchObject({
    status: 'approved',
    customer: buyer,
    isOpening: true,
  });
  expect(amount(invoice.grandTotal)).toBe(4_000_000);
  expect(amount(invoice.outstandingAmount)).toBe(4_000_000);
  expect(String(invoice.remarks)).toContain('OLD-001');
  // The posting date is the one the row gave; the opening invoice builds no payment schedule.
  expect(String(invoice.postingDate).slice(0, 10)).toBe(`${YEAR - 1}-12-31`);
  expect(
    await connectionOf(app)
      .query.selectFrom('salesInvoicePaymentSchedule')
      .select(['id'])
      .where('documentId', '=', first!.id!)
      .execute(),
  ).toHaveLength(0);
  const entries = await glOf(app, first!.id!);
  const byAccount = (account: string) =>
    entries
      .filter((entry) => entry.account === account)
      .reduce((sum, entry) => sum + amount(entry.debit) - amount(entry.credit), 0);
  expect(byAccount(w.acc['113'])).toBe(4_000_000);
  expect(byAccount(w.temp)).toBe(-4_000_000);
  expect(entries.every((entry) => entry.isOpening === true)).toBe(true);
  // 900,000 over a quantity of 3 divides exactly: 300,000 each. 4 does not divide 1,000,001: quantity 1.
  const items = await connectionOf(app)
    .query.selectFrom('salesInvoiceItems')
    .select(['qty', 'rate', 'incomeAccount'])
    .where('documentId', '=', second!.id!)
    .execute<Row>();
  expect(items).toHaveLength(1);
  expect(amount(items[0]!.qty)).toBe(3);
  expect(amount(items[0]!.rate)).toBe(300_000);
  expect(items[0]!.incomeAccount).toBe(w.temp);

  // Purchase: Có phải trả / Nợ tài khoản tạm; the invoice number goes to the supplier's bill number.
  const purchase = await opening(w, {
    invoiceType: 'purchase',
    invoices: [
      {
        party: supplier,
        outstandingAmount: 2_500_000,
        invoiceNumber: 'NCC-77',
        supplierInvoiceDate: `${YEAR - 1}-11-20`,
        postingDate: `${YEAR - 1}-12-31`,
      },
      // Quantity 3 over 1,000,001 does not divide: one unit at the whole amount, the quantity in the description.
      { party: supplier, outstandingAmount: 1_000_001, qty: 3 },
    ],
  });
  ok(purchase);
  expect(purchase.body.data).toMatchObject({ created: 2, failed: 0 });
  const bought = await row(app, 'purchaseInvoices', resultsOf(purchase)[0]!.id!);
  expect(bought).toMatchObject({ isOpening: true, status: 'approved', billNo: 'NCC-77' });
  const bills = await glOf(app, resultsOf(purchase)[0]!.id!);
  expect(
    bills
      .filter((entry) => entry.account === w.temp)
      .reduce((sum, entry) => sum + amount(entry.debit) - amount(entry.credit), 0),
  ).toBe(2_500_000);
  const odd = await connectionOf(app)
    .query.selectFrom('purchaseInvoiceItems')
    .select(['qty', 'rate', 'description', 'expenseAccount'])
    .where('documentId', '=', resultsOf(purchase)[1]!.id!)
    .executeTakeFirstOrThrow<Row>();
  expect(amount(odd.qty)).toBe(1);
  expect(amount(odd.rate)).toBe(1_000_001);
  expect(String(odd.description)).toContain('Original Quantity: 3');
  expect(odd.expenseAccount).toBe(w.temp);

  // A row that is wrong is reported with its number and the others still go through.
  const mixed = await opening(w, {
    invoiceType: 'sales',
    invoices: [
      { party: buyer, outstandingAmount: 100_000 },
      { party: 'does-not-exist', outstandingAmount: 100_000 },
      { party: buyer, outstandingAmount: 0 },
      { party: buyer, outstandingAmount: 100_000, temporaryOpeningAccount: w.acc['111'] },
      { party: buyer, outstandingAmount: 100_000, qty: -1 },
      { party: buyer, outstandingAmount: 100_000 },
    ],
  });
  ok(mixed);
  expect(mixed.body.data).toMatchObject({ total: 6, created: 2, failed: 4 });
  const results = resultsOf(mixed);
  expect(results.map((result) => [result.row, result.ok, result.reason])).toEqual([
    [1, true, undefined],
    [2, false, 'ACCOUNTING_OPENING_ROW_PARTY_NOT_FOUND'],
    [3, false, 'ACCOUNTING_OPENING_ROW_AMOUNT_REQUIRED'],
    [4, false, 'ACCOUNTING_OPENING_ROW_ACCOUNT_NOT_TEMPORARY'],
    [5, false, 'ACCOUNTING_OPENING_ROW_QTY'],
    [6, true, undefined],
  ]);
  expect(results[1]!.location).toMatchObject({ field: 'party' });
  // A row the invoice itself refuses (a frozen day) is reported too, and leaves no draft behind.
  expect((await company(w, { accountsFrozenTillDate: `${YEAR - 1}-12-31` })).status).toBe(200);
  try {
    const frozen = await opening(w, {
      invoiceType: 'sales',
      invoices: [
        { party: buyer, outstandingAmount: 100_000, postingDate: `${YEAR - 1}-12-31` },
        { party: buyer, outstandingAmount: 100_000, postingDate: `${YEAR}-01-02` },
      ],
    });
    ok(frozen);
    expect(resultsOf(frozen).map((result) => [result.ok, result.reason])).toEqual([
      [false, 'ACCOUNTING_FROZEN_POSTING'],
      [true, undefined],
    ]);
    const drafts = await connectionOf(app)
      .query.selectFrom('salesInvoices')
      .select(['id'])
      .where('customer', '=', buyer)
      .where('status', '=', 'draft')
      .execute();
    expect(drafts).toHaveLength(0);
  } finally {
    await company(w, { accountsFrozenTillDate: null });
  }
  const tally = await call(w.admin, `${OPENING}/summary`);
  expect(tally.body.data?.sales.invoices).toBeGreaterThanOrEqual(5);
  expect(tally.body.data?.purchase.invoices).toBeGreaterThanOrEqual(2);

  // Missing parties: the tool makes them when asked, finds one by its name, and refuses a name that fits two.
  const name = `Khách mới ${mark()}`;
  const twin = `Trùng ${mark()}`;
  await create(w.admin, 'customer', { name: twin });
  await create(w.admin, 'customer', { name: twin });
  const missing = await opening(w, {
    invoiceType: 'sales',
    createMissingParty: true,
    invoices: [
      { partyName: name, outstandingAmount: 250_000 },
      { partyName: name, outstandingAmount: 250_000 },
      { partyName: twin, outstandingAmount: 250_000 },
      { outstandingAmount: 250_000 },
    ],
  });
  ok(missing);
  expect(resultsOf(missing).map((result) => result.reason)).toEqual([
    undefined,
    undefined,
    'ACCOUNTING_OPENING_ROW_PARTY_AMBIGUOUS',
    'ACCOUNTING_OPENING_ROW_PARTY_REQUIRED',
  ]);
  expect(
    await connectionOf(app)
      .query.selectFrom('customers')
      .select(['id'])
      .where('name', '=', name)
      .execute(),
  ).toHaveLength(1);
  // A new supplier needs the group it belongs to.
  const noGroup = await opening(w, {
    invoiceType: 'purchase',
    createMissingParty: true,
    invoices: [{ partyName: `NCC mới ${mark()}`, outstandingAmount: 100_000 }],
  });
  expect(resultsOf(noGroup)[0]!.reason).toBe(
    'ACCOUNTING_OPENING_SUPPLIER_GROUP_REQUIRED',
  );

  // A request with nothing, or a type that is not one.
  expect(reasonOf(await opening(w, { invoiceType: 'sales', invoices: [] }))).toBeDefined();
  expect(
    (await opening(w, { invoiceType: 'other', invoices: [{ party: buyer }] }))
      .status,
  ).toBe(400);
});

test('fifty opening invoices or more are made in the background and read back by run', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const buyer = await customer(w);
  const rows = Array.from({ length: 50 }, (_, index) =>
    index === 7
      ? { party: 'missing', outstandingAmount: 1000 }
      : { party: buyer, outstandingAmount: 1000 + index },
  );
  const started = await opening(w, { invoiceType: 'sales', invoices: rows });
  expect(started.status).toBe(202);
  expect(started.body.data).toMatchObject({ mode: 'background', total: 50 });
  const runId = String(started.body.data!.runId);
  // Nobody else reads the run.
  expect(
    reasonOf(await call(w.exempt, `${OPENING}/runs/${runId}`)),
  ).toBe('ACCOUNTING_OPENING_RUN_NOT_FOUND');
  let run: Reply | undefined;
  for (let attempt = 0; attempt < 240; attempt += 1) {
    run = await call(w.admin, `${OPENING}/runs/${runId}`);
    if (run.body.data?.status === 'done') break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  ok(run!);
  expect(run!.body.data).toMatchObject({
    status: 'done',
    total: 50,
    done: 50,
    failed: 1,
  });
  const results = run!.body.data!.results as OpeningRow[];
  expect(results).toHaveLength(50);
  expect(results[7]).toMatchObject({
    row: 8,
    ok: false,
    reason: 'ACCOUNTING_OPENING_ROW_PARTY_NOT_FOUND',
  });
  expect(results.filter((result) => result.ok)).toHaveLength(49);
  const made = await connectionOf(app)
    .query.selectFrom('salesInvoices')
    .select(['id', 'status', 'remarks'])
    .where('customer', '=', buyer)
    .execute<Row>();
  expect(made).toHaveLength(49);
  expect(made.every((invoice) => invoice.status === 'approved')).toBe(true);
  expect(String(made[0]!.remarks)).toContain(`[OIC:${runId}:`);
}, 180_000);

test('the opening invoice routes need a session and the permission item', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const body = { invoiceType: 'sales', invoices: [{ party: 'x', outstandingAmount: 1 }] };
  expect((await request(OPENING, send(body))).status).toBe(401);
  expect((await request(`${OPENING}/summary`)).status).toBe(401);
  expect((await request(`${OPENING}/runs/x`)).status).toBe(401);
  expect(
    (await request('/accounting/invoices/salesInvoice/x/warnings')).status,
  ).toBe(401);
  for (const denied of [
    await call(w.stranger, OPENING, send(body)),
    await call(w.stranger, `${OPENING}/summary`),
    await call(w.stranger, `${OPENING}/runs/x`),
  ]) {
    expect(denied.status).toBe(403);
    expect(reasonOf(denied)).toBe('ACCOUNTING_OPENING_FORBIDDEN');
  }
  // The warning needs the right to read the invoice.
  expect(
    (await call(w.stranger, '/accounting/invoices/salesInvoice/x/warnings')).status,
  ).toBe(403);
  ok(await call(w.admin, `${OPENING}/summary`));

  // The item grants the tool and nothing else: the person may open it, but each row meets the rules of the invoice type.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'openingToolB8',
    grants: [
      {
        resource: { type: 'settings', id: 'accounting.openingInvoices' },
        actions: [{ action: 'create' }],
      },
    ] as never,
  });
  const username = `tool${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const made = await w.admin.fetch(
    '/users',
    send({
      name: 'tool',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  const userId = ((await made.json()) as { data: { id: string } }).data.id;
  await authz.permissionSets.assign({
    permissionSet: 'openingToolB8',
    subject: { type: 'user', id: userId },
  });
  const tool = await signIn(testApp, { username, password: PASSWORD });
  ok(await call(tool, `${OPENING}/summary`));
  const party = await customer(w);
  const tried = await opening(
    w,
    { invoiceType: 'sales', invoices: [{ party, outstandingAmount: 1000 }] },
    tool,
  );
  expect(tried.status).toBe(200);
  expect(resultsOf(tried)[0]).toMatchObject({ ok: false, row: 1 });
  expect(resultsOf(tried)[0]!.reason).toBeDefined();
  expect(
    await connectionOf(app)
      .query.selectFrom('salesInvoices')
      .select(['id'])
      .where('customer', '=', party)
      .execute(),
  ).toHaveLength(0);
});

test('opening invoices: the same operation key answers the first outcome and makes nothing more; another key makes new invoices', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const buyer = await customer(w);
  const keyed = (body: Row, key: string) => {
    const base = send(body);
    return { ...base, headers: { ...base.headers, 'Idempotency-Key': key } };
  };
  const fresh = () => `${Date.now()}.${randomUUID()}`;
  const countOf = async () =>
    (
      await connectionOf(app)
        .query.selectFrom('salesInvoices')
        .select(['id'])
        .where('customer', '=', buyer)
        .execute<Row>()
    ).length;
  const small = {
    invoiceType: 'sales',
    invoices: [
      { party: buyer, outstandingAmount: 1_000_000 },
      { party: buyer, outstandingAmount: 2_000_000 },
    ],
  };

  // Branch "now": a second send with the same key is the first answer, with no new invoices.
  const key = fresh();
  const first = await call(w.admin, OPENING, keyed(small, key));
  ok(first);
  expect(first.body.data).toMatchObject({ mode: 'now', created: 2 });
  expect(await countOf()).toBe(2);
  const again = await call(w.admin, OPENING, keyed(small, key));
  expect(again.status).toBe(200);
  expect(again.body.data).toEqual(first.body.data);
  expect(await countOf()).toBe(2);
  // Another key is another operation.
  ok(await call(w.admin, OPENING, keyed(small, fresh())));
  expect(await countOf()).toBe(4);
  // No key at all is refused before anything is made.
  const bare = send(small);
  delete (bare.headers as Record<string, string>)['Idempotency-Key'];
  expect(reasonOf(await call(w.admin, OPENING, bare))).toBe(
    'OPERATION_KEY_REQUIRED',
  );
  expect(await countOf()).toBe(4);

  // Branch "background": the same key gives the same run id and queues no second run.
  const big = {
    invoiceType: 'sales',
    invoices: Array.from({ length: 50 }, (_, index) => ({
      party: buyer,
      outstandingAmount: 1000 + index,
    })),
  };
  const runCount = async () =>
    (
      await connectionOf(app)
        .query.selectFrom('openingInvoiceRuns')
        .select(['id'])
        .execute<Row>()
    ).length;
  const runsBefore = await runCount();
  const bigKey = fresh();
  const started = await call(w.admin, OPENING, keyed(big, bigKey));
  expect(started.status).toBe(202);
  const restarted = await call(w.admin, OPENING, keyed(big, bigKey));
  expect(restarted.status).toBe(202);
  expect(restarted.body.data!.runId).toBe(started.body.data!.runId);
  expect(await runCount()).toBe(runsBefore + 1);
  const other = await call(w.admin, OPENING, keyed(big, fresh()));
  expect(other.body.data!.runId).not.toBe(started.body.data!.runId);
  // Let both runs finish so the database is not closed under them.
  for (const runId of [started.body.data!.runId, other.body.data!.runId]) {
    for (let attempt = 0; attempt < 240; attempt += 1) {
      const run = await call(w.admin, `${OPENING}/runs/${String(runId)}`);
      if (run.body.data?.status === 'done') break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}, 300_000);

test('opening invoices: two requests with one key at the same time make one set; a claim that is still running answers 409 until its lease is past', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const buyer = await customer(w);
  const keyed = (body: Row, key: string) => {
    const base = send(body);
    return { ...base, headers: { ...base.headers, 'Idempotency-Key': key } };
  };
  const countOf = async () =>
    (
      await connectionOf(app)
        .query.selectFrom('salesInvoices')
        .select(['id'])
        .where('customer', '=', buyer)
        .execute<Row>()
    ).length;
  const body = {
    invoiceType: 'sales',
    invoices: [
      { party: buyer, outstandingAmount: 1_000_000 },
      { party: buyer, outstandingAmount: 2_000_000 },
    ],
  };
  const key = `${Date.now()}.${randomUUID()}`;

  // Two attempts at once (two pool connections, as two processes would be): one makes the set, the other either waits for
  // it with 409 or, arriving after it finished, gets its answer.
  const [one, two] = await Promise.all([
    call(w.admin, OPENING, keyed(body, key)),
    call(w.admin, OPENING, keyed(body, key)),
  ]);
  const statuses = [one.status, two.status].sort();
  expect(statuses[0]).toBe(200);
  if (statuses[1] === 409)
    expect(reasonOf(one.status === 409 ? one : two)).toBe(
      'OPERATION_IN_PROGRESS',
    );
  else expect(statuses[1]).toBe(200);
  expect(await countOf()).toBe(2);

  // The first attempt's process died: the claim is unfinished. Within its lease a retry gets 409 and makes nothing.
  const digest = mutationDigest(body);
  const receipts = () =>
    connectionOf(app).query.updateTable('mutationReceipts').where('digest', '=', digest);
  await receipts()
    .set({ result: null, expiresAt: new Date(Date.now() + 60_000) })
    .execute();
  const waiting = await call(w.admin, OPENING, keyed(body, key));
  expect(waiting.status).toBe(409);
  expect(reasonOf(waiting)).toBe('OPERATION_IN_PROGRESS');
  expect(await countOf()).toBe(2);

  // Past its lease the claim is free again and the same request runs.
  await receipts()
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .execute();
  const again = await call(w.admin, OPENING, keyed(body, key));
  ok(again);
  expect(again.body.data).toMatchObject({ mode: 'now', created: 2 });
  expect(await countOf()).toBe(4);
  // And now it is finished: another retry answers it and makes nothing.
  const last = await call(w.admin, OPENING, keyed(body, key));
  expect(last.body.data).toEqual(again.body.data);
  expect(await countOf()).toBe(4);
}, 120_000);

test('U8: the controls say what the viewer may do, the credit check tells the controller from the rest, the account pickers narrow by type and the server holds the money side', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  expect(
    (
      await company(w, {
        accountsFrozenTillDate: `${YEAR}-04-30`,
        roleAllowedForFrozenEntries: 'frozenOkB8',
      })
    ).status,
  ).toBe(200);
  expect(
    (await settings(w, { creditController: 'creditControllerB8' })).status,
  ).toBe(200);
  try {
    // /accounting/controls: the day, and what this person holds. A person who may view nothing is refused.
    const read = async (session: Session) =>
      (await call(session, '/accounting/controls')).body.data;
    expect(await read(w.admin)).toMatchObject({
      frozenTillDate: `${YEAR}-04-30`,
      mayWriteFrozen: false,
      isCreditController: false,
    });
    expect(await read(w.exempt)).toMatchObject({
      frozenTillDate: `${YEAR}-04-30`,
      mayWriteFrozen: true,
      isCreditController: false,
    });
    expect(await read(w.controller)).toMatchObject({
      mayWriteFrozen: false,
      isCreditController: true,
    });
    const refused = await call(w.stranger, '/accounting/controls');
    expect(refused.status).toBe(403);
    expect((await request('/accounting/controls')).status).toBe(401);

    // creditCheck: nothing when the limit holds; the figures when it would be crossed, and who may get through.
    const capped = await customer(w, {}, [{ creditLimit: 1_000_000 }]);
    const fine = await draft(w, capped, 800_000);
    const clear = await call(
      w.admin,
      `/accounting/invoices/salesInvoice/${fine}/creditCheck`,
    );
    ok(clear);
    expect(clear.body.data).toMatchObject({ credit: null, overdue: null });
    const big = await draft(w, capped, 1_800_000);
    const asAdmin = await call(
      w.admin,
      `/accounting/invoices/salesInvoice/${big}/creditCheck`,
    );
    ok(asAdmin);
    expect(asAdmin.body.data).toMatchObject({
      isCreditController: false,
      customer: capped,
      credit: { limit: 1_000_000, after: 1_800_000, excess: 800_000 },
    });
    const asController = await call(
      w.controller,
      `/accounting/invoices/salesInvoice/${big}/creditCheck`,
    );
    ok(asController);
    expect(asController.body.data).toMatchObject({
      isCreditController: true,
      credit: { limit: 1_000_000 },
    });
    expect(
      (
        await call(
          w.stranger,
          `/accounting/invoices/salesInvoice/${big}/creditCheck`,
        )
      ).status,
    ).toBe(403);

    // The pickers: cash and bank only for the money side, receivable only for a customer's account.
    const names = async (query: string) =>
      (
        (await call(w.admin, `/documents/paymentEntry/options/paidTo?${query}`))
          .body.data as unknown as { id: string }[]
      ).map((item) => item.id);
    const money = await names('accountType=cash,bank');
    expect(money).toEqual(
      expect.arrayContaining([w.acc['111']!, w.acc['112']!]),
    );
    expect(money).not.toContain(w.acc['113']);
    expect(money).not.toContain(w.acc['51']);
    const receivable = await names('accountType=receivable');
    expect(receivable).toContain(w.acc['113']);
    expect(receivable).not.toContain(w.acc['111']);

    // The server holds the money side whatever the picker did: a receipt into a revenue account is refused, into cash it is made.
    const customerId = await customer(w);
    const receive = (paidTo: string) =>
      call(
        w.admin,
        '/documents/paymentEntry/records',
        send({
          values: {
            paymentType: 'receive',
            postingDate: `${YEAR}-06-15`,
            partyType: 'customer',
            party: customerId,
            paidTo,
            paidAmount: 100_000,
          },
        }),
      );
    const wrong = await receive(w.acc['51']!);
    expect(wrong.status).toBeGreaterThanOrEqual(400);
    expect(reasonOf(wrong)).toBe('ACCOUNTING_PE_ACCOUNT_MONEY_TYPE');
    ok(await receive(w.acc['111']!));
  } finally {
    await company(w, {
      accountsFrozenTillDate: null,
      roleAllowedForFrozenEntries: null,
    });
    await settings(w, { creditController: null });
  }
}, 120_000);

test('a journal entry that debits a customer is held to the credit limit on approval, as `JournalEntry.check_credit_limit` does; the credit controller and a credit line pass', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const entry = async (party: string, debit: number, credit = 0) => {
    const made = await call(
      w.admin,
      '/documents/journalEntry/records',
      send({
        values: { voucherType: 'journalEntry', postingDate: `${YEAR}-06-15` },
        lines: {
          accounts: [
            {
              values: {
                account: w.acc['113'],
                partyType: 'customer',
                party,
                debitInAccountCurrency: debit,
                creditInAccountCurrency: credit,
              },
            },
            {
              values: {
                account: w.acc['111'],
                debitInAccountCurrency: credit,
                creditInAccountCurrency: debit,
              },
            },
          ],
        },
      }),
    );
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    return made.body.data!.id;
  };
  const limited = await customer(w, {}, [{ creditLimit: 1_000_000 }]);
  // Under the limit: approved. Over it: refused with the customer and the figures, and the approval is undone.
  ok(await step(w.admin, 'journalEntry', await entry(limited, 800_000), 'submit'));
  const over = await entry(limited, 500_000);
  const refused = await step(w.admin, 'journalEntry', over, 'submit');
  expect(reasonOf(refused)).toBe('ACCOUNTING_CREDIT_LIMIT_EXCEEDED');
  expect(refused.body.error?.metadata).toMatchObject({
    customer: limited,
    outstanding: 1_300_000,
    limit: 1_000_000,
  });
  expect((await row(app, 'journalEntries', over)).status).toBe('draft');
  expect(await glOf(app, over)).toHaveLength(0);
  // A line that credits the customer is not checked: it only lowers the debt.
  const paying = await entry(limited, 0, 100_000);
  ok(await step(w.admin, 'journalEntry', paying, 'submit'));
  // The credit controller role goes through.
  expect(
    (await settings(w, { creditController: 'creditControllerB8' })).status,
  ).toBe(200);
  try {
    ok(await step(w.controller, 'journalEntry', over, 'submit'));
  } finally {
    await settings(w, { creditController: null });
  }
}, 120_000);
