// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect, vi } from 'vitest';

import {
  anonymous,
  call,
  connectionOf,
  create,
  glOf,
  linesOf,
  reasonOf,
  row,
  send,
  step,
  test,
  world,
  YEAR,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B20-3 (docs/design/accounting-fields/gd3-tai-san.md 2.3, 2.5, 10 and 11; ERPNext buying_controller.py `auto_make_assets`,
 * sales_invoice/services/fixed_assets.py, assets/doctype/asset/depreciation.py `scrap_asset`, `restore_asset`): a purchase invoice
 * makes the cards, a sales invoice sells them, a card is scrapped and restored, the permissions of each. The tests run in order on one
 * database.
 */
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const LAST = YEAR - 1;
const money = (value: unknown): number => Number(value);

interface Assets {
  category: string;
  cwipCategory: string;
  item: string;
  cwipItem: string;
  plainItem: string;
  hall: string;
  cost: string;
  accumulated: string;
  fixed: string;
  cwip: string;
  gain: string;
  loss: string;
}
let made: Promise<Assets> | undefined;

function setup(w: World, app: Parameters<typeof connectionOf>[0]): Promise<Assets> {
  made ??= (async () => {
    const mark = randomUUID().slice(0, 6);
    const accountRoot = (rootType: string) =>
      connectionOf(app)
        .query.selectFrom('accounts')
        .select(['id'])
        .where('rootType', '=', rootType)
        .where('isGroup', '=', true)
        .executeTakeFirstOrThrow<Row>()
        .then((found) => String(found.id));
    const accumulated = await create(w.admin, 'account', {
      name: `Hao mòn lũy kế ${mark}`,
      accountNumber: `122${mark.slice(0, 2)}`,
      parentAccount: w.acc['12'],
      accountType: 'accumulatedDepreciation',
    });
    const fixed = await create(w.admin, 'account', {
      name: `TSCĐ hữu hình ${mark}`,
      accountNumber: `211${mark.slice(0, 2)}`,
      parentAccount: w.acc['12'],
      accountType: 'fixedAsset',
    });
    const cwip = await create(w.admin, 'account', {
      name: `XDCB dở dang ${mark}`,
      accountNumber: `241${mark.slice(0, 2)}`,
      parentAccount: w.acc['12'],
      accountType: 'capitalWorkInProgress',
    });
    const gain = await create(w.admin, 'account', {
      name: `Thu nhập thanh lý ${mark}`,
      accountNumber: `711${mark.slice(0, 2)}`,
      parentAccount: await accountRoot('income'),
    });
    const loss = await create(w.admin, 'account', {
      name: `Chi phí thanh lý ${mark}`,
      accountNumber: `811${mark.slice(0, 2)}`,
      parentAccount: await accountRoot('expense'),
    });
    const book = {
      depreciationMethod: 'straightLine',
      totalNumberOfDepreciations: 60,
      frequencyOfDepreciation: 1,
      salvageValuePercentage: 10,
    };
    const accounts = (extra: Record<string, unknown> = {}) => ({
      accounts: [
        {
          values: {
            fixedAssetAccount: fixed,
            accumulatedDepreciationAccount: accumulated,
            depreciationExpenseAccount: w.acc['42'],
            ...extra,
          },
        },
      ],
    });
    const category = await create(
      w.admin,
      'assetCategory',
      { name: `Máy móc ${mark}` },
      { lines: { financeBooks: [{ values: book }], ...accounts() } },
    );
    const cwipCategory = await create(
      w.admin,
      'assetCategory',
      { name: `Xây dựng ${mark}`, enableCwipAccounting: true },
      {
        lines: {
          financeBooks: [{ values: book }],
          ...accounts({ capitalWorkInProgressAccount: cwip }),
        },
      },
    );
    const uom = await create(w.admin, 'uom', { name: `Chiếc ${mark}` });
    const group = await create(w.admin, 'itemGroup', { name: `TSCĐ ${mark}` });
    const asset = (name: string, extra: Record<string, unknown>) =>
      create(w.admin, 'item', {
        name: `${name} ${mark}`,
        uom,
        itemGroup: group,
        itemType: 'service',
        isFixedAsset: true,
        ...extra,
      });
    const item = await asset('Máy cắt', {
      assetCategory: category,
      autoCreateAssets: true,
      assetNamingSeries: 'TS-',
    });
    const cwipItem = await asset('Nhà xưởng', {
      assetCategory: cwipCategory,
      autoCreateAssets: true,
      assetNamingSeries: 'TS-',
    });
    const plainItem = await asset('Xe tải', { assetCategory: category });
    const db = connectionOf(app);
    const root = await db.query
      .selectFrom('locations')
      .select(['id'])
      .where('parentLocation', 'is', null)
      .executeTakeFirstOrThrow<Row>();
    const hall = await create(w.admin, 'location', {
      name: `Xưởng ${mark}`,
      parentLocation: root.id,
    });
    const costRoot = await db.query
      .selectFrom('costCenters')
      .select(['id'])
      .where('isGroup', '=', true)
      .executeTakeFirstOrThrow<Row>();
    const cost = await create(w.admin, 'costCenter', {
      name: `[e2e] Trung tâm khấu hao ${mark}`,
      parentCostCenter: costRoot.id,
      isGroup: false,
    });
    expect(
      (
        await call(
          w.admin,
          '/accounting/company',
          send(
            {
              disposalGainAccount: gain,
              disposalLossAccount: loss,
              depreciationCostCenter: cost,
              capitalWorkInProgressAccount: cwip,
            },
            'PUT',
          ),
        )
      ).status,
    ).toBe(200);
    return {
      category,
      cwipCategory,
      item,
      cwipItem,
      plainItem,
      hall,
      cost,
      accumulated,
      fixed,
      cwip,
      gain,
      loss,
    };
  })();
  return made;
}

const purchase = (
  w: World,
  a: Assets,
  rows: Record<string, unknown>[],
  values: Record<string, unknown> = {},
) =>
  call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: w.supplier, postingDate: `${LAST}-03-01`, ...values },
      lines: {
        items: rows.map((values) => ({
          values: { assetLocation: a.hall, costCenter: a.cost, ...values },
        })),
      },
    }),
  );

async function approvedPurchase(
  w: World,
  a: Assets,
  rows: Record<string, unknown>[],
  values: Record<string, unknown> = {},
): Promise<string> {
  const saved = await purchase(w, a, rows, values);
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = saved.body.data!.id as string;
  const done = await step(w, 'purchaseInvoice', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return id;
}

const cardsOf = (app: Parameters<typeof connectionOf>[0], invoice: string) =>
  connectionOf(app)
    .query.selectFrom('assets')
    .selectAll()
    .where('purchaseInvoice', '=', invoice)
    .orderBy('createdAt')
    .execute<Row>();

/** The cards of an invoice are made once the approval has committed: wait for them. */
async function cardsAfter(
  app: Parameters<typeof connectionOf>[0],
  invoice: string,
  count: number,
): Promise<Row[]> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const cards = await cardsOf(app, invoice);
    if (cards.length >= count) return cards;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return cardsOf(app, invoice);
}

const sumBy = (rows: Row[], account: string, side: 'debit' | 'credit') =>
  rows
    .filter((line) => line.account === account)
    .reduce((total, line) => total + money(line[side]), 0);

async function approveCard(w: World, id: string): Promise<void> {
  const patched = await call(
    w.admin,
    `/documents/asset/records/${id}`,
    send(
      {
        values: { calculateDepreciation: true, availableForUseDate: `${LAST}-03-01` },
        lines: {
          financeBooks: [
            {
              values: {
                depreciationMethod: 'straightLine',
                totalNumberOfDepreciations: 60,
                frequencyOfDepreciation: 1,
                depreciationStartDate: `${LAST}-03-31`,
                expectedValueAfterUsefulLife: 10_000_000,
              },
            },
          ],
        },
      },
      'PATCH',
    ),
  );
  expect({ status: patched.status, error: patched.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const done = await step(w, 'asset', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
}

test('a purchase invoice of 3 units makes three draft cards and debits the fixed-asset account', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedPurchase(w, a, [{ itemCode: a.item, qty: 3, rate: 30_000_000 }]);
  const items = await linesOf(app, 'purchaseInvoiceItems', id);
  expect(items[0]).toMatchObject({ isFixedAsset: true, assetCategory: a.category });
  const entries = await glOf(app, id);
  expect(sumBy(entries, a.fixed, 'debit')).toBe(90_000_000);
  const cards = await cardsAfter(app, id, 3);
  expect(cards).toHaveLength(3);
  for (const card of cards)
    expect(card).toMatchObject({
      status: 'draft',
      purchaseInvoiceItem: items[0]!.id,
      assetQuantity: 1,
    });
  expect(cards.map((card) => money(card.netPurchaseAmount))).toEqual([
    30_000_000, 30_000_000, 30_000_000,
  ]);
  // Making them again makes none: each unit already has its card.
  const again = await call(
    w.admin,
    `/accounting/purchaseInvoices/${id}/makeAssets`,
    send({}),
  );
  expect({ status: again.status, error: again.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(again.body.data.assets).toEqual([]);
  expect(await cardsOf(app, id)).toHaveLength(3);
});

test('cancelling the invoice: drafts go, an approved card blocks it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedPurchase(w, a, [{ itemCode: a.item, qty: 2, rate: 20_000_000 }]);
  const cards = await cardsAfter(app, id, 2);
  await approveCard(w, String(cards[0]!.id));
  const blocked = await step(w, 'purchaseInvoice', id, 'cancel');
  expect(reasonOf(blocked)).toBe('ACCOUNTING_ASSET_PURCHASE_CANCEL_LINKED');
  expect((await row(app, 'purchaseInvoices', id)).status).toBe('approved');
  const cancelled = await step(w, 'asset', String(cards[0]!.id), 'cancel');
  expect(cancelled.status).toBe(200);
  const done = await step(w, 'purchaseInvoice', id, 'cancel');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(
    (await cardsOf(app, id)).filter((card) => card.status !== 'cancelled'),
  ).toHaveLength(0);
});

test('a purchase of a category with capital work in progress debits it, and the card moves it on the day it is available', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedPurchase(w, a, [{ itemCode: a.cwipItem, qty: 1, rate: 50_000_000 }]);
  const entries = await glOf(app, id);
  expect(sumBy(entries, a.cwip, 'debit')).toBe(50_000_000);
  expect(sumBy(entries, a.fixed, 'debit')).toBe(0);
  const [card] = await cardsAfter(app, id, 1);
  await approveCard(w, String(card!.id));
  const moved = (await glOf(app, String(card!.id))).filter((line) => !line.isCancelled);
  expect(sumBy(moved, a.fixed, 'debit')).toBe(50_000_000);
  expect(sumBy(moved, a.cwip, 'credit')).toBe(50_000_000);
  // Cancelling the card gives the move back.
  expect((await step(w, 'asset', String(card!.id), 'cancel')).status).toBe(200);
  const net = (await glOf(app, String(card!.id))).filter((line) => line.account === a.cwip);
  expect(sumBy(net, a.cwip, 'credit')).toBe(sumBy(net, a.cwip, 'debit'));
});

const sale = (w: World, a: Assets, asset: string, rate: number, values: Row = {}, row: Row = {}) =>
  call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: { customer: w.customer, postingDate: `${YEAR}-06-15`, ...values },
      lines: { items: [{ values: { itemCode: a.item, qty: 1, rate, asset, ...row } }] },
    }),
  );

async function readyCard(w: World, a: Assets, rate = 30_000_000): Promise<string> {
  const id = await approvedPurchase(w, a, [{ itemCode: a.item, qty: 1, rate }], {
    postingDate: `${LAST}-03-01`,
  });
  const [card] = await cardsAfter(app0!, id, 1);
  await approveCard(w, String(card!.id));
  return String(card!.id);
}
let app0: Parameters<typeof connectionOf>[0] | undefined;

test('selling a card at a profit: the depreciation up to the day, then 211, 214, 811 and 711, and the card is Sold', async ({
  app,
  testApp,
}) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const saved = await sale(w, a, card, 40_000_000);
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = saved.body.data!.id as string;
  const done = await step(w, 'salesInvoice', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const header = await row(app, 'assets', card);
  expect(header.assetStatus).toBe('sold');
  expect(String(header.disposalDate).slice(0, 10)).toBe(`${YEAR}-06-15`);
  const entries = (await glOf(app, id)).filter((line) => !line.isCancelled);
  const items = await linesOf(app, 'salesInvoiceItems', id);
  const gross = money(items[0]!.assetGrossValue);
  const left = money(items[0]!.assetValueAfterDepreciation);
  expect(gross).toBe(30_000_000);
  expect(sumBy(entries, a.fixed, 'credit')).toBe(gross);
  expect(sumBy(entries, a.accumulated, 'debit')).toBe(gross - left);
  expect(sumBy(entries, a.loss, 'debit')).toBe(left);
  expect(sumBy(entries, a.gain, 'credit')).toBe(40_000_000);
  // The depreciation written up to the day of the sale is the whole of what the card lost.
  const booked = (await linesOf(app, 'depreciationScheduleRows', '')).length;
  void booked;
  const rows = await connectionOf(app)
    .query.selectFrom('depreciationScheduleRows')
    .selectAll()
    .where('journalEntry', '=', id)
    .orderBy('scheduleDate')
    .execute<Row>();
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((item) => item.bookedVoucherType === 'salesInvoice')).toBe(true);
  expect(rows.reduce((total, item) => total + money(item.depreciationAmount), 0)).toBeCloseTo(
    gross - left,
    2,
  );
  expect(String(rows.at(-1)!.scheduleDate).slice(0, 10) <= `${YEAR}-06-15`).toBe(true);
  // Posting it again is refused: it would drop the depreciation written under the invoice.
  // Selling it twice is refused.
  const twice = await sale(w, a, card, 1);
  expect(twice.status).toBe(400);
  expect(reasonOf(twice)).toBe('ACCOUNTING_ASSET_SALE_ALREADY_SOLD');
});

test('cancelling the sale gives everything back', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const saved = await sale(w, a, card, 10_000_000);
  const id = saved.body.data!.id as string;
  expect((await step(w, 'salesInvoice', id, 'submit')).status).toBe(200);
  expect((await row(app, 'assets', card)).assetStatus).toBe('sold');
  const gone = await step(w, 'salesInvoice', id, 'cancel');
  expect({ status: gone.status, error: gone.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const header = await row(app, 'assets', card);
  expect(header.assetStatus).not.toBe('sold');
  expect(header.disposalDate).toBeNull();
  const left = await connectionOf(app)
    .query.selectFrom('depreciationScheduleRows')
    .select(['id'])
    .where('journalEntry', '=', id)
    .execute<Row>();
  expect(left).toHaveLength(0);
  const net = (await glOf(app, id)).reduce(
    (total, line) => total + money(line.debit) - money(line.credit),
    0,
  );
  expect(net).toBe(0);
});

test('selling at a loss, and selling part of a card asks for the split first', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const saved = await sale(w, a, card, 1_000_000);
  const id = saved.body.data!.id as string;
  expect((await step(w, 'salesInvoice', id, 'submit')).status).toBe(200);
  const entries = (await glOf(app, id)).filter((line) => !line.isCancelled);
  const items = await linesOf(app, 'salesInvoiceItems', id);
  expect(sumBy(entries, a.loss, 'debit')).toBe(money(items[0]!.assetValueAfterDepreciation));
  expect(sumBy(entries, a.gain, 'credit')).toBe(1_000_000);
  // A card of 3 units: selling 1 is refused, split 2 off, then sell the card that is left.
  const bought = await approvedPurchase(
    w,
    a,
    [{ itemCode: a.plainItem, qty: 1, rate: 90_000_000 }],
  );
  void bought;
  const group = await call(
    w.admin,
    '/documents/asset/records',
    send({
      values: {
        assetName: 'Lô máy',
        itemCode: a.plainItem,
        location: a.hall,
        costCenter: a.cost,
        purchaseDate: `${LAST}-03-01`,
        availableForUseDate: `${LAST}-03-01`,
        netPurchaseAmount: 90_000_000,
        assetQuantity: 3,
        calculateDepreciation: false,
      },
    }),
  );
  expect(group.status).toBe(201);
  const lot = group.body.data!.id as string;
  expect((await step(w, 'asset', lot, 'submit')).status).toBe(200);
  const refused = await sale(w, a, lot, 5_000_000, {}, { itemCode: a.plainItem });
  expect(reasonOf(refused)).toBe('ACCOUNTING_ASSET_SALE_SPLIT_FIRST');
  const split = await call(w.admin, `/accounting/assets/${lot}/split`, send({ quantity: 2 }));
  expect({ status: split.status, error: split.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const rest = await row(app, 'assets', split.body.data.id);
  expect(rest).toMatchObject({ splitFrom: lot, assetQuantity: 2, status: 'approved' });
  expect(money(rest.netPurchaseAmount)).toBe(60_000_000);
  const kept = await row(app, 'assets', lot);
  expect(kept.assetQuantity).toBe(1);
  expect(money(kept.netPurchaseAmount)).toBe(30_000_000);
  expect(
    reasonOf(await call(w.admin, `/accounting/assets/${lot}/split`, send({ quantity: 1 }))),
  ).toBe('ACCOUNTING_ASSET_SPLIT_QTY');
});

test('scrap and restore', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const scrapped = await call(w.admin, `/accounting/assets/${card}/scrap`, send({ date: `${YEAR}-05-20` }));
  expect({ status: scrapped.status, error: scrapped.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const header = await row(app, 'assets', card);
  expect(header.assetStatus).toBe('scrapped');
  expect(header.journalEntryForScrap).toBe(scrapped.body.data.journalEntry);
  const entries = (await glOf(app, String(header.journalEntryForScrap))).filter(
    (line) => !line.isCancelled,
  );
  expect(sumBy(entries, a.fixed, 'credit')).toBe(30_000_000);
  expect(sumBy(entries, a.loss, 'debit') + sumBy(entries, a.accumulated, 'debit')).toBe(30_000_000);
  expect(
    reasonOf(await call(w.admin, `/accounting/assets/${card}/scrap`, send({}))),
  ).toBe('ACCOUNTING_ASSET_SCRAP_STATUS');
  const restored = await call(w.admin, `/accounting/assets/${card}/restore`, send({}));
  expect({ status: restored.status, error: restored.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const back = await row(app, 'assets', card);
  expect(back.assetStatus).not.toBe('scrapped');
  expect(back.journalEntryForScrap).toBeNull();
  expect(back.disposalDate).toBeNull();
  expect(
    reasonOf(await call(w.admin, `/accounting/assets/${card}/restore`, send({}))),
  ).toBe('ACCOUNTING_ASSET_RESTORE_NOT_SCRAPPED');
  expect(
    reasonOf(
      await call(w.admin, `/accounting/assets/${card}/scrap`, send({ date: `${YEAR + 1}-01-01` })),
    ),
  ).toBe('ACCOUNTING_ASSET_SCRAP_FUTURE');
});

test('the actions need their own permission and a session', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  for (const action of ['scrap', 'restore', 'split'])
    expect((await anonymous(testApp, `/accounting/assets/${card}/${action}`)).status).toBe(401);
  for (const action of ['scrap', 'restore'])
    expect(
      (await call(w.stranger, `/accounting/assets/${card}/${action}`, send({}))).status,
    ).toBe(403);
  expect(
    (await call(w.stranger, `/accounting/assets/${card}/split`, send({ quantity: 1 }))).status,
  ).toBe(403);
  expect(
    (await call(w.stranger, `/accounting/purchaseInvoices/${card}/makeAssets`, send({}))).status,
  ).toBe(403);
});
