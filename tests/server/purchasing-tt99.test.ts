// @vitest-environment node
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  glOf,
  rowOf,
  send,
  step,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  entries,
  makeOrder,
  makeReceipt,
  newItem,
  order,
  orderLines,
  partyBalance,
  today,
  usdSupplier,
  receiptLines,
  strangerOf,
  percentages,
  periodic,
  sendReceipt,
  stockRows,
  stockValue,
  type World,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const world = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

/** A step that says why. */
const act = (w: World, type: string, id: string, name: string) =>
  call(
    w.admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send({ reason: 'test' }),
  );

const cases = [
  { name: 'books on, perpetual', off: false, periodic: false },
  { name: 'books off', off: true, periodic: false },
  { name: 'books on, periodic', off: false, periodic: true },
];

for (const mode of cases)
  test(`6.1 the whole purchase, ${mode.name}`, async ({ app, testApp }) => {
    const w = await world(app, testApp);
    await books(app, mode.off, w.admin);
    await periodic(app, mode.periodic);
    const cement = await newItem(w);
    const steel = await newItem(w);
    const before156 = await accountBalance(app, '156');
    const before331 = await accountBalance(app, '331');
    const beforeStock = await stockValue(app);
    const id = await makeOrder(w, [
      { itemCode: cement, qty: 100, rate: 100_000 },
      { itemCode: steel, qty: 50, rate: 200_000 },
    ]);
    await approve(w, 'purchaseOrder', id);
    expect((await order(app, id)).netTotal).toBe(20_000_000);
    expect((await order(app, id)).status).toBe('approved');
    expect(await entries(app, id)).toEqual([]);

    const first = await makeReceipt(app, w, id, [{ qty: 60 }]);
    await approve(w, 'purchaseReceipt', first);
    expect(await stockRows(app, first)).toEqual(['60 x 100000']);
    expect(await entries(app, first)).toEqual([
      '156 D 6000000',
      '331 C 6000000',
    ]);
    expect((await order(app, id)).status).toBe('active');
    console.log('after PNH1', JSON.stringify(await percentages(w, id)));

    const second = await makeReceipt(app, w, id, [
      { qty: 35, documentQty: 40, rejectedQty: 5, rejectedReason: 'Rách bao' },
      { from: 1, qty: 50 },
    ]);
    await approve(w, 'purchaseReceipt', second);
    expect(await stockRows(app, second)).toEqual([
      '35 x 100000',
      '50 x 200000',
    ]);
    expect(await entries(app, second)).toEqual([
      '156 D 13500000',
      '331 C 13500000',
    ]);
    console.log('after PNH2', JSON.stringify(await percentages(w, id)));
    expect((await order(app, id)).status).toBe('active');
    expect((await stockValue(app)) - beforeStock).toBe(19_500_000);
    expect((await accountBalance(app, '156')) - before156).toBe(19_500_000);
    expect(before331 - (await accountBalance(app, '331'))).toBe(19_500_000);
    await periodic(app, false);
    await books(app, false, w.admin);
  });

test('6.2 the refusals and the allowances', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const make = async (qty = 10) => {
    const id = await makeOrder(w, [{ itemCode: brick, qty, rate: 1000 }]);
    await approve(w, 'purchaseOrder', id);
    return id;
  };

  // Eleven of ten: refused at approval, nothing written.
  let id = await make();
  const over = await makeReceipt(app, w, id, [{ qty: 11 }]);
  const refused = await step(w.admin, 'purchaseReceipt', over, 'submit');
  expect(refused.body.error?.reason).toBe('PURCHASING_PR_OVER_ORDER');
  expect(await stockRows(app, over)).toEqual([]);
  expect(await entries(app, over)).toEqual([]);

  // Eleven, the one more held for the supplier: ten into stock.
  const held = await makeReceipt(app, w, id, [
    { qty: 11, surplusHandling: 'hold' },
  ]);
  await approve(w, 'purchaseReceipt', held);
  expect(await stockRows(app, held)).toEqual(['10 x 1000']);
  expect(await entries(app, held)).toEqual(['156 D 10000', '331 C 10000']);

  // Four received, then the order cannot be cancelled; it can be closed, and takes no more.
  id = await make();
  const four = await makeReceipt(app, w, id, [{ qty: 4 }]);
  await approve(w, 'purchaseReceipt', four);
  const cancel = await step(w.admin, 'purchaseOrder', id, 'cancel');
  expect(cancel.body.error?.reason).toBe('PURCHASING_PO_HAS_DOCUMENTS');
  const closed = await act(w, 'purchaseOrder', id, 'close');
  expect({ status: closed.status, error: closed.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await order(app, id)).status).toBe('closed');
  console.log('closed', JSON.stringify(await percentages(w, id)));
  const after = await sendReceipt(app, w, id, [{ qty: 1 }]);
  expect(after.status).toBeGreaterThanOrEqual(400);

  // On hold: no receipt is approved.
  id = await make();
  const waiting = await makeReceipt(app, w, id, [{ qty: 4 }]);
  const paused = await act(w, 'purchaseOrder', id, 'pause');
  expect({ status: paused.status, error: paused.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const onHold = await step(w.admin, 'purchaseReceipt', waiting, 'submit');
  expect(onHold.body.error?.reason).toBe('PURCHASING_PO_ON_HOLD');
  await act(w, 'purchaseOrder', id, 'resume');
  await approve(w, 'purchaseReceipt', waiting);
  expect(await entries(app, waiting)).toEqual(['156 D 4000', '331 C 4000']);

  // Cancelling a receipt with no invoice reverses it and the order goes back to nothing.
  const cancelled = await step(w.admin, 'purchaseReceipt', waiting, 'cancel');
  expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(await entries(app, waiting)).toEqual([]);
  expect(await stockRows(app, waiting)).toEqual([]);
  console.log('after cancel', JSON.stringify(await percentages(w, id)));

  // Two drafts of ten each are saved; only one is approved.
  id = await make();
  const one = await makeReceipt(app, w, id, [{ qty: 10 }]);
  const two = await makeReceipt(app, w, id, [{ qty: 10 }]);
  const results = await Promise.all([
    step(w.admin, 'purchaseReceipt', one, 'submit'),
    step(w.admin, 'purchaseReceipt', two, 'submit'),
  ]);
  expect(results.filter((reply) => reply.status === 200)).toHaveLength(1);
  expect(
    results.find((reply) => reply.status !== 200)?.body.error?.reason,
  ).toBe('PURCHASING_PR_OVER_ORDER');
});

test('6.3 received, not invoiced yet', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  const receipt = await makeReceipt(app, w, id, [{ qty: 10 }]);
  await approve(w, 'purchaseReceipt', receipt);
  expect(await entries(app, receipt)).toEqual(['156 D 10000', '331 C 10000']);
  console.log('6.3', JSON.stringify(await percentages(w, id)));
  console.log('6.3 order', (await order(app, id)).status);
  const header = await rowOf(app, 'purchaseReceipts', receipt);
  expect(String(header.number)).toMatch(/^PNH-\d{4}-\d{5}$/u);
  expect(String((await order(app, id)).row.number)).toMatch(
    /^DMH-\d{4}-\d{5}$/u,
  );
});

test('6.2 correcting an approved order, and what goes back to the supplier', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const sand = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  const receipt = await makeReceipt(app, w, id, [
    { qty: 4, rejectedQty: 2, rejectedReason: 'Vỡ' },
  ]);
  await approve(w, 'purchaseReceipt', receipt);
  const line = String((await orderLines(app, id))[0].id);
  const correct = (lines: Record<string, unknown>[]) =>
    call(w.admin, `/purchasing/orders/${id}/updateItems`, send({ lines }));

  const more = await correct([{ id: line, qty: 12 }]);
  expect({ status: more.status, error: more.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await order(app, id)).netTotal).toBe(12_000);
  console.log('corrected', JSON.stringify(await percentages(w, id)));
  expect((await orderLines(app, id))[0].id).toBe(line);

  const price = await correct([{ id: line, rate: 1200 }]);
  expect(price.status).toBe(200);
  expect((await order(app, id)).netTotal).toBe(14_400);

  const below = await correct([{ id: line, qty: 3 }]);
  expect(below.body.error?.reason).toBe('PURCHASING_PO_BELOW_RECEIVED');
  const removed = await correct([{ itemCode: sand, qty: 1, rate: 5 }]);
  expect(removed.body.error?.reason).toBe('PURCHASING_PO_LINE_IN_USE');
  const added = await correct([
    { id: line },
    { itemCode: sand, qty: 1, rate: 5 },
  ]);
  expect({ status: added.status, error: added.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await order(app, id)).netTotal).toBe(14_405);

  const receiptLine = String((await receiptLines(app, receipt))[0].id);
  const back = (qty: number) =>
    call(
      w.admin,
      `/purchasing/receipts/${receipt}/returnToSupplier`,
      send({ slipNumber: 'TR-1', lines: [{ lineId: receiptLine, qty }] }),
    );
  expect(
    (await rowOf(app, 'purchaseReceipts', receipt)).returnPending,
  ).toBeTruthy();
  expect((await back(3)).body.error?.reason).toBe('PURCHASING_PR_RETURN_QTY');
  const done = await back(2);
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(
    (await rowOf(app, 'purchaseReceipts', receipt)).returnPending,
  ).toBeFalsy();
  const listed = await call(w.admin, `/purchasing/receipts/${receipt}/returns`);
  expect(listed.body.data).toHaveLength(1);
  expect(await entries(app, receipt)).toEqual(['156 D 4000', '331 C 4000']);
});

test('a receipt that is invoiced or closed still counts as received', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  // The invoice moves a receipt on; until it is written, the state is set the way it will leave it.
  for (const [status, qty] of [
    ['active', 3],
    ['completed', 2],
    ['approved', 1],
  ] as const) {
    const receipt = await makeReceipt(app, w, id, [{ qty }]);
    await approve(w, 'purchaseReceipt', receipt);
    const knex = await connectionOf(app).client<Knex>();
    await knex('purchase_receipts').where({ id: receipt }).update({ status });
  }
  const [line] = await orderLines(app, id);
  expect(Number(line!.received_qty)).toBe(6);
});

test('an allowance of 10% and a surplus bought', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const saved = await call(
    w.admin,
    '/settings/buying',
    send({ overReceiptAllowance: 10 }, 'PUT'),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const id = await makeOrder(w, [{ itemCode: brick, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  const receipt = await makeReceipt(app, w, id, [{ qty: 11 }]);
  await approve(w, 'purchaseReceipt', receipt);
  expect(await stockRows(app, receipt)).toEqual(['11 x 1000']);
  expect(await entries(app, receipt)).toEqual(['156 D 11000', '331 C 11000']);
  await call(
    w.admin,
    '/settings/buying',
    send({ overReceiptAllowance: 0 }, 'PUT'),
  );
});

test('the screens of a receipt: its rule and its stock rows', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 5, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  const receipt = await makeReceipt(app, w, id, [{ qty: 5 }]);
  const rows = async () =>
    (
      (await call(w.admin, `/purchasing/receipts/${receipt}/ledger`)).body
        .data as unknown as { rows: unknown[] }
    ).rows;
  expect(await rows()).toHaveLength(0);
  await approve(w, 'purchaseReceipt', receipt);
  expect(await rows()).toHaveLength(1);
  const rules = await call(w.admin, '/purchasing/receipts/rules');
  expect(rules.body.data).toMatchObject({ overReceiptAllowance: 0 });
});

test('the repeated invoice number is one setting on two pages', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const read = async (path: string) =>
    (
      (await call(w.admin, path)).body.data as unknown as Record<
        string,
        unknown
      >
    ).checkSupplierInvoiceUniqueness;
  for (const on of [true, false]) {
    const saved = await call(
      w.admin,
      '/settings/buying',
      send({ checkSupplierInvoiceUniqueness: on }, 'PUT'),
    );
    expect(saved.status).toBe(200);
    expect(await read('/settings/buying')).toBe(on);
    expect(await read('/accounting/settings')).toBe(on);
  }
});

test('nobody without a session or a role gets in', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 1, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  const anonymousReply = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/purchasing/orders/${id}/updateItems`,
      send({ lines: [{ qty: 1 }] }),
    ),
  );
  expect(anonymousReply.status).toBe(401);
  for (const url of ['rules', `${id}/ledger`]) {
    const reply = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api/purchasing/receipts/${url}`,
      ),
    );
    expect(reply.status).toBe(401);
  }
  const stranger = await strangerOf(testApp, w);
  for (const [url, init] of [
    [`/purchasing/orders/${id}/updateItems`, send({ lines: [{ qty: 1 }] })],
    [`/purchasing/receipts/${id}/returns`, undefined],
    [`/documents/purchaseOrder/records/${id}`, undefined],
    ['/documents/purchaseReceipt/records', send({ values: {} })],
    ['/purchasing/receipts/rules', undefined],
    [`/purchasing/receipts/${id}/ledger`, undefined],
  ] as const) {
    const reply = await call(stranger, url, init);
    expect([403, 404]).toContain(reply.status);
  }
});

for (const off of [false, true])
  test(`5.4 goods in dollars, part paid in advance, books ${off ? 'off' : 'on'}`, async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const usd = await usdSupplier(app, w);
    const item = await newItem(w);
    const id = await makeOrder(w, [{ itemCode: item, qty: 10, rate: 100 }], {
      supplier: usd.supplier,
      currency: 'USD',
      conversionRate: 24_000,
    });
    await approve(w, 'purchaseOrder', id);

    const paid = await call(
      w.admin,
      '/documents/paymentEntry/records',
      send({
        values: {
          paymentType: 'pay',
          postingDate: today,
          partyType: 'supplier',
          party: usd.supplier,
          paidFrom: usd.cash,
          // 331 itself, kept in dong: the line carries the debt's currency.
          paidTo: await ledger(app, '331'),
          partyCurrency: 'USD',
          paidAmount: 300,
          receivedAmount: 300,
          sourceExchangeRate: 24_000,
          targetExchangeRate: 24_000,
        },
        lines: {
          references: [
            {
              values: {
                referenceDoctype: 'purchaseOrder',
                referenceName: id,
                allocatedAmount: 300,
              },
            },
          ],
        },
      }),
    );
    expect({ status: paid.status, error: paid.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    await approve(w, 'paymentEntry', paid.body.data!.id);
    expect(Number((await order(app, id)).row.advancePaid)).toBe(300);
    await books(app, off, w.admin);

    const receipt = await makeReceipt(app, w, id, [{ qty: 10 }], {
      supplier: usd.supplier,
      conversionRate: 25_000,
    });
    await approve(w, 'purchaseReceipt', receipt);
    expect(await stockRows(app, receipt)).toEqual(['10 x 2470000']);
    expect(await entries(app, receipt)).toEqual([
      '156 D 24700000',
      '331 C 24700000',
    ]);
    const lines = (await glOf(app, receipt)) as Record<string, unknown>[];
    const credit = lines.find((row) => Number(row.credit) > 0)!;
    expect(Number(credit.creditInTransactionCurrency)).toBe(1000);
    expect(credit.transactionCurrency).toBe('USD');
    // 7 200 000 paid, 24 700 000 owed: 17 500 000, which is 700 dollars at 25 000.
    expect(await partyBalance(app, usd.supplier)).toEqual({
      company: 17_500_000,
      dollars: 700,
    });
    await books(app, false, w.admin);
  });

test('a viewer of their own unit does not see the orders of others', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 1, rate: 1000 }]);
  const viewer = await strangerOf(testApp, w);
  const authz = app.container.resolve(authorizationToken);
  const key = `unitView${Date.now()}`;
  const compositeId = app.container
    .resolve(documentRegistryToken)
    .get('purchaseOrder')!.compositeId;
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: { type: 'composite', id: compositeId },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.unit' } },
          },
        ],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: viewer.userId },
  });
  const listed = await call(viewer, '/documents/purchaseOrder/records');
  expect(listed.status).toBe(200);
  expect(listed.body.data).toMatchObject({ items: [], total: 0 });
  const opened = await call(viewer, `/documents/purchaseOrder/records/${id}`);
  expect([403, 404]).toContain(opened.status);
});

const ledger = async (app: Application, number: string): Promise<string> =>
  String(
    (
      await connectionOf(app)
        .query.selectFrom('accounts')
        .select(['id'])
        .where('accountNumber', '=', number)
        .executeTakeFirstOrThrow<Record<string, unknown>>()
    ).id,
  );
