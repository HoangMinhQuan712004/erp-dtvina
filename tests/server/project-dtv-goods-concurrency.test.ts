// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { docKey } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  send,
  step,
  TODAY,
  type Reply,
  type Row,
} from './accounting-fx-world.js';
import {
  cancelBehind,
  draft,
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  ISSUE,
  issueDraft,
  newCustomer,
  newItem,
  newSupplier,
  ok,
  ordered,
  RECEIPT,
  received,
  slipRow,
  sold,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * Two people at once on the goods slips. SQLite lets one transaction write at a time, so only PostgreSQL answers here; on
 * SQLite the same rounds say no more than that the rules hold one after the other.
 */
vi.setConfig({ testTimeout: 900_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

const onPostgres = process.env.NOCOBASE_TEST_DB_DIALECT === 'postgres';
const ROUNDS = 10;

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

/** Rounds in which PostgreSQL itself said that both sides were inside their transactions, waiting for one row. */
let met = 0;

/**
 * Two steps that overlap for certain. A third transaction holds a row both need; the first is started and seen to wait, then
 * the second, and only when PostgreSQL says both wait is the row let go. The one started first has it first.
 */
async function together(
  app: Application,
  row: { readonly table: string; readonly where: Row },
  first: () => Promise<Reply>,
  second: () => Promise<Reply>,
): Promise<[Reply, Reply]> {
  const connection = connectionOf(app);
  if (!onPostgres) return Promise.all([first(), second()]);
  let letGo: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (letGo = resolve));
  let holds: (pid: number) => void = () => undefined;
  const held = new Promise<number>((resolve) => (holds = resolve));
  const holder = connection.transaction(async (tx) => {
    const knex = await tx.client<Knex>();
    expect(await knex(row.table).where(row.where).forUpdate()).toHaveLength(1);
    const { rows } = await knex.raw<{ rows: { pid: number }[] }>(
      'SELECT pg_backend_pid() AS pid',
    );
    holds(rows[0].pid);
    await gate;
  });
  const running: Promise<Reply>[] = [];
  try {
    const pid = await Promise.race([
      held,
      holder.then(() => Promise.reject(new Error('The row was not held.'))),
    ]);
    const knex = await connection.client<Knex>();
    const waiting = async (count: number): Promise<void> => {
      const until = Date.now() + 30_000;
      for (;;) {
        // Who waits for the holder, or for one who waits for it: a queue on one row blocks each on the one before.
        const { rows } = await knex.raw<{ rows: { n: number }[] }>(
          `WITH RECURSIVE stuck(pid) AS (
             SELECT pid FROM pg_stat_activity WHERE ? = ANY(pg_blocking_pids(pid))
             UNION
             SELECT a.pid FROM pg_stat_activity a JOIN stuck s ON s.pid = ANY(pg_blocking_pids(a.pid))
           ) SELECT count(*)::int AS n FROM stuck`,
          [pid],
        );
        if (rows[0].n >= count) return;
        if (Date.now() > until)
          throw new Error(`Only ${rows[0].n} of ${count} wait for the row.`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    };
    running.push(first());
    await waiting(1);
    running.push(second());
    await waiting(2);
    met += 1;
  } finally {
    letGo();
    await holder;
    await Promise.allSettled(running);
  }
  const [one, two] = await Promise.all(running);
  return [one, two];
}

/** `ROUNDS` rounds, each side first in half of them; on PostgreSQL every one of them has to have overlapped. */
async function rounds(
  name: string,
  round: (swapped: boolean) => Promise<void>,
): Promise<void> {
  met = 0;
  for (let at = 0; at < ROUNDS; at += 1) await round(at % 2 === 1);
  if (onPostgres) expect([name, met]).toEqual([name, ROUNDS]);
  console.info(`${name}: ${ROUNDS} rounds, ${met} seen to overlap`);
}

const entry = (type: string, id: string) => ({
  table: 'doc_registry',
  where: { key: docKey(type, id) },
});

const reasonOf = (reply: Reply): string | undefined =>
  (reply.body.error as { reason?: string } | undefined)?.reason;

/** One went through; the other was refused, for a reason the person can read. */
function oneOnly(replies: readonly Reply[], reasons: readonly string[]): void {
  const refused = replies.filter((reply) => reply.status !== 200);
  expect(replies.map((reply) => reply.status)).toContain(200);
  expect(refused).toHaveLength(1);
  expect(reasons).toContain(reasonOf(refused[0]));
}

const submit = (w: DtvWorld, type: string, id: string) => () =>
  step(w.admin, type, id, 'submit');
const cancel = (w: DtvWorld, type: string, id: string) => () =>
  step(w.admin, type, id, 'cancel');

async function inOrder<T>(
  swapped: boolean,
  pair: readonly [T, T],
  run: (first: T, second: T) => Promise<[Reply, Reply]>,
): Promise<[Reply, Reply]> {
  if (!swapped) return run(pair[0], pair[1]);
  const [one, two] = await run(pair[1], pair[0]);
  return [two, one];
}

const invoicesOf = async (
  app: Application,
  table: 'purchase_invoices' | 'sales_invoices',
  where: Row,
): Promise<Row[]> => {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex(table).where(where)) as Row[];
};

test('hai phiếu nhập cùng vét phần còn lại của đơn, duyệt cùng lúc: đúng một phiếu thành công', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('hai phiếu nhập', async (swapped) => {
    const item = await newItem(w);
    const supplier = await newSupplier(w);
    const order = await ordered(app, w, supplier, [
      { itemCode: item, qty: 100, rate: 1000 },
    ]);
    await received(w, [{ itemId: item, qty: 40 }], order);
    const rows = [{ itemId: item, qty: 60 }];
    const slips = [
      ok(await draft(w.admin, w, rows, order), 201),
      ok(await draft(w.admin, w, rows, order), 201),
    ] as const;
    oneOnly(
      await inOrder(swapped, slips, (a, b) =>
        together(
          app,
          entry('purchaseOrder', order.id),
          submit(w, RECEIPT, a),
          submit(w, RECEIPT, b),
        ),
      ),
      ['QUANTITY_EXCEEDED'],
    );
    expect(
      await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
    ).toMatchObject({
      stock: 100,
      received: 100,
      payable: 110_000,
      orderStatus: 'completed',
    });
    expect(
      await invoicesOf(app, 'purchase_invoices', { supplier }),
    ).toHaveLength(2);
  });
});

test('hai phiếu xuất cùng vét 6 tồn cuối, duyệt cùng lúc: đúng một phiếu thành công, stock 0', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('hai phiếu xuất', async (swapped) => {
    const item = await newItem(w);
    await received(w, [{ itemId: item, qty: 6, rate: 1000 }]);
    const slip = async (customer: string) => {
      const order = await sold(app, w, customer, [
        { itemCode: item, qty: 6, rate: 2000 },
      ]);
      return ok(
        await issueDraft(w.admin, w, [{ itemId: item, qty: 6 }], order),
        201,
      );
    };
    const [one, two] = [await newCustomer(w), await newCustomer(w)];
    const slips = [await slip(one), await slip(two)] as const;
    // Two orders of two customers: nothing but the goods in the warehouse is shared.
    oneOnly(
      await inOrder(swapped, slips, (a, b) =>
        together(
          app,
          {
            table: 'stock_bins',
            where: { item_code: item, warehouse: w.warehouse },
          },
          submit(w, ISSUE, a),
          submit(w, ISSUE, b),
        ),
      ),
      ['ACCOUNTING_STOCK_NEGATIVE'],
    );
    const owed = [
      await figuresOf(app, w, { item, customer: one }),
      await figuresOf(app, w, { item, customer: two }),
    ];
    expect(owed.map((figures) => figures.stock)).toEqual([0, 0]);
    expect(owed.map((figures) => figures.receivable).sort()).toEqual([
      0, 12_000,
    ]);
  });
});

test('duyệt cùng một phiếu hai lần cùng lúc: một hóa đơn ngầm', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('một phiếu hai lần', async () => {
    const item = await newItem(w);
    const supplier = await newSupplier(w);
    const order = await ordered(app, w, supplier, [
      { itemCode: item, qty: 10, rate: 1000 },
    ]);
    const id = ok(
      await draft(w.admin, w, [{ itemId: item, qty: 4 }], order),
      201,
    );
    oneOnly(
      await together(
        app,
        entry(RECEIPT, id),
        submit(w, RECEIPT, id),
        submit(w, RECEIPT, id),
      ),
      ['INVALID_STEP', 'CONFLICT'],
    );
    const invoices = await invoicesOf(app, 'purchase_invoices', { supplier });
    expect(invoices.map((row) => row.id)).toEqual([
      (await slipRow(app, id)).hidden_id,
    ]);
    expect(
      await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
    ).toMatchObject({ stock: 4, received: 4, payable: 4400 });
  });
});

test('nhập và hủy hai phiếu khác nhau của một đơn cùng lúc: số cuối khớp các phiếu còn hiệu lực', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('nhập và hủy', async (swapped) => {
    const item = await newItem(w);
    const supplier = await newSupplier(w);
    const order = await ordered(app, w, supplier, [
      { itemCode: item, qty: 10, rate: 1005 },
    ]);
    const old = await received(w, [{ itemId: item, qty: 3 }], order);
    const fresh = ok(
      await draft(w.admin, w, [{ itemId: item, qty: 7 }], order),
      201,
    );
    const [made, gone] = await inOrder(
      swapped,
      [submit(w, RECEIPT, fresh), cancel(w, RECEIPT, old)],
      (a, b) => together(app, entry('purchaseOrder', order.id), a, b),
    );
    ok(made, 200);
    ok(gone, 200);
    const figures = await figuresOf(app, w, {
      item,
      supplier,
      purchaseOrder: order.id,
    });
    expect(figures).toMatchObject({ stock: 7, received: 7, incoming: 3 });
    // 7 of the 10 ordered with their VAT are 7738.5. Taken while the slip of 3 (3316.5, written 3317) stands, the slip of 7
    // is the last of the order and owes what is left of 11055; taken after it is gone, it is rounded by itself.
    const [last, alone] = [7738, 7739];
    expect(
      // SQLite does not say which of the two went first.
      onPostgres ? [swapped ? alone : last] : [last, alone],
    ).toContain(figures.payable);
  });
});

test('hủy phiếu trong lúc người khác hủy thẳng hóa đơn ngầm: không còn phiếu đã duyệt nào mất chứng từ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('hủy phiếu và hủy thẳng', async (swapped) => {
    const item = await newItem(w);
    const supplier = await newSupplier(w);
    const id = await received(
      w,
      [{ itemId: item, qty: 4, rate: 1000 }],
      undefined,
      { supplierId: supplier },
    );
    const hidden = String((await slipRow(app, id)).hidden_id);
    const [slip, direct] = await inOrder(
      swapped,
      [
        cancel(w, RECEIPT, id),
        () => cancelBehind(app, 'purchaseInvoice', hidden),
      ],
      (a, b) => together(app, entry('purchaseInvoice', hidden), a, b),
    );
    ok(slip, 200);
    expect(direct.status).not.toBe(200);
    expect([
      'ACCOUNTING_DTV_HIDDEN_VOUCHER',
      'NOT_CANCELLABLE',
      'INVALID_STEP',
      'CONFLICT',
    ]).toContain(reasonOf(direct));
    expect((await slipRow(app, id)).status).toBe('cancelled');
    expect(
      (await invoicesOf(app, 'purchase_invoices', { id: hidden }))[0].status,
    ).toBe('cancelled');
    expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
      stock: 0,
      payable: 0,
    });
  });
});

test('sửa đơn bỏ dòng đúng lúc phiếu của dòng đó đang duyệt: một bên bị từ chối', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('sửa đơn và duyệt phiếu', async (swapped) => {
    const kept = await newItem(w);
    const dropped = await newItem(w);
    const supplier = await newSupplier(w);
    const order = await ordered(app, w, supplier, [
      { itemCode: kept, qty: 10, rate: 1000 },
      { itemCode: dropped, qty: 10, rate: 1000 },
    ]);
    const id = ok(
      await draft(w.admin, w, [{ itemId: dropped, qty: 10, from: 1 }], order),
      201,
    );
    const correct = () =>
      call(
        w.admin,
        `/purchasing/orders/${order.id}/updateItems`,
        send({ lines: [{ id: order.lines[0] }] }),
      );
    const replies = await inOrder(
      swapped,
      [submit(w, RECEIPT, id), correct],
      (a, b) => together(app, entry('purchaseOrder', order.id), a, b),
    );
    oneOnly(replies, ['PURCHASING_PO_LINE_IN_USE', 'LINE_NOT_ALLOWED']);
    // What came in is owed for, and a line that came in is still on the order.
    const came = replies[0].status === 200;
    expect(await figuresOf(app, w, { item: dropped, supplier })).toMatchObject({
      stock: came ? 10 : 0,
      payable: came ? 11_000 : 0,
    });
    const knex = await connectionOf(app).client<Knex>();
    expect(
      await knex('purchase_order_items').where({ id: order.lines[1] }),
    ).toHaveLength(came ? 1 : 0);
  });
});

test('hai phiếu cuối của một đơn duyệt cùng lúc: bù làm tròn một lần, nợ bằng đúng tổng đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('hai phiếu cuối', async (swapped) => {
    const item = await newItem(w);
    const supplier = await newSupplier(w);
    // The VAT of three slips is 300 where the order has 302.
    const order = await ordered(app, w, supplier, [
      { itemCode: item, qty: 3, rate: 1005 },
    ]);
    const rows = [{ itemId: item, qty: 1 }];
    await received(w, rows, order);
    const slips = [
      ok(await draft(w.admin, w, rows, order), 201),
      ok(await draft(w.admin, w, rows, order), 201),
    ] as const;
    const replies = await inOrder(swapped, slips, (a, b) =>
      together(
        app,
        entry('purchaseOrder', order.id),
        submit(w, RECEIPT, a),
        submit(w, RECEIPT, b),
      ),
    );
    for (const reply of replies) ok(reply, 200);
    expect(
      await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
    ).toMatchObject({ stock: 3, payable: 3317, orderStatus: 'completed' });
    const knex = await connectionOf(app).client<Knex>();
    const evened = (await knex('purchase_invoice_taxes as t')
      .join('purchase_invoices as i', 'i.id', 't.document_id')
      .where({ 'i.supplier': supplier, 't.charge_type': 'actual' })
      .select('t.tax_amount')) as Row[];
    expect(evened.map((row) => Number(row.tax_amount))).toEqual([2]);
  });
});

test('hai phiếu của hai đơn cùng khách, một khoản tiền tự do: tiền chỉ trừ một lần', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await rounds('một khoản tiền tự do', async (swapped) => {
    const item = await newItem(w);
    await received(w, [{ itemId: item, qty: 2, rate: 1000 }]);
    const customer = await newCustomer(w);
    const payment = ok(
      await call(
        w.admin,
        '/sales/collect',
        send({
          customer,
          source: 'cash',
          date: TODAY,
          amount: 1500,
          allocations: [],
        }),
      ),
      200,
    );
    const slip = async () => {
      const order = await sold(app, w, customer, [
        { itemCode: item, qty: 1, rate: 1000 },
      ]);
      return ok(
        await issueDraft(w.admin, w, [{ itemId: item, qty: 1 }], order),
        201,
      );
    };
    const slips = [await slip(), await slip()] as const;
    const replies = await inOrder(swapped, slips, (a, b) =>
      together(
        app,
        entry('paymentEntry', payment),
        submit(w, ISSUE, a),
        submit(w, ISSUE, b),
      ),
    );
    for (const reply of replies) ok(reply, 200);
    expect(await figuresOf(app, w, { item, customer })).toMatchObject({
      stock: 0,
      receivable: 500,
      prepaid: 0,
    });
  });
});
