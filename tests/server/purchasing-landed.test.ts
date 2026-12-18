// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { describe, expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Reply,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  entries,
  makeOrder,
  newItem,
  orderLines,
  periodic,
  stockRows,
  stockValue,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';
import { personWith } from './purchasing-quotes-cases.js';
import {
  invoice,
  issue,
  owed,
  reason,
  returnOf,
  supplierOf,
} from './purchasing-returns-cases.js';

/** docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 2 and 8: buying costs shared into the goods. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

type Row = Record<string, unknown>;
type TestApp = Parameters<typeof buildWorld>[1];

let built: Promise<World> | undefined;
/** A supplier of its own for each test, on one chart. */
const world = async (app: Application, testApp: TestApp) =>
  supplierOf(await (built ??= buildWorld(app, testApp, 'vn_tt99_2025')));

const knexOf = (app: Application) => connectionOf(app).client<Knex>();

/** Goods received without an order. */
async function goods(
  w: World,
  lines: readonly { item?: string; qty: number; rate: number }[],
  values: Row = {},
  extra: Row = {},
) {
  const items = [];
  for (const line of lines) items.push(line.item ?? (await newItem(w)));
  const made = await call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: { supplier: w.supplier, postingDate: today, ...values },
      lines: {
        items: lines.map((line, at) => ({
          values: {
            itemCode: items[at],
            qty: line.qty,
            rate: line.rate,
            warehouse: w.warehouse,
          },
        })),
        ...extra,
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return { id: made.body.data!.id, items };
}

async function received(
  w: World,
  lines: Parameters<typeof goods>[1],
  values: Row = {},
  extra: Row = {},
) {
  const made = await goods(w, lines, values, extra);
  await approve(w, 'purchaseReceipt', made.id);
  return made;
}

const charges = (rows: readonly Row[]) =>
  rows.map((values) => ({
    values: { chargeType: 'transport', sourceKind: 'manual', ...values },
  }));

const send_ = (
  w: World,
  receipts: readonly string[],
  rows: readonly Row[],
  values: Row = {},
  session = w.admin,
) =>
  call(
    session,
    '/documents/landedCostVoucher/records',
    send({
      values: { postingDate: today, ...values },
      lines: {
        receipts: receipts.map((receiptId) => ({
          values: { receiptType: 'purchaseReceipt', receiptId },
        })),
        charges: charges(rows),
      },
    }),
  );

async function draft(
  w: World,
  receipts: readonly string[],
  rows: readonly Row[],
  values: Row = {},
): Promise<string> {
  const made = await send_(w, receipts, rows, values);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return made.body.data!.id;
}

const submit = (w: World, id: string) =>
  step(w.admin, 'landedCostVoucher', id, 'submit');
const cancel = (w: World, id: string) =>
  step(w.admin, 'landedCostVoucher', id, 'cancel');

async function ok(reply: Promise<Reply>) {
  const done = await reply;
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
}

async function itemsOf(app: Application, id: string): Promise<Row[]> {
  const knex = await knexOf(app);
  return (await knex('landed_cost_items')
    .where({ document_id: id })
    .orderBy('sort')) as Row[];
}

const figures = async (app: Application, id: string, names: string[]) =>
  (await itemsOf(app, id)).map((row) => names.map((name) => Number(row[name])));

async function accountOf(app: Application, id: unknown): Promise<string> {
  const knex = await knexOf(app);
  const row = await knex('accounts')
    .where({ id: String(id) })
    .first('account_number');
  return String(row.account_number);
}

/** A cost line on a confirmed invoice: a service, no goods. */
async function freight(app: Application, w: World, amount: number) {
  const service = await create(w.admin, 'item', {
    name: `Cước ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const id = await invoice(app, w, [
    { itemCode: service, qty: 1, rate: amount },
  ]);
  const knex = await knexOf(app);
  const line = await knex('purchase_invoice_items')
    .where({ document_id: id })
    .first('id', 'expense_account');
  return {
    id,
    line: String(line.id),
    account: await accountOf(app, line.expense_account),
  };
}

describe('sharing a buying cost', () => {
  test('example A: an invoiced freight and cash handling over two items', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const bill = await freight(app, w, 1_600_000);
    const receipt = await received(w, [
      { qty: 95, rate: 295_000 },
      { qty: 200, rate: 112_000 },
    ]);
    const before = await stockValue(app);
    const id = await draft(
      w,
      [receipt.id],
      [
        {
          sourceKind: 'invoice',
          purchaseInvoiceItem: bill.line,
          amount: 1_600_000,
        },
        {
          chargeType: 'handling',
          amount: 417_000,
          paymentSource: 'cash',
          payeeName: 'Đội bốc xếp',
        },
      ],
    );

    // The preview says the same as the confirmation, and writes nothing.
    const preview = await call(
      w.admin,
      '/purchasing/landedCosts/preview',
      send({
        id,
        postingDate: today,
        receipts: [{ receiptType: 'purchaseReceipt', receiptId: receipt.id }],
        charges: [
          {
            sourceKind: 'invoice',
            purchaseInvoiceItem: bill.line,
            amount: 1_600_000,
          },
          { sourceKind: 'manual', paymentSource: 'cash', amount: 417_000 },
        ],
      }),
    );
    expect(preview.body.error).toBeUndefined();
    expect(preview.body.data).toMatchObject({
      canConfirm: true,
      totalCharges: 2_017_000,
      items: [
        { total: 1_121_000, toStock: 1_121_000, rateAfter: 306_800 },
        { total: 896_000, toStock: 896_000, rateAfter: 116_480 },
      ],
      totals: { toStock: 2_017_000, toIssued: 0 },
    });
    expect(await stockValue(app)).toBe(before);

    await ok(submit(w, id));
    expect(await stockValue(app)).toBe(before + 2_017_000);
    expect(
      await figures(app, id, ['total', 'to_stock', 'to_issued', 'rate_after']),
    ).toEqual([
      [1_121_000, 1_121_000, 0, 306_800],
      [896_000, 896_000, 0, 116_480],
    ]);
    const posted = await entries(app, id);
    expect(posted).toContain('156 D 2017000');
    expect(posted).toContain(`${bill.account} C 1600000`);
    expect(posted.find((one) => one.startsWith('111'))).toMatch(/C 417000$/u);
    expect(await stockRows(app, id)).toEqual(['0 x 0', '0 x 0']);

    // The handling was paid at once: a payment slip number, which the cash book records.
    const knex = await knexOf(app);
    const paid = await knex('landed_cost_charges')
      .where({ document_id: id, payment_source: 'cash' })
      .first('id', 'payment_number');
    expect(String(paid.payment_number)).toMatch(/^PC-/u);
    const books_ = (await knex('gl_entries')
      .where({ voucher_no: id, voucher_detail_no: paid.id })
      .first('voucher_number')) as Row;
    expect(books_.voucher_number).toBe(paid.payment_number);
    const checks = await call(w.admin, `/purchasing/landedCosts/${id}/checks`);
    expect(checks.body.data).toMatchObject({
      slips: [{ number: paid.payment_number }],
      buttons: { cancel: { shown: true, enabled: true } },
    });

    // The invoice whose line was shared stays; so does the receipt.
    expect(
      reason(await step(w.admin, 'purchaseInvoice', bill.id, 'cancel')),
    ).toContain('PURCHASING_PI_COST_ALLOCATED');
    expect(
      reason(await step(w.admin, 'purchaseReceipt', receipt.id, 'cancel')),
    ).toContain('PURCHASING_PR_HAS_LANDED_COST');

    await ok(cancel(w, id));
    expect(await stockValue(app)).toBe(before);
    expect(await entries(app, id)).toEqual([]);
    await ok(step(w.admin, 'purchaseInvoice', bill.id, 'cancel'));
    await ok(step(w.admin, 'purchaseReceipt', receipt.id, 'cancel'));
  });

  test('example B and D: part of the goods issued, then a return', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const bill = await freight(app, w, 1_200_000);
    const receipt = await received(w, [
      { qty: 600, rate: 80_000 },
      { qty: 50, rate: 420_000 },
      { qty: 10_000, rate: 1250 },
    ]);
    const [cement, sand, brick] = receipt.items;
    await issue(w, cement, 470);
    await issue(w, sand, 32);
    await issue(w, brick, 6800);
    const before = await stockValue(app);
    const id = await draft(
      w,
      [receipt.id],
      [
        {
          sourceKind: 'invoice',
          purchaseInvoiceItem: bill.line,
          amount: 1_200_000,
        },
        { chargeType: 'handling', amount: 430_000, paymentSource: 'cash' },
      ],
    );
    await ok(submit(w, id));
    expect(await figures(app, id, ['total', 'to_stock', 'to_issued'])).toEqual([
      [960_000, 208_000, 752_000],
      [420_000, 151_200, 268_800],
      [250_000, 80_000, 170_000],
    ]);
    expect(await stockValue(app)).toBe(before + 439_200);
    const posted = await entries(app, id);
    expect(posted).toContain('156 D 439200');
    expect(posted).toContain('632 D 1190800');
    expect(posted).toContain(`${bill.account} C 1200000`);

    // 40 bags go back at 80.000 plus the 1.600 of cost in each: the difference to 632.
    const back = await returnOf(app, w, receipt.id, cement, 40);
    expect(await entries(app, back)).toEqual(
      ['156 C 3264000', '331 D 3200000', '632 D 64000'].sort(),
    );
    const refused = await cancel(w, id);
    expect(reason(refused)).toContain('PURCHASING_LC_HAS_RETURN');
    const checks = await call(w.admin, `/purchasing/landedCosts/${id}/checks`);
    expect(checks.body.data).toMatchObject({
      buttons: {
        cancel: { enabled: false, reason: 'PURCHASING_LC_HAS_RETURN' },
      },
    });

    await ok(step(w.admin, 'purchaseReceipt', back, 'cancel'));
    await ok(cancel(w, id));
    expect(await stockValue(app)).toBe(before);
  });

  test('returned first, the cost goes to what is left', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const receipt = await received(w, [{ qty: 10, rate: 1000 }]);
    await returnOf(app, w, receipt.id, receipt.items[0], 4);
    const id = await draft(
      w,
      [receipt.id],
      [{ amount: 600, supplier: w.supplier }],
    );
    await ok(submit(w, id));
    expect(
      await figures(app, id, ['received_qty', 'total', 'to_stock']),
    ).toEqual([[6, 600, 600]]);
    // Owed to whoever carried: a debt of its own.
    expect(await owed(app, id)).toBe(600);
    await ok(cancel(w, id));

    await returnOf(app, w, receipt.id, receipt.items[0], 6);
    const late = await draft(
      w,
      [receipt.id],
      [{ amount: 600, supplier: w.supplier }],
    );
    expect(reason(await submit(w, late))).toContain(
      'PURCHASING_LC_ALL_RETURNED',
    );
  });

  test('example C: customs and freight by value; rounding to the dong; twice on one receipt', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const import_ = await received(w, [
      { qty: 40, rate: 3_945_000 },
      { qty: 200, rate: 526_000 },
    ]);
    const first = await draft(
      w,
      [import_.id],
      [
        { chargeType: 'customs', amount: 1_660_000, supplier: w.supplier },
        { amount: 3_600_000, supplier: w.supplier },
      ],
    );
    await ok(submit(w, first));
    expect(await figures(app, first, ['total'])).toEqual([
      [3_156_000],
      [2_104_000],
    ]);

    const three = await received(w, [
      { qty: 1, rate: 100 },
      { qty: 1, rate: 100 },
      { qty: 1, rate: 100 },
    ]);
    const second = await draft(
      w,
      [three.id],
      [{ amount: 1000, supplier: w.supplier }],
    );
    await ok(submit(w, second));
    expect(await figures(app, second, ['total'])).toEqual([
      [334],
      [333],
      [333],
    ]);
    const third = await draft(
      w,
      [three.id],
      [{ amount: 100, supplier: w.supplier }],
    );
    await ok(submit(w, third));
    expect(await figures(app, third, ['rate_before', 'rate_after'])).toEqual([
      [434, 468],
      [433, 466],
      [433, 466],
    ]);
  });

  test('each refusal', async ({ app, testApp }) => {
    const w = await world(app, testApp);
    const receipt = await received(w, [{ qty: 10, rate: 1000 }]);
    const owedCharge = { amount: 500, supplier: w.supplier };
    const refusedAtConfirm = async (
      receipts: string[],
      rows: Row[],
      code: string,
      values: Row = {},
    ) => {
      const id = await draft(w, receipts, rows, values);
      expect(reason(await submit(w, id))).toContain(code);
    };
    await refusedAtConfirm([], [owedCharge], 'PURCHASING_LC_NO_RECEIPT');
    const unconfirmed = await goods(w, [{ qty: 1, rate: 1 }]);
    await refusedAtConfirm(
      [unconfirmed.id],
      [owedCharge],
      'PURCHASING_LC_RECEIPT_STATE',
    );
    await refusedAtConfirm([receipt.id], [], 'PURCHASING_LC_NO_CHARGE');
    // A confirmed receipt always has a price, so the value is taken off the stored line.
    const free = await received(w, [{ qty: 3, rate: 10 }]);
    const knex = await knexOf(app);
    await knex('purchase_receipt_items')
      .where({ document_id: free.id })
      .update({ base_net_amount: 0 });
    await refusedAtConfirm([free.id], [owedCharge], 'PURCHASING_LC_BASIS_ZERO');
    await refusedAtConfirm(
      [receipt.id],
      [owedCharge],
      'PURCHASING_LC_MANUAL_TOTAL',
      { distributeBy: 'manual' },
    );
    await refusedAtConfirm([receipt.id], [owedCharge], 'PURCHASING_LC_DATE', {
      postingDate: `${today.slice(0, 4)}-01-02`,
    });
    // Saving refuses an owed charge with nobody to owe.
    const nobody = await send_(w, [receipt.id], [{ amount: 500 }]);
    expect(reason(nobody)).toContain('PURCHASING_LC_PAYEE');
    // Units that do not add up.
    const tonne = await create(w.admin, 'uom', {
      name: `Tấn ${randomUUID().slice(0, 6)}`,
    });
    const weighed = await create(w.admin, 'item', {
      name: `Sắt ${randomUUID().slice(0, 8)}`,
      uom: tonne,
      itemGroup: w.itemGroup,
    });
    const mixed = await received(w, [
      { qty: 1, rate: 100 },
      { item: weighed, qty: 2, rate: 100 },
    ]);
    await refusedAtConfirm([mixed.id], [owedCharge], 'PURCHASING_LC_UNITS', {
      distributeBy: 'qty',
    });

    // Two vouchers take no more of an invoice line than it has.
    const bill = await freight(app, w, 1000);
    const take = {
      sourceKind: 'invoice',
      purchaseInvoiceItem: bill.line,
      amount: 700,
    };
    const one = await draft(w, [receipt.id], [take]);
    const two = await draft(w, [receipt.id], [take]);
    await ok(submit(w, one));
    const over = await submit(w, two);
    expect(reason(over)).toContain('PURCHASING_LC_CLAIMED');
    const choices = await call(w.admin, '/purchasing/landedCosts/invoiceLines');
    expect(
      (choices.body.data!.rows as Row[]).find(
        (row) => row.invoiceItemId === bill.line,
      ),
    ).toMatchObject({ cost: 1000, available: 300 });
  });

  test('typed by hand, and in a closed period', async ({ app, testApp }) => {
    const w = await world(app, testApp);
    const receipt = await received(w, [
      { qty: 10, rate: 1000 },
      { qty: 10, rate: 1000 },
    ]);
    const id = await draft(
      w,
      [receipt.id],
      [{ amount: 500, supplier: w.supplier }],
      { distributeBy: 'manual' },
    );
    const rows = await itemsOf(app, id);
    await ok(
      call(
        w.admin,
        `/documents/landedCostVoucher/records/${id}`,
        send(
          {
            lines: {
              items: rows.map((row, at) => ({
                values: {
                  receiptItemId: String(row.receipt_item_id),
                  manualAmount: at ? 100 : 400,
                },
              })),
            },
          },
          'PATCH',
        ),
      ),
    );
    await ok(submit(w, id));
    expect(await figures(app, id, ['total'])).toEqual([[400], [100]]);

    const freeze = async (date: string | null) =>
      ok(
        call(
          w.admin,
          '/accounting/company',
          send({ accountsFrozenTillDate: date }, 'PUT'),
        ),
      );
    await freeze(today);
    try {
      const late = await draft(
        w,
        [receipt.id],
        [{ amount: 100, supplier: w.supplier }],
      );
      const refused = await submit(w, late);
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(refused.status).toBeLessThan(500);
      expect(await entries(app, late)).toEqual([]);
      expect(await stockRows(app, late)).toEqual([]);
    } finally {
      await freeze(null);
    }
  });

  test('a later month', async ({ app, testApp }) => {
    const w = await world(app, testApp);
    const month = Number(today.slice(5, 7));
    if (month === 1) return;
    const earlier = `${today.slice(0, 4)}-${String(month - 1).padStart(2, '0')}-10`;
    const receipt = await received(w, [{ qty: 10, rate: 1000 }], {
      postingDate: earlier,
      setPostingTime: true,
      postingTime: '10:00:00',
    });
    await issue(w, receipt.items[0], 4);
    const id = await draft(
      w,
      [receipt.id],
      [{ amount: 500, supplier: w.supplier }],
    );
    await ok(submit(w, id));
    expect(await figures(app, id, ['to_stock', 'to_issued'])).toEqual([
      [300, 200],
    ]);
  });

  test('without the books, and counted at the period end', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const receipt = await received(w, [{ qty: 10, rate: 1000 }]);
    await issue(w, receipt.items[0], 4);
    await books(app, true, w.admin);
    try {
      const id = await draft(
        w,
        [receipt.id],
        [{ amount: 500, supplier: w.supplier }],
      );
      const preview = await call(
        w.admin,
        '/purchasing/landedCosts/preview',
        send({
          id,
          receipts: [{ receiptType: 'purchaseReceipt', receiptId: receipt.id }],
          charges: [
            { sourceKind: 'manual', supplier: w.supplier, amount: 500 },
          ],
        }),
      );
      expect(preview.body.data).toMatchObject({
        journal: null,
        canConfirm: true,
      });
      await ok(submit(w, id));
      expect(await figures(app, id, ['to_stock', 'to_issued'])).toEqual([
        [300, 200],
      ]);
      await ok(cancel(w, id));
    } finally {
      await books(app, false, w.admin);
    }

    await periodic(app, true);
    try {
      const bought = await received(w, [{ qty: 10, rate: 1000 }]);
      const id = await draft(
        w,
        [bought.id],
        [{ amount: 500, supplier: w.supplier }],
      );
      await ok(submit(w, id));
      // Circular 99 counting at the period end: all of it into the stock account.
      expect(await entries(app, id)).toEqual(['156 D 500', '331 C 500'].sort());
      await ok(cancel(w, id));
    } finally {
      await periodic(app, false);
    }
  });
});

describe('charges typed on a receipt', () => {
  test('into the value of the goods; a person without prices types them and sees no price', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const before = await stockValue(app);
    const receipt = await received(
      w,
      [
        { qty: 95, rate: 295_000 },
        { qty: 200, rate: 112_000 },
      ],
      {},
      {
        charges: [
          {
            values: {
              chargeType: 'transport',
              amount: 1_600_000,
              supplier: w.supplier,
            },
          },
          {
            values: {
              chargeType: 'handling',
              amount: 417_000,
              paymentSource: 'cash',
              payeeName: 'Đội bốc xếp',
            },
          },
        ],
      },
    );
    expect(await stockValue(app)).toBe(before + 50_425_000 + 2_017_000);
    const posted = await entries(app, receipt.id);
    expect(posted).toContain('156 D 52442000');
    expect(posted).toContain('331 C 52025000');
    expect(posted.find((one) => one.startsWith('111'))).toMatch(/C 417000$/u);
    const knex = await knexOf(app);
    // The goods' debt is provisional; the carrier's is not.
    const debts = (await knex('payment_ledger_entries')
      .where({ voucher_no: receipt.id })
      .select('against_voucher_type', 'is_provisional')
      .sum({ total: 'amount' })
      .groupBy('against_voucher_type', 'is_provisional')) as Row[];
    expect(
      debts
        .map((row) => [
          row.against_voucher_type,
          Math.abs(Number(row.total)),
          Boolean(row.is_provisional),
        ])
        .sort(),
    ).toEqual([
      ['buyingCharge', 1_600_000, false],
      ['purchaseReceipt', 50_425_000, true],
    ]);
    const paid = await knex('purchase_receipt_charges')
      .where({ document_id: receipt.id, payment_source: 'cash' })
      .first('payment_number');
    expect(String(paid.payment_number)).toMatch(/^PC-/u);

    // A repost builds the same entries.
    await ok(step(w.admin, 'purchaseReceipt', receipt.id, 'cancel'));
    expect(await stockValue(app)).toBe(before);
    expect(await entries(app, receipt.id)).toEqual([]);

    const keeper = await personWith(app, testApp, w, {
      purchaseReceipt: ['view', 'create', 'submit'],
      purchaseOrder: ['view'],
      supplier: ['view'],
      item: ['view'],
      warehouse: ['view'],
      uom: ['view'],
    });
    const item = await newItem(w);
    // The price comes from the order: the keeper types none.
    const order = await makeOrder(w, [{ itemCode: item, qty: 100, rate: 100 }]);
    await approve(w, 'purchaseOrder', order);
    const [ordered] = await orderLines(app, order);
    const send2 = (row: Row) =>
      call(
        keeper,
        '/documents/purchaseReceipt/records',
        send({
          values: { supplier: w.supplier, postingDate: today },
          sources: [{ type: 'purchaseOrder', id: order }],
          lines: {
            items: [
              {
                values: { itemCode: item, qty: 10, warehouse: w.warehouse },
                source: {
                  type: 'purchaseOrder',
                  id: order,
                  lineId: String(ordered.id),
                },
              },
            ],
            charges: [{ values: { chargeType: 'transport', ...row } }],
          },
        }),
      );
    expect(
      reason(await send2({ amount: 100, paymentSource: 'cash' })),
    ).toContain('PURCHASING_LC_PAY_DENIED');
    const made = await send2({ amount: 100, supplier: w.supplier });
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    const read = await call(
      keeper,
      `/documents/purchaseReceipt/records/${made.body.data!.id}`,
    );
    const lines = read.body.data!.lines as Record<string, Row[]>;
    expect(lines.charges).toHaveLength(1);
    expect(Number(lines.charges[0].amount)).toBe(100);
    for (const name of [
      'rate',
      'valuationRate',
      'landedCharge',
      'chargeShares',
    ])
      expect(lines.items[0]).not.toHaveProperty(name);
    // The share was kept although they may not see it.
    const stored = await knex('purchase_receipt_items')
      .where({ document_id: made.body.data!.id })
      .first('landed_charge');
    expect(Number(stored.landed_charge)).toBe(100);
  });

  test('cash from five million to one seller in a day', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const receipt = await received(w, [{ qty: 10, rate: 1_000_000 }]);
    const cash = (amount: number, values: Row = {}) =>
      draft(
        w,
        [receipt.id],
        [{ amount, paymentSource: 'cash', supplier: w.supplier }],
        values,
      );
    await ok(submit(w, await cash(3_000_000)));
    const second = await cash(2_000_000);
    expect(reason(await submit(w, second))).toContain(
      'PURCHASING_PAY_CASH_CONFIRM',
    );
    await ok(submit(w, await cash(2_000_000, { cashConfirmed: true })));
  });
});

describe('who may', () => {
  test('not signed in, no permission, out of scope, switched off', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const receipt = await received(w, [{ qty: 10, rate: 1000 }]);
    const id = await draft(
      w,
      [receipt.id],
      [{ amount: 100, supplier: w.supplier }],
    );
    const url = `/purchasing/landedCosts/${id}/checks`;
    const anonymous = await testApp.fetch(
      new Request(`http://localhost${testApp.publicBasePath}/api${url}`),
    );
    expect(anonymous.status).toBe(401);
    const stranger = await strangerOf(testApp, w);
    expect([403, 404]).toContain((await call(stranger, url)).status);
    expect([403, 404]).toContain(
      (await call(stranger, '/purchasing/landedCosts/sources')).status,
    );
    expect([403, 404]).toContain(
      (await send_(w, [receipt.id], [], {}, stranger)).status,
    );

    const viewer = await personWith(app, testApp, w, {
      purchaseReceipt: ['view'],
    });
    expect((await call(viewer, url)).status).toBeGreaterThanOrEqual(403);

    const set = async (disabled: string[]) => {
      const state = (await call(w.admin, '/features/settings')).body
        .data as unknown as { version: number };
      const saved = await call(
        w.admin,
        '/features/settings',
        send({ version: state.version, disabled }, 'PUT'),
      );
      expect(saved.body.error).toBeUndefined();
    };
    await set(['landedCosts']);
    expect((await call(w.admin, url)).status).toBe(404);
    // Receiving goods works as before.
    await received(w, [{ qty: 1, rate: 1000 }]);
    await set([]);
  });
});
