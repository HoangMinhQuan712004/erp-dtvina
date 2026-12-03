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
 * Kế toán U3: the two reads behind the accounting forms. `GET /accounting/inherited` says what the empty accounting cells of a
 * party, item or group take and from where (the group, else the company); `GET /documents/:type/options/:field/linked` lists
 * the records a dynamic link field may name (the party of a bank account, by its party type).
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

const inherited = (session: Session, query: string) =>
  call(session, `/accounting/inherited?${query}`);

test('the inherited values need a signed-in person who may see the type', async ({
  app,
  testApp,
  request,
}) => {
  const { admin, stranger } = await world(app, testApp);
  expect((await request('/accounting/inherited?type=item')).status).toBe(401);
  expect((await inherited(stranger, 'type=item')).status).toBe(403);
  expect((await inherited(stranger, 'type=customer')).status).toBe(403);
  expect((await inherited(admin, 'type=item')).status).toBe(200);
  // Anything but the six types, an unknown field and a group on an item group are refused.
  expect((await inherited(admin, 'type=account')).status).toBe(400);
  expect((await inherited(admin, 'type=item&x=1')).status).toBe(400);
  expect((await inherited(admin, 'type=itemGroup&group=abc')).status).toBe(400);
});

test('an empty account cell says the group it takes its account from, else the company', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const receivable = await accountId(app, '113');
  const groupName = `Nhóm ${mark()}`;
  const group = await create(
    admin,
    'customerGroup',
    {
      name: groupName,
      parentCustomerGroup: await rootOf(
        app,
        'customerGroups',
        'parentCustomerGroup',
      ),
    },
    {
      lines: {
        accounts: [{ values: { account: receivable } }],
        creditLimits: [{ values: { creditLimit: 7000000 } }],
      },
    },
  );
  const fromGroup = await inherited(admin, `type=customer&group=${group}`);
  expect(fromGroup.status).toBe(200);
  expect(fromGroup.body.data).toMatchObject({
    fields: {
      'accounts.account': {
        kind: 'record',
        from: 'group',
        fromName: groupName,
      },
      'creditLimits.creditLimit': {
        kind: 'amount',
        // A decimal column reads back padded to its scale on PostgreSQL ("7000000.00"), unpadded on SQLite.
        amount: expect.stringMatching(/^7000000(\.0+)?$/u),
        from: 'group',
      },
    },
  });
  // No group: the company's own accounts, never a group's.
  const alone = await inherited(admin, 'type=customer');
  expect(alone.body.data?.fields).not.toHaveProperty(
    'creditLimits.creditLimit.fromName',
    groupName,
  );
  for (const hint of Object.values(
    (alone.body.data?.fields ?? {}) as Record<string, { from: string }>,
  ))
    expect(hint.from).toBe('company');
  // The company does not keep advances apart and the settings do not ask for an overdue limit yet.
  expect(alone.body.data).toMatchObject({
    showAdvanceAccount: false,
    showOverdueThreshold: false,
  });
});

test('an item takes the defaults of its item group, then the company; an item group takes the company alone', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const sales = await accountId(app, '31');
  const groupName = `NH ${mark()}`;
  const itemGroup = await create(
    admin,
    'itemGroup',
    { name: groupName },
    {
      lines: { itemGroupDefaults: [{ values: { incomeAccount: sales } }] },
    },
  );
  const found = await inherited(admin, `type=item&group=${itemGroup}`);
  expect(found.body.data?.fields).toMatchObject({
    'itemDefaults.incomeAccount': {
      kind: 'record',
      from: 'group',
      fromName: groupName,
    },
    // The expense account is in no group: it falls through to the company's.
    'itemDefaults.expenseAccount': { from: 'company' },
  });
  const ofGroup = await inherited(admin, 'type=itemGroup');
  expect(ofGroup.body.data?.fields).not.toHaveProperty(
    'itemGroupDefaults.incomeAccount.fromName',
    groupName,
  );
  expect(ofGroup.body.data?.fields).toHaveProperty(
    'itemGroupDefaults.expenseAccount',
  );
});

test('the party of a bank account is chosen among the records of the type beside it', async ({
  app,
  testApp,
  request,
}) => {
  const { admin, stranger } = await world(app, testApp);
  const name = `Khách ${mark()}`;
  const customer = await create(admin, 'customer', { name });
  const url = (target: string, extra = '', field = 'party') =>
    `/documents/bankAccount/options/${field}/linked?target=${target}${extra}`;
  expect((await request(url('customer'))).status).toBe(401);
  expect((await call(stranger, url('customer'))).status).toBe(403);
  const list = await call(
    admin,
    url('customer', `&search=${encodeURIComponent(name)}`),
  );
  expect(list.status).toBe(200);
  expect(list.body.data).toEqual([
    expect.objectContaining({ id: customer, name }),
  ]);
  // The same words find no supplier, and a value the form carries is named by its id.
  const none = await call(
    admin,
    url('supplier', `&search=${encodeURIComponent(name)}`),
  );
  expect(none.body.data).toEqual([]);
  const byId = await call(admin, url('customer', `&ids=${customer}`));
  expect(byId.body.data).toEqual([expect.objectContaining({ id: customer })]);
  // A target the field may not name, and a field that is no dynamic link.
  expect((await call(admin, url('item'))).status).toBe(400);
  expect((await call(admin, url('customer', '', 'bank'))).status).toBe(400);
  // The type of a bank account says it: the description carries the link.
  const described = await call(admin, '/documents/bankAccount');
  const party = (
    described.body.data as {
      fields?: { name: string; dynamicLink?: unknown }[];
    }
  ).fields?.find((field) => field.name === 'party');
  expect(party?.dynamicLink).toEqual({
    typeField: 'partyType',
    targets: ['customer', 'supplier'],
  });
});
