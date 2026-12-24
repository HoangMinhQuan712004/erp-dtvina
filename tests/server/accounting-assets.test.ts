// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';

import {
  anonymous,
  call,
  connectionOf,
  create,
  knexOf,
  linesOf,
  reasonOf,
  row,
  send,
  step,
  test,
  world,
  TODAY,
  YEAR,
  type Row,
  type World,
} from './accounting-b13-world.js';
import { withItemCode } from './item-code';

/**
 * B20-1 (docs/design/accounting-fields/gd3-tai-san.md 1, 2, 3.1, 5; ERPNext assets/doctype asset, asset_category, asset_movement,
 * asset_shift_factor): the category and its rules, the item that is a fixed asset, the location tree, the card with the books it takes
 * from its category, the status, and the movement that sets the location and the custodian. The tests run in order on one database.
 */
const LAST = YEAR - 1;

interface Assets {
  category: string;
  plain: string;
  item: string;
  hall: string;
  yard: string;
  cost: string;
  fixed: string;
  accumulated: string;
  expense: string;
  book: Record<string, unknown>;
}
let made: Promise<Assets> | undefined;

const save = (w: World, type: string, body: Record<string, unknown>) =>
  call(w.admin, `/documents/${type}/records`, send(withItemCode(type, body)));
const refusal = async (
  w: World,
  type: string,
  body: Record<string, unknown>,
): Promise<string> => {
  const reply = await save(w, type, body);
  return reply.status === 201 ? 'saved' : String(reasonOf(reply));
};

function setup(w: World, app: Parameters<typeof connectionOf>[0]): Promise<Assets> {
  made ??= (async () => {
    const mark = randomUUID().slice(0, 6);
    const fixed = w.acc['121']!;
    const expense = w.acc['42']!;
    const accumulated = await create(w.admin, 'account', {
      name: `Hao mòn lũy kế ${mark}`,
      accountNumber: `122${mark.slice(0, 2)}`,
      parentAccount: w.acc['12'],
      accountType: 'accumulatedDepreciation',
    });
    const book = {
      depreciationMethod: 'straightLine',
      totalNumberOfDepreciations: 60,
      frequencyOfDepreciation: 1,
      salvageValuePercentage: 10,
    };
    const category = await create(
      w.admin,
      'assetCategory',
      { name: `Máy móc ${mark}` },
      {
        lines: {
          financeBooks: [{ values: book }],
          accounts: [
            {
              values: {
                fixedAssetAccount: fixed,
                accumulatedDepreciationAccount: accumulated,
                depreciationExpenseAccount: expense,
              },
            },
          ],
        },
      },
    );
    const plain = await create(
      w.admin,
      'assetCategory',
      { name: `Đất ${mark}`, nonDepreciableCategory: true },
      { lines: { accounts: [{ values: { fixedAssetAccount: fixed } }] } },
    );
    const uom = await create(w.admin, 'uom', { name: `Chiếc ${mark}` });
    const group = await create(w.admin, 'itemGroup', { name: `TSCĐ ${mark}` });
    const item = await create(w.admin, 'item', {
      name: `Máy cắt ${mark}`,
      uom,
      itemGroup: group,
      itemType: 'service',
      isFixedAsset: true,
      assetCategory: category,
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
    const yard = await create(w.admin, 'location', {
      name: `Sân ${mark}`,
      parentLocation: root.id,
    });
    const costRoot = await db.query
      .selectFrom('costCenters')
      .select(['id'])
      .where('isGroup', '=', true)
      .executeTakeFirstOrThrow<Row>();
    const cost = await create(w.admin, 'costCenter', {
      name: `[e2e] Trung tâm tài sản ${mark}`,
      parentCostCenter: costRoot.id,
      isGroup: false,
    });
    return {
      category,
      plain,
      item,
      hall,
      yard,
      cost,
      fixed,
      accumulated,
      expense,
      book,
    };
  })();
  return made;
}

const cardBody = (a: Assets, values: Record<string, unknown> = {}, lines?: unknown) => ({
  values: {
    assetName: 'Máy cắt CNC',
    itemCode: a.item,
    location: a.hall,
    costCenter: a.cost,
    purchaseDate: `${LAST}-03-01`,
    availableForUseDate: `${LAST}-03-10`,
    netPurchaseAmount: 100_000_000,
    calculateDepreciation: true,
    ...values,
  },
  ...(lines ? { lines } : {}),
});

test('the category checks its books and its accounts; the item that is a fixed asset needs a category and no stock', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const mark = randomUUID().slice(0, 6);
  const accounts = (values: Record<string, unknown>) => ({
    accounts: [{ values }],
  });
  // Account types (asset_category.py validate_account_types): the depreciation expense account is of type Depreciation.
  expect(
    await refusal(w, 'assetCategory', {
      values: { name: `Sai loại ${mark}` },
      lines: accounts({ fixedAssetAccount: a.expense }),
    }),
  ).toBe('ACCOUNTING_ASSET_CATEGORY_ACCOUNT_TYPE');
  // The accounts row is required.
  expect(
    await refusal(w, 'assetCategory', { values: { name: `Thiếu ${mark}` } }),
  ).toBe('ACCOUNTING_ASSET_CATEGORY_ACCOUNTS_REQUIRED');
  // A book row of the category: the count and the frequency are at least 1; the salvage percentage is 0 to 100.
  for (const [bad, reason] of [
    [{ totalNumberOfDepreciations: 0 }, 'ACCOUNTING_ASSET_CATEGORY_BOOK_COUNT'],
    [{ frequencyOfDepreciation: 0 }, 'ACCOUNTING_ASSET_CATEGORY_BOOK_FREQUENCY'],
    [{ salvageValuePercentage: 120 }, 'ACCOUNTING_ASSET_CATEGORY_BOOK_SALVAGE'],
  ] as const)
    expect(
      await refusal(w, 'assetCategory', {
        values: { name: `Sổ ${mark}` },
        lines: {
          ...accounts({ fixedAssetAccount: a.fixed }),
          financeBooks: [{ values: { ...a.book, ...bad } }],
        },
      }),
    ).toBe(reason);
  // The category that has an approved depreciating card cannot become non-depreciable: tested with the card below.
  const uom = await create(w.admin, 'uom', { name: `Cái ${mark}` });
  const group = await create(w.admin, 'itemGroup', { name: `Nhóm ${mark}` });
  const body = (values: Record<string, unknown>) => ({
    values: { name: `Hàng ${mark}${randomUUID().slice(0, 3)}`, uom, itemGroup: group, ...values },
  });
  // item.py validate_fixed_asset
  expect(
    await refusal(w, 'item', body({ isFixedAsset: true, itemType: 'goods', assetCategory: a.category })),
  ).toBe('ACCOUNTING_ITEM_ASSET_STOCK');
  expect(
    await refusal(w, 'item', body({ isFixedAsset: true, itemType: 'service' })),
  ).toBe('ACCOUNTING_ITEM_ASSET_CATEGORY_REQUIRED');
});

test('the shift factor is above zero and one of them is the default', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = randomUUID().slice(0, 6);
  expect(
    await refusal(w, 'assetShiftFactor', {
      values: { name: `Ca 0 ${mark}`, shiftFactor: 0 },
    }),
  ).toBe('ACCOUNTING_ASSET_SHIFT_FACTOR_VALUE');
  expect(
    await refusal(w, 'assetShiftFactor', {
      values: { name: `Ca ngày ${mark}`, shiftFactor: 1, isDefault: true },
    }),
  ).toBe('saved');
  expect(
    await refusal(w, 'assetShiftFactor', {
      values: { name: `Ca đêm ${mark}`, shiftFactor: 1.5, isDefault: true },
    }),
  ).toBe('ACCOUNTING_ASSET_SHIFT_FACTOR_DEFAULT');
  expect(
    await refusal(w, 'assetShiftFactor', {
      values: { name: `Ca đêm ${mark}`, shiftFactor: 1.5 },
    }),
  ).toBe('saved');
});

test('a card takes its category and its depreciation book from the item; the figures and the status are worked out', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const saved = await save(w, 'asset', cardBody(a));
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = saved.body.data!.id as string;
  const card = await row(app, 'assets', id);
  expect(card.assetCategory).toBe(a.category);
  expect(Number(card.totalAssetCost)).toBe(100_000_000);
  expect(Number(card.valueAfterDepreciation)).toBe(100_000_000);
  expect(card.assetStatus).toBe('draft');
  expect(card.defaultFinanceBook ?? null).toBe(null);
  // The one book row comes from the category: the salvage value is 10% of the net amount, the start is the end of the month.
  const books = await linesOf(app, 'assetFinanceBooks', id);
  expect(books).toHaveLength(1);
  expect(books[0]).toMatchObject({
    depreciationMethod: 'straightLine',
    totalNumberOfDepreciations: 60,
    frequencyOfDepreciation: 1,
  });
  expect(Number(books[0]!.expectedValueAfterUsefulLife)).toBe(10_000_000);
  expect(Number(books[0]!.valueAfterDepreciation)).toBe(100_000_000);
  // `get_item_details`: the category names no start date, so the row starts today (nowdate).
  expect(String(books[0]!.depreciationStartDate).slice(0, 10)).toBe(TODAY);
  // A row sent with no start date starts at the end of the month of the available-for-use date (set_depreciation_rate).
  const sent = await save(w, 'asset', cardBody(a, {}, { financeBooks: [{ values: a.book }] }));
  expect(sent.status).toBe(201);
  expect(
    String((await linesOf(app, 'assetFinanceBooks', sent.body.data!.id))[0]!.depreciationStartDate).slice(0, 10),
  ).toBe(`${LAST}-03-31`);
  // The schedule is B20-2's: its table exists now; the card made by this call has none stored until it is saved again.
  expect(
    await (await knexOf(app)).schema.hasTable('asset_depreciation_schedules'),
  ).toBe(true);
});

test('the rules of the card: the net amount, the dates, the category, the books and the cost centre', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const reasonOfCard = (values: Record<string, unknown>, lines?: unknown) =>
    refusal(w, 'asset', cardBody(a, values, lines));
  expect(await reasonOfCard({ netPurchaseAmount: 0 })).toBe(
    'ACCOUNTING_ASSET_NET_AMOUNT_REQUIRED',
  );
  expect(await reasonOfCard({ availableForUseDate: `${LAST}-02-01` })).toBe(
    'ACCOUNTING_ASSET_AVAILABLE_BEFORE_PURCHASE',
  );
  expect(await reasonOfCard({ availableForUseDate: null })).toBe(
    'ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED',
  );
  // A card whose category does not depreciate cannot calculate depreciation.
  const uom = await create(w.admin, 'uom', { name: `Lô ${randomUUID().slice(0, 6)}` });
  const group = await create(w.admin, 'itemGroup', {
    name: `Đất ${randomUUID().slice(0, 6)}`,
  });
  const land = await create(w.admin, 'item', {
    name: `Lô đất ${randomUUID().slice(0, 6)}`,
    uom,
    itemGroup: group,
    itemType: 'service',
    isFixedAsset: true,
    assetCategory: a.plain,
  });
  expect(await reasonOfCard({ itemCode: land })).toBe('ACCOUNTING_ASSET_NON_DEPRECIABLE');
  expect(await reasonOfCard({ itemCode: land, calculateDepreciation: false })).toBe('saved');
  // A plain item is not a fixed asset.
  expect(await reasonOfCard({ itemCode: w.item })).toBe('ACCOUNTING_ASSET_ITEM_NOT_FIXED');
  // The salvage value must be below the net amount; the book start cannot be before the purchase.
  expect(
    await reasonOfCard(
      {},
      {
        financeBooks: [
          {
            values: {
              ...a.book,
              expectedValueAfterUsefulLife: 100_000_000,
            },
          },
        ],
      },
    ),
  ).toBe('ACCOUNTING_ASSET_BOOK_SALVAGE_TOO_HIGH');
  expect(
    await reasonOfCard(
      {},
      {
        financeBooks: [
          { values: { ...a.book, depreciationStartDate: `${LAST}-02-28` } },
        ],
      },
    ),
  ).toBe('ACCOUNTING_ASSET_BOOK_START_BEFORE_PURCHASE');
  expect(
    await reasonOfCard(
      {},
      { financeBooks: [{ values: { ...a.book, totalNumberOfDepreciations: 0 } }] },
    ),
  ).toBe('ACCOUNTING_ASSET_BOOK_COUNT');
  // Several rows need distinct books (the same book twice is refused).
  const bookId = await create(w.admin, 'financeBook', {
    name: `[e2e] Sổ thuế ${randomUUID().slice(0, 6)}`,
  });
  const row1 = { values: { ...a.book, financeBook: bookId } };
  expect(await reasonOfCard({}, { financeBooks: [row1, row1] })).toBe(
    'ACCOUNTING_ASSET_FINANCE_BOOK_DUPLICATE',
  );
  // A group cost centre cannot be used.
  const costRoot = await connectionOf(app)
    .query.selectFrom('costCenters')
    .select(['id'])
    .where('isGroup', '=', true)
    .executeTakeFirstOrThrow<Row>();
  expect(await reasonOfCard({ costCenter: costRoot.id })).toBe(
    'ACCOUNTING_ASSET_COST_CENTER_GROUP',
  );
});

test('approving a card sets its status and records the first movement; cancelling it cancels the movements', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const saved = await save(w, 'asset', cardBody(a));
  const id = saved.body.data!.id as string;
  const done = await step(w, 'asset', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const card = await row(app, 'assets', id);
  expect(card.status).toBe('approved');
  expect(card.assetStatus).toBe('submitted');
  expect(card.location).toBe(a.hall);
  // The Receipt movement of the first location, dated the purchase date.
  const movements = await connectionOf(app)
    .query.selectFrom('assetMovements')
    .innerJoin('assetMovementItems', 'assetMovementItems.documentId', 'assetMovements.id')
    .select(['assetMovements.id', 'assetMovements.purpose', 'assetMovements.status', 'assetMovementItems.targetLocation'])
    .where('assetMovementItems.asset', '=', id)
    .execute<Row>();
  expect(movements).toHaveLength(1);
  expect(movements[0]).toMatchObject({
    purpose: 'receipt',
    status: 'approved',
    targetLocation: a.hall,
  });

  // The category cannot become non-depreciable while this card is being depreciated.
  const category = await call(
    w.admin,
    `/documents/assetCategory/records/${a.category}`,
    send({ values: { nonDepreciableCategory: true } }, 'PATCH'),
  );
  expect(reasonOf(category)).toBe('ACCOUNTING_ASSET_CATEGORY_NON_DEPRECIABLE');

  // A transfer moves the card; a wrong source, the same place and an earlier date are refused.
  const move = (values: Record<string, unknown>, item: Record<string, unknown>) =>
    save(w, 'assetMovement', {
      values: { purpose: 'transfer', transactionDate: new Date().toISOString(), ...values },
      lines: { assets: [{ values: { asset: id, ...item } }] },
    });
  expect(reasonOf(await move({}, { sourceLocation: a.yard, targetLocation: a.hall }))).toBe(
    'ACCOUNTING_ASSET_MOVEMENT_SOURCE_LOCATION_WRONG',
  );
  expect(reasonOf(await move({}, { targetLocation: a.hall }))).toBe(
    'ACCOUNTING_ASSET_MOVEMENT_SAME_LOCATION',
  );
  expect(reasonOf(await move({}, {}))).toBe('ACCOUNTING_ASSET_MOVEMENT_TARGET_LOCATION');
  expect(
    reasonOf(
      await move({ transactionDate: `${LAST - 5}-01-01T00:00:00.000Z` }, { targetLocation: a.yard }),
    ),
  ).toBe('ACCOUNTING_ASSET_MOVEMENT_DATE_BEFORE');
  const moved = await move({}, { targetLocation: a.yard });
  expect(moved.status).toBe(201);
  const movedId = moved.body.data!.id as string;
  // The source location is the card's current one.
  const lines = await linesOf(app, 'assetMovementItems', movedId);
  expect(lines[0]!.sourceLocation).toBe(a.hall);
  expect((await step(w, 'assetMovement', movedId, 'submit')).status).toBe(200);
  expect((await row(app, 'assets', id)).location).toBe(a.yard);
  // The list's card on a phone: the machines of each movement and its places, in one read for the page.
  const cards = await call(w.admin, `/assets/movement-cards?ids=${movedId},none`);
  expect(cards.status).toBe(200);
  expect(cards.body.data).toEqual([
    expect.objectContaining({ id: movedId, from: expect.any(String), to: expect.any(String) }),
  ]);
  expect((await anonymous(testApp, `/assets/movement-cards?ids=${movedId}`)).status).toBe(401);
  expect((await call(w.stranger, `/assets/movement-cards?ids=${movedId}`)).body.data).toEqual([]);
  // Cancelling the transfer puts the card back to the location of the latest movement left.
  expect((await step(w, 'assetMovement', movedId, 'cancel')).status).toBe(200);
  expect((await row(app, 'assets', id)).location).toBe(a.hall);

  // Cancelling the card cancels its movements and the status says so.
  const cancelled = await step(w, 'asset', id, 'cancel');
  expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await row(app, 'assets', id)).assetStatus).toBe('cancelled');
  const left = await connectionOf(app)
    .query.selectFrom('assetMovements')
    .innerJoin('assetMovementItems', 'assetMovementItems.documentId', 'assetMovements.id')
    .select(['assetMovements.status'])
    .where('assetMovementItems.asset', '=', id)
    .execute<Row>();
  expect(left.every((movement) => movement.status === 'cancelled')).toBe(true);
  // A cancelled card cannot be moved.
  expect(reasonOf(await move({}, { targetLocation: a.yard }))).toBe(
    'ACCOUNTING_ASSET_MOVEMENT_ASSET_STATE',
  );
});

test('the defaults of a new card and who may ask: anonymous 401, a person with no role 403, the administrator 200', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const url = `/assets/defaults?itemCode=${a.item}&netPurchaseAmount=50000000`;
  expect((await anonymous(testApp, url)).status).toBe(401);
  expect((await call(w.stranger, url)).status).toBe(403);
  const reply = await call(w.admin, url);
  expect(reply.status).toBe(200);
  expect(reply.body.data).toMatchObject({
    itemCode: a.item,
    assetCategory: a.category,
    nonDepreciableCategory: false,
    calculateDepreciation: true,
  });
  const books = (reply.body.data as Row).financeBooks as Row[];
  expect(books).toHaveLength(1);
  expect(Number(books[0]!.expectedValueAfterUsefulLife)).toBe(5_000_000);
  // An item that is not a fixed asset is refused; so is one that does not exist.
  expect((await call(w.admin, `/assets/defaults?itemCode=${w.item}`)).status).toBe(400);
  expect((await call(w.admin, '/assets/defaults?itemCode=none')).status).toBe(404);
  // The documents are read and written through the document routes: anonymous and no role are refused there too.
  expect((await anonymous(testApp, '/documents/asset/records')).status).toBe(401);
  expect((await call(w.stranger, '/documents/asset/records', send(cardBody(a)))).status).toBe(403);
  expect(
    (await call(w.stranger, '/documents/assetMovement/records', send({ values: {} }))).status,
  ).toBe(403);
});
