// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import paymentSides from '../../database/main/migrations/202612300700_payment_sides.js';
import priceGroups from '../../database/main/migrations/202612300600_split_price_groups.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { applyLevels } from '../../server/permissions/levels.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  buildWorld,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';
import { customerOf } from './sales-invoice-cases.js';

/**
 * Collecting from customers and paying suppliers are two rights (owner's permission round 2, 23/12/2026); the home of a
 * subsystem answers only those who enter it; and the two migrations give every role exactly what it had.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

async function person(
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  types: Readonly<Record<string, readonly string[]>>,
) {
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `sid${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: Object.entries(types).map(([type, actions]) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: actions.map((action) => ({
        action,
        policy: {
          type: 'composite',
          scopes: action === 'create' ? {} : { records: 'erp.all' },
        },
      })),
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  return who;
}

const PATH = '/documents/paymentEntry/records';

test('a payment of a customer needs collect, one of a supplier needs pay, a transfer both', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const accountOf = async (number: string) => {
    const row = await connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id'])
      .where('accountNumber', '=', number)
      .executeTakeFirst<{ id: string }>();
    return String(row!.id);
  };
  const cash = await accountOf('111');
  const bank = await accountOf('112');
  const receipt = {
    values: {
      paymentType: 'receive',
      postingDate: today,
      paidAmount: 1000,
      partyType: 'customer',
      party: customer,
      paidTo: cash,
    },
    lines: { references: [], deductions: [] },
  };
  const payment = {
    values: {
      paymentType: 'pay',
      postingDate: today,
      paidAmount: 2000,
      partyType: 'supplier',
      party: w.supplier,
      paidFrom: cash,
    },
    lines: { references: [], deductions: [] },
  };
  const transfer = {
    values: {
      paymentType: 'internalTransfer',
      postingDate: today,
      paidAmount: 3000,
      receivedAmount: 3000,
      paidFrom: cash,
      paidTo: bank,
    },
    lines: { references: [], deductions: [] },
  };
  const made = async (body: unknown) => {
    const reply = await call(w.admin, PATH, send(body));
    expect({ status: reply.status, error: reply.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    return reply.body.data!.id;
  };
  const received = await made(receipt);
  const paid = await made(payment);

  const rights = ['view', 'create', 'update', 'submit'];
  const collector = await person(app, testApp, w, {
    paymentEntry: [...rights, 'collect'],
  });
  const payer = await person(app, testApp, w, {
    paymentEntry: [...rights, 'pay'],
  });
  const both = await person(app, testApp, w, {
    paymentEntry: [...rights, 'collect', 'pay'],
  });

  expect((await anonymous(testApp, PATH)).status).toBe(401);
  // Nobody's papers: a person with no right on payments gets none of them.
  const none = await call(await strangerOf(testApp, w), PATH);
  expect(JSON.stringify(none.body.data ?? {})).not.toContain(received);
  expect(JSON.stringify(none.body.data ?? {})).not.toContain(paid);
  const listed = async (who: typeof collector) => {
    const reply = await call(who, `${PATH}?limit=100`);
    expect(reply.status).toBe(200);
    return (reply.body.data as unknown as { items: Row[] }).items.map((row) =>
      String(row.id),
    );
  };
  expect(await listed(collector)).toEqual([received]);
  expect(await listed(payer)).toEqual([paid]);
  expect((await listed(both)).sort()).toEqual([received, paid].sort());

  expect((await call(collector, `${PATH}/${paid}`)).status).toBe(404);
  expect((await call(payer, `${PATH}/${received}`)).status).toBe(404);
  expect((await call(collector, `${PATH}/${received}`)).status).toBe(200);

  expect((await call(collector, PATH, send(payment))).status).toBe(403);
  expect((await call(payer, PATH, send(receipt))).status).toBe(403);
  expect((await call(collector, PATH, send(transfer))).status).toBe(403);
  expect((await call(payer, PATH, send(transfer))).status).toBe(403);
  expect((await call(both, PATH, send(transfer))).status).toBe(201);
  expect((await call(collector, PATH, send(receipt))).status).toBe(201);

  const step = `${PATH}/${paid}/transitions/submit`;
  expect((await call(collector, step, send({}))).status).toBe(404);
  expect((await call(payer, step, send({}))).status).toBe(200);
});

test('"thu Làm, trả Xem": each side does what its own level says, not what the other side does', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const cash = String(
    (
      await connectionOf(app)
        .query.selectFrom('accounts')
        .select(['id'])
        .where('accountNumber', '=', '111')
        .executeTakeFirst<{ id: string }>()
    )!.id,
  );
  const entry = (paymentType: 'receive' | 'pay') => ({
    values: {
      paymentType,
      postingDate: today,
      paidAmount: 1000,
      ...(paymentType === 'receive'
        ? { partyType: 'customer', party: customer, paidTo: cash }
        : { partyType: 'supplier', party: w.supplier, paidFrom: cash }),
    },
    lines: { references: [], deductions: [] },
  });
  const paid = String(
    (await call(w.admin, PATH, send(entry('pay')))).body.data!.id,
  );

  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const who = await strangerOf(testApp, w);
  const key = `sid${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: applyLevels(
      registry.list(),
      [],
      {
        subsystems: {
          money: {
            level: 'work',
            scope: 'erp.all',
            sides: ['collect', 'pay'],
            sideLevels: { collect: 'work', pay: 'view' },
          },
        },
      },
      key,
    ),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });

  const receipt = await call(who, PATH, send(entry('receive')));
  expect({ status: receipt.status, error: receipt.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect((await call(who, `${PATH}/${paid}`)).status).toBe(200);
  expect((await call(who, PATH, send(entry('pay')))).status).toBe(403);
  // They read the supplier's payment, so the refusal is "not yours to confirm", not "no such record".
  const step = `${PATH}/${paid}/transitions/submit`;
  expect((await call(who, step, send({}))).status).toBe(403);
  const own = `${PATH}/${String(receipt.body.data!.id)}/transitions/submit`;
  expect((await call(who, own, send({}))).status).toBe(200);
});

test('the home of a subsystem answers who enters it, and nobody else', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  // Every part on: a switched-off subsystem has no home at all.
  const state = (await call(w.admin, '/features/settings')).body
    .data as unknown as { version: number };
  const on = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled: [] }, 'PUT'),
  );
  expect(on.status).toBe(200);
  const seller = await person(app, testApp, w, { salesOrder: ['view'] });
  const maker = await person(app, testApp, w, { jobCard: ['view'] });
  const keeper = await person(app, testApp, w, {
    stockEntry: ['view'],
    stockReconciliation: ['view'],
  });
  const nobody = await strangerOf(testApp, w);
  const homes = [
    ['/sales/home', seller],
    ['/manufacturing/home', maker],
    ['/stock/reports/home', keeper],
  ] as const;
  for (const [path, who] of homes) {
    expect([path, (await anonymous(testApp, path)).status]).toEqual([
      path,
      401,
    ]);
    expect([path, (await call(nobody, path)).status]).toEqual([path, 403]);
    const answer = await call(who, path);
    expect([path, answer.status, answer.body.error]).toEqual([
      path,
      200,
      undefined,
    ]);
  }
});

test('the two migrations split a right without taking or adding any, and undo it', async ({
  app,
  testApp,
}) => {
  await worldOf(app, testApp);
  const authz = app.container.resolve(authorizationToken);
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  const grant = (type: string, actions: readonly string[]) => ({
    resource: { type: 'composite', id: `doc.${type}` },
    actions: actions.map((action) => ({ action, policy: all })),
  });
  const before = [
    grant('purchaseOrder', ['view', 'group.price.view']),
    grant('deliveryNote', ['view', 'group.price.edit']),
    grant('stockEntry', ['view']),
    grant('salesInvoice', ['view']),
    grant('paymentEntry', ['view', 'create']),
  ];
  const blind = [grant('stockEntry', ['view']), grant('salesOrder', ['view'])];
  await authz.permissionSets.create({ key: 'mig_priced', grants: before } as never);
  await authz.permissionSets.create({ key: 'mig_blind', grants: blind } as never);
  const namesOf = async (key: string) => {
    const set = await authz.permissionSets.get(key);
    return Object.fromEntries(
      (
        set!.grants as { resource: { id: string }; actions: Row[] }[]
      ).map((item) => [
        item.resource.id.slice(4),
        item.actions.map((action) => String(action.action)).sort(),
      ]),
    );
  };
  const connection = connectionOf(app);
  const context = { connection, query: connection.query } as never;
  const pricedBefore = await namesOf('mig_priced');
  const blindBefore = await namesOf('mig_blind');

  await priceGroups.up!(context);
  await paymentSides.up!(context);
  expect(await namesOf('mig_priced')).toEqual({
    purchaseOrder: ['group.cost.view', 'view'],
    deliveryNote: ['group.cost.edit', 'group.price.edit', 'view'],
    stockEntry: ['group.cost.view', 'view'],
    salesInvoice: ['group.cost.view', 'group.price.view', 'view'],
    paymentEntry: ['collect', 'create', 'pay', 'view'],
  });
  // Stock papers were open to everyone: a role that saw no buying price anywhere gets none.
  expect((await namesOf('mig_blind')).stockEntry).toEqual(['view']);

  await paymentSides.down!(context);
  await priceGroups.down!(context);
  expect(await namesOf('mig_priced')).toEqual(pricedBefore);
  expect(await namesOf('mig_blind')).toEqual(blindBefore);
});

test('a line with no price anywhere: whoever does not see prices cannot confirm it at 0', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const blind = await person(app, testApp, w, {
    salesOrder: ['view', 'create', 'submit'],
    customer: ['view'],
    item: ['view'],
    warehouse: ['view'],
    uom: ['view'],
  });
  const made = await call(
    blind,
    '/documents/salesOrder/records',
    send({
      values: { customer, transactionDate: today, deliveryDate: today },
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 2,
              warehouse: w.warehouse,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const step = `/documents/salesOrder/records/${made.body.data!.id}/transitions/submit`;
  const refused = await call(blind, step, send({}));
  expect(refused.body.error?.reason).toBe('DOCUMENT_PRICE_MISSING');
  expect(
    (await call(await strangerOf(testApp, w), step, send({}))).status,
  ).toBe(404);
  // Who sees prices may confirm a 0: it is on their screen.
  expect((await call(w.admin, step, send({}))).status).toBe(200);
});
