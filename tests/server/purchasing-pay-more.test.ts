// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import ExcelJS from 'exceljs';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
  rowOf,
  send,
  until,
  type Row,
} from './accounting-fx-world.js';
import { books } from './purchasing-cases.js';
import {
  accountBalance,
  approve,
  buildWorld,
  entries,
  strangerOf,
  today,
  usdSupplier,
  type World,
} from './purchasing-cases.js';

/** A debt in dollars, one payment's page, the export of the payables and a person who sees only their own. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const post = (w: World, path: string, body: unknown) => {
  const made = send(body);
  return call(w.admin, path, {
    ...made,
    headers: {
      ...made.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
};
const ok = async (w: World, path: string, body?: unknown) => {
  const reply =
    body === undefined ? await call(w.admin, path) : await post(w, path, body);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

test('dollars at another rate, the page of a payment, the export and the scope', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const service = await create(w.admin, 'item', {
    name: 'Dịch vụ',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const usd = await usdSupplier(app, w);
  const bill = await create(
    w.admin,
    'purchaseInvoice',
    {
      supplier: usd.supplier,
      postingDate: today,
      billDate: today,
      billNo: 'USD-1',
      dueDate: today,
      currency: 'USD',
      conversionRate: 25_000,
    },
    {
      lines: { items: [{ values: { itemCode: service, qty: 1, rate: 1000 } }] },
    },
  );
  await approve(w, 'purchaseInvoice', bill);

  const payable = await accountBalance(app, '331');
  const body = {
    supplier: usd.supplier,
    source: 'cash',
    date: today,
    amount: 26_000_000,
    currency: 'USD',
    exchangeRate: 26_000,
    allocations: [{ type: 'purchaseInvoice', id: bill, amount: 1000 }],
  };
  const draft = await ok(w, '/purchasing/pay', {
    ...body,
    draft: true,
    confirmCash: true,
  });
  // The screen writes the same draft again: one voucher, the newer amount.
  for (const amount of [27_000_000, body.amount]) {
    const again = await ok(w, '/purchasing/pay', {
      ...body,
      amount,
      id: draft.id,
      draft: true,
    });
    expect(again.id).toBe(draft.id);
    expect(
      Number((await rowOf(app, 'paymentEntries', String(draft.id))).paidAmount),
    ).toBe(amount);
  }
  const open = await ok(w, `/purchasing/payments/${String(draft.id)}`);
  expect(open).toMatchObject({
    status: 'draft',
    currency: 'VND',
    debtCurrency: 'USD',
    owed: 1000,
    remaining: 0,
    cashWarning: { lostVat: 0, disallowed: 25_000_000 },
  });
  expect((open.invoices as Row[])[0]).toMatchObject({ id: bill, amount: 1000 });
  expect((open.ledger as Row[]).length).toBeGreaterThan(1);
  // Kế toán off: the voucher carries no entry, account or number of the books.
  await books(app, true, w.admin);
  expect(await ok(w, `/purchasing/payments/${String(draft.id)}`)).toMatchObject(
    {
      ledger: null,
    },
  );
  await books(app, false, w.admin);
  expect((open.transitions as Row[]).some((one) => one.name === 'submit')).toBe(
    true,
  );

  const approved = await call(
    w.admin,
    `/documents/paymentEntry/records/${String(draft.id)}/transitions/submit`,
    send({}),
  );
  expect(approved.body.error).toBeUndefined();
  // The debt of 25 000 000 is gone; the 1 000 000 more that was paid is an exchange loss.
  expect((await accountBalance(app, '331')) - payable).toBe(25_000_000);
  expect(
    Number((await rowOf(app, 'purchaseInvoices', bill)).outstandingAmount),
  ).toBe(0);
  const done = await ok(w, `/purchasing/payments/${String(draft.id)}`);
  expect(done).toMatchObject({
    status: 'approved',
    lost: { lostVat: 0, disallowed: 25_000_000 },
  });
  const written = await entries(app, String(draft.id));
  expect(written).toContain('111 C 26000000');

  // The export: what is still owed, in two sheets.
  const second = await create(
    w.admin,
    'purchaseInvoice',
    {
      supplier: w.supplier,
      postingDate: today,
      billDate: today,
      billNo: 'X-1',
      dueDate: today,
    },
    {
      lines: {
        items: [{ values: { itemCode: service, qty: 1, rate: 2_000_000 } }],
      },
    },
  );
  await approve(w, 'purchaseInvoice', second);
  const task = await ok(w, '/purchasing/payables/export', {
    language: 'vi-VN',
  });
  const finished = await until(
    () => call(w.admin, `/excel/tasks/${String(task.id)}`),
    (reply) =>
      ['completed', 'failed'].includes(
        String((reply.body.data as unknown as Row).status),
      ),
  );
  expect((finished.body.data as unknown as Row).status).toBe('completed');
  const file = await w.admin.fetch(`/excel/tasks/${String(task.id)}/file`);
  expect(file.status).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  expect(book.worksheets.map((sheet) => sheet.name)).toEqual([
    'Theo nhà cung cấp',
    'Theo hoá đơn',
  ]);
  expect(book.worksheets[1].getRow(4).getCell(8).value).toBe(2_000_000);

  // Someone who sees only their own unit: none of it.
  const viewer = await strangerOf(testApp, w);
  const authz = app.container.resolve(authorizationToken);
  const registry = app.container.resolve(documentRegistryToken);
  const key = `own${Date.now()}`;
  await authz.permissionSets.create({
    key,
    grants: [
      // Paying is its own right (owner, 2026-12-23): without `pay` the person has no side and is refused outright.
      ...['paymentEntry', 'purchaseInvoice'].map((type) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: (type === 'paymentEntry' ? ['view', 'pay'] : ['view']).map(
          (action) => ({
            action,
            policy: {
              type: 'composite',
              scopes: action === 'view' ? { records: 'erp.unit' } : {},
            },
          }),
        ),
      })),
      {
        resource: { type: 'settings', id: 'purchasing.reports' },
        actions: [{ action: 'view' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: viewer.userId },
  });
  expect(
    (await call(viewer, `/purchasing/payments/${String(draft.id)}`)).status,
  ).toBe(404);
  const none = await call(viewer, '/purchasing/payables');
  expect(none.body.data).toMatchObject({ total: 0, rows: [] });
  const list = await call(viewer, '/purchasing/payments');
  expect(list.body.data).toMatchObject({ total: 0 });
  // Without a session, or with no rights at all.
  const stranger = await strangerOf(testApp, w);
  expect(
    (
      await call(
        stranger,
        '/purchasing/payables/export',
        send({ language: 'vi-VN' }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await testApp.fetch(
        new Request(
          `http://localhost${testApp.publicBasePath}/api/purchasing/payments/${String(draft.id)}`,
        ),
      )
    ).status,
  ).toBe(401);
});
