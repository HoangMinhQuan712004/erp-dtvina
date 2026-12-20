// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { describe, expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  enableLegacyMethods,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  buildWorld,
  entries,
  newItem,
  today,
  usdSupplier,
  type World,
} from './purchasing-cases.js';
import {
  invoice,
  invoiceReturn,
  owed,
  stocked,
  supplierOf,
} from './purchasing-returns-cases.js';

/** The examples of mục 1.8, every valuation method (mục 1.3) and a supplier in dollars (mục 1.5). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

let built: Promise<World> | undefined;
const world = async (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => supplierOf(await (built ??= buildWorld(app, testApp, 'vn_tt99_2025')));

describe('the examples of mục 1.8', () => {
  test('B: an invoice still owed, goods first and tax with the adjustment', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const stone = await newItem(w);
    const brick = await newItem(w);
    const id = await invoice(
      app,
      w,
      [
        { itemCode: stone, qty: 100, rate: 380_000, warehouse: w.warehouse },
        { itemCode: brick, qty: 20_000, rate: 1250, warehouse: w.warehouse },
      ],
      { updateStock: true },
      8,
    );
    const debt = await owed(app, id);
    const rows = await (
      await connectionOf(app).client<Knex>()
    )('purchase_invoice_items')
      .where({ document_id: id })
      .orderBy('sort');
    const made = await call(
      w.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: {
          supplier: w.supplier,
          isReturn: true,
          returnAgainst: id,
          postingDate: today,
        },
        lines: {
          items: [5, 800].map((qty, at) => ({
            values: {
              itemCode: String(rows[at].item_code),
              purchaseInvoiceItem: String(rows[at].id),
              qty,
              returnReason: 'Vỡ',
            },
          })),
        },
      }),
    );
    expect(made.body.error).toBeUndefined();
    const back = made.body.data!.id;
    await approve(w, 'purchaseInvoice', back);
    expect(await entries(app, back)).toEqual([
      '156 C 2900000',
      '331 D 2900000',
    ]);
    expect(await owed(app, id)).toBe(debt - 2_900_000);
    const entered = await call(
      w.admin,
      `/purchasing/returns/${back}/adjustment`,
      send({ billNo: 'B-1', billDate: today, receivedDate: today }),
    );
    expect(entered.body.error).toBeUndefined();
    expect(await entries(app, back)).toEqual([
      '1331 C 232000',
      '156 C 2900000',
      '331 D 3132000',
    ]);
    expect(await owed(app, id)).toBe(debt - 3_132_000);
  });

  test('C: a paid invoice with its adjustment already here', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const item = await newItem(w);
    const id = await invoice(
      app,
      w,
      [{ itemCode: item, qty: 3, rate: 1_580_000, warehouse: w.warehouse }],
      { updateStock: true },
      8,
    );
    // By bank would be the same; under 5,000,000 cash loses no tax.
    const paid = await call(
      w.admin,
      '/purchasing/pay',
      send({
        supplier: w.supplier,
        source: 'cash',
        date: today,
        amount: 5_119_200,
        allocations: [{ type: 'purchaseInvoice', id, amount: 5_119_200 }],
        confirmCash: true,
      }),
    );
    expect(paid.body.error).toBeUndefined();
    const back = await invoiceReturn(app, w, id, 2, { billNo: 'C-1' });
    const sums = await entries(app, back);
    expect(sums).toContain('156 C 3412800');
    expect(sums).toContain('331 D 3412800');
    expect(await owed(app, back)).toBe(-3_412_800);
  });
});

const METHODS = [
  'FIFO',
  'Moving Average',
  'Weighted Average (Period)',
  'Specific Identification',
];

describe('every valuation method', () => {
  for (const method of METHODS)
    test(`${method}: the goods leave, the supplier owes their price`, async ({
      app,
      testApp,
    }) => {
      const w = await world(app, testApp);
      const batched = method === 'Specific Identification';
      const item = await create(w.admin, 'item', {
        name: `${method} ${randomUUID().slice(0, 8)}`,
        uom: w.uom,
        itemGroup: w.itemGroup,
        valuationMethod: method,
        ...(batched ? { hasBatchNo: true } : {}),
      });
      const buy = (rate: number, batch: string) =>
        stocked(
          app,
          w,
          10,
          rate,
          {},
          item,
          batched ? { batchNo: `${batch}-${item.slice(0, 8)}` } : {},
        );
      await buy(1000, 'A');
      const second = await buy(2000, 'B');
      const back = await invoiceReturn(app, w, second.id, 4, {
        billNo: `V-${second.id}`,
      });
      const sums = await entries(app, back);
      expect(sums).toContain('331 D 8800');
      expect(sums).toContain('1331 C 800');
      const knex = await connectionOf(app).client<Knex>();
      const rows = await knex('stock_ledger_entries').where({
        voucher_no: back,
        is_cancelled: false,
      });
      expect(rows.map((row) => Number(row.actual_qty))).toEqual([-4]);
      // Every method but Moving Average takes these out at what they came in for; the average keeps the rest right.
      const left = await knex('stock_ledger_entries')
        .where({ item_code: item, is_cancelled: false })
        .sum({ qty: 'actual_qty', value: 'stock_value_difference' })
        .first();
      expect([Number(left?.qty), Number(left?.value)]).toEqual([16, 22_000]);
      const cancelled = await step(w.admin, 'purchaseInvoice', back, 'cancel');
      expect(cancelled.body.error).toBeUndefined();
    });
});

describe('a supplier in dollars', () => {
  test('the return comes off at the rate of the invoice', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const usd = await usdSupplier(app, w);
    const dollars = { ...w, supplier: usd.supplier };
    const item = await newItem(w);
    const id = await invoice(
      app,
      dollars,
      [{ itemCode: item, qty: 3, rate: 33.33, warehouse: w.warehouse }],
      { updateStock: true, currency: 'USD', conversionRate: 25_000 },
    );
    const before = await owed(app, id);
    const cost = await accountBalance(app, '635');
    const income = await accountBalance(app, '515');
    const backs: string[] = [];
    for (let at = 0; at < 3; at++)
      backs.push(
        await invoiceReturn(app, dollars, id, 1, { billNo: `U${at}-${id}` }),
      );
    // 3.33 dollars of tax are 83,250 đồng and 83,333 are taken off: the rounding of the dollars goes to 635, and the
    // last return gives it back.
    expect(await entries(app, backs[0])).toEqual([
      '1331 C 83333',
      '156 C 833250',
      '331 C 83',
      '331 D 916583',
      '635 D 83',
    ]);
    const net =
      (await accountBalance(app, '635')) -
      cost +
      ((await accountBalance(app, '515')) - income);
    expect(net).toBeCloseTo(0, 6);
    expect(before).toBeGreaterThan(0);
    expect(await owed(app, id)).toBe(0);
    for (const back of backs) expect(await owed(app, back)).toBe(0);
  });
});
