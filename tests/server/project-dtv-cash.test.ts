// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
  send,
  step,
  TODAY,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  ISSUE,
  issued,
  named,
  newCustomer,
  newItem,
  newSupplier,
  ok,
  ordered,
  personWith,
  RECEIPT,
  received,
  sold,
  type DtvWorld,
  type Order,
} from './project-dtv-world.js';

/**
 * Thu chi (`server/project/dtvina/cash/`): the money is taken and paid through the core's own API, as the screens do; what is
 * tested is what the slips, the orders and Sổ quỹ say of it.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

/** 8 pieces at 234.600 đ. */
const TOTAL = 1_876_800;

/** An approved order of 8 pieces that are in the warehouse. */
async function sale(
  app: Application,
  w: DtvWorld,
): Promise<{ customer: string; item: string; order: Order }> {
  const item = await newItem(w);
  await received(w, [{ itemId: item, qty: 8, rate: 1000 }]);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 8, rate: 234_600 },
  ]);
  return { customer, item, order };
}

const owed = async (
  session: Session,
  type: string,
  id: string,
): Promise<Row> => {
  const reply = await call(session, `/dtv/cash/owed?type=${type}&id=${id}`);
  ok(reply, 200);
  return reply.body.data as unknown as Row;
};

const money = (
  session: Session,
  side: 'collect' | 'pay',
  party: string,
  amount: number,
  to: { readonly type: string; readonly id: string },
  source = 'cash',
): Promise<Reply> =>
  call(
    session,
    side === 'collect' ? '/sales/collect' : '/purchasing/pay',
    send({
      [side === 'collect' ? 'customer' : 'supplier']: party,
      source,
      date: TODAY,
      amount,
      allocations: [{ ...to, amount }],
      ...(source === 'cash'
        ? {}
        : { referenceNo: named('GD'), referenceDate: TODAY }),
    }),
  );

interface Book {
  readonly funds: readonly {
    readonly id: string;
    readonly opening: number;
    readonly in: number;
    readonly out: number;
    readonly closing: number;
  }[];
  readonly lines: readonly {
    readonly voucherId: string;
    readonly number: string;
    readonly fund: string;
    readonly partyType: string;
    readonly papers: readonly string[];
    readonly in: number;
    readonly out: number;
    readonly balance: number;
  }[];
}
const book = async (
  session: Session,
  query: Readonly<Record<string, string>> = {},
): Promise<Book> => {
  const reply = await call(
    session,
    `/dtv/cash/book?${new URLSearchParams({ from: TODAY, to: TODAY, ...query }).toString()}`,
  );
  ok(reply, 200);
  return reply.body.data as unknown as Book;
};
const fundOf = (found: Book, id: string) =>
  found.funds.find((fund) => fund.id === id) ?? {
    id,
    opening: 0,
    in: 0,
    out: 0,
    closing: 0,
  };

test('xuất 1.876.800, thu 1.000.000 còn 876.800, hủy phiếu thu thì nợ về như cũ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { customer, item, order } = await sale(app, w);
  const slip = await issued(w, [{ itemId: item, qty: 8 }], order);
  const before = await owed(w.admin, ISSUE, slip);
  expect(before).toMatchObject({
    side: 'collect',
    party: customer,
    total: TOTAL,
    paid: 0,
    owed: TOTAL,
  });
  const invoice = String(before.invoice);
  // The debt names the voucher, and the form learns the customer of it.
  expect(await owed(w.admin, 'salesInvoice', invoice)).toMatchObject({
    party: customer,
    invoice,
  });
  const payment = ok(
    await money(w.admin, 'collect', customer, 1_000_000, {
      type: 'salesInvoice',
      id: invoice,
    }),
    200,
  );
  for (const [type, id] of [
    [ISSUE, slip],
    ['salesOrder', order.id],
  ])
    expect(await owed(w.admin, type, id)).toMatchObject({
      invoice,
      total: TOTAL,
      paid: 1_000_000,
      owed: 876_800,
    });
  expect((await figuresOf(app, w, { item, customer })).receivable).toBe(
    876_800,
  );
  ok(await step(w.admin, 'paymentEntry', payment, 'cancel'), 200);
  expect(await owed(w.admin, ISSUE, slip)).toEqual(before);
  expect((await figuresOf(app, w, { item, customer })).receivable).toBe(TOTAL);
  // Paid whole, there is nothing to open the form on.
  ok(
    await money(w.admin, 'collect', customer, TOTAL, {
      type: 'salesInvoice',
      id: invoice,
    }),
    200,
  );
  expect(await owed(w.admin, 'salesOrder', order.id)).toMatchObject({
    invoice: null,
    paid: TOTAL,
    owed: 0,
  });
});

test('đặt cọc trên đơn chưa xuất, xuất kho thì tự trừ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { customer, item, order } = await sale(app, w);
  ok(
    await money(w.admin, 'collect', customer, 500_000, {
      type: 'salesOrder',
      id: order.id,
    }),
    200,
  );
  expect(await owed(w.admin, 'salesOrder', order.id)).toMatchObject({
    invoice: null,
    total: TOTAL,
    paid: 500_000,
    owed: 1_376_800,
  });
  const slip = await issued(w, [{ itemId: item, qty: 8 }], order);
  for (const [type, id] of [
    [ISSUE, slip],
    ['salesOrder', order.id],
  ])
    expect(await owed(w.admin, type, id)).toMatchObject({
      paid: 500_000,
      owed: 1_376_800,
    });
});

test('trả tiền phiếu nhập từng phần; phiếu nhập không có nhà cung cấp thì không nợ ai', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  const slip = await received(w, [{ itemId: item, qty: 10 }], order);
  const debt = await owed(w.admin, RECEIPT, slip);
  expect(debt).toMatchObject({ side: 'pay', party: supplier, owed: 1_100_000 });
  const payment = ok(
    await money(w.admin, 'pay', supplier, 300_000, {
      type: 'purchaseInvoice',
      id: String(debt.invoice),
    }),
    200,
  );
  expect(await owed(w.admin, 'purchaseOrder', order.id)).toMatchObject({
    paid: 300_000,
    owed: 800_000,
  });
  ok(await step(w.admin, 'paymentEntry', payment, 'cancel'), 200);
  expect(await owed(w.admin, RECEIPT, slip)).toEqual(debt);

  const own = await received(w, [{ itemId: item, qty: 1, rate: 1000 }]);
  expect(await owed(w.admin, RECEIPT, own)).toMatchObject({
    party: null,
    invoice: null,
    owed: 0,
  });
});

test('sổ quỹ: tồn đầu, thu, chi, tồn cuối của từng quỹ khớp các phiếu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const bank = await create(w.admin, 'bank', { name: named('Ngân hàng') });
  const [one, two] = [
    await create(w.admin, 'bankAccount', {
      name: named('Tài khoản A'),
      bank,
      bankAccountNo: '0011',
      isCompanyAccount: true,
    }),
    await create(w.admin, 'bankAccount', {
      name: named('Tài khoản B'),
      bank,
      bankAccountNo: '0022',
      isCompanyAccount: true,
    }),
  ];
  const { customer, item, order } = await sale(app, w);
  const slip = await issued(w, [{ itemId: item, qty: 8 }], order);
  const invoice = {
    type: 'salesInvoice',
    id: String((await owed(w.admin, ISSUE, slip)).invoice),
  };
  const supplier = await newSupplier(w);
  const buying = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  const goods = await received(w, [{ itemId: item, qty: 10 }], buying);
  const bill = {
    type: 'purchaseInvoice',
    id: String((await owed(w.admin, RECEIPT, goods)).invoice),
  };
  const before = await book(w.admin);

  const cash = ok(
    await money(w.admin, 'collect', customer, 1_000_000, invoice),
    200,
  );
  ok(await money(w.admin, 'collect', customer, 200_000, invoice, one), 200);
  ok(await money(w.admin, 'collect', customer, 100_000, invoice, two), 200);
  const out = ok(await money(w.admin, 'pay', supplier, 300_000, bill), 200);
  ok(await money(w.admin, 'pay', supplier, 50_000, bill, two), 200);

  const after = await book(w.admin);
  const moved = (id: string) => {
    const [was, is] = [fundOf(before, id), fundOf(after, id)];
    expect(is.closing).toBe(is.opening + is.in - is.out);
    return [is.in - was.in, is.out - was.out];
  };
  expect(moved('cash')).toEqual([1_000_000, 300_000]);
  // With Kế toán off both accounts stand on one account of the ledger, and are still told apart.
  expect(moved(one)).toEqual([200_000, 0]);
  expect(moved(two)).toEqual([100_000, 50_000]);

  const number = async (type: string, id: string) =>
    (await call(w.admin, `/documents/${type}/records/${id}`)).body.data?.number;
  const line = (id: string) => after.lines.find((row) => row.voucherId === id);
  expect(line(cash)).toMatchObject({
    fund: 'cash',
    number: await number('paymentEntry', cash),
    partyType: 'customer',
    papers: [await number(ISSUE, slip)],
    in: 1_000_000,
    out: 0,
  });
  expect(line(out)).toMatchObject({
    partyType: 'supplier',
    papers: [await number(RECEIPT, goods)],
    in: 0,
    out: 300_000,
  });
  // The last balance is what the funds hold, of all of them and of one.
  expect(after.lines.at(-1)?.balance).toBe(
    after.funds.reduce((sum, fund) => sum + fund.closing, 0),
  );
  const own = await book(w.admin, { fund: two });
  expect(own.lines.map((row) => [row.fund, row.balance])).toEqual([
    [two, 100_000],
    [two, 50_000],
  ]);

  // Tomorrow starts with what today left.
  const next = new Date(Date.parse(`${TODAY}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  expect(
    fundOf(await book(w.admin, { from: next, to: next }), 'cash'),
  ).toMatchObject({ opening: fundOf(after, 'cash').closing, in: 0, out: 0 });

  // A cancelled paper leaves the book.
  ok(await step(w.admin, 'paymentEntry', cash, 'cancel'), 200);
  const last = await book(w.admin);
  expect(last.lines.some((row) => row.voucherId === cash)).toBe(false);
  expect(fundOf(last, 'cash').in).toBe(fundOf(before, 'cash').in);
});

test('quyền: thu được khi có quyền thu, không xem giá thì không thấy tiền, sổ quỹ cần đủ hai chiều', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { customer, item, order } = await sale(app, w);
  const slip = await issued(w, [{ itemId: item, qty: 8 }], order);
  const invoice = String((await owed(w.admin, ISSUE, slip)).invoice);
  const to = { type: 'salesInvoice', id: invoice };
  const today = `/dtv/cash/book?from=${TODAY}&to=${TODAY}`;
  const refused = (reply: Reply) => [reply.status, reply.body.error?.reason];
  const all = ['view', 'create', 'submit'];

  const cashier = await personWith(app, testApp, w, {
    customer: ['view'],
    salesOrder: ['view'],
    [ISSUE]: ['view'],
    paymentEntry: [...all, 'collect'],
  });
  expect(await owed(cashier, ISSUE, slip)).toEqual({
    side: 'collect',
    party: customer,
    invoice,
  });
  ok(await money(cashier, 'collect', customer, 100_000, to), 200);
  expect(refused(await call(cashier, today))).toEqual([403, 'ACTION_DENIED']);

  const keeper = await personWith(app, testApp, w, {
    salesOrder: ['view', 'group.price.view'],
  });
  expect((await money(keeper, 'collect', customer, 1000, to)).status).toBe(403);
  expect(refused(await call(keeper, today))).toEqual([403, 'ACTION_DENIED']);
  // The order may be seen, the slip and the voucher behind it not.
  expect(await owed(keeper, 'salesOrder', order.id)).toMatchObject({
    owed: 1_776_800,
  });
  for (const path of [
    `type=${ISSUE}&id=${slip}`,
    `type=salesInvoice&id=${invoice}`,
  ])
    expect(refused(await call(keeper, `/dtv/cash/owed?${path}`))).toEqual([
      404,
      'DOC_NOT_FOUND',
    ]);

  const both = { paymentEntry: ['view', 'collect', 'pay'] };
  const blind = await personWith(app, testApp, w, both);
  expect(refused(await call(blind, today))).toEqual([403, 'ACTION_DENIED']);
  const chief = await personWith(app, testApp, w, {
    ...both,
    salesOrder: ['view', 'group.price.view'],
    purchaseOrder: ['view', 'group.cost.view'],
  });
  expect((await book(chief)).funds.length).toBeGreaterThan(0);
});
