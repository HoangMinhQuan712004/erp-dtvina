// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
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
  approve,
  buildWorld,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';
import { customerOf } from './sales-invoice-cases.js';
import { billOf, serviceOf } from './sales-receipts-cases.js';

/**
 * Who sees and writes money (owner's permission round 2, 23/12/2026): the selling price and the buying price with cost are two
 * groups; a price sent by someone who may not write it is dropped; a source one may not open cannot be copied from; a
 * customer's debt shows only for a customer of one's own documents; business errors never come before the permission check.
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

interface Grant {
  readonly actions: readonly string[];
  readonly scope?: 'erp.all' | 'erp.personal';
}

/** A new person with exactly these rights on document types and settings items. */
async function person(
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  types: Readonly<Record<string, Grant>>,
  settings: Readonly<Record<string, readonly string[]>> = {},
) {
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `mon${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: [
      ...Object.entries(types).map(([type, grant]) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: grant.actions.map((action) => ({
          action,
          policy: {
            type: 'composite',
            scopes:
              action === 'create'
                ? {}
                : // An information group is offered for every record only (documents/access.ts).
                  action.startsWith('group.')
                  ? { records: 'erp.all' }
                  : { records: grant.scope ?? 'erp.all' },
          },
        })),
      })),
      ...Object.entries(settings).map(([id, actions]) => ({
        resource: { type: 'settings', id },
        actions: actions.map((action) => ({ action })),
      })),
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  return who;
}

const CATALOGS = {
  item: { actions: ['view'] },
  customer: { actions: ['view'] },
  warehouse: { actions: ['view'] },
  uom: { actions: ['view'] },
} as const;

const orderOf = async (w: World, customer: string, item: string) => {
  const id = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 5,
              rate: 100_000,
              warehouse: w.warehouse,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesOrder', id);
  return id;
};

const noteFrom = (
  app: Parameters<typeof buildWorld>[0],
  w: World,
  customer: string,
  item: string,
  order: string,
  rate: number,
) =>
  connectionOf(app)
    .query.selectFrom('salesOrderItems')
    .select(['id'])
    .where('documentId', '=', order)
    .executeTakeFirstOrThrow<Row>()
    .then((line) =>
      send({
        values: { customer, postingDate: today },
        sources: [{ type: 'salesOrder', id: order }],
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 1,
                rate,
                warehouse: w.warehouse,
              },
              source: {
                type: 'salesOrder',
                id: order,
                lineId: String(line.id),
              },
            },
          ],
          taxes: [],
        },
      }),
    );

const rateOf = async (
  app: Parameters<typeof buildWorld>[0],
  note: string,
): Promise<number> =>
  Number(
    (
      await connectionOf(app)
        .query.selectFrom('deliveryNoteItems')
        .select(['rate'])
        .where('documentId', '=', note)
        .executeTakeFirstOrThrow<Row>()
    ).rate,
  );

test('a delivery note: the source must be in reach, a sent price is dropped, and each price group shows alone', async ({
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
  const order = await orderOf(w, customer, item);
  // The keeper sees their own orders only, and no price at all.
  const keeper = await person(app, testApp, w, {
    ...CATALOGS,
    salesOrder: { actions: ['view'], scope: 'erp.personal' },
    deliveryNote: { actions: ['view', 'create', 'update'] },
  });
  const path = '/documents/deliveryNote/records';
  const body = await noteFrom(app, w, customer, item, order, 1);

  expect((await anonymous(testApp, path)).status).toBe(401);
  const refused = await call(keeper, path, body);
  expect([refused.status, refused.body.error?.reason]).toEqual([
    404,
    'SOURCE_NOT_FOUND',
  ]);

  // Work assigned on the order opens it, and with it the delivery.
  expect(
    (
      await call(
        w.admin,
        `/documents/salesOrder/records/${order}/assignments`,
        send({ assignTo: [keeper.userId] }),
      )
    ).status,
  ).toBe(201);
  const made = await call(
    keeper,
    path,
    await noteFrom(app, w, customer, item, order, 1),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const note = made.body.data!.id;
  // The price is the order's, not the one the keeper sent, and the keeper is told none.
  expect(await rateOf(app, note)).toBe(100_000);
  expect(JSON.stringify(made.body)).not.toMatch(/"(rate|grandTotal)":/);

  const seller = await person(app, testApp, w, {
    deliveryNote: { actions: ['view', 'group.price.view'] },
  });
  const costing = await person(app, testApp, w, {
    deliveryNote: { actions: ['view', 'group.cost.view'] },
  });
  const sold = JSON.stringify(
    (await call(seller, `${path}/${note}`)).body.data,
  );
  expect(sold).toContain('"rate"');
  expect(sold).not.toContain('"costOfGoods"');
  expect(sold).not.toContain('"incomingRate"');
  const costed = JSON.stringify(
    (await call(costing, `${path}/${note}`)).body.data,
  );
  expect(costed).toContain('"costOfGoods"');
  expect(costed).not.toMatch(/"(rate|grandTotal)":/);

  // Who may not confirm is told that, not what the paper lacks.
  const confirm = await call(
    seller,
    `${path}/${note}/transitions/submit`,
    send({}),
  );
  expect(confirm.status).toBe(403);
});

test('a customer debt: full for a customer of one’s own invoices, the list stays in scope; nothing otherwise; export needs its right', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const mine = await customerOf(w);
  const other = await customerOf(w);
  const service = await serviceOf(w);
  const rights = {
    ...CATALOGS,
    salesInvoice: {
      actions: ['view', 'create', 'submit', 'group.price.edit'],
      scope: 'erp.personal' as const,
    },
  };
  const reports = { 'sales.reports': ['view'] };
  const seller = await person(app, testApp, w, rights, reports);
  const blind = await person(
    app,
    testApp,
    w,
    { ...CATALOGS, salesInvoice: { actions: ['view'], scope: 'erp.personal' } },
    reports,
  );
  const theirs = await billOf(w, mine, service, 2);
  await billOf(w, other, service, 1);
  const own = await billOf({ ...w, admin: seller }, mine, service, 1);

  expect((await anonymous(testApp, '/sales/receivables')).status).toBe(401);
  const answer = await call(seller, '/sales/receivables?view=customer');
  expect(answer.status).toBe(200);
  const rows = JSON.stringify(answer.body.data);
  expect(rows).toContain(mine);
  expect(rows).not.toContain(other);
  expect(rows).toContain('300000');
  const invoices = JSON.stringify(
    (await call(seller, `/sales/receivables?view=invoice&customer=${mine}`))
      .body.data,
  );
  expect(invoices).toContain(own);
  expect(invoices).not.toContain(theirs);
  // Without the selling price there is no debt figure at all.
  const nothing = await call(blind, '/sales/receivables?view=customer');
  expect(JSON.stringify(nothing.body.data ?? '')).not.toContain(mine);

  const refused = await call(
    seller,
    '/sales/receivables/export',
    send({ language: 'vi-VN' }),
  );
  expect(refused.status).toBe(403);
});

test('names without the catalog, the history of a supplier without the reports, and a receipt without a price', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const worker = await person(app, testApp, w, {
    stockEntry: { actions: ['view', 'create', 'submit'] },
  });
  const nobody = await strangerOf(testApp, w);
  for (const type of ['uom', 'warehouse', 'item']) {
    const path = `/documents/${type}/records`;
    expect((await anonymous(testApp, path)).status).toBe(401);
    expect((await call(nobody, path)).status).toBe(403);
    const named = await call(worker, path);
    expect(named.status).toBe(200);
    const rows = (named.body.data as unknown as { items: Row[] }).items;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows)
      expect(
        Object.keys(row).filter(
          (key) => !['id', 'code', 'name', 'imageFileId'].includes(key),
        ),
      ).toEqual([]);
  }

  // No price anywhere: the draft saves, and confirming says who has to price which item.
  const entry = await call(
    worker,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-receipt',
        postingDate: today,
        toWarehouse: w.warehouse,
      },
      lines: {
        items: [{ values: { itemCode: item, qty: 2 } }],
        additionalCosts: [],
      },
    }),
  );
  expect({ status: entry.status, error: entry.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const confirmed = await call(
    worker,
    `/documents/stockEntry/records/${entry.body.data!.id}/transitions/submit`,
    send({}),
  );
  expect(confirmed.body.error?.reason).toBe('ACCOUNTING_STOCK_RECEIPT_PRICE');

  // The history of one supplier, for who buys and sees the buying price.
  const history = `/purchasing/reports/itemHistory?supplier=${w.supplier}`;
  const buyer = await person(app, testApp, w, {
    purchaseOrder: { actions: ['view', 'create', 'group.cost.view'] },
  });
  const unpriced = await person(app, testApp, w, {
    purchaseOrder: { actions: ['view', 'create'] },
  });
  expect((await anonymous(testApp, history)).status).toBe(401);
  expect((await call(unpriced, history)).status).toBe(403);
  expect((await call(buyer, history)).status).toBe(200);
  expect((await call(buyer, '/purchasing/reports/itemHistory')).status).toBe(
    403,
  );
});

test('what a customer or a supplier is owed is said only to who reads the price', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const status = `/sales/creditStatus?customer=${customer}`;
  const seller = await person(app, testApp, w, {
    ...CATALOGS,
    salesOrder: { actions: ['view', 'group.price.view'] },
  });
  const blind = await person(app, testApp, w, {
    ...CATALOGS,
    salesOrder: { actions: ['view'] },
  });
  expect((await anonymous(testApp, status)).status).toBe(401);
  const told = await call(seller, status);
  expect(told.status).toBe(200);
  expect(told.body.data).toMatchObject({ owed: 0, outstanding: 0 });
  expect((await call(blind, status)).status).toBe(403);

  const reader = await person(
    app,
    testApp,
    w,
    { purchaseInvoice: { actions: ['view', 'group.cost.view'] } },
    { 'purchasing.reports': ['view'] },
  );
  const unpriced = await person(
    app,
    testApp,
    w,
    { purchaseInvoice: { actions: ['view'] } },
    { 'purchasing.reports': ['view'] },
  );
  expect((await call(reader, '/purchasing/payables')).status).toBe(200);
  const nothing = await call(unpriced, '/purchasing/payables');
  expect(nothing.status).toBe(200);
  expect(nothing.body.data).toMatchObject({ total: 0, rows: [] });
  const overview = await call(
    unpriced,
    `/purchasing/suppliers/${w.supplier}/overview`,
  );
  expect(overview.status).toBe(200);
  expect((overview.body.data as unknown as { debts: unknown }).debts).toBeNull();
});

test('the documents beside a record carry their day, and their money only for who sees it', async ({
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
  const order = await orderOf(w, customer, item);
  const made = await call(
    w.admin,
    '/documents/deliveryNote/records',
    await noteFrom(app, w, customer, item, order, 100_000),
  );
  expect(made.status).toBe(201);

  const seen = async (actions: readonly string[]) => {
    const who = await person(app, testApp, w, {
      ...CATALOGS,
      salesOrder: { actions: ['view', 'group.price.view'] },
      deliveryNote: { actions },
    });
    const page = await call(who, `/documents/salesOrder/records/${order}/page`);
    expect(page.status).toBe(200);
    return (
      page.body.data as unknown as {
        related: { descendants: { date: unknown; amount: unknown }[] };
      }
    ).related.descendants[0]!;
  };

  const priced = await seen(['view', 'group.price.view']);
  expect(priced.date).toBe(today);
  expect(Number(priced.amount)).toBe(100_000);
  expect(await seen(['view'])).toMatchObject({ date: today, amount: null });
});
