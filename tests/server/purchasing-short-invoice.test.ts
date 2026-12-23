// @vitest-environment node
// The short purchase invoice (`fullEntry` off): the number already on another invoice is said, whatever its case or
// spaces, and a line left without a warehouse of its own takes the goods into the common one.
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  send as plainSend,
  step,
  type Session,
} from './accounting-fx-world.js';
import {
  approve,
  makeOrder,
  orderLines,
  sendReceipt,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: {
      disabled: ['accounting', 'foreignCurrency', 'fullEntry'],
      accountingRegime: 'TT99',
    },
  },
});

const send = (body: unknown) => ({
  ...plainSend(body),
  headers: {
    ...plainSend(body).headers,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
});
const name = (word: string) => `${word} ${randomUUID().slice(0, 8)}`;
const store = 'default-warehouse-kho-chung';

async function world(admin: Session) {
  const setup = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Xưởng khuôn Minh Phát',
      taxId: '0318245967',
      address: '12 Nguyễn Văn Linh, TP. Hồ Chí Minh',
      fiscalYearStart: `${today.slice(0, 4)}-01-01`,
      industries: ['manufacturing'],
      primaryIndustry: null,
      employeesBand: 'over10',
      revenueBand: null,
      capitalOver3: null,
      selfBooked: false,
      incomeTaxBasis: null,
      regime: null,
      valuationMethod: 'FIFO',
      valuationPeriodKind: null,
      vatMethod: 'deduction',
      enable: ['purchasing', 'purchaseOrdering', 'stock'],
    }),
  );
  expect([setup.status, setup.body.error]).toEqual([200, undefined]);
  const uom = await create(admin, 'uom', { name: name('Cái') });
  const itemGroup = await create(admin, 'itemGroup', { name: name('Nhóm') });
  return {
    admin,
    uom,
    itemGroup,
    warehouse: store,
    item: await create(admin, 'item', {
      name: name('Thép'),
      uom,
      itemGroup,
    }),
    supplier: await create(admin, 'supplier', { name: name('Thép Bắc') }),
  };
}

type Made = Awaited<ReturnType<typeof world>>;

async function invoice(
  admin: Session,
  w: Made,
  values: Record<string, unknown>,
): Promise<string> {
  const made = await call(
    admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: today,
        updateStock: true,
        setWarehouse: store,
        ...values,
      },
      lines: { items: [{ values: { itemCode: w.item, qty: 3, rate: 1000 } }] },
    }),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  return made.body.data!.id;
}

/** Sees invoices of their own only. */
async function ownInvoices(
  app: Application,
  testApp: Parameters<typeof strangerOf>[0],
  admin: Session,
) {
  const person = await strangerOf(testApp, { admin } as World);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `own${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: registry.list().map((type) => ({
      resource: { type: 'composite', id: type.compositeId },
      actions: [
        {
          action: 'view',
          policy: {
            type: 'composite',
            scopes: {
              records:
                type.key === 'purchaseInvoice' ? 'erp.personal' : 'erp.all',
            },
          },
        },
      ],
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: person.userId },
  });
  return person;
}

const check = (
  session: Session,
  supplier: string,
  billNo: string,
  except?: string,
) =>
  call(
    session,
    `/purchasing/invoices/billCheck?${new URLSearchParams({
      supplier,
      billNo,
      ...(except ? { except } : {}),
    })}`,
  );

test('the number on another invoice is said, to those who may see invoices', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const none = await check(admin, w.supplier, 'AB-001');
  expect([none.status, none.body.data]).toEqual([200, { duplicate: null }]);

  const id = await invoice(admin, w, { billNo: 'AB-001' });
  const found = await check(admin, w.supplier, '  ab-001 ');
  expect(found.body.data).toMatchObject({ duplicate: { id } });
  // Its own number is not a duplicate of itself, and another supplier's is not this one's.
  const own = await check(admin, w.supplier, 'AB-001', id);
  expect(own.body.data).toEqual({ duplicate: null });
  const other = await create(admin, 'supplier', { name: name('Khác') });
  expect((await check(admin, other, 'AB-001')).body.data).toEqual({
    duplicate: null,
  });

  expect(
    (
      await anonymous(
        testApp,
        `/purchasing/invoices/billCheck?supplier=${w.supplier}&billNo=AB-001`,
      )
    ).status,
  ).toBe(401);
  const stranger = await strangerOf(testApp, { admin } as World);
  expect((await check(stranger, w.supplier, 'AB-001')).status).toBe(403);
  // Someone who sees only their own invoices learns that the number is taken, not where.
  const narrow = await ownInvoices(app, testApp, admin);
  expect((await check(narrow, w.supplier, 'AB-001')).body.data).toEqual({
    duplicate: {},
  });

  const cancelled = await call(
    admin,
    `/documents/purchaseInvoice/records/${id}`,
    { method: 'DELETE', headers: send({}).headers },
  );
  expect(cancelled.status).toBeLessThan(300);
  expect((await check(admin, w.supplier, 'AB-001')).body.data).toEqual({
    duplicate: null,
  });
  const second = await invoice(admin, w, { billNo: 'CD-002' });
  expect((await step(admin, 'purchaseInvoice', second, 'submit')).status).toBe(
    200,
  );
  expect((await step(admin, 'purchaseInvoice', second, 'cancel')).status).toBe(
    200,
  );
  expect((await check(admin, w.supplier, 'CD-002')).body.data).toEqual({
    duplicate: null,
  });
});

test('a line without a warehouse of its own takes the goods into the common one', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const id = await invoice(admin, w, {});
  expect((await step(admin, 'purchaseInvoice', id, 'submit')).status).toBe(200);
  const knex = await connectionOf(app).client<Knex>();
  const entries = await knex('stock_ledger_entries').where({
    voucher_no: id,
    is_cancelled: false,
  });
  expect(
    entries.map((row) => [row.warehouse, Number(row.actual_qty)]),
  ).toEqual([[store, 3]]);
});

/** May write a receipt and may not confirm it. */
async function drafter(
  app: Application,
  testApp: Parameters<typeof strangerOf>[0],
  admin: Session,
) {
  const person = await strangerOf(testApp, { admin } as World);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `drafter${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: registry.list().map((type) => ({
      resource: { type: 'composite', id: type.compositeId },
      actions: (type.key === 'purchaseReceipt'
        ? ['view', 'create', 'update']
        : ['view']
      ).map((action) => ({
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
    subject: { type: 'user', id: person.userId },
  });
  return person;
}

test('without the long form, whoever may confirm a receipt may buy its surplus', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const order = await makeOrder(w, [{ itemCode: w.item, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', order);
  const rules = await call(admin, '/purchasing/receipts/rules');
  expect([rules.status, rules.body]).toMatchObject([200, { data: { canOverReceipt: true } }]);

  const person = await drafter(app, testApp, admin);
  const theirs = await call(person, '/purchasing/receipts/rules');
  expect(theirs.body.data).toMatchObject({ canOverReceipt: false });
  const refused = await sendReceipt(
    app,
    { ...w, admin: person },
    order,
    [{ qty: 14, surplusHandling: 'buy' }],
  );
  expect(refused.status).toBe(403);
  expect(refused.body.error?.reason).toBe('PURCHASING_PR_SURPLUS_ROLE');

  const made = await sendReceipt(app, w, order, [
    { qty: 14, surplusHandling: 'buy' },
  ]);
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  const receipt = made.body.data!.id;
  await approve(w, 'purchaseReceipt', receipt);
  expect(Number((await orderLines(app, order))[0]!.received_qty)).toBe(14);
  const knex = await connectionOf(app).client<Knex>();
  const entries = await knex('stock_ledger_entries').where({
    voucher_no: receipt,
    is_cancelled: false,
  });
  expect(entries.map((row) => Number(row.actual_qty))).toEqual([14]);
  const sources = await call(
    admin,
    `/purchasing/invoices/sources?supplier=${w.supplier}`,
  );
  const offered = sources.body.data as unknown as {
    receipts: { id: string; lines: { qty: number }[] }[];
  };
  expect(
    offered.receipts.find((one) => one.id === receipt)?.lines[0]?.qty,
  ).toBe(14);

  // An invoice that brings the goods in itself follows the same rule, by the right to confirm the invoice.
  const second = await makeOrder(w, [{ itemCode: w.item, qty: 2, rate: 1000 }]);
  await approve(w, 'purchaseOrder', second);
  const [line] = await orderLines(app, second);
  const invoiced = await call(
    admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: today,
        updateStock: true,
        setWarehouse: store,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: w.item,
              qty: 3,
              rate: 1000,
              purchaseOrder: second,
              purchaseOrderItem: String(line!.id),
            },
          },
        ],
      },
    }),
  );
  expect([invoiced.status, invoiced.body.error]).toEqual([201, undefined]);
});

test('what was paid ahead comes off the invoice made from the order', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const order = await makeOrder(w as unknown as World, [
    { itemCode: w.item, qty: 3, rate: 1000 },
  ]);
  await approve(w as unknown as World, 'purchaseOrder', order);
  const paid = await call(
    admin,
    '/purchasing/pay',
    send({
      supplier: w.supplier,
      source: 'cash',
      date: today,
      amount: 1000,
      allocations: [{ type: 'purchaseOrder', id: order, amount: 1000 }],
    }),
  );
  expect([paid.status, paid.body.error]).toEqual([200, undefined]);

  const [line] = await orderLines(app, order);
  const made = await call(
    admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: today,
        billNo: 'TT-1',
        updateStock: true,
        setWarehouse: store,
        // As the screen sends it for an invoice taken from the order.
        allocateAdvancesAutomatically: true,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: w.item,
              qty: 3,
              rate: 1000,
              purchaseOrder: order,
              purchaseOrderItem: String(line.id),
            },
          },
        ],
      },
    }),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  const id = made.body.data!.id;
  await approve(w as unknown as World, 'purchaseInvoice', id);
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('purchase_invoices').where({ id }).first();
  expect(Number(row.outstanding_amount)).toBe(2000);
});
