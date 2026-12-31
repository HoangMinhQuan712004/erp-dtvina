// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  TODAY,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  newCustomer,
  newItem,
  ok,
  personWith,
  sold,
} from './project-dtv-world.js';

/** What was collected on a contract, and which orders are its (`server/project/dtvina/contract/orders.ts`). */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

const CONTRACT = 'dtvContract';

interface Money {
  readonly total: number;
  readonly paid: number;
  readonly owed: number;
}
interface Orders {
  readonly orders: readonly { readonly id: string; readonly money?: Money }[];
  readonly hidden: number;
  readonly money?: Money;
  readonly ordered?: number;
}

test('đã thu của hợp đồng là tiền trên các đơn của nó, kể cả cọc; đơn đổi sang hợp đồng khác thì tiền đi theo', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const item = await newItem(w);
  const customer = await newCustomer(w);
  const quotation = ok(
    await call(
      w.admin,
      '/documents/quotation/records',
      send({
        values: { customer, transactionDate: TODAY },
        lines: { items: [{ values: { itemCode: item, qty: 10, rate: 1000 } }] },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'quotation', quotation, 'submit'), 200);
  const contract = async (values: Row, extra: Row = {}): Promise<string> => {
    const id = ok(
      await call(
        w.admin,
        `/documents/${CONTRACT}/records`,
        send({
          values: { title: 'Hợp đồng thử', signDate: TODAY, ...values },
          ...extra,
        }),
      ),
      201,
    );
    ok(await step(w.admin, CONTRACT, id, 'submit'), 200);
    return id;
  };
  const quoted = await contract(
    { quotation },
    { sources: [{ type: 'quotation', id: quotation }] },
  );
  const byHand = await contract(
    { customerId: customer },
    { lines: { items: [{ values: { itemId: item, qty: 5, rate: 1000 } }] } },
  );

  // Nobody says which contract it is: the order takes its lines from the quotation of one.
  const source = { type: 'quotation', id: quotation };
  const line = await connectionOf(app)
    .query.selectFrom('quotationItems')
    .select(['id'])
    .where('documentId', '=', quotation)
    .executeTakeFirstOrThrow<Row>();
  const order = await create(
    w.admin,
    'salesOrder',
    {
      customer,
      transactionDate: TODAY,
      deliveryDate: TODAY,
      setWarehouse: w.warehouse,
    },
    {
      sources: [source],
      lines: {
        items: [
          {
            values: { itemCode: item, qty: 10, rate: 1000 },
            source: { ...source, lineId: String(line.id) },
          },
        ],
      },
    },
  );
  ok(await step(w.admin, 'salesOrder', order, 'submit'), 200);
  ok(
    await call(
      w.admin,
      '/sales/collect',
      send({
        customer,
        source: 'cash',
        date: TODAY,
        amount: 3000,
        allocations: [{ type: 'salesOrder', id: order, amount: 3000 }],
      }),
    ),
    200,
  );
  const ordersOf = async (who: Session, id: string): Promise<Orders> => {
    const reply = await call(who, `/dtv/contracts/${id}/orders`);
    ok(reply, 200);
    return reply.body.data as unknown as Orders;
  };
  expect(await ordersOf(w.admin, quoted)).toMatchObject({
    orders: [{ id: order, money: { total: 10_000, paid: 3000, owed: 7000 } }],
    hidden: 0,
    money: { total: 10_000, paid: 3000, owed: 7000 },
    ordered: 10_000,
  });
  const listed = async (who: Session, id: string) => {
    const reply = await call(who, '/dtv/contracts');
    ok(reply, 200);
    return (reply.body.data as unknown as { id: string; money?: Money }[]).find(
      (row) => row.id === id,
    );
  };
  expect(await listed(w.admin, quoted)).toMatchObject({
    orders: 1,
    money: { total: 10_000, paid: 3000, owed: 7000 },
  });
  expect((await ordersOf(w.admin, byHand)).orders).toEqual([]);

  // Said to be of the other, its money goes with it.
  const path = `/dtv/contracts/ofOrder/${order}`;
  expect((await call(w.admin, path)).body.data).toMatchObject({
    contract: { id: quoted },
    canChange: true,
  });
  ok(await call(w.admin, path, send({ contractId: byHand }, 'PUT')), 200);
  expect((await ordersOf(w.admin, quoted)).orders).toEqual([]);
  expect(await ordersOf(w.admin, byHand)).toMatchObject({
    orders: [{ id: order }],
    // The order is larger than the contract: what is left to collect is the contract's.
    money: { total: 5000, paid: 3000, owed: 2000 },
    ordered: 10_000,
  });
  ok(await call(w.admin, path, send({ contractId: null }, 'PUT')), 200);
  expect((await ordersOf(w.admin, quoted)).orders).toEqual([]);

  // Never a contract of somebody else.
  const other = await sold(app, w, await newCustomer(w), [
    { itemCode: item, qty: 1, rate: 1000 },
  ]);
  expect(
    (
      await call(
        w.admin,
        `/dtv/contracts/ofOrder/${other.id}`,
        send({ contractId: byHand }, 'PUT'),
      )
    ).status,
  ).toBe(400);

  ok(await call(w.admin, path, send({ contractId: quoted }, 'PUT')), 200);
  const priceless = await personWith(app, testApp, w, {
    [CONTRACT]: ['view'],
  });
  // The orders are not theirs to open, and neither is the money.
  expect(await ordersOf(priceless, quoted)).toEqual({ orders: [], hidden: 1 });
  expect(await listed(priceless, quoted)).not.toHaveProperty('money');
  expect((await call(priceless, path)).status).toBe(404);
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  expect((await call(stranger, '/dtv/contracts')).status).toBe(403);
});

test('hợp đồng nháp không hút đơn và không còn phải thu; đơn nháp không có tiền; người lập đơn gắn được một lần; đơn sửa đổi giữ hợp đồng', async ({
  app,
  testApp,
}) => {
  const w = await dtvWorld(app, testApp);
  const item = await newItem(w);
  const customer = await newCustomer(w);
  const goods = { itemCode: item, qty: 10, rate: 1000 };
  const quotation = ok(
    await call(
      w.admin,
      '/documents/quotation/records',
      send({
        values: { customer, transactionDate: TODAY },
        lines: { items: [{ values: goods }] },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'quotation', quotation, 'submit'), 200);
  const source = { type: 'quotation', id: quotation };
  const written = async (values: Row, extra: Row): Promise<string> =>
    ok(
      await call(
        w.admin,
        `/documents/${CONTRACT}/records`,
        send({
          values: { title: 'Hợp đồng thử', signDate: TODAY, ...values },
          ...extra,
        }),
      ),
      201,
    );
  const quoted = { quotation };
  const signed = await written(quoted, { sources: [source] });
  ok(await step(w.admin, CONTRACT, signed, 'submit'), 200);
  const drafted = await written(quoted, { sources: [source] });
  const byHand = await written(
    { customerId: customer },
    { lines: { items: [{ values: { itemId: item, qty: 5, rate: 1000 } }] } },
  );
  ok(await step(w.admin, CONTRACT, byHand, 'submit'), 200);

  const line = await connectionOf(app)
    .query.selectFrom('quotationItems')
    .select(['id'])
    .where('documentId', '=', quotation)
    .executeTakeFirstOrThrow<Row>();
  const head = {
    customer,
    transactionDate: TODAY,
    deliveryDate: TODAY,
    setWarehouse: w.warehouse,
  };
  const order = await create(w.admin, 'salesOrder', head, {
    sources: [source],
    lines: {
      items: [
        { values: goods, source: { ...source, lineId: String(line.id) } },
      ],
    },
  });
  const contractOf = async (who: Session, id: string): Promise<unknown> => {
    const reply = await call(who, `/dtv/contracts/ofOrder/${id}`);
    ok(reply, 200);
    return (reply.body.data as unknown as { contract: { id: string } | null })
      .contract?.id;
  };
  const ordersOf = async (id: string): Promise<Orders> => {
    const reply = await call(w.admin, `/dtv/contracts/${id}/orders`);
    ok(reply, 200);
    return reply.body.data as unknown as Orders;
  };
  // The draft was written last, and still the order is of the signed one.
  expect(await contractOf(w.admin, order)).toBe(signed);
  const waiting = await ordersOf(signed);
  expect(waiting).toMatchObject({
    orders: [{ id: order }],
    money: { total: 10_000, paid: 0, owed: 10_000 },
    ordered: 0,
  });
  expect(waiting.orders[0]).not.toHaveProperty('money');
  ok(await step(w.admin, 'salesOrder', order, 'submit'), 200);
  expect((await ordersOf(signed)).orders[0].money?.total).toBe(10_000);
  const listed = (await call(w.admin, '/dtv/contracts')).body
    .data as unknown as { id: string; money: unknown }[];
  expect(listed.find((row) => row.id === drafted)?.money).toEqual({
    total: 10_000,
    paid: 0,
    owed: null,
  });

  // Whoever makes the order says it as it is made; afterwards only who may write contracts does.
  const seller = await personWith(app, testApp, w, {
    salesOrder: ['view', 'create'],
    [CONTRACT]: ['view'],
  });
  const lines = { lines: { items: [{ values: goods }] } };
  const theirs = await create(w.admin, 'salesOrder', head, lines);
  const give = (who: Session, contractId: string | null) =>
    call(who, `/dtv/contracts/ofOrder/${theirs}`, send({ contractId }, 'PUT'));
  expect((await give(seller, byHand)).status).toBe(403);
  await connectionOf(app)
    .query.updateTable('salesOrders')
    .set({ createdById: seller.userId })
    .where('id', '=', theirs)
    .execute();
  ok(await give(seller, byHand), 200);
  expect(await contractOf(seller, theirs)).toBe(byHand);
  expect((await give(seller, null)).status).toBe(403);

  // Amended, it is another order in the same contract.
  ok(await step(w.admin, 'salesOrder', theirs, 'submit'), 200);
  ok(await step(w.admin, 'salesOrder', theirs, 'cancel'), 200);
  const amended = await create(w.admin, 'salesOrder', head, {
    ...lines,
    amendedFrom: theirs,
  });
  expect(await contractOf(w.admin, amended)).toBe(byHand);
  expect((await ordersOf(byHand)).orders.map(({ id }) => id)).toEqual([
    amended,
  ]);
});
