// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { deriveRepairStock } from '../../server/assets/repair-stock.js';
import { deriveCapitalizationStock } from '../../server/assets/capitalization-stock.js';
import {
  planReceiptAssets,
  receiptAssetLines,
  checkReceiptAssetReturn,
} from '../../server/assets/receipt-assets.js';
import { enqueueRepost } from '../../server/stock/ledger.js';
import { RepostService } from '../../server/stock/repost.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, create, send, type Row } from './accounting-fx-world.js';
import { books, entries, periodic, today } from './purchasing-cases.js';
import {
  accountId,
  binQty,
  cardOf,
  ok,
  repair,
  submit,
  world,
} from './asset-stock-world.js';

/**
 * K57d (docs/design/kho-fields/k57d-noi-kho-tai-san.md): the repair of a card that takes stock, the capitalisation, and the goods receipt of a
 * fixed asset, all through the real API with the switch `assetStock` on.
 */
vi.setConfig({ testTimeout: 280_000, hookTimeout: 280_000 });

const settleReposts = async (app: Application): Promise<void> => {
  const repost = new RepostService({ database: () => connectionOf(app) });
  const knex = await connectionOf(app).client<Knex>();
  for (let turn = 0; turn < 400; turn += 1) {
    await repost.runPending();
    const open = await knex('repost_item_valuations')
      .whereIn('status', ['Queued', 'In Progress', 'Failed'])
      .first('status', 'error_log');
    if (!open) return;
    if (open.status === 'Failed') throw new Error(String(open.error_log));
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error('The repost orders did not finish.');
};

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const mark = () => randomUUID().replaceAll('-', '').slice(0, 8);

test('a repair that takes material: the ledger rows, the value of each row and of the repair, Nợ 6274 (the place of use) / Có 152; cancelling gives it all back', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  try {
    // No account on the row: the value goes where the depreciation of the card goes (the category's 6274), TT99 TK 211 1.g.
    const id = await repair(app, k, [
      { itemCode: k.part, warehouse: k.store, consumedQuantity: 2 },
    ]);
    const done = await submit(k, id);
    expect({ status: done.status, error: done.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    expect(await binQty(app, k.part, k.store)).toBe(8);
    const [line] = await connectionOf(app)
      .query.selectFrom('assetRepairStockItems')
      .selectAll()
      .where('documentId', '=', id)
      .execute<Row>();
    expect(Number(line!.totalValue)).toBe(2000);
    expect(Number(line!.valuationRate)).toBe(1000);
    const head = await connectionOf(app)
      .query.selectFrom('assetRepairs')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow<Row>();
    expect(Number(head.consumedItemsCost)).toBe(2000);
    expect(Number(head.totalRepairCost)).toBe(2000);
    // Not added to the cost of the card: the value goes to the expense account the row names.
    expect(await entries(app, id)).toEqual(['152 C 2000', '6274 D 2000'].sort());
    expect(Number((await cardOf(app, k.card)).additionalAssetCost ?? 0)).toBe(0);

    const cancelled = await submit(k, id, 'cancel');
    expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    expect(await binQty(app, k.part, k.store)).toBe(10);
    // The entries and their reversal net to nothing.
    expect(await entries(app, id)).toEqual([]);
  } finally {
    // Nothing to put back: the types are registered with their final builds (phase 2).
  }
});

test('a repair added to the cost of the card: Nợ 2414 / Có 152, then Nợ 211 / Có 2414 at completion, and the card takes the value of the material', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  try {
    const before = Number((await cardOf(app, k.card)).totalAssetCost);
    const id = await repair(
      app,
      k,
      [{ itemCode: k.part, warehouse: k.store, consumedQuantity: 3 }],
      { capitalizeRepairCost: true },
    );
    ok(await submit(k, id));
    expect(await entries(app, id)).toEqual(
      ['152 C 3000', '2414 C 3000', '2414 D 3000', '211 D 3000'].sort(),
    );
    const card = await cardOf(app, k.card);
    expect(Number(card.totalAssetCost)).toBe(before + 3000);
    expect(Number(card.additionalAssetCost)).toBe(3000);
    ok(await submit(k, id, 'cancel'));
    const back = await cardOf(app, k.card);
    expect(Number(back.totalAssetCost)).toBe(before);
    expect(await binQty(app, k.part, k.store)).toBe(10);
  } finally {
    // Nothing to put back: the types are registered with their final builds (phase 2).
  }
});

test('a repair with Kế toán off takes the material with no account named; the books are written underneath on the company\'s own account, as everywhere else', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  await books(app, true, k.w.admin);
  try {
    const id = await repair(app, k, [
      { itemCode: k.part, warehouse: k.store, consumedQuantity: 1 },
    ]);
    ok(await submit(k, id));
    expect(await binQty(app, k.part, k.store)).toBe(9);
    // Kế toán off hides the books, it does not stop them: the other side is the company's stock adjustment account (632 of the chart).
    expect(await entries(app, id)).toEqual(['152 C 1000', '632 D 1000'].sort());
    const head = await connectionOf(app)
      .query.selectFrom('assetRepairs')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow<Row>();
    expect(Number(head.consumedItemsCost)).toBe(1000);
    ok(await submit(k, id, 'cancel'));
    expect(await binQty(app, k.part, k.store)).toBe(10);
  } finally {
    await books(app, false, k.w.admin);
  }
});

test('a capitalisation that takes material beside a service: Nợ 211 for both, Có 152 and the expense, and the composite card takes the whole', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const db = connectionOf(app);
  try {
    const expense = await accountId(app, '621');
    const service = await create(k.w.admin, 'item', {
      name: `Công lắp đặt ${mark()}`,
      uom: k.w.uom,
      itemGroup: k.w.itemGroup,
      itemType: 'service',
    });
    const target = await create(k.w.admin, 'asset', {
      assetName: 'Dây chuyền ghép',
      assetType: 'compositeAsset',
      itemCode: k.machine,
      location: k.hall,
      purchaseDate: today,
      availableForUseDate: today,
      calculateDepreciation: false,
      assetQuantity: 1,
    });
    const made = await call(
      k.w.admin,
      '/documents/assetCapitalization/records',
      send({
        values: { targetAsset: target, postingDate: today },
        lines: {
          serviceItems: [
            { values: { itemCode: service, expenseAccount: expense, qty: 1, rate: 500_000 } },
          ],
          stockItems: [{ values: { itemCode: k.part, warehouse: k.store, stockQty: 2 } }],
        },
      }),
    );
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    const id = String(made.body.data!.id);
    const done = await call(
      k.w.admin,
      `/documents/assetCapitalization/records/${id}/transitions/submit`,
      send({}),
    );
    expect({ status: done.status, error: done.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    expect(await binQty(app, k.part, k.store)).toBe(8);
    const head = await db.query
      .selectFrom('assetCapitalizations')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow<Row>();
    expect(Number(head.stockItemsTotal)).toBe(2000);
    expect(Number(head.totalValue)).toBe(502_000);
    // The service: Có 621 / Nợ 211. The material: Có 152 / Nợ 211. One account takes both.
    expect(await entries(app, id)).toEqual(
      ['152 C 2000', '211 D 502000', '621 C 500000'].sort(),
    );
    expect(Number((await cardOf(app, target)).totalAssetCost)).toBe(502_000);
    ok(
      await call(
        k.w.admin,
        `/documents/assetCapitalization/records/${id}/transitions/cancel`,
        send({ reason: 'test' }),
      ),
    );
    expect(await binQty(app, k.part, k.store)).toBe(10);
    expect(await entries(app, id)).toEqual([]);
  } finally {
    // Nothing to put back: the types are registered with their final builds (phase 2).
  }
});

test('the rules of the rows: a service, a fixed asset, no account, too many serials, and a period-end company that adds to the cost', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const db = connectionOf(app);
  const check = (rows: Row[], header: Row = {}, off = false) =>
    db
      .transaction((tx) => deriveRepairStock(tx, header, rows, off))
      .then(
        () => 'OK',
        (error: unknown) => String((error as { reason?: unknown }).reason),
      );
  const expense = await accountId(app, '621');
  const row = (extra: Row = {}): Row => ({
    itemCode: k.part,
    warehouse: k.store,
    consumedQuantity: 1,
    expenseAccount: expense,
    ...extra,
  });
  expect(await check([row()])).toBe('OK');
  expect(await check([row({ itemCode: k.machine })])).toBe('ACCOUNTING_ASSET_STOCK_ITEM');
  expect(await check([row({ consumedQuantity: 0 })])).toBe('ACCOUNTING_ASSET_STOCK_QTY');
  expect(await check([row({ warehouse: null })])).toBe('ACCOUNTING_ASSET_STOCK_WAREHOUSE');
  expect(await check([row({ expenseAccount: null })])).toBe('ACCOUNTING_ASSET_STOCK_ACCOUNT');
  // Kế toán off names no account; the same row passes.
  expect(await check([row({ expenseAccount: null })], {}, true)).toBe('OK');
  expect(await check([row({ consumedQuantity: 2, serialNo: 'A1' })])).toBe('ACCOUNTING_ASSET_STOCK_QTY');
  await periodic(app, true);
  try {
    expect(await check([row()], { capitalizeRepairCost: true })).toBe(
      'ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE',
    );
    expect(await check([row()])).toBe('OK');
    const target = await db.transaction((tx) => deriveCapitalizationStock(tx, [row({ stockQty: 1 })])).then(
      () => 'OK',
      (error: unknown) => String((error as { reason?: unknown }).reason),
    );
    expect(target).toBe('ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE');
  } finally {
    await periodic(app, false);
  }
  const capitalization = await db.transaction((tx) =>
    deriveCapitalizationStock(tx, [{ itemCode: k.part, warehouse: k.store, stockQty: 2 }]),
  );
  expect(capitalization).toBe(2000);
});

test('a receipt line of a fixed asset: one draft card for each unit, the entry on the card account against the supplier, nothing in stock', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const db = connectionOf(app);
  const receipt = randomUUID().replaceAll('-', '');
  const line = randomUUID().replaceAll('-', '');
  const company = await db.query
    .selectFrom('companies')
    .select(['defaultCurrency', 'costCenter'])
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Row>();
  await db.query
    .insertInto('purchaseReceipts')
    .values({
      id: receipt,
      supplier: k.w.supplier,
      postingDate: today,
      status: 'draft',
      currency: String(company.defaultCurrency),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .execute();
  await db.query
    .insertInto('purchaseReceiptItems')
    .values({
      id: line,
      documentId: receipt,
      sort: 0,
      itemCode: k.machine,
      itemName: 'Máy tiện',
      qty: 2,
      rate: 5_000_000,
      netRate: 5_000_000,
      baseNetAmount: 10_000_000,
      isFixedAsset: true,
      assetCategory: k.category,
      assetLocation: k.hall,
    })
    .execute();
  const planned = await db.transaction((tx) => planReceiptAssets(tx, receipt));
  expect(planned).toHaveLength(2);
  expect(planned[0]!.values).toMatchObject({
    itemCode: k.machine,
    location: k.hall,
    netPurchaseAmount: 5_000_000,
    purchaseReceipt: receipt,
    purchaseReceiptItem: line,
    assetQuantity: 1,
  });
  const payable = await accountId(app, '331');
  const lines = await db.transaction((tx) =>
    receiptAssetLines(tx, {
      receiptId: receipt,
      supplier: k.w.supplier,
      payable,
      currency: String(company.defaultCurrency),
      companyCurrency: String(company.defaultCurrency),
      rate: 1,
      costCenter: null,
    }),
  );
  const fixed = await accountId(app, '211');
  expect(lines.map((one) => [one.account, one.debit ?? 0, one.credit ?? 0])).toEqual([
    [fixed, 10_000_000, 0],
    [payable, 0, 10_000_000],
  ]);
  expect(lines[1]).toMatchObject({ partyType: 'supplier', party: k.w.supplier });
  // A card of the receipt that is approved stops a return.
  await db.query
    .updateTable('assets')
    .set({ purchaseReceipt: receipt, purchaseReceiptItem: line })
    .where('id', '=', k.card)
    .execute();
  await expect(db.transaction((tx) => checkReceiptAssetReturn(tx, receipt))).rejects.toMatchObject({
    reason: 'ACCOUNTING_ASSET_RECEIPT_RETURN_LINKED',
  });
  await db.query
    .updateTable('assets')
    .set({ purchaseReceipt: null, purchaseReceiptItem: null })
    .where('id', '=', k.card)
    .execute();
  // Nothing was taken into stock by the receipt line.
  const knex = await db.client<Knex>();
  const rows = await knex('stock_ledger_entries').where({ voucher_no: receipt });
  expect(rows).toHaveLength(0);
});

test('a goods receipt of a fixed-asset item through the API: one draft card for each unit, Nợ 211 / Có 331, nothing in stock; cancelling lets the cards go', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const made = await call(
    k.w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: { supplier: k.w.supplier, postingDate: today },
      lines: {
        items: [
          { values: { itemCode: k.machine, qty: 2, rate: 5_000_000, assetLocation: k.hall } },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = String(made.body.data!.id);
  const step = (name: string) =>
    call(
      k.w.admin,
      `/documents/purchaseReceipt/records/${id}/transitions/${name}`,
      send(name === 'cancel' ? { reason: 'test' } : {}),
    );
  ok(await step('submit'));
  const db = connectionOf(app);
  const cards = await db.query
    .selectFrom('assets')
    .selectAll()
    .where('purchaseReceipt', '=', id)
    .execute<Row>();
  expect(cards).toHaveLength(2);
  expect(cards.map((card) => card.status)).toEqual(['draft', 'draft']);
  expect(await entries(app, id)).toEqual(['211 D 10000000', '331 C 10000000'].sort());
  const knex = await db.client<Knex>();
  expect(await knex('stock_ledger_entries').where({ voucher_no: id })).toHaveLength(0);
  ok(await step('cancel'));
  expect(
    await db.query.selectFrom('assets').select(['id']).where('purchaseReceipt', '=', id).execute(),
  ).toHaveLength(0);
  expect(await entries(app, id)).toEqual([]);
});


test('a repost that finds an earlier receipt changes the value of the material, and the three lines of a capitalised repair follow it together', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const db = connectionOf(app);
  const id = await repair(
    app,
    k,
    [{ itemCode: k.part, warehouse: k.store, consumedQuantity: 3 }],
    { capitalizeRepairCost: true },
  );
  ok(await submit(k, id));
  expect(await entries(app, id)).toEqual(
    ['152 C 3000', '2414 C 3000', '2414 D 3000', '211 D 3000'].sort(),
  );
  // A repost with nothing new builds the same entries (the rewrite compares all three lines of each row).
  const order = () =>
    db.transaction((tx) =>
      enqueueRepost(tx, {
        itemCode: k.part,
        warehouse: k.store,
        from: { postingDatetime: new Date('2026-01-01T00:00:00Z'), seq: 0 },
        reason: 'Test',
      }),
    );
  await order();
  await settleReposts(app);
  expect(await entries(app, id)).toEqual(
    ['152 C 3000', '2414 C 3000', '2414 D 3000', '211 D 3000'].sort(),
  );
  // An earlier receipt of ten pieces at 3,000 comes in: the same issue now costs another sum, and every line of the row says so.
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const made = await call(
    k.w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-receipt',
        postingDate: yesterday,
        postingTime: '00:00:01',
        setPostingTime: true,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: k.part,
              qty: 10,
              tWarehouse: k.store,
              basicRate: 3000,
              expenseAccount: await accountId(app, '3388'),
            },
          },
        ],
      },
    }),
  );
  expect(made.status).toBe(201);
  ok(
    await call(
      k.w.admin,
      `/documents/stockEntry/records/${String(made.body.data!.id)}/transitions/submit`,
      send({}),
    ),
  );
  await settleReposts(app);
  const after = await entries(app, id);
  const credit = Number(/^152 C (\d+)$/u.exec(after.find((line) => line.startsWith('152 C'))!)![1]);
  expect(credit).not.toBe(3000);
  expect(after).toEqual(
    [`152 C ${credit}`, `2414 C ${credit}`, `2414 D ${credit}`, `211 D ${credit}`].sort(),
  );
  ok(await submit(k, id, 'cancel'));
  expect(await entries(app, id)).toEqual([]);
});

/** A goods receipt of two machines at 5,000,000, approved; returns its id and the id of its line. */
async function receiveMachines(app: Application, k: Awaited<ReturnType<typeof world>>) {
  const made = await call(
    k.w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: { supplier: k.w.supplier, postingDate: today },
      lines: {
        items: [
          { values: { itemCode: k.machine, qty: 2, rate: 5_000_000, assetLocation: k.hall } },
        ],
      },
    }),
  );
  expect(made.status).toBe(201);
  const id = String(made.body.data!.id);
  ok(await call(k.w.admin, `/documents/purchaseReceipt/records/${id}/transitions/submit`, send({})));
  const line = await connectionOf(app)
    .query.selectFrom('purchaseReceiptItems')
    .select(['id'])
    .where('documentId', '=', id)
    .executeTakeFirstOrThrow<Row>();
  return { id, line: String(line.id) };
}

async function invoiceOf(
  app: Application,
  k: Awaited<ReturnType<typeof world>>,
  line: string,
  rate: number,
): Promise<string> {
  const vat = await accountId(app, '1331');
  const made = await call(
    k.w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: k.w.supplier, postingDate: today },
      lines: {
        items: [{ values: { itemCode: k.machine, qty: 2, rate, purchaseReceiptItem: line } }],
        taxes: [
          {
            values: { chargeType: 'onNetTotal', accountHead: vat, rate: 10, description: 'VAT 10%' },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({ status: 201, error: undefined });
  const id = String(made.body.data!.id);
  ok(await call(k.w.admin, `/documents/purchaseInvoice/records/${id}/transitions/submit`, send({})));
  return id;
}

const cardsOfReceipt = (app: Application, receipt: string) =>
  connectionOf(app)
    .query.selectFrom('assets')
    .selectAll()
    .where('purchaseReceipt', '=', receipt)
    .execute<Row>();

test('an invoice that follows the receipt of a fixed asset at the same price: only the VAT to 1332, no second card, the debt moves from the receipt', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const receipt = await receiveMachines(app, k);
  const bill = await invoiceOf(app, k, receipt.line, 5_000_000);
  expect(await entries(app, bill)).toEqual(['1332 D 1000000', '331 C 1000000'].sort());
  const cards = await cardsOfReceipt(app, receipt.id);
  expect(cards).toHaveLength(2);
  expect(
    await connectionOf(app).query.selectFrom('assets').select(['id']).where('purchaseInvoice', '=', bill).execute(),
  ).toHaveLength(0);
  expect(cards.map((card) => Number(card.netPurchaseAmount))).toEqual([5_000_000, 5_000_000]);
  ok(await call(k.w.admin, `/documents/purchaseInvoice/records/${bill}/transitions/cancel`, send({ reason: 'test' })));
  expect(await entries(app, bill)).toEqual([]);
});

test('an invoice priced above the receipt: the difference goes to 211 and to the draft cards, and cancelling takes it back', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const receipt = await receiveMachines(app, k);
  const bill = await invoiceOf(app, k, receipt.line, 5_500_000);
  expect(await entries(app, bill)).toEqual(
    ['1332 D 1100000', '211 D 1000000', '331 C 2100000'].sort(),
  );
  expect((await cardsOfReceipt(app, receipt.id)).map((card) => Number(card.netPurchaseAmount))).toEqual([
    5_500_000, 5_500_000,
  ]);
  ok(await call(k.w.admin, `/documents/purchaseInvoice/records/${bill}/transitions/cancel`, send({ reason: 'test' })));
  expect((await cardsOfReceipt(app, receipt.id)).map((card) => Number(card.netPurchaseAmount))).toEqual([
    5_000_000, 5_000_000,
  ]);
});

async function plainInvoice(app: Application, k: Awaited<ReturnType<typeof world>>): Promise<string> {
  const vat = await accountId(app, '1331');
  const made = await call(
    k.w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: k.w.supplier, postingDate: today },
      lines: {
        items: [{ values: { itemCode: k.machine, qty: 2, rate: 5_000_000, assetLocation: k.hall } }],
        taxes: [
          {
            values: { chargeType: 'onNetTotal', accountHead: vat, rate: 10, description: 'VAT 10%' },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({ status: 201, error: undefined });
  const id = String(made.body.data!.id);
  ok(await call(k.w.admin, `/documents/purchaseInvoice/records/${id}/transitions/submit`, send({})));
  return id;
}

test('an invoice for a fixed asset no receipt took in: the VAT goes to 1332, not 1331 (TT99 59637:1813, TT133 tt133full.txt:590-593)', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const bill = await plainInvoice(app, k);
  expect(await entries(app, bill)).toEqual(['1332 D 1000000', '211 D 10000000', '331 C 11000000'].sort());
  ok(await call(k.w.admin, `/documents/purchaseInvoice/records/${bill}/transitions/cancel`, send({ reason: 'test' })));
  expect(await entries(app, bill)).toEqual([]);
});

test('an invoice priced above the receipt after the cards were approved (no depreciation yet): the cards take the difference through the adjustment route', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const receipt = await receiveMachines(app, k);
  for (const card of await cardsOfReceipt(app, receipt.id)) {
    ok(
      await call(
        k.w.admin,
        `/documents/asset/records/${String(card.id)}`,
        send({ values: { availableForUseDate: today } }, 'PATCH'),
      ),
    );
    ok(await call(k.w.admin, `/documents/asset/records/${String(card.id)}/transitions/submit`, send({})));
  }
  const bill = await invoiceOf(app, k, receipt.line, 5_500_000);
  expect(await entries(app, bill)).toEqual(
    ['1332 D 1100000', '211 D 1000000', '331 C 2100000'].sort(),
  );
  // An approved card without depreciation takes the difference as additional cost (not in its purchase amount).
  const cards = await cardsOfReceipt(app, receipt.id);
  expect(cards.map((card) => Number(card.totalAssetCost))).toEqual([5_500_000, 5_500_000]);
  expect(cards.map((card) => Number(card.additionalAssetCost))).toEqual([500_000, 500_000]);
});
