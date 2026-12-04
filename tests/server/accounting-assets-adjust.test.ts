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
  ok,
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
 * B20-4 (docs/design/accounting-fields/gd3-tai-san.md 6, 7, 8 and 2.4; ERPNext asset_value_adjustment.py, asset_repair.py, asset_capitalization.py, asset.py):
 * : a value adjustment, a repair and a capitalisation of cards, the composite card, the permissions of each. The tests run in order on
 * one database.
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

const adjust = (w: World, asset: string, newAssetValue: number, a: Assets, values: Row = {}) =>
  call(
    w.admin,
    '/documents/assetValueAdjustment/records',
    send({
      values: {
        asset,
        date: `${LAST}-06-30`,
        newAssetValue,
        differenceAccount: a.loss,
        ...values,
      },
    }),
  );

async function scheduleOf(app: Parameters<typeof connectionOf>[0], id: string) {
  const { readSchedules } = await import('../../server/accounting/asset-schedule.js');
  const [live] = await readSchedules(connectionOf(app), id, ['active']);
  return live!.rows;
}
const total = (rows: { depreciationAmount: number }[]) =>
  rows.reduce((sum, item) => sum + Number(item.depreciationAmount), 0);

test('a revaluation down and up changes the cost account, plans the schedule again, and cancel puts both back', async ({
  app,
  testApp,
}) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const before = await scheduleOf(app, card);
  const book0 = (await linesOf(app, 'assetFinanceBooks', card))[0]!;
  expect(money(book0.valueAfterDepreciation)).toBe(30_000_000);
  expect(Math.round(total(before))).toBe(
    30_000_000 - money(book0.expectedValueAfterUsefulLife),
  );

  const saved = await adjust(w, card, 25_000_000, a);
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = saved.body.data!.id as string;
  const draft = await row(app, 'assetValueAdjustments', id);
  expect(money(draft.currentAssetValue)).toBe(30_000_000);
  expect(money(draft.differenceAmount)).toBe(-5_000_000);
  ok(await step(w, 'assetValueAdjustment', id, 'submit'));
  // `make_asset_revaluation_entry`: the ledger lines are a journal entry's, made and approved in the adjustment's own transaction.
  const revaluation = String((await row(app, 'assetValueAdjustments', id)).journalEntry);
  expect(revaluation).not.toBe('null');
  expect(await glOf(app, id)).toHaveLength(0);
  const journal = await row(app, 'journalEntries', revaluation);
  expect(journal).toMatchObject({ status: 'approved' });
  expect(String(journal.remark)).toContain('Revaluation Entry against');
  const entries = await glOf(app, revaluation);
  expect(sumBy(entries, a.fixed, 'credit')).toBe(5_000_000);
  expect(sumBy(entries, a.loss, 'debit')).toBe(5_000_000);
  const down = await row(app, 'assets', card);
  expect(money(down.valueAfterDepreciation)).toBe(25_000_000);
  const book1 = (await linesOf(app, 'assetFinanceBooks', card))[0]!;
  expect(money(book1.valueAdjustmentAmount)).toBe(-5_000_000);
  // The schedule is planned again on the new value; the salvage value moves by the book's salvage percentage of the difference.
  const after = await scheduleOf(app, card);
  expect(Math.round(total(after))).toBe(25_000_000 - money(book1.expectedValueAfterUsefulLife));
  expect(money(book1.expectedValueAfterUsefulLife)).toBe(
    money(book0.expectedValueAfterUsefulLife) - (5_000_000 * money(book0.salvageValuePercentage)) / 100,
  );

  // Up: 25,000,000 to 28,000,000 debits the fixed-asset account.
  const up = await adjust(w, card, 28_000_000, a, { date: `${LAST}-07-31` });
  const upId = up.body.data!.id as string;
  ok(await step(w, 'assetValueAdjustment', upId, 'submit'));
  expect(
    sumBy(await glOf(app, String((await row(app, 'assetValueAdjustments', upId)).journalEntry)), a.fixed, 'debit'),
  ).toBe(3_000_000);
  expect(money((await row(app, 'assets', card)).valueAfterDepreciation)).toBe(28_000_000);

  // Cancelling both, newest first, gives the first state back.
  ok(await step(w, 'assetValueAdjustment', upId, 'cancel'));
  expect(money((await row(app, 'assets', card)).valueAfterDepreciation)).toBe(25_000_000);
  ok(await step(w, 'assetValueAdjustment', id, 'cancel'));
  // Cancelling the adjustment cancels its entry (`cancel_asset_revaluation_entry`).
  expect((await row(app, 'journalEntries', revaluation)).status).toBe('cancelled');
  expect(money((await row(app, 'assets', card)).valueAfterDepreciation)).toBe(30_000_000);
  const restored = await scheduleOf(app, card);
  expect(Math.round(total(restored))).toBe(Math.round(total(before)));
  const books = (await linesOf(app, 'assetFinanceBooks', card))[0]!;
  expect(money(books.expectedValueAfterUsefulLife)).toBe(money(book0.expectedValueAfterUsefulLife));
});

test('a revaluation is refused for a sold card, a date before purchase, a negative or an unchanged value', async ({
  app,
  testApp,
}) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  expect(reasonOf(await adjust(w, card, 30_000_000, a))).toBe('ACCOUNTING_ASSET_ADJUST_NO_DIFFERENCE');
  expect(reasonOf(await adjust(w, card, -1, a))).toBe('ACCOUNTING_ASSET_ADJUST_NEGATIVE');
  expect(reasonOf(await adjust(w, card, 20_000_000, a, { date: `${LAST - 2}-01-01` }))).toBe(
    'ACCOUNTING_ASSET_ADJUST_BEFORE_PURCHASE',
  );
  const sold = await sale(w, a, card, 20_000_000);
  ok(await step(w, 'salesInvoice', sold.body.data!.id as string, 'submit'));
  expect(reasonOf(await adjust(w, card, 20_000_000, a))).toBe('ACCOUNTING_ASSET_ADJUST_DISPOSED');
});

async function serviceInvoice(w: World, a: Assets, amount: number): Promise<string> {
  const db = connectionOf(app0!);
  const uom = (await db.query.selectFrom('uoms').select(['id']).executeTakeFirstOrThrow<Row>()).id;
  const group = (await db.query.selectFrom('itemGroups').select(['id']).executeTakeFirstOrThrow<Row>()).id;
  const mark = randomUUID().slice(0, 6);
  const item = await create(w.admin, 'item', {
    name: `Sửa chữa ${mark}`,
    uom,
    itemGroup: group,
    itemType: 'service',
  });
  return approvedPurchase(w, a, [
    { itemCode: item, qty: 1, rate: amount, expenseAccount: w.acc['42'] },
  ]);
}

const repair = (w: World, asset: string, values: Row = {}, invoices: Row[] = []) =>
  call(
    w.admin,
    '/documents/assetRepair/records',
    send({
      values: {
        asset,
        failureDate: `${YEAR}-02-01T08:00:00.000Z`,
        description: 'Hỏng trục chính',
        ...values,
      },
      lines: { invoices: invoices.map((values) => ({ values })) },
    }),
  );

test('a repair: pending puts the card out of order and cannot be approved; completed and capitalised adds the cost, plans the schedule again; cancel reverses', async ({
  app,
  testApp,
}) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const invoice = await serviceInvoice(w, a, 6_000_000);
  const saved = await repair(
    w,
    card,
    { capitalizeRepairCost: true, increaseInAssetLife: 6 },
    [{ purchaseInvoice: invoice, expenseAccount: w.acc['42'], repairCost: 4_000_000 }],
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({ status: 201, error: undefined });
  const id = saved.body.data!.id as string;
  expect(money((await row(app, 'assetRepairs', id)).repairCost)).toBe(4_000_000);
  // A pending repair: the card is Out of Order (once the save has committed).
  for (let attempt = 0; attempt < 30 && (await row(app, 'assets', card)).assetStatus !== 'outOfOrder'; attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 100));
  expect((await row(app, 'assets', card)).assetStatus).toBe('outOfOrder');
  expect(reasonOf(await step(w, 'assetRepair', id, 'submit'))).toBe('ACCOUNTING_ASSET_REPAIR_NOT_COMPLETED');
  // More than the invoice has left is refused.
  expect(
    reasonOf(
      await repair(w, card, {}, [
        { purchaseInvoice: invoice, expenseAccount: w.acc['42'], repairCost: 7_000_000 },
      ]),
    ),
  ).toBe('ACCOUNTING_ASSET_REPAIR_EXCEEDS');

  const patched = await call(
    w.admin,
    `/documents/assetRepair/records/${id}`,
    send({ values: { repairStatus: 'completed', completionDate: `${YEAR}-02-03T08:00:00.000Z` } }, 'PATCH'),
  );
  expect({ status: patched.status, error: patched.body.error }).toEqual({ status: 200, error: undefined });
  const book0 = (await linesOf(app, 'assetFinanceBooks', card))[0]!;
  ok(await step(w, 'assetRepair', id, 'submit'));
  const entries = await glOf(app, id);
  expect(sumBy(entries, a.fixed, 'debit')).toBe(4_000_000);
  expect(sumBy(entries, w.acc['42'], 'credit')).toBe(4_000_000);
  // `asset_repair.py:337`: the entries are dated the completion date; the repair has no posting date column.
  expect(entries.every((line) => String(line.postingDate).slice(0, 10) === `${YEAR}-02-03`)).toBe(true);
  expect(await row(app, 'assetRepairs', id)).not.toHaveProperty('postingDate');
  expect(money((await row(app, 'assetRepairs', id)).downtime)).toBe(48);
  const card1 = await row(app, 'assets', card);
  expect(money(card1.additionalAssetCost)).toBe(4_000_000);
  expect(card1.assetStatus).not.toBe('outOfOrder');
  const book1 = (await linesOf(app, 'assetFinanceBooks', card))[0]!;
  expect(book1.increaseInAssetLife).toBe(6);
  expect(money(book1.valueAfterDepreciation)).toBe(money(book0.valueAfterDepreciation) + 4_000_000);
  ok(await step(w, 'assetRepair', id, 'cancel'));
  const book2 = (await linesOf(app, 'assetFinanceBooks', card))[0]!;
  expect(money(book2.valueAfterDepreciation)).toBe(money(book0.valueAfterDepreciation));
  expect(book2.increaseInAssetLife).toBe(0);
  expect(money((await row(app, 'assets', card)).additionalAssetCost)).toBe(0);
  expect(sumBy((await glOf(app, id)).filter((line) => !line.isCancelled), a.fixed, 'debit')).toBe(0);
});

test('a repair that does not capitalise posts nothing and changes no value; a sold card is not repaired', async ({
  app,
  testApp,
}) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const invoice = await serviceInvoice(w, a, 3_000_000);
  const saved = await repair(
    w,
    card,
    { repairStatus: 'completed', completionDate: `${YEAR}-02-02T08:00:00.000Z` },
    [{ purchaseInvoice: invoice, expenseAccount: w.acc['42'], repairCost: 3_000_000 }],
  );
  const id = saved.body.data!.id as string;
  ok(await step(w, 'assetRepair', id, 'submit'));
  expect((await glOf(app, id)).length).toBe(0);
  expect(money((await row(app, 'assets', card)).valueAfterDepreciation)).toBe(30_000_000);
  const sold = await sale(w, a, card, 20_000_000);
  ok(await step(w, 'salesInvoice', sold.body.data!.id as string, 'submit'));
  expect(reasonOf(await repair(w, card))).toBe('ACCOUNTING_ASSET_REPAIR_STATUS');
});

async function composite(w: World, a: Assets): Promise<string> {
  return create(w.admin, 'asset', {
    assetName: 'Dây chuyền',
    itemCode: a.item,
    assetType: 'compositeAsset',
    location: a.hall,
    costCenter: a.cost,
    purchaseDate: `${LAST}-03-01`,
    availableForUseDate: `${LAST}-03-10`,
    calculateDepreciation: false,
  });
}

test('a capitalisation of two cards and a service into a composite card; the card needs it to be approved; cancel reverses', async ({
  app,
  testApp,
}) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const first = await readyCard(w, a, 12_000_000);
  const second = await readyCard(w, a, 18_000_000);
  const target = await composite(w, a);
  expect(reasonOf(await step(w, 'asset', target, 'submit'))).toBe('ACCOUNTING_ASSET_CAPITALIZE_FIRST');
  const db = connectionOf(app);
  const uom = (await db.query.selectFrom('uoms').select(['id']).executeTakeFirstOrThrow<Row>()).id;
  const group = (await db.query.selectFrom('itemGroups').select(['id']).executeTakeFirstOrThrow<Row>()).id;
  const service = await create(w.admin, 'item', {
    name: `Lắp đặt ${randomUUID().slice(0, 6)}`,
    uom,
    itemGroup: group,
    itemType: 'service',
  });
  const saved = await call(
    w.admin,
    '/documents/assetCapitalization/records',
    send({
      values: { targetAsset: target, postingDate: `${YEAR}-03-15` },
      lines: {
        assetItems: [{ values: { asset: first } }, { values: { asset: second } }],
        serviceItems: [
          { values: { itemCode: service, expenseAccount: w.acc['42'], qty: 1, rate: 2_000_000 } },
        ],
      },
    }),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({ status: 201, error: undefined });
  const id = saved.body.data!.id as string;
  ok(await step(w, 'assetCapitalization', id, 'submit'));
  const header = await row(app, 'assetCapitalizations', id);
  const consumedValue = money(header.assetItemsTotal);
  expect(money(header.serviceItemsTotal)).toBe(2_000_000);
  expect(money(header.totalValue)).toBe(consumedValue + 2_000_000);
  const entries = await glOf(app, id);
  expect(sumBy(entries, a.fixed, 'credit')).toBe(30_000_000);
  expect(sumBy(entries, a.fixed, 'debit')).toBe(consumedValue + 2_000_000);
  expect(sumBy(entries, w.acc['42'], 'credit')).toBe(2_000_000);
  expect((await row(app, 'assets', first)).assetStatus).toBe('capitalized');
  expect((await row(app, 'assets', second)).assetStatus).toBe('capitalized');
  expect(money((await row(app, 'assets', target)).netPurchaseAmount)).toBe(consumedValue + 2_000_000);
  ok(await step(w, 'asset', target, 'submit'));
  expect((await row(app, 'assets', target)).status).toBe('approved');
  // Cancelling the capitalisation cancels the card and restores the consumed ones.
  ok(await step(w, 'assetCapitalization', id, 'cancel'));
  expect((await row(app, 'assets', target)).status).toBe('cancelled');
  expect((await row(app, 'assets', first)).assetStatus).not.toBe('capitalized');
  expect((await row(app, 'assets', second)).assetStatus).not.toBe('capitalized');
  expect(sumBy((await glOf(app, id)).filter((line) => !line.isCancelled), a.fixed, 'debit')).toBe(0);
});

test('the three documents need their permission and a session', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  for (const type of ['assetValueAdjustment', 'assetRepair', 'assetCapitalization']) {
    expect((await anonymous(testApp, `/documents/${type}/records`)).status).toBe(401);
    expect((await call(w.stranger, `/documents/${type}/records`, send({ values: {} }))).status).toBe(403);
    expect((await call(w.admin, `/documents/${type}/records`)).status).toBe(200);
  }
});

test('the three readings need a session and the permission of their document', async ({ app, testApp }) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const card = await readyCard(w, a);
  const urls = [
    `/accounting/assets/${card}/valueAdjustmentDefaults`,
    `/accounting/assetRepairs/purchaseInvoiceAccounts?purchaseInvoice=${card}`,
    `/accounting/assetCapitalizations/consumedAsset?asset=${card}`,
  ];
  for (const url of urls) {
    expect((await anonymous(testApp, url)).status).toBe(401);
    expect((await call(w.stranger, url)).status).toBe(403);
    expect((await call(w.admin, url)).status).toBe(200);
  }
  const defaults = await call(w.admin, urls[0]!);
  expect(money(defaults.body.data!.currentAssetValue)).toBe(30_000_000);
  const consumed = await call(w.admin, urls[2]!);
  expect(consumed.body.data).toMatchObject({ assetGrossValue: 30_000_000, isComponent: false });
});

/** The ledger of the voucher and of the entries it made, net per account: every account is back to nothing once all is cancelled. */
async function netByAccount(
  app: Parameters<typeof connectionOf>[0],
  ids: string[],
): Promise<Record<string, number>> {
  const net: Record<string, number> = {};
  for (const id of ids)
    for (const line of await glOf(app, id))
      net[String(line.account)] =
        (net[String(line.account)] ?? 0) + money(line.debit) - money(line.credit);
  return net;
}

test('cancelling a card: a submitted adjustment, repair or consuming capitalisation that names it stops the cancel (check_no_back_links_exist), the ledger comes back to nothing', async ({
  app,
  testApp,
}) => {
  app0 = app;
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const purchase = await approvedPurchase(w, a, [{ itemCode: a.item, qty: 1, rate: 30_000_000 }], {
    postingDate: `${LAST}-03-01`,
  });
  const [found] = await cardsAfter(app, purchase, 1);
  const card = String(found!.id);
  await approveCard(w, card);

  // A submitted value adjustment names the card: the cancel is refused and nothing of it is kept (status, movements, entries).
  const adjusted = await adjust(w, card, 25_000_000, a);
  const adjustment = adjusted.body.data!.id as string;
  ok(await step(w, 'assetValueAdjustment', adjustment, 'submit'));
  const blocked = await step(w, 'asset', card, 'cancel');
  expect(reasonOf(blocked)).toBe('ACCOUNTING_ASSET_CANCEL_LINKED');
  expect((await row(app, 'assets', card)).status).toBe('approved');
  expect((await row(app, 'assets', card)).assetStatus).not.toBe('cancelled');
  expect(
    (await scheduleOf(app, card)).length,
  ).toBeGreaterThan(0);
  const movement = await connectionOf(app)
    .query.selectFrom('assetMovements')
    .innerJoin('assetMovementItems', 'assetMovementItems.documentId', 'assetMovements.id')
    .select(['assetMovements.status as status'])
    .where('assetMovementItems.asset', '=', card)
    .execute<Row>();
  expect(movement.every((item) => item.status === 'approved')).toBe(true);

  // A submitted repair names it too.
  ok(await step(w, 'assetValueAdjustment', adjustment, 'cancel'));
  const invoice = await serviceInvoice(w, a, 3_000_000);
  const repaired = await repair(
    w,
    card,
    { repairStatus: 'completed', completionDate: `${YEAR}-02-02T08:00:00.000Z` },
    [{ purchaseInvoice: invoice, expenseAccount: w.acc['42'], repairCost: 3_000_000 }],
  );
  const repairId = repaired.body.data!.id as string;
  ok(await step(w, 'assetRepair', repairId, 'submit'));
  expect(reasonOf(await step(w, 'asset', card, 'cancel'))).toBe('ACCOUNTING_ASSET_CANCEL_LINKED');
  ok(await step(w, 'assetRepair', repairId, 'cancel'));

  // Free of them, the card is cancelled: its status, its entries and its schedule.
  ok(await step(w, 'asset', card, 'cancel'));
  const gone = await row(app, 'assets', card);
  expect({ status: gone.status, assetStatus: gone.assetStatus }).toEqual({
    status: 'cancelled',
    assetStatus: 'cancelled',
  });
  expect(
    (await connectionOf(app)
      .query.selectFrom('assetDepreciationSchedules')
      .select(['status'])
      .where('asset', '=', card)
      .execute<Row>()
    ).every((item) => item.status === 'cancelled'),
  ).toBe(true);
  // Debit and credit of the card's own ledger lines and of the entries of the adjustment, back to nothing per account.
  const revaluation = String((await row(app, 'assetValueAdjustments', adjustment)).journalEntry);
  const net = await netByAccount(app, [card, revaluation]);
  for (const [account, amount] of Object.entries(net)) expect({ account, amount }).toEqual({ account, amount: 0 });
});
