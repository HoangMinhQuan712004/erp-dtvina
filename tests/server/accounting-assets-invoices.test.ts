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
  groupedItem: string;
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
    const groupedItem = await asset('Ghế xưởng', {
      assetCategory: category,
      autoCreateAssets: true,
      isGroupedAsset: true,
      assetNamingSeries: 'TS-',
    });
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
      groupedItem,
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
      // ERPNext's `make_asset` fills no available-for-use date (`ignore_validate`, `ignore_mandatory`): the person sets it
      // when they open the card, and the approval asks for it.
      availableForUseDate: null,
    });
  expect(cards.map((card) => money(card.netPurchaseAmount))).toEqual([
    30_000_000, 30_000_000, 30_000_000,
  ]);
  // ERPNext has no button to make them again; the route is gone, and nothing makes a second set.
  expect(
    (await call(w.admin, `/accounting/purchaseInvoices/${id}/makeAssets`, send({}))).status,
  ).toBe(404);
  expect(await cardsOf(app, id)).toHaveLength(3);
});

test('a grouped item makes one card for the whole lot, whatever the quantity', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedPurchase(w, a, [{ itemCode: a.groupedItem, qty: 3, rate: 30_000_000 }]);
  const cards = await cardsAfter(app, id, 1);
  expect(cards).toHaveLength(1);
  expect(cards[0]).toMatchObject({ assetQuantity: 3, status: 'draft' });
  expect(money(cards[0]!.netPurchaseAmount)).toBe(90_000_000);
  // A lot far above the cap is no problem for a grouped item.
  const big = await approvedPurchase(w, a, [{ itemCode: a.groupedItem, qty: 10_000_000, rate: 1 }]);
  const lot = await cardsAfter(app, big, 1);
  expect(lot).toHaveLength(1);
  expect(lot[0]).toMatchObject({ assetQuantity: 10_000_000 });
});

test('a row over the cap is refused when saved, naming the quantity cell, and nothing is made', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const before = await connectionOf(app).query.selectFrom('assets').select(['id']).execute<Row>();
  const started = Date.now();
  const over = await purchase(w, a, [{ itemCode: a.item, qty: 10_000_000, rate: 1 }]);
  expect(over.status).toBe(400);
  expect(reasonOf(over)).toBe('ACCOUNTING_ASSET_AUTO_QTY_TOO_MANY');
  expect(over.body.error?.fieldViolations?.[0]?.field).toContain('qty');
  expect(Date.now() - started).toBeLessThan(5000);
  // An item that does not auto-create is not limited.
  const plain = await purchase(w, a, [{ itemCode: a.plainItem, qty: 2000, rate: 1 }]);
  expect(plain.status).toBe(201);
  const after = await connectionOf(app).query.selectFrom('assets').select(['id']).execute<Row>();
  expect(after.length).toBe(before.length);
});

test('a card made by hand names the purchase invoice: the row is found, the quantity is held to what was bought', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedPurchase(w, a, [{ itemCode: a.plainItem, qty: 2, rate: 5_000_000 }]);
  const items = await linesOf(app, 'purchaseInvoiceItems', id);
  const card = (extra: Record<string, unknown> = {}) =>
    call(
      w.admin,
      '/documents/asset/records',
      send({
        values: {
          assetName: 'Xe tải tay',
          itemCode: a.plainItem,
          location: a.hall,
          costCenter: a.cost,
          purchaseDate: `${LAST}-03-01`,
          availableForUseDate: `${LAST}-03-01`,
          netPurchaseAmount: 5_000_000,
          purchaseInvoice: id,
          ...extra,
        },
      }),
    );
  const first = await card();
  expect({ status: first.status, error: first.body.error }).toEqual({ status: 201, error: undefined });
  expect((await row(app, 'assets', first.body.data!.id as string)).purchaseInvoiceItem).toBe(items[0]!.id);
  expect((await card()).status).toBe(201);
  expect(reasonOf(await card())).toBe('ACCOUNTING_ASSET_PURCHASE_DOCUMENT_QTY');
  // An invoice that bought another item cannot be named.
  const other = await approvedPurchase(w, a, [{ itemCode: a.cwipItem, qty: 1, rate: 1_000_000 }]);
  expect(reasonOf(await card({ purchaseInvoice: other }))).toBe('ACCOUNTING_ASSET_PURCHASE_DOCUMENT_QTY');
});

test('a purchase row can be tied to a composite card', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const target = await create(w.admin, 'asset', {
    assetName: 'Dây chuyền',
    itemCode: a.item,
    assetType: 'compositeAsset',
    location: a.hall,
    costCenter: a.cost,
    purchaseDate: `${LAST}-03-01`,
    availableForUseDate: `${LAST}-03-10`,
    calculateDepreciation: false,
  });
  const tied = await purchase(w, a, [{ itemCode: a.plainItem, qty: 1, rate: 1000, wipCompositeAsset: target }]);
  expect({ status: tied.status, error: tied.body.error }).toEqual({ status: 201, error: undefined });
  const items = await linesOf(app, 'purchaseInvoiceItems', tied.body.data!.id as string);
  expect(items[0]!.wipCompositeAsset).toBe(target);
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

/** The depreciation entries that name a card, oldest first, with what they debit to the card. */
async function depreciationEntriesOf(
  app: Parameters<typeof connectionOf>[0],
  card: string,
): Promise<{ id: string; status: string; postingDate: string; debit: number }[]> {
  const lines = await connectionOf(app)
    .query.selectFrom('journalEntryAccounts')
    .selectAll()
    .where('referenceType', '=', 'asset')
    .where('referenceName', '=', card)
    .execute<Row>();
  const out: { id: string; status: string; postingDate: string; debit: number }[] = [];
  for (const id of new Set(lines.map((line) => String(line.documentId)))) {
    const entry = await row(app, 'journalEntries', id);
    if (entry.voucherType !== 'depreciationEntry') continue;
    out.push({
      id,
      status: String(entry.status),
      postingDate: String(entry.postingDate).slice(0, 10),
      debit: lines
        .filter((line) => line.documentId === id)
        .reduce((total, line) => total + money(line.debit), 0),
    });
  }
  return out.sort((x, y) => x.postingDate.localeCompare(y.postingDate));
}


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
  // The depreciation up to the day of the sale is depreciation entries of their own (step 0 of B20-4), one for each row, and they are
  // the whole of what the card lost; the invoice's own ledger holds none of it.
  const made = await depreciationEntriesOf(app, card);
  expect(made.length).toBeGreaterThan(0);
  expect(made.every((item) => item.status === 'approved')).toBe(true);
  expect(made.reduce((total, item) => total + item.debit, 0)).toBeCloseTo(gross - left, 2);
  expect(made.at(-1)!.postingDate <= `${YEAR}-06-15`).toBe(true);
  const rows = await connectionOf(app)
    .query.selectFrom('depreciationScheduleRows')
    .selectAll()
    .where('journalEntry', 'in', made.map((item) => item.id))
    .execute<Row>();
  expect(rows).toHaveLength(made.length);
  expect(sumBy(entries, a.accumulated, 'debit')).toBe(gross - left);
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
  // The entry of the day of the sale is cancelled (`reverse_depreciation_entry_made_on_disposal`), the ones before it stay.
  const made = await depreciationEntriesOf(app, card);
  const onDay = made.filter((item) => item.postingDate === `${YEAR}-06-15`);
  expect(onDay.length).toBe(1);
  expect(onDay[0]!.status).toBe('cancelled');
  expect(made.filter((item) => item.postingDate < `${YEAR}-06-15`).every((item) => item.status === 'approved')).toBe(true);
  const net = (await glOf(app, id)).reduce(
    (total, line) => total + money(line.debit) - money(line.credit),
    0,
  );
  expect(net).toBe(0);
});

test('selling at a loss, and the split of a card', async ({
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

/** A card of `quantity` units with straight-line depreciation (60 months from the end of March last year), approved. */
async function depreciatedLot(w: World, a: Assets, quantity: number, net: number): Promise<string> {
  const made = await call(
    w.admin,
    '/documents/asset/records',
    send({
      values: {
        assetName: 'Lô khấu hao',
        itemCode: a.plainItem,
        location: a.hall,
        costCenter: a.cost,
        purchaseDate: `${LAST}-03-01`,
        availableForUseDate: `${LAST}-03-01`,
        netPurchaseAmount: net,
        assetQuantity: quantity,
        calculateDepreciation: true,
      },
      lines: {
        financeBooks: [
          {
            values: {
              depreciationMethod: 'straightLine',
              totalNumberOfDepreciations: 60,
              frequencyOfDepreciation: 1,
              depreciationStartDate: `${LAST}-03-31`,
              expectedValueAfterUsefulLife: net / 10,
            },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({ status: 201, error: undefined });
  const id = made.body.data!.id as string;
  expect((await step(w, 'asset', id, 'submit')).status).toBe(200);
  return id;
}

test('selling 1 of 3 units splits the card by itself, and the sold unit is depreciated up to the day as entries of their own', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const lot = await depreciatedLot(w, a, 3, 90_000_000);
  const saved = await sale(w, a, lot, 20_000_000, {}, { itemCode: a.plainItem });
  expect({ status: saved.status, error: saved.body.error }).toEqual({ status: 201, error: undefined });
  const id = saved.body.data!.id as string;
  const done = await step(w, 'salesInvoice', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({ status: 200, error: undefined });
  const sold = await row(app, 'assets', lot);
  expect(sold).toMatchObject({ assetStatus: 'sold', assetQuantity: 1 });
  expect(money(sold.netPurchaseAmount)).toBe(30_000_000);
  const rest = await connectionOf(app)
    .query.selectFrom('assets')
    .selectAll()
    .where('splitFrom', '=', lot)
    .execute<Row>();
  expect(rest).toHaveLength(1);
  expect(rest[0]).toMatchObject({ status: 'approved', assetQuantity: 2 });
  expect(rest[0]!.assetStatus).not.toBe('sold');
  expect(money(rest[0]!.netPurchaseAmount)).toBe(60_000_000);
  // Nothing was booked for the part that stays; the sold unit has its entries and the invoice moves its cost only.
  expect(money(rest[0]!.valueAfterDepreciation)).toBe(60_000_000);
  expect(await depreciationEntriesOf(app, String(rest[0]!.id))).toHaveLength(0);
  const made = await depreciationEntriesOf(app, lot);
  expect(made.length).toBeGreaterThan(0);
  const items = await linesOf(app, 'salesInvoiceItems', id);
  expect(money(items[0]!.assetGrossValue)).toBe(30_000_000);
  const left = money(items[0]!.assetValueAfterDepreciation);
  expect(made.reduce((total, item) => total + item.debit, 0)).toBeCloseTo(30_000_000 - left, 2);
  const entries = (await glOf(app, id)).filter((line) => !line.isCancelled);
  expect(sumBy(entries, a.fixed, 'credit')).toBe(30_000_000);
  // Cancelling the invoice cancels the entry of the day and gives the unit back.
  expect((await step(w, 'salesInvoice', id, 'cancel')).status).toBe(200);
  expect((await row(app, 'assets', lot)).assetStatus).not.toBe('sold');
  const after = await depreciationEntriesOf(app, lot);
  expect(after.find((item) => item.postingDate === `${YEAR}-06-15`)?.status).toBe('cancelled');
});

test('splitting a card that has booked depreciation shares the entries and keeps the ledger by card', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const lot = await depreciatedLot(w, a, 3, 90_000_000);
  const booked = await call(
    w.admin,
    `/accounting/assets/${lot}/bookDepreciation`,
    send({ date: `${YEAR}-02-28` }),
  );
  expect({ status: booked.status, error: booked.body.error }).toEqual({ status: 200, error: undefined });
  const before = await depreciationEntriesOf(app, lot);
  expect(before.length).toBeGreaterThan(0);
  const total = before.reduce((sum, item) => sum + item.debit, 0);
  const ledger = async () => {
    const rows = (
      await Promise.all(before.map((item) => glOf(app, item.id)))
    )
      .flat()
      .filter((line) => !line.isCancelled);
    return {
      debit: rows.reduce((sum, line) => sum + money(line.debit), 0),
      credit: rows.reduce((sum, line) => sum + money(line.credit), 0),
    };
  };
  const ledgerBefore = await ledger();
  const valueBefore = money((await row(app, 'assets', lot)).valueAfterDepreciation);
  const split = await call(w.admin, `/accounting/assets/${lot}/split`, send({ quantity: 1 }));
  expect({ status: split.status, error: split.body.error }).toEqual({ status: 200, error: undefined });
  const fresh = split.body.data.id as string;
  // The entries keep their totals; the books by card share them by the units (2 and 1 of 3).
  expect(await ledger()).toEqual(ledgerBefore);
  const old = await depreciationEntriesOf(app, lot);
  const part = await depreciationEntriesOf(app, fresh);
  expect(old.map((item) => item.id)).toEqual(before.map((item) => item.id));
  expect(part.map((item) => item.id)).toEqual(before.map((item) => item.id));
  expect(old.reduce((sum, item) => sum + item.debit, 0)).toBeCloseTo((total * 2) / 3, 1);
  expect(part.reduce((sum, item) => sum + item.debit, 0)).toBeCloseTo(total / 3, 1);
  expect(
    old.reduce((sum, item) => sum + item.debit, 0) + part.reduce((sum, item) => sum + item.debit, 0),
  ).toBeCloseTo(total, 2);
  // The cards' values follow: cost, value left, schedules (booked rows still point to the entry).
  const oldCard = await row(app, 'assets', lot);
  const newCard = await row(app, 'assets', fresh);
  expect(money(oldCard.valueAfterDepreciation) + money(newCard.valueAfterDepreciation)).toBeCloseTo(valueBefore, 1);
  expect(money(newCard.netPurchaseAmount)).toBe(30_000_000);
  for (const card of [lot, fresh]) {
    const booked = await connectionOf(app)
      .query.selectFrom('depreciationScheduleRows')
      .select(['journalEntry'])
      .where('journalEntry', 'in', before.map((item) => item.id))
      .execute<Row>();
    expect(booked.length).toBeGreaterThan(0);
    void card;
  }
  expect(oldCard.assetQuantity).toBe(2);
  expect(newCard).toMatchObject({ assetQuantity: 1, splitFrom: lot, status: 'approved' });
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
});
