// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { describe, expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  enableLegacyMethods,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  entries,
  makeOrder,
  makeReceipt,
  newItem,
  orderLines,
  periodic,
  receiptLines,
  stockRows,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

/** docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 1: returning goods to the supplier. */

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
const world = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

import {
  declared,
  early,
  invoice,
  invoiceReturn,
  issue,
  listed,
  moved,
  owed,
  pay,
  reason,
  received,
  returnOf,
  sendInvoiceReturn,
  sendReturn,
  stocked,
  supplierOf,
} from './purchasing-returns-cases.js';

/** A supplier of its own, so the debts and the cash of one test do not reach into another. */
async function own(app: Application, testApp: Parameters<typeof world>[1]) {
  return supplierOf(await world(app, testApp));
}

describe('returns from an invoice', () => {
  test('goods first, tax when the adjustment invoice arrives', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const { id } = await stocked(app, w, 100, 10_000);
    expect(await owed(app, id)).toBe(1_100_000);

    const before = await declared(w);
    const back = await invoiceReturn(app, w, id, 30);
    // Not in the VAT return until the supplier's adjustment invoice is here.
    expect(await moved(w, before, ['23', '24', '25'])).toEqual([0, 0, 0]);
    expect(await listed(w, 'purchase', back)).toEqual([]);
    expect(await entries(app, back)).toEqual(['156 C 300000', '331 D 300000']);
    expect(await stockRows(app, back)).toEqual(['-30 x 0']);
    expect(await owed(app, id)).toBe(800_000);
    expect(await owed(app, back)).toBe(0);

    const entered = await call(
      w.admin,
      `/purchasing/returns/${back}/adjustment`,
      send({ billNo: '0000412', billDate: today, receivedDate: today }),
    );
    expect(entered.body.error).toBeUndefined();
    expect(await entries(app, back)).toEqual([
      '1331 C 30000',
      '156 C 300000',
      '331 D 330000',
    ]);
    expect(await owed(app, id)).toBe(770_000);
    expect(await moved(w, before, ['23', '24', '25'])).toEqual([
      -300_000, -30_000, -30_000,
    ]);
    expect(await listed(w, 'purchase', back)).toEqual([[-300_000, -30_000]]);

    const refused = await step(w.admin, 'purchaseInvoice', id, 'cancel');
    expect(reason(refused)).toContain('PURCHASING_PI_HAS_RETURN');
    const cancelled = await step(w.admin, 'purchaseInvoice', back, 'cancel');
    expect(cancelled.body.error).toBeUndefined();
    expect(await owed(app, id)).toBe(1_100_000);
  });

  test('three returns take the invoice to nothing, to the dong', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const { id } = await stocked(app, w, 3, 33_333.333);
    for (let at = 0; at < 3; at++)
      await invoiceReturn(app, w, id, 1, { billNo: `R${at}-${id}` });
    expect(await owed(app, id)).toBe(0);
    expect(reason(await sendInvoiceReturn(app, w, id, 1))).toContain(
      'PURCHASING_RETURN_OVER',
    );
  });

  test('a price changed by the invoice goes back out, the difference to 632', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const { item, receipt } = await received(app, w, 100, 10_000);
    const [line] = await receiptLines(app, receipt);
    const bill = await invoice(app, w, [
      {
        itemCode: item,
        qty: 100,
        rate: 11_000,
        purchaseReceiptItem: String(line.id),
      },
    ]);
    const back = await invoiceReturn(app, w, bill, 10, {
      billNo: `A-${bill}`,
    });
    expect(await entries(app, back)).toEqual([
      '1331 C 11000',
      '156 C 110000',
      '331 D 121000',
    ]);
  });

  test('the company issues the return invoice: output tax', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const { id } = await stocked(app, w, 10, 1000);
    const before = await declared(w);
    const back = await invoiceReturn(app, w, id, 4, { adjustmentBy: 'buyer' });
    // A sale of the company's: output tax, and the purchases stay as they were.
    expect(await moved(w, before, ['23', '25', '32', '33'])).toEqual([
      0, 0, 4000, 400,
    ]);
    expect(await listed(w, 'sales', back)).toEqual([[4000, 400]]);
    expect(await listed(w, 'purchase', back)).toEqual([]);
    expect(await entries(app, back)).toEqual([
      '156 C 4000',
      '331 D 4400',
      '33311 C 400',
    ]);
  });

  test('a paid invoice leaves the supplier owing', async ({ app, testApp }) => {
    const w = await world(app, testApp);
    const { id } = await stocked(app, w, 10, 1000);
    const paid = await call(
      w.admin,
      '/purchasing/pay',
      send({
        supplier: w.supplier,
        source: 'cash',
        date: today,
        amount: 11_000,
        allocations: [{ type: 'purchaseInvoice', id, amount: 11_000 }],
      }),
    );
    expect(paid.body.error).toBeUndefined();
    const back = await invoiceReturn(app, w, id, 5, { billNo: `P-${id}` });
    expect(await owed(app, id)).toBe(0);
    expect(await owed(app, back)).toBe(-5500);
    // The home of buying names it: one row with the money and the number of suppliers, opening the list on its tab.
    const home = await call(w.admin, '/purchasing/home');
    const row = (
      home.body.data as {
        attention: { key: string; count: number; amount: number }[];
      }
    ).attention.find((item) => item.key === 'supplierOwes');
    expect(row?.count).toBeGreaterThanOrEqual(1);
    expect(row?.amount).toBeGreaterThanOrEqual(5500);
  });
});

describe('returns of an invoice whose tax a cash payment lost', () => {
  test('the VAT return gets back exactly what both had counted', async ({
    app,
    testApp,
  }) => {
    const base = await world(app, testApp);
    // The cash rule adds up what one supplier was paid in a day: a supplier of its own.
    const w = {
      ...base,
      supplier: await create(base.admin, 'supplier', { name: 'NCC tiền mặt' }),
    };
    const before = await declared(w);
    const stock = await accountBalance(app, '156');
    const cost = await accountBalance(app, '632');
    const { id } = await stocked(app, w, 10, 1_000_000);
    const paid = await call(
      w.admin,
      '/purchasing/pay',
      send({
        supplier: w.supplier,
        source: 'cash',
        date: today,
        amount: 11_000_000,
        allocations: [{ type: 'purchaseInvoice', id, amount: 11_000_000 }],
        confirmCash: true,
      }),
    );
    expect(paid.body.error).toBeUndefined();
    expect(await moved(w, before, ['24', '25'])).toEqual([1_000_000, 0]);
    const backs: string[] = [];
    for (let at = 0; at < 2; at++)
      backs.push(
        await invoiceReturn(app, w, id, 5, { billNo: `C${at}-${id}` }),
      );
    // The lost tax stands in the value of the goods, so it goes out with them.
    expect(await entries(app, backs[0])).toEqual([
      '156 C 5500000',
      '331 D 5500000',
    ]);
    expect([
      (await accountBalance(app, '156')) - stock,
      (await accountBalance(app, '632')) - cost,
    ]).toEqual([0, 0]);
    expect(await moved(w, before, ['23', '24', '25'])).toEqual([0, 0, 0]);
  });
});

describe('the figures of a return while part of the tax was lost to cash', () => {
  test('match what saving books', async ({ app, testApp }) => {
    const base = await world(app, testApp);
    const w = {
      ...base,
      supplier: await create(base.admin, 'supplier', { name: 'NCC nửa mặt' }),
    };
    const { id } = await stocked(app, w, 10, 1_000_000);
    const paid = await call(
      w.admin,
      '/purchasing/pay',
      send({
        supplier: w.supplier,
        source: 'cash',
        date: today,
        amount: 5_500_000,
        allocations: [{ type: 'purchaseInvoice', id, amount: 5_500_000 }],
        confirmCash: true,
      }),
    );
    expect(paid.body.error).toBeUndefined();
    const source = await call(
      w.admin,
      `/purchasing/returns/source?type=purchaseInvoice&id=${id}`,
    );
    const [line] = (source.body.data as { lines: { sourceLineId: string }[] })
      .lines;
    const preview = await call(
      w.admin,
      '/purchasing/returns/preview',
      send({
        type: 'purchaseInvoice',
        id,
        lines: [{ sourceLineId: line.sourceLineId, qty: 5 }],
      }),
    );
    // Half the tax was made a cost: it comes off now with the goods, the other half with the adjustment invoice.
    expect(preview.body.data).toMatchObject({
      money: {
        goods: 5_000_000,
        tax: 500_000,
        taxLater: 250_000,
        takenOff: 5_250_000,
        left: 250_000,
        owedBack: 0,
      },
    });
    const back = await invoiceReturn(app, w, id, 5);
    expect(await owed(app, id)).toBe(250_000);
    const view = await call(
      w.admin,
      `/purchasing/returns/purchaseInvoice/${back}`,
    );
    expect(view.body.data).toMatchObject({
      money: { goods: 5_000_000, tax: 500_000, taxLater: 250_000 },
    });
  });
});

describe('returns from a receipt not billed yet', () => {
  test('takes the goods out and the debt down; cancel puts it back', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const { item, orderId, receipt } = await received(app, w, 50, 1_600_000);
    expect(await owed(app, receipt)).toBe(80_000_000);

    const back = await returnOf(app, w, receipt, item, 2);
    expect(await entries(app, back)).toEqual([
      '156 C 3200000',
      '331 D 3200000',
    ]);
    expect(await stockRows(app, back)).toEqual(['-2 x 0']);
    expect(await owed(app, receipt)).toBe(76_800_000);
    expect(Number((await orderLines(app, orderId))[0].received_qty)).toBe(48);
    expect(Number((await receiptLines(app, receipt))[0].returned_qty)).toBe(2);
    expect(
      String((await rowOf(app, 'purchaseOrders', orderId)).status),
    ).not.toBe('completed');

    const refused = await step(w.admin, 'purchaseReceipt', receipt, 'cancel');
    expect(reason(refused)).toContain('PURCHASING_PR_HAS_RETURN');

    const cancelled = await step(w.admin, 'purchaseReceipt', back, 'cancel');
    expect(cancelled.body.error).toBeUndefined();
    expect(await owed(app, receipt)).toBe(80_000_000);
    expect(Number((await orderLines(app, orderId))[0].received_qty)).toBe(50);
    expect(Number((await receiptLines(app, receipt))[0].returned_qty)).toBe(0);
  });

  test('the checks of mục 1.7', async ({ app, testApp }) => {
    const w = await world(app, testApp);
    const { item, receipt } = await received(app, w, 10, 1000);
    expect(reason(await sendReturn(app, w, receipt, item, 0))).toContain(
      'PURCHASING_RETURN_EMPTY',
    );
    expect(reason(await sendReturn(app, w, receipt, item, 11))).toContain(
      'PURCHASING_RETURN_OVER',
    );
    expect(
      reason(
        await sendReturn(app, w, receipt, item, 1, {
          postingDate: `${today.slice(0, 4)}-01-01`,
        }),
      ),
    ).toContain('PURCHASING_RETURN_DATE');
    const back = await returnOf(app, w, receipt, item, 4);
    expect(reason(await sendReturn(app, w, receipt, item, 7))).toContain(
      'PURCHASING_RETURN_OVER',
    );
    expect(reason(await sendReturn(app, w, back, item, 1))).toContain(
      'PURCHASING_RETURN_SOURCE',
    );
    // Two drafts for the same goods: the second to be approved is refused.
    const first = (await sendReturn(app, w, receipt, item, 5)).body.data!.id;
    const second = (await sendReturn(app, w, receipt, item, 5)).body.data!.id;
    await approve(w, 'purchaseReceipt', first);
    expect(
      reason(await step(w.admin, 'purchaseReceipt', second, 'submit')),
    ).toContain('PURCHASING_RETURN_OVER');
  });

  test('three returns of an odd amount add up to the dong', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const { item, receipt } = await received(app, w, 3, 33_333.333);
    const total = await owed(app, receipt);
    let taken = 0;
    for (let at = 0; at < 3; at++) {
      const id = await returnOf(app, w, receipt, item, 1);
      taken -= Number((await rowOf(app, 'purchaseReceipts', id)).netTotal);
    }
    expect(taken).toBe(total);
    expect(await owed(app, receipt)).toBe(0);
  });

  test('periodic count, and accounting switched off', async ({
    app,
    testApp,
  }) => {
    const w = await world(app, testApp);
    const first = await received(app, w, 10, 1000);
    await periodic(app, true);
    const back = await returnOf(app, w, first.receipt, first.item, 2);
    expect(await entries(app, back)).toEqual(['156 C 2000', '331 D 2000']);
    await periodic(app, false);
    const cost = await accountBalance(app, '632');
    await books(app, true, w.admin);
    const quiet = await returnOf(app, w, first.receipt, first.item, 3);
    expect(await entries(app, quiet)).toEqual(['156 C 3000', '331 D 3000']);
    await books(app, false, w.admin);
    expect(await accountBalance(app, '632')).toBe(cost);
  });
});

describe('what is typed matches what is saved', () => {
  test('goods of an unknown surplus go back at no price, in the preview too', async ({
    app,
    testApp,
  }) => {
    const w = await own(app, testApp);
    const item = await newItem(w);
    // The role that may take more into stock than the order.
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({ key: 'overReceiverR', grants: [] });
    await authz.permissionSets.assign({
      permissionSet: 'overReceiverR',
      subject: { type: 'user', id: w.admin.user.id },
    });
    const knex = await connectionOf(app).client<Knex>();
    await knex('buying_settings').update({
      over_receipt_role: 'overReceiverR',
    });
    const orderId = await makeOrder(w, [
      { itemCode: item, qty: 10, rate: 1000 },
    ]);
    await approve(w, 'purchaseOrder', orderId);
    // Eleven of ten, the one more of an unknown cause: ten are paid for.
    const receipt = await makeReceipt(app, w, orderId, [
      { qty: 11, surplusHandling: 'unknown' },
    ]);
    await approve(w, 'purchaseReceipt', receipt);
    const [line] = await receiptLines(app, receipt);
    const typed = async (qty: number) =>
      (
        await call(
          w.admin,
          '/purchasing/returns/preview',
          send({
            type: 'purchaseReceipt',
            id: receipt,
            lines: [{ sourceLineId: String(line.id), qty, returnReason: 'x' }],
          }),
        )
      ).body.data as { money: { goods: number } };
    expect((await typed(2)).money.goods).toBe(1000);
    const back = await returnOf(app, w, receipt, item, 2);
    // The debt comes down by what the preview said; the kilo of unknown cause leaves stock without a debt (3381).
    expect(await entries(app, back)).toContain('331 D 1000');
    await knex('buying_settings').update({ over_receipt_role: null });
  });
});

/** The text of a voucher printed to PDF on its default template. */
async function printed(
  w: Awaited<ReturnType<typeof world>>,
  type: string,
  id: string,
): Promise<string> {
  const response = await w.admin.fetch(`/print/documents/${type}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({ ids: [id], labels: {}, output: 'pdf' }),
  });
  expect(response.status).toBe(200);
  const dir = mkdtempSync(path.join(tmpdir(), 'return-print-'));
  try {
    const file = path.join(dir, 'voucher.pdf');
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    return execFileSync('pdftotext', ['-layout', file, '-'], {
      encoding: 'utf8',
    }).replace(/[ \t]+/gu, ' ');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('printing a return', () => {
  test(
    'both kinds print on 02 - VT; no accounts while accounting is off',
    { timeout: 300_000 },
    async ({ app, testApp }) => {
      const w = await own(app, testApp);
      const first = await received(app, w, 10, 1000);
      const fromReceipt = await returnOf(app, w, first.receipt, first.item, 2);
      const { id } = await stocked(app, w, 100, 10_000);
      const fromInvoice = await invoiceReturn(app, w, id, 30);
      for (const [type, back, figure] of [
        ['purchaseReceipt', fromReceipt, '2.000'],
        ['purchaseInvoice', fromInvoice, '300.000'],
      ] as const) {
        const text = await printed(w, type, back);
        expect(text).toContain('Mẫu số 02 - VT');
        expect(text).toContain('PHIẾU XUẤT KHO');
        expect(text).toContain('Trả lại hàng cho người bán');
        expect(text).toContain(figure);
        expect(text).toMatch(/Nợ ?156|Nợ ?331/u);
      }
      await books(app, true, w.admin);
      for (const [type, back] of [
        ['purchaseReceipt', fromReceipt],
        ['purchaseInvoice', fromInvoice],
      ] as const)
        expect(await printed(w, type, back)).not.toMatch(
          /(Nợ|Có)[ .]*(156|331)/u,
        );
      await books(app, false, w.admin);
    },
  );
});

describe('goods already gone', () => {
  test('sold out, nothing to return', async ({ app, testApp }) => {
    const w = await own(app, testApp);
    const { item, id } = await stocked(app, w, 5, 1000, early);
    await issue(w, item, 5);
    expect(reason(await sendInvoiceReturn(app, w, id, 1))).toContain(
      'PURCHASING_RETURN_OVER',
    );
  });

  test('a dearer return takes no more than the stock is worth, the rest to 632', async ({
    app,
    testApp,
  }) => {
    const w = await own(app, testApp);
    const average = await create(w.admin, 'item', {
      name: `Bình quân ${randomUUID().slice(0, 8)}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      valuationMethod: 'Moving Average',
    });
    const { item } = await stocked(app, w, 10, 1000, early, average);
    const dear = await invoice(
      app,
      w,
      [{ itemCode: item, qty: 10, rate: 20_000, warehouse: w.warehouse }],
      { updateStock: true, ...early },
    );
    await issue(w, item, 17);
    // Three left at the average of 10500: two go back at 20000.
    const back = await invoiceReturn(app, w, dear, 2, { billNo: `M-${dear}` });
    expect(await entries(app, back)).toEqual([
      '1331 C 4000',
      '156 C 31500',
      '331 D 44000',
      '632 C 8500',
    ]);
    const knex = await connectionOf(app).client<Knex>();
    const rows = await knex('stock_ledger_entries').where({
      voucher_no: back,
      is_cancelled: false,
    });
    expect(Number(rows[0].valuation_rate)).toBe(0);
  });
});

describe('the invoice of an earlier month', () => {
  test('the VAT return of this month takes it off', async ({
    app,
    testApp,
  }) => {
    const w = await own(app, testApp);
    const last = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    last.setUTCDate(0);
    const then = last.toISOString().slice(0, 10);
    if (then.slice(0, 4) !== today.slice(0, 4)) return;
    const item = await newItem(w);
    const before = await declared(w);
    const id = await invoice(
      app,
      w,
      [{ itemCode: item, qty: 10, rate: 1000, warehouse: w.warehouse }],
      { updateStock: true, postingDate: then },
    );
    expect(await moved(w, before, ['25'])).toEqual([0]);
    await invoiceReturn(app, w, id, 4, { billNo: `T-${id}` });
    expect(await moved(w, before, ['23', '25'])).toEqual([-4000, -400]);
  });
});

describe('what the supplier owes back', () => {
  test('taken off the next payment; the return then stays', async ({
    app,
    testApp,
  }) => {
    const w = await own(app, testApp);
    const first = await stocked(app, w, 10, 1000);
    const settled = await pay(w, {
      amount: 11_000,
      allocations: [{ type: 'purchaseInvoice', id: first.id, amount: 11_000 }],
    });
    expect(settled.body.error).toBeUndefined();
    const back = await invoiceReturn(app, w, first.id, 5, {
      billNo: `K-${first.id}`,
    });
    const next = await stocked(app, w, 10, 1000);
    // The pay screen offers it: `credits` of the open answer.
    const view = await call(
      w.admin,
      `/purchasing/returns/source?type=purchaseInvoice&id=${next.id}`,
    );
    const supplier = (view.body.data as unknown as { supplier: string })
      .supplier;
    const offered = await call(
      w.admin,
      `/purchasing/pay/open?supplier=${supplier}`,
    );
    expect(offered.body.data).toMatchObject({
      credits: [{ invoiceId: back, amount: 5500 }],
    });
    const paid = await pay(w, {
      amount: 5500,
      allocations: [{ type: 'purchaseInvoice', id: next.id, amount: 11_000 }],
      credits: [{ id: back, amount: 5500 }],
    });
    expect(paid.body.error).toBeUndefined();
    expect(await owed(app, next.id)).toBe(0);
    expect(await owed(app, back)).toBe(0);
    expect(
      reason(await step(w.admin, 'purchaseInvoice', back, 'cancel')),
    ).toContain('PURCHASING_RETURN_CREDIT_USED');
    const locked = await call(
      w.admin,
      `/purchasing/returns/purchaseInvoice/${back}`,
    );
    // The page names what the credit was taken off.
    expect(locked.body.data).toMatchObject({
      buttons: { cancel: { list: expect.stringMatching(/\S/u) } },
    });
  });

  test('received back in cash', async ({ app, testApp }) => {
    const w = await own(app, testApp);
    const { id } = await stocked(app, w, 10, 1000);
    await pay(w, {
      amount: 11_000,
      allocations: [{ type: 'purchaseInvoice', id, amount: 11_000 }],
    });
    const back = await invoiceReturn(app, w, id, 5, { billNo: `H-${id}` });
    const refund = (amount: number) =>
      call(
        w.admin,
        `/purchasing/returns/${back}/refund`,
        send({ source: 'cash', date: today, amount }),
      );
    expect(reason(await refund(6000))).toContain('PURCHASING_PAY_OVER');
    const cash = await accountBalance(app, '111');
    const done = await refund(5500);
    expect(done.body.error).toBeUndefined();
    expect((await accountBalance(app, '111')) - cash).toBe(5500);
    expect(await owed(app, back)).toBe(0);
  });
});

describe('what the screens read', () => {
  test('source, preview, view, and who may not', async ({ app, testApp }) => {
    const w = await own(app, testApp);
    const { item, receipt, orderId } = await received(app, w, 10, 1000);
    const [line] = await receiptLines(app, receipt);
    const sourceUrl = `/purchasing/returns/source?type=purchaseReceipt&id=${receipt}`;
    const source = await call(w.admin, sourceUrl);
    expect(source.body.data).toMatchObject({
      canCreate: true,
      lines: [{ returnable: 10, received: 10 }],
    });
    const preview = (qty: number) =>
      send({
        type: 'purchaseReceipt',
        id: receipt,
        lines: [
          { sourceLineId: String(line.id), qty, returnReason: 'Vón cục' },
        ],
      });
    const good = await call(w.admin, '/purchasing/returns/preview', preview(4));
    expect(good.body.data).toMatchObject({ error: null });
    const over = await call(
      w.admin,
      '/purchasing/returns/preview',
      preview(11),
    );
    expect(over.body.data).toMatchObject({
      error: { reason: 'PURCHASING_RETURN_OVER' },
    });
    const back = await returnOf(app, w, receipt, item, 4);
    const view = await call(
      w.admin,
      `/purchasing/returns/purchaseReceipt/${back}`,
    );
    expect(view.body.data).toMatchObject({
      status: 'confirmed',
      buttons: { cancel: { shown: true, enabled: true } },
    });
    // The order is short of exactly what went back, so closing it is offered.
    expect(view.body.data).toMatchObject({
      closeOrders: [{ id: orderId }],
    });

    const stranger = await strangerOf(testApp, w);
    expect([403, 404]).toContain((await call(stranger, sourceUrl)).status);
    const refused = await call(
      stranger,
      `/purchasing/returns/${back}/refund`,
      send({ source: 'cash', date: today, amount: 1 }),
    );
    expect([403, 404]).toContain(refused.status);
    const anonymous = await testApp.fetch(
      new Request(`http://localhost${testApp.publicBasePath}/api${sourceUrl}`),
    );
    expect(anonymous.status).toBe(401);

    // Someone who sees only their own unit: none of it.
    const authz = app.container.resolve(authorizationToken);
    const registry = app.container.resolve(documentRegistryToken);
    const viewer = await strangerOf(testApp, w);
    const key = `own${Date.now()}`;
    await authz.permissionSets.create({
      key,
      grants: [
        {
          resource: {
            type: 'composite',
            id: registry.get('purchaseReceipt')!.compositeId,
          },
          actions: [
            {
              action: 'view',
              policy: { type: 'composite', scopes: { records: 'erp.unit' } },
            },
          ],
        },
      ] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: key,
      subject: { type: 'user', id: viewer.userId },
    });
    expect((await call(viewer, sourceUrl)).status).toBe(404);
  });

  test('someone who sees no prices returns from a receipt', async ({
    app,
    testApp,
  }) => {
    const w = await own(app, testApp);
    const { item, receipt } = await received(app, w, 10, 1000);
    const [line] = await receiptLines(app, receipt);
    const authz = app.container.resolve(authorizationToken);
    const registry = app.container.resolve(documentRegistryToken);
    const buyer = await strangerOf(testApp, w);
    const key = `unpriced${Date.now()}`;
    await authz.permissionSets.create({
      key,
      grants: ['purchaseReceipt', 'purchaseOrder'].map((type) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: ['view', 'create', 'update', 'submit'].map((action) => ({
          action,
          ...(action === 'create'
            ? {}
            : {
                policy: {
                  type: 'composite',
                  scopes: { records: 'erp.all' },
                },
              }),
        })),
      })) as never,
    });
    await authz.permissionSets.assign({
      permissionSet: key,
      subject: { type: 'user', id: buyer.userId },
    });

    const source = await call(
      buyer,
      `/purchasing/returns/source?type=purchaseReceipt&id=${receipt}`,
    );
    expect(source.body.data).toMatchObject({ canCreate: true, owed: null });
    const preview = await call(
      buyer,
      '/purchasing/returns/preview',
      send({
        type: 'purchaseReceipt',
        id: receipt,
        lines: [{ sourceLineId: String(line.id), qty: 2 }],
      }),
    );
    expect(JSON.stringify(preview.body.data)).not.toMatch(
      /money|rate|amount/iu,
    );

    const made = await call(
      buyer,
      '/documents/purchaseReceipt/records',
      send({
        values: { isReturn: true, returnAgainst: receipt, postingDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                returnAgainstItem: String(line.id),
                qty: 2,
                returnReason: 'Vón cục',
              },
            },
          ],
        },
      }),
    );
    expect(made.body.error).toBeUndefined();
    const back = made.body.data!.id;
    const done = await step(buyer, 'purchaseReceipt', back, 'submit');
    expect(done.body.error).toBeUndefined();

    const view = await call(
      buyer,
      `/purchasing/returns/purchaseReceipt/${back}`,
    );
    const listedRows = await call(buyer, '/purchasing/returns');
    for (const reply of [view, listedRows]) {
      expect(reply.status).toBe(200);
      expect(JSON.stringify(reply.body.data)).not.toMatch(
        /"money"|"rate"|"amount"|"value"/u,
      );
    }
    expect(JSON.stringify(listedRows.body.data)).toContain(back);
    // "Chứng từ" of the receipt asks for its returns only.
    const ofReceipt = await call(buyer, `/purchasing/returns?of=${receipt}`);
    expect(ofReceipt.body.data).toMatchObject({ total: 1 });
    const ofOther = await call(buyer, `/purchasing/returns?of=${back}`);
    expect(ofOther.body.data).toMatchObject({ total: 0 });
    // The entries of the return are amounts: refused to someone who sees no prices, open to the owner of the books.
    const entries = (as: typeof buyer) =>
      call(as, `/accounting/ledger/entries/purchaseReceipt/${back}`);
    expect((await entries(buyer)).status).toBe(403);
    expect((await entries(w.admin)).status).toBe(200);
  });

  test('the list and its export ask for a session and a right', async ({
    app,
    testApp,
  }) => {
    const w = await own(app, testApp);
    const url = `http://localhost${testApp.publicBasePath}/api/purchasing/returns`;
    expect((await testApp.fetch(new Request(url))).status).toBe(401);
    const stranger = await strangerOf(testApp, w);
    expect((await call(stranger, '/purchasing/returns')).status).toBe(403);
    expect(
      (
        await call(
          stranger,
          '/purchasing/returns/export',
          send({ language: 'vi-VN' }),
        )
      ).status,
    ).toBe(403);
    const mine = await call(w.admin, '/purchasing/returns?tab=all');
    expect(mine.status).toBe(200);
  });

  test('switched off, the feature is gone', async ({ app, testApp }) => {
    const w = await own(app, testApp);
    const { item, receipt } = await received(app, w, 10, 1000);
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
    await set(['purchaseReturns']);
    const gone = await call(
      w.admin,
      `/purchasing/returns/source?type=purchaseReceipt&id=${receipt}`,
    );
    expect(gone.status).toBe(404);
    // The fields of a return are gone with it.
    expect((await sendReturn(app, w, receipt, item, 1)).status).toBe(400);
    await set([]);
  });
});
