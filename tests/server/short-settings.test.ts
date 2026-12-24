// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send as plainSend,
  step,
  type Row,
} from './accounting-fx-world.js';
import { today } from './purchasing-cases.js';

/**
 * The short edition's four settings pages (`fullEntry` closed): one percentage for delivering and billing over the order, and the
 * person over a credit limit is someone at "Quản lý" in Bán hàng, no role to pick.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: {
      disabled: ['accounting', 'salesPos', 'fullEntry'],
      accountingRegime: 'TT99',
    },
  },
});

const send = (body: unknown, method = 'POST') => ({
  ...plainSend(body, method),
  headers: {
    ...plainSend(body, method).headers,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
});
const name = (word: string) => `${word} ${randomUUID().slice(0, 8)}`;

test('delivers and bills 5% over the order, not a unit more; only Quản lý passes a credit limit', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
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
      enable: ['purchasing', 'purchaseOrdering', 'stock', 'sales', 'manufacturing'],
    }),
  );
  expect([setup.status, setup.body.error]).toEqual([200, undefined]);

  // A new short install starts at 5, 5, 5, 10; the removed boxes are not sent and not written.
  const read = async (group: string) =>
    (await call(admin, `/settings/${group}`)).body.data as unknown as Row;
  const selling = await read('selling');
  expect(Number(selling.overDeliveryAllowance)).toBe(5);
  expect(selling).not.toHaveProperty('creditController');
  expect(Number((await read('buying')).overReceiptAllowance)).toBe(5);
  const making = await read('manufacturing');
  expect(
    [making.overproductionPercentageForWorkOrder, making.transferExtraMaterialsPercentage].map(
      (value) => Number(value),
    ),
  ).toEqual([5, 10]);

  const uom = await create(admin, 'uom', { name: name('Cái') });
  const itemGroup = await create(admin, 'itemGroup', { name: name('Nhóm') });
  const item = await create(admin, 'item', {
    name: name('Thép'),
    uom,
    itemGroup,
    isStockItem: true,
  });
  const supplier = await create(admin, 'supplier', { name: name('Thép Bắc') });
  const store = 'default-warehouse-kho-chung';

  const make = async (
    type: string,
    values: Row,
    rows: Row[],
    from?: { type: string; id: string; lineId: string },
  ) => {
    const made = await call(
      admin,
      `/documents/${type}/records`,
      send({
        values,
        ...(from ? { sources: [{ type: from.type, id: from.id }] } : {}),
        lines: {
          items: rows.map((one) => ({
            values: one,
            ...(from ? { source: from } : {}),
          })),
        },
      }),
    );
    return made;
  };
  const confirmed = async (
    type: string,
    values: Row,
    rows: Row[],
    from?: { type: string; id: string; lineId: string },
  ) => {
    const made = await make(type, values, rows, from);
    expect([type, made.status, made.body.error]).toEqual([type, 201, undefined]);
    const done = await step(admin, type, made.body.data!.id, 'submit');
    expect([type, done.status, done.body.error]).toEqual([type, 200, undefined]);
    return made.body.data!.id;
  };
  await confirmed(
    'purchaseInvoice',
    {
      supplier,
      billNo: `HD-${randomUUID().slice(0, 6)}`,
      postingDate: today,
      dueDate: today,
      updateStock: true,
      setWarehouse: store,
    },
    [{ itemCode: item, qty: 3000, rate: 1_000, warehouse: store }],
  );

  const customer = await create(admin, 'customer', { name: name('Nhựa Nam') });
  const order = await confirmed(
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today, setWarehouse: store },
    [{ itemCode: item, qty: 1000, rate: 10_000 }],
  );
  const line = String(
    (
      await connectionOf(app)
        .query.selectFrom('salesOrderItems')
        .select('id')
        .where('documentId', '=', order)
        .executeTakeFirstOrThrow()
    ).id,
  );
  const from = { type: 'salesOrder', id: order, lineId: line };
  const noteOf = (qty: number) => [
    { itemCode: item, qty, rate: 10_000, warehouse: store },
  ];
  const header = { customer, postingDate: today };

  const over = await make('deliveryNote', header, noteOf(1051), from);
  const refused =
    over.status === 201
      ? await step(admin, 'deliveryNote', over.body.data!.id, 'submit')
      : over;
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'SALES_OVER_DELIVERY',
  ]);

  const note = await confirmed('deliveryNote', header, noteOf(1050), from);
  const sent = String(
    (
      await connectionOf(app)
        .query.selectFrom('deliveryNoteItems')
        .select('id')
        .where('documentId', '=', note)
        .executeTakeFirstOrThrow()
    ).id,
  );
  await confirmed(
    'salesInvoice',
    { customer, postingDate: today, dueDate: today },
    [{ itemCode: item, qty: 1050, rate: 10_000, dnDetail: sent }],
  );
  // Billed in full: the order shows the 1.050, past its 1.000.
  expect(
    Number(
      (
        await connectionOf(app)
          .query.selectFrom('salesOrderItems')
          .select('invoicedQty')
          .where('id', '=', line)
          .executeTakeFirstOrThrow()
      ).invoicedQty,
    ),
  ).toBe(1050);

  // Two people of Bán hàng: one at Làm, one at Quản lý.
  const person = async (level: 'work' | 'manage') => {
    const key = `sales-${level}`;
    const role = await call(
      admin,
      '/erp/permissions/roles',
      send({ key, title: `Bán hàng ${level}` }),
    );
    expect([role.status, role.body.error]).toEqual([201, undefined]);
    const levels = await call(
      admin,
      `/erp/permissions/roles/${key}/levels`,
      send(
        {
          expectedRevision: role.body.data!.revision,
          prices: { sell: true, buy: false },
          subsystems: { sales: { level, scope: 'erp.all' } },
        },
        'PUT',
      ),
    );
    expect([levels.status, levels.body.error]).toEqual([200, undefined]);
    const account = {
      name: `Người ${level}`,
      username: `sales${level}`,
      email: `sales-${level}@example.test`,
      password: 'password-of-12-chars',
    };
    const user = await call(admin, '/users', send(account));
    expect([user.status, user.body.error]).toEqual([201, undefined]);
    const given = await call(
      admin,
      `/erp/permissions/roles/${key}/users/${user.body.data!.id}`,
      send({ units: [] }, 'PUT'),
    );
    expect([given.status, given.body.error]).toEqual([200, undefined]);
    return signIn(testApp, {
      username: account.username,
      password: account.password,
    });
  };
  const worker = await person('work');
  const manager = await person('manage');

  const limited = await create(
    admin,
    'customer',
    { name: name('Nợ') },
    { lines: { creditLimits: [{ values: { creditLimit: 100_000 } }] } },
  );
  const pending = await make(
    'salesOrder',
    { customer: limited, transactionDate: today, deliveryDate: today, setWarehouse: store },
    [{ itemCode: item, qty: 100, rate: 10_000 }],
  );
  expect([pending.status, pending.body.error]).toEqual([201, undefined]);
  const id = pending.body.data!.id;
  const stopped = await step(worker, 'salesOrder', id, 'submit');
  expect([stopped.status, stopped.body.error?.reason]).toEqual([
    409,
    'SALES_CREDIT_LIMIT_EXCEEDED',
  ]);
  const passed = await step(manager, 'salesOrder', id, 'submit');
  expect([passed.status, passed.body.error]).toEqual([200, undefined]);
}, 300_000);
