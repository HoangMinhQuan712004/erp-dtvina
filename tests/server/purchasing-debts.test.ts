// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, type Row } from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const day = (offset: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000)
    .toISOString()
    .slice(0, 10);

const get = async (w: World, path: string) => {
  const reply = await call(w.admin, path);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

async function invoice(
  w: World,
  item: string,
  amount: number,
  date: string,
  dueDate: string,
) {
  const id = await create(
    w.admin,
    'purchaseInvoice',
    {
      supplier: w.supplier,
      postingDate: date,
      setPostingTime: true,
      billDate: date,
      billNo: `HD-${amount}`,
      dueDate,
    },
    {
      lines: { items: [{ values: { itemCode: item, qty: 1, rate: amount } }] },
    },
  );
  await approve(w, 'purchaseInvoice', id);
  return id;
}

test('payables, supplier page, home and the account a buyer reads', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const service = await create(w.admin, 'item', {
    name: 'Cước vận chuyển',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const cement = await newItem(w);

  const late = await invoice(w, service, 300_000, day(-10), day(-6));
  const soon = await invoice(w, service, 500_000, day(-1), today);
  const far = await invoice(w, service, 700_000, day(-1), day(40));
  const order = await makeOrder(w, [
    { itemCode: cement, qty: 10, rate: 100_000 },
  ]);
  await approve(w, 'purchaseOrder', order);
  const receipt = await makeReceipt(app, w, order, [{ qty: 4 }]);
  await approve(w, 'purchaseReceipt', receipt);
  const advance = await create(w.admin, 'paymentEntry', {
    paymentType: 'pay',
    partyType: 'supplier',
    party: w.supplier,
    postingDate: today,
    paymentSource: 'cash',
    paidAmount: 200_000,
    receivedAmount: 200_000,
  });
  await approve(w, 'paymentEntry', advance);

  const by = await get(w, '/purchasing/payables');
  const rows = by.rows as Row[];
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    supplier: w.supplier,
    overdue: 300_000,
    thisWeek: 800_000,
    later: 700_000,
    debt: 1_500_000,
    unbilled: 400_000,
    prepaid: 200_000,
    returned: 0,
    invoices: 3,
    note: { kind: 'overdue', amount: 300_000, days: 6 },
  });
  expect(by.dueByWeekEnd).toBe(800_000);

  const lines = (await get(w, '/purchasing/payables?view=invoice'))
    .rows as Row[];
  expect(lines.map((line) => [line.voucherId, line.outstanding])).toEqual([
    [late, 300_000],
    [soon, 500_000],
    [far, 700_000],
  ]);

  const overview = await get(w, `/purchasing/suppliers/${w.supplier}/overview`);
  expect((overview.debts as Row).summary).toEqual({
    debt: 1_500_000,
    unbilled: 400_000,
    prepaid: 200_000,
    returned: 0,
    net: 1_700_000,
  });
  expect((overview.counts as Row).debts).toBe(5);
  // Without a bank account of the supplier there is nothing to pay to.
  expect(overview.payee).toBeNull();

  const items = (await get(w, `/purchasing/suppliers/${w.supplier}/items`))
    .items as Row[];
  expect(items.map((item) => [item.item, item.lastPrice]).sort()).toEqual(
    [
      [cement, 100_000],
      [service, items.find((i) => i.item === service)!.lastPrice],
    ].sort(),
  );
  const history = await get(
    w,
    `/purchasing/suppliers/${w.supplier}/items/${cement}`,
  );
  expect((history as unknown as Row[]).map((row) => row.voucherId)).toEqual([
    receipt,
  ]);

  const home = await get(w, '/purchasing/home');
  expect(home.start).toBeNull();
  expect(
    (home.attention as Row[]).map((item) => [
      item.key,
      item.count,
      item.amount,
    ]),
  ).toEqual([
    ['overdueInvoices', 1, 300_000],
    ['dueThisWeek', 1, 500_000],
    ['unbilledReceipts', 1, 400_000],
  ]);
  // Every filter of the home is one its list accepts.
  for (const item of home.attention as Row[]) {
    const list = item.list as { type: string; filter: unknown };
    const reply = await call(
      w.admin,
      `/documents/${list.type}/records?filter=${encodeURIComponent(JSON.stringify(list.filter))}`,
    );
    expect({ key: item.key, status: reply.status }).toEqual({
      key: item.key,
      status: 200,
    });
  }

  // The account a purchase invoice names, read through Mua hàng; not with the books off.
  const paid = await call(w.admin, '/accounting/company');
  const payable = (paid.body.data as unknown as Row)
    .defaultPayableAccount as string;
  expect(await get(w, `/purchasing/accounts/${payable}`)).toMatchObject({
    accountNumber: '331',
  });
  await books(app, true, w.admin);
  expect((await call(w.admin, `/purchasing/accounts/${payable}`)).status).toBe(
    404,
  );
  const off = await get(w, '/purchasing/payables');
  expect(off.notInBooks).toBeNull();
  await books(app, false, w.admin);

  const stranger = await strangerOf(testApp, w);
  for (const path of [
    '/purchasing/payables',
    '/purchasing/home',
    `/purchasing/suppliers/${w.supplier}/overview`,
    `/purchasing/suppliers/${w.supplier}/items`,
    `/purchasing/accounts/${payable}`,
  ]) {
    expect({ path, status: (await call(stranger, path)).status }).toEqual({
      path,
      status: 403,
    });
    expect({
      path,
      status: (
        await testApp.fetch(
          new Request(`http://localhost${testApp.publicBasePath}/api${path}`),
        )
      ).status,
    }).toEqual({ path, status: 401 });
  }
});
