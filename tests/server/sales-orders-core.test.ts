// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { expireQuotations } from '../../server/sales/commands.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  makeOrder,
  makeReceipt,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * Bán hàng dot 1 (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md): the quotation and the sales order, their routes, the
 * credit limit on confirming, the customer's order number, hold, close and "Sửa đơn".
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const million = 1_000_000;
let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

const newCustomer = (w: World, limit = 0, bypass = false) =>
  create(
    w.admin,
    'customer',
    { name: `Khách ${randomUUID().slice(0, 6)}` },
    limit
      ? {
          lines: {
            creditLimits: [
              { values: { creditLimit: limit, bypassCreditLimitCheck: bypass } },
            ],
          },
        }
      : {},
  );

const newItem = (w: World, stock = true) =>
  create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: stock,
  });

const orderOf = async (
  w: World,
  customer: string,
  lines: Row[],
  values: Row = {},
): Promise<string> =>
  create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today, ...values },
    {
      lines: {
        items: lines.map((line) => ({
          values: { warehouse: w.warehouse, deliveryDate: today, ...line },
        })),
        taxes: [],
      },
    },
  );

const quotationOf = async (
  w: World,
  customer: string,
  lines: Row[],
  values: Row = {},
): Promise<string> =>
  create(
    w.admin,
    'quotation',
    { customer, transactionDate: today, ...values },
    { lines: { items: lines.map((values) => ({ values })), taxes: [] } },
  );

const member = async (
  w: World,
  testApp: Parameters<typeof signIn>[0],
): Promise<Session> => {
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const password = 'Member-test-123!';
  expect(
    (
      await call(
        w.admin,
        '/users',
        send({
          name: `u${tag}`,
          username: `u${tag}`,
          email: `u${tag}@example.test`,
          password,
        }),
      )
    ).status,
  ).toBe(201);
  return signIn(testApp, { username: `u${tag}`, password });
};

test('an order is made, confirmed and shows its figures; the quotation takes the quantity ordered', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const quotation = await quotationOf(w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  await approve(w, 'quotation', quotation);
  const quote = await rowOf(app, 'quotations', quotation);
  expect(quote.status).toBe('approved');
  expect(String(quote.validTill)).toMatch(/^\d{4}-\d{2}-\d{2}/u);
  const order = await orderOf(w, customer, [
    { itemCode: item, qty: 4, rate: 100_000 },
  ]);
  await approve(w, 'salesOrder', order);
  const row = await rowOf(app, 'salesOrders', order);
  expect(row.status).toBe('approved');
  expect(Number(row.grandTotal)).toBe(400_000);
});

test('the routes of the order ask for a session (401) and for the right (403)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const one = await member(w, testApp);
  for (const [method, path] of [
    ['GET', '/sales/settingsFigures'],
    ['GET', '/sales/creditStatus?customer=x'],
    ['POST', '/sales/orders/x/updateItems'],
    ['POST', '/sales/quotations/x/markLost'],
  ] as const) {
    const bare = await anonymous(testApp, path);
    if (method === 'GET') expect([path, bare.status]).toEqual([path, 401]);
    const reply = await call(
      one,
      path,
      method === 'GET'
        ? undefined
        : send(
            path.endsWith('updateItems')
              ? { lines: [{ id: 'x' }] }
              : { reasons: ['other'] },
          ),
    );
    expect([path, reply.status]).not.toEqual([path, 200]);
    expect([403, 404]).toContain(reply.status);
  }
  // The home answers anyone signed in, with the figures of what the person may see (nothing for a member).
  expect((await anonymous(testApp, '/sales/home')).status).toBe(401);
  const home = await call(one, '/sales/home');
  expect(home.status).toBe(200);
  expect((await call(w.admin, '/sales/home')).status).toBe(200);
  expect((await call(w.admin, '/sales/settingsFigures')).status).toBe(200);
});

const fail = (reply: { status: number; body: { error?: { reason: string } } }) =>
  [reply.status, reply.body.error?.reason] as const;

const lineIdsOf = async (
  app: Parameters<typeof connectionOf>[0],
  table: string,
  id: string,
): Promise<string[]> =>
  (
    await connectionOf(app)
      .query.selectFrom(table)
      .select(['id'])
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>()
  ).map((row) => String(row.id));

const settingsOf = (w: World, body: Row) =>
  call(w.admin, '/settings/selling', send(body, 'PUT'));

const fromQuotation = (
  w: World,
  quotation: string,
  lineId: string,
  item: string,
  qty: number,
  rate: number,
  customer?: string,
  values: Row = {},
) =>
  call(
    w.admin,
    '/documents/salesOrder/records',
    send({
      values: { customer, transactionDate: today, deliveryDate: today, ...values },
      sources: [{ type: 'quotation', id: quotation }],
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate,
              warehouse: w.warehouse,
              deliveryDate: today,
            },
            source: { type: 'quotation', id: quotation, lineId },
          },
        ],
        taxes: [],
      },
    }),
  );

test('what may still be sold: the warehouse stock less what the other confirmed orders still owe', async ({ app, testApp }) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const connection = connectionOf(app);
  await connection.query
    .insertInto('stockBins')
    .values({ id: randomUUID(), itemCode: item, warehouse: w.warehouse, actualQty: 20, updatedAt: new Date() })
    .execute();
  const asked = async (extra = ''): Promise<Record<string, number>> =>
    (await call(w.admin, `/sales/availability?items=${item}&warehouse=${w.warehouse}${extra}`)).body.data as unknown as Record<
      string,
      number
    >;
  expect(await asked()).toEqual({ [item]: 20 });
  // An order confirmed for 6 takes 6 away from everyone but itself; a draft takes nothing.
  const placed = await orderOf(w, customer, [{ itemCode: item, qty: 6, rate: 100_000 }]);
  await approve(w, 'salesOrder', placed);
  await orderOf(w, customer, [{ itemCode: item, qty: 5, rate: 100_000 }]);
  expect(await asked()).toEqual({ [item]: 14 });
  expect(await asked(`&exclude=${placed}`)).toEqual({ [item]: 20 });
  // Another warehouse holds nothing of it; an item never held answers 0; no session, no answer.
  expect(
    (await call(w.admin, `/sales/availability?items=${item}&warehouse=${randomUUID()}`)).body.data,
  ).toEqual({ [item]: 0 });
  expect((await anonymous(testApp, `/sales/availability?items=${item}`)).status).toBe(401);
});

test('the email of the contact is copied from the quotation to the order, and a wrong one is refused', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const quotation = await quotationOf(w, customer, [{ itemCode: item, qty: 5, rate: 100_000 }], {
    contactEmail: 'lien.he@example.test',
  });
  await approve(w, 'quotation', quotation);
  const [line] = await lineIdsOf(app, 'quotationItems', quotation);
  const draft = await call(
    w.admin,
    '/documents/salesOrder/draft',
    send({ sources: [{ type: 'quotation', id: quotation }] }),
  );
  expect(draft.status).toBe(200);
  expect((draft.body.data as unknown as { values: Row }).values.contactEmail).toBe('lien.he@example.test');
  const bad = await fromQuotation(w, quotation, line, item, 2, 100_000, customer, { contactEmail: 'sai-dinh-dang' });
  expect(bad.status).toBe(400);
  const made = await fromQuotation(w, quotation, line, item, 2, 100_000, customer, {
    contactEmail: 'lien.he@example.test',
  });
  expect(made.status).toBe(201);
  expect((await rowOf(app, 'salesOrders', made.body.data!.id)).contactEmail).toBe('lien.he@example.test');
});

test('an order made from a quotation takes its quantity; the quotation shows what was ordered and gets it back on cancel', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const quotation = await quotationOf(w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  await approve(w, 'quotation', quotation);
  const [line] = await lineIdsOf(app, 'quotationItems', quotation);
  const draft = await call(
    w.admin,
    '/documents/salesOrder/draft',
    send({ sources: [{ type: 'quotation', id: quotation }] }),
  );
  expect(draft.status).toBe(200);
  const first = await fromQuotation(w, quotation, line, item, 4, 100_000, customer);
  expect(first.status).toBe(201);
  await approve(w, 'salesOrder', first.body.data!.id);
  let quote = await rowOf(app, 'quotations', quotation);
  expect(Number(quote.progressOrdered)).toBe(40);
  expect(quote.status).toBe('active');
  expect(
    Number((await rowOf(app, 'quotationItems', line)).orderedQty),
  ).toBe(4);
  // The form starts with what remains of the quotation line; the quantity is not capped (ERPNext sets no limit).
  const rest = await call(
    w.admin,
    '/documents/salesOrder/draft',
    send({ sources: [{ type: 'quotation', id: quotation }] }),
  );
  expect(
    (rest.body.data as unknown as { lines: { items: { values: { qty: number } }[] } })
      .lines.items.map((item) => item.values.qty),
  ).toEqual([6]);
  const second = await fromQuotation(w, quotation, line, item, 6, 100_000, customer);
  expect(second.status).toBe(201);
  await approve(w, 'salesOrder', second.body.data!.id);
  quote = await rowOf(app, 'quotations', quotation);
  expect([Number(quote.progressOrdered), quote.status]).toEqual([100, 'completed']);
  expect(
    (await step(w.admin, 'salesOrder', second.body.data!.id, 'cancel')).status,
  ).toBe(200);
  quote = await rowOf(app, 'quotations', quotation);
  expect(Number(quote.progressOrdered)).toBe(40);
  expect(quote.status).toBe('active');
  // A quotation with orders is not cancelled.
  expect(fail(await step(w.admin, 'quotation', quotation, 'cancel'))[1]).toBe(
    'SALES_HAS_NEXT_DOC',
  );
});

test('over the credit limit the order is held back; the credit controller confirms it', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'creditCtlS1',
    grants: [
      {
        resource: { type: 'settings', id: 'accounting.settings' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const made = await call(
    w.admin,
    '/users',
    send({
      name: `c${tag}`,
      username: `c${tag}`,
      email: `c${tag}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  for (const role of ['root', 'creditCtlS1'])
    await authz.permissionSets.assign({
      permissionSet: role,
      subject: { type: 'user', id: made.body.data!.id },
    });
  const controller = await signIn(testApp, {
    username: `c${tag}`,
    password: 'Member-test-123!',
  });
  expect(
    (
      await call(
        w.admin,
        '/accounting/settings',
        send({ creditController: 'creditCtlS1' }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  try {
    const customer = await newCustomer(w, 1 * million);
    const item = await newItem(w);
    const big = await orderOf(w, customer, [
      { itemCode: item, qty: 15, rate: 100_000 },
    ]);
    const status = await call(
      w.admin,
      `/sales/creditStatus?customer=${customer}`,
    );
    expect(status.body.data).toMatchObject({
      limit: 1 * million,
      outstanding: 0,
      controller: false,
    });
    const refused = await step(w.admin, 'salesOrder', big, 'submit');
    expect(fail(refused)).toEqual([409, 'SALES_CREDIT_LIMIT_EXCEEDED']);
    expect((await rowOf(app, 'salesOrders', big)).status).toBe('draft');
    expect(
      (await call(controller, `/sales/creditStatus?customer=${customer}`)).body
        .data,
    ).toMatchObject({ controller: true });
    expect((await step(controller, 'salesOrder', big, 'submit')).status).toBe(
      200,
    );
    expect((await rowOf(app, 'salesOrders', big)).status).toBe('approved');
    // The lines of the box over the limit: the order confirmed and not invoiced is one of them, and the order being looked at is left out.
    const detail = (await call(w.admin, `/sales/creditStatus?customer=${customer}`)).body.data as unknown as {
      detail: { ledger: number; orders: { id: string; amount: number }[]; deliveries: number; overdue: { count: number } };
      controllers: string[];
    };
    expect(detail.detail.orders).toEqual([expect.objectContaining({ id: big, amount: 1_500_000 })]);
    expect(detail.detail).toMatchObject({ ledger: 0, deliveries: 0, overdue: { count: 0 } });
    expect(detail.controllers.length).toBeGreaterThan(0);
    const without = (await call(w.admin, `/sales/creditStatus?customer=${customer}&exclude=${big}`)).body.data as unknown as {
      detail: { orders: unknown[] };
    };
    expect(without.detail.orders).toEqual([]);
    // The 1.5 million is now owed: a second order of 100 thousand is over the limit.
    const next = await orderOf(w, customer, [
      { itemCode: item, qty: 1, rate: 100_000 },
    ]);
    expect(fail(await step(w.admin, 'salesOrder', next, 'submit'))[1]).toBe(
      'SALES_CREDIT_LIMIT_EXCEEDED',
    );
    // Held and resumed: the limit is read again on resume.
    expect((await step(controller, 'salesOrder', big, 'pause')).status).toBe(
      200,
    );
    expect((await step(w.admin, 'salesOrder', big, 'resume')).status).not.toBe(
      200,
    );
    expect((await step(controller, 'salesOrder', big, 'resume')).status).toBe(
      200,
    );
  } finally {
    await call(
      w.admin,
      '/accounting/settings',
      send({ creditController: null }, 'PUT'),
    );
  }
});

test('the customer\'s order number is used once, unless the setting lets it repeat', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const lines = [{ itemCode: item, qty: 1, rate: 100_000 }];
  const po = `PO-${randomUUID().slice(0, 6)}`;
  const first = await orderOf(w, customer, lines, { poNo: po, poDate: today });
  await approve(w, 'salesOrder', first);
  const again = await call(
    w.admin,
    '/documents/salesOrder/records',
    send({
      values: { customer, transactionDate: today, deliveryDate: today, poNo: po },
      lines: {
        items: [
          { values: { warehouse: w.warehouse, deliveryDate: today, ...lines[0] } },
        ],
        taxes: [],
      },
    }),
  );
  expect(fail(again)).toEqual([409, 'SALES_PO_DUPLICATE']);
  expect((await settingsOf(w, { allowAgainstMultiplePo: true })).status).toBe(200);
  try {
    const repeated = await orderOf(w, customer, lines, { poNo: po });
    await approve(w, 'salesOrder', repeated);
  } finally {
    await settingsOf(w, { allowAgainstMultiplePo: false });
  }
});

test('Sửa đơn: quantities and lines of an approved order, hold and close', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const a = await newItem(w);
  const b = await newItem(w);
  const order = await orderOf(w, customer, [
    { itemCode: a, qty: 10, rate: 100_000 },
    { itemCode: b, qty: 5, rate: 50_000 },
  ]);
  // A draft is changed by the form, not by this command.
  const [lineA, lineB] = await lineIdsOf(app, 'salesOrderItems', order);
  expect(
    fail(
      await call(
        w.admin,
        `/sales/orders/${order}/updateItems`,
        send({ lines: [{ id: lineA }] }),
      ),
    )[1],
  ).toBe('SALES_ORDER_NOT_APPROVED');
  await approve(w, 'salesOrder', order);
  const edit = (lines: Row[]) =>
    call(w.admin, `/sales/orders/${order}/updateItems`, send({ lines }));
  expect((await edit([{ id: lineA, qty: 12 }, { id: lineB }])).status).toBe(200);
  expect(Number((await rowOf(app, 'salesOrders', order)).grandTotal)).toBe(
    12 * 100_000 + 5 * 50_000,
  );
  // 4 delivered, 2 invoiced of line A (the delivery and invoice documents come in later dots).
  await connectionOf(app)
    .query.updateTable('salesOrderItems')
    .set({ deliveredQty: 4, invoicedQty: 2 })
    .where('id', '=', lineA)
    .execute();
  expect(fail(await edit([{ id: lineA, qty: 3 }, { id: lineB }]))[1]).toBe(
    'SALES_QTY_BELOW_DELIVERED',
  );
  expect(fail(await edit([{ id: lineB }]))[1]).toBe('SALES_LINE_IN_USE');
  expect(fail(await edit([{ id: lineA, rate: 90_000 }, { id: lineB }]))[1]).toBe(
    'SALES_PRICE_INVOICED',
  );
  expect(
    (await edit([{ id: lineA }, { id: lineB, qty: 8 }])).status,
  ).toBe(200);
  // Hold, resume, close: a closed order is not changed and not cancelled.
  expect((await step(w.admin, 'salesOrder', order, 'pause')).status).toBe(200);
  expect((await step(w.admin, 'salesOrder', order, 'resume')).status).toBe(200);
  expect(
    (
      await call(
        w.admin,
        `/documents/salesOrder/records/${order}/transitions/close`,
        send({ reason: 'khách không lấy nữa' }),
      )
    ).status,
  ).toBe(200);
  expect(fail(await edit([{ id: lineA }, { id: lineB }]))).toEqual([
    409,
    'SALES_ORDER_CLOSED',
  ]);
  // A closed order is opened again before it is cancelled.
  expect(fail(await step(w.admin, 'salesOrder', order, 'cancel'))[1]).toBe(
    'NOT_CANCELLABLE',
  );
});

test('a quotation marked lost needs a reason and has no order; one past its last day is marked expired and is not ordered', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const lost = await quotationOf(w, customer, [
    { itemCode: item, qty: 2, rate: 100_000 },
  ]);
  const markLost = (id: string, reasons: string[]) =>
    call(w.admin, `/sales/quotations/${id}/markLost`, send({ reasons, note: 'x' }));
  // A draft is not lost.
  expect(fail(await markLost(lost, ['priceHigher']))[1]).toBe(
    'SALES_QUOTATION_NOT_OPEN',
  );
  await approve(w, 'quotation', lost);
  expect(fail(await markLost(lost, []))[1]).toBe(
    'SALES_QUOTATION_LOST_NEEDS_REASON',
  );
  expect((await markLost(lost, ['priceHigher', 'other'])).status).toBe(200);
  const row = await rowOf(app, 'quotations', lost);
  expect([row.isLost, row.status]).toEqual([true, 'approved']);
  const [lostLine] = await lineIdsOf(app, 'quotationItems', lost);
  const refused = await fromQuotation(w, lost, lostLine, item, 1, 100_000, customer);
  expect(fail(refused)[1]).toBe('SALES_QUOTATION_LOST');

  const withOrder = await quotationOf(w, customer, [
    { itemCode: item, qty: 2, rate: 100_000 },
  ]);
  await approve(w, 'quotation', withOrder);
  const [taken] = await lineIdsOf(app, 'quotationItems', withOrder);
  const order = await fromQuotation(w, withOrder, taken, item, 1, 100_000, customer);
  await approve(w, 'salesOrder', order.body.data!.id);
  expect(fail(await markLost(withOrder, ['other']))[1]).toBe(
    'SALES_QUOTATION_HAS_ORDER',
  );

  // Past its last day: the job marks the one without an order, and an order from it is refused.
  const old = await quotationOf(w, customer, [
    { itemCode: item, qty: 2, rate: 100_000 },
  ]);
  await approve(w, 'quotation', old);
  const connection = connectionOf(app);
  for (const id of [old, withOrder])
    await connection.query
      .updateTable('quotations')
      .set({ validTill: '2020-01-01' })
      .where('id', '=', id)
      .execute();
  expect(await expireQuotations(connection)).toBeGreaterThanOrEqual(1);
  expect((await rowOf(app, 'quotations', old)).isExpired).toBe(true);
  expect((await rowOf(app, 'quotations', withOrder)).isExpired).toBe(false);
  const [oldLine] = await lineIdsOf(app, 'quotationItems', old);
  expect(
    fail(await fromQuotation(w, old, oldLine, item, 1, 100_000, customer))[1],
  ).toBe('SALES_QUOTATION_EXPIRED');
  expect(
    (await settingsOf(w, { allowOrderFromExpiredQuotation: true })).status,
  ).toBe(200);
  try {
    expect(
      (await fromQuotation(w, old, oldLine, item, 1, 100_000, customer)).status,
    ).toBe(201);
  } finally {
    await settingsOf(w, { allowOrderFromExpiredQuotation: false });
  }
});

test('maintainSameRate: an order keeps the rate of its quotation', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const quotation = await quotationOf(w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  await approve(w, 'quotation', quotation);
  const [line] = await lineIdsOf(app, 'quotationItems', quotation);
  expect((await settingsOf(w, { maintainSameRate: true })).status).toBe(200);
  try {
    const changed = await fromQuotation(w, quotation, line, item, 1, 90_000, customer);
    expect(fail(changed)[1]).toBe('SALES_RATE_CHANGED');
    expect(
      (await fromQuotation(w, quotation, line, item, 1, 100_000, customer)).status,
    ).toBe(201);
  } finally {
    await settingsOf(w, { maintainSameRate: false });
  }
});

test('the four figures of the selling settings, and the home figures count the order', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  const quotation = await quotationOf(w, customer, [
    { itemCode: item, qty: 5, rate: 10_000 },
  ]);
  await approve(w, 'quotation', quotation);
  const order = await orderOf(w, customer, [
    { itemCode: item, qty: 2, rate: 10_000 },
  ]);
  await approve(w, 'salesOrder', order);
  const figures = (await call(w.admin, '/sales/settingsFigures')).body
    .data as unknown as Row;
  for (const block of ['orderless', 'quotes', 'price', 'credit'])
    expect(Object.keys(figures)).toContain(block);
  expect(Number((figures.quotes as Row).count)).toBeGreaterThanOrEqual(0);
  const home = (await call(w.admin, '/sales/home')).body.data as unknown as Row;
  expect(Number((home.toBill as Row).count)).toBeGreaterThanOrEqual(1);
  expect(Number((home.quotes as Row).open)).toBeGreaterThanOrEqual(1);
});

test('quotation and order post no journal, with Kế toán off and on', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const count = async (): Promise<number> =>
    (
      await connectionOf(app)
        .query.selectFrom('glEntries')
        .select(['id'])
        .execute<Row>()
    ).length;
  const customer = await newCustomer(w);
  const item = await newItem(w);
  try {
    for (const off of [true, false]) {
      await books(app, off, w.admin);
      const before = await count();
      const quotation = await quotationOf(w, customer, [
        { itemCode: item, qty: 3, rate: 50_000 },
      ]);
      await approve(w, 'quotation', quotation);
      const order = await orderOf(w, customer, [
        { itemCode: item, qty: 1, rate: 50_000 },
      ]);
      await approve(w, 'salesOrder', order);
      expect(await count()).toBe(before);
      expect((await rowOf(app, 'salesOrders', order)).status).toBe('approved');
    }
  } finally {
    await books(app, false, w.admin);
  }
});

test('validateSellingPrice: a rate below the last purchase rate or the stock cost is refused', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await newCustomer(w);
  const item = await newItem(w);
  // Bought and received at 100.000: the cost the rate is held against (stock ledger valuation and last purchase rate).
  const bought = await makeOrder(w, [{ itemCode: item, qty: 5, rate: 100_000 }]);
  await approve(w, 'purchaseOrder', bought);
  const receipt = await makeReceipt(app, w, bought, [
    { itemCode: item, qty: 5, rate: 100_000 },
  ]);
  await approve(w, 'purchaseReceipt', receipt);
  const draft = (rate: number) =>
    call(
      w.admin,
      '/documents/salesOrder/records',
      send({
        values: { customer, transactionDate: today, deliveryDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 1,
                rate,
                warehouse: w.warehouse,
                deliveryDate: today,
              },
            },
          ],
          taxes: [],
        },
      }),
    );
  expect((await settingsOf(w, { validateSellingPrice: true })).status).toBe(200);
  try {
    expect(fail(await draft(80_000))[1]).toBe('SALES_PRICE_BELOW_COST');
    expect((await draft(120_000)).status).toBe(201);
  } finally {
    await settingsOf(w, { validateSellingPrice: false });
  }
  // Off again: the same low rate is allowed.
  expect((await draft(80_000)).status).toBe(201);
});
