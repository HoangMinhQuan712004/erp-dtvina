// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import ExcelJS from 'exceljs';
import { expect, vi } from 'vitest';

import {
  anonymous,
  call,
  connectionOf,
  create,
  ok,
  send,
  step,
  test,
  world,
  YEAR,
  PASSWORD,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B20-R (gd3-tai-san.md 13; ERPNext fixed_asset_register, asset_depreciation_ledger, asset_depreciations_and_balances): the three asset
 * reports on a small set of cards whose figures are worked out by hand from the schedules and the ledger.
 *
 *   A  100,000,000, salvage 10,000,000, 60 periods from 31 March LAST: 1,500,000 a period. Three periods booked (4,500,000), then a
 *      revaluation on 30 June LAST down to 90,500,000 (a credit of 5,000,000 on the fixed-asset account).
 *   B  30,000,000, 60 periods, 450,000 a period; scrapped on 15 August LAST: the five periods up to July (2,250,000) and the 15 days of August the scrap books by
 *      the day (450,000 x 15 / 31 = 217,742), 2,467,742 in all.
 *   C  12,000,000 bought on 15 January LAST, an existing asset with 2,000,000 depreciated before, in another category and location.
 */
vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

const LAST = YEAR - 1;
const BASE = '/accounting/reports/assets';
const mark = randomUUID().slice(0, 6);

interface Data {
  a: string;
  b: string;
  c: string;
  numbers: Record<string, string>;
  cat1: string;
  cat2: string;
  cost1: string;
  cost2: string;
  hall1: string;
  hall2: string;
  viewer: Awaited<ReturnType<typeof signIn>>;
}
let made: Promise<Data> | undefined;

const post = (w: World, url: string, body: unknown, session = w.admin) =>
  call(session, `${BASE}/${url}`, send(body));
const read = async (
  w: World,
  url: string,
  body: unknown = {},
): Promise<Row> => {
  const reply = await post(w, url, body);
  ok(reply);
  return reply.body.data as Row;
};
const num = (value: unknown): number => Number(value);

async function setup(
  w: World,
  app: Parameters<typeof connectionOf>[0],
  testApp: Parameters<typeof signIn>[0],
): Promise<Data> {
  made ??= (async () => {
    const db = connectionOf(app);
    const accountRoot = (rootType: string) =>
      db.query
        .selectFrom('accounts')
        .select(['id'])
        .where('rootType', '=', rootType)
        .where('isGroup', '=', true)
        .executeTakeFirstOrThrow<Row>()
        .then((found) => String(found.id));
    const account = (
      name: string,
      number: string,
      parent: string,
      accountType?: string,
    ) =>
      create(w.admin, 'account', {
        name: `${name} ${mark}`,
        accountNumber: `${number}${mark.slice(0, 2)}`,
        parentAccount: parent,
        ...(accountType ? { accountType } : {}),
      });
    const accumulated = await account(
      'Hao mòn lũy kế',
      '122',
      w.acc['12']!,
      'accumulatedDepreciation',
    );
    const fixed = await account(
      'TSCĐ hữu hình',
      '211',
      w.acc['12']!,
      'fixedAsset',
    );
    const gain = await account(
      'Thu nhập thanh lý',
      '711',
      await accountRoot('income'),
    );
    const loss = await account(
      'Chi phí thanh lý',
      '811',
      await accountRoot('expense'),
    );
    const book = {
      depreciationMethod: 'straightLine',
      totalNumberOfDepreciations: 60,
      frequencyOfDepreciation: 1,
      salvageValuePercentage: 10,
    };
    const category = (name: string) =>
      create(
        w.admin,
        'assetCategory',
        { name: `${name} ${mark}` },
        {
          lines: {
            financeBooks: [{ values: book }],
            accounts: [
              {
                values: {
                  fixedAssetAccount: fixed,
                  accumulatedDepreciationAccount: accumulated,
                  depreciationExpenseAccount: w.acc['42'],
                },
              },
            ],
          },
        },
      );
    const cat1 = await category('Máy móc');
    const cat2 = await category('Thiết bị văn phòng');
    const uom = await create(w.admin, 'uom', { name: `Chiếc ${mark}` });
    const group = await create(w.admin, 'itemGroup', { name: `TSCĐ ${mark}` });
    const item = (name: string, assetCategory: string) =>
      create(w.admin, 'item', {
        name: `${name} ${mark}`,
        uom,
        itemGroup: group,
        itemType: 'service',
        isFixedAsset: true,
        assetCategory,
      });
    const item1 = await item('Máy cắt', cat1);
    const item2 = await item('Máy in', cat2);
    const root = await db.query
      .selectFrom('locations')
      .select(['id'])
      .where('parentLocation', 'is', null)
      .executeTakeFirstOrThrow<Row>();
    const hall1 = await create(w.admin, 'location', {
      name: `[e2e] Xưởng ${mark}`,
      parentLocation: root.id,
    });
    const hall2 = await create(w.admin, 'location', {
      name: `[e2e] Văn phòng ${mark}`,
      parentLocation: root.id,
    });
    const costRoot = await db.query
      .selectFrom('costCenters')
      .select(['id'])
      .where('isGroup', '=', true)
      .executeTakeFirstOrThrow<Row>();
    const cost = (name: string) =>
      create(w.admin, 'costCenter', {
        name: `[e2e] ${name} ${mark}`,
        parentCostCenter: costRoot.id,
        isGroup: false,
      });
    const cost1 = await cost('Sản xuất');
    const cost2 = await cost('Hành chính');
    expect(
      (
        await call(
          w.admin,
          '/accounting/company',
          send(
            {
              disposalGainAccount: gain,
              disposalLossAccount: loss,
              depreciationCostCenter: cost1,
            },
            'PUT',
          ),
        )
      ).status,
    ).toBe(200);

    const card = async (values: Row, books = true): Promise<string> => {
      const saved = await call(
        w.admin,
        '/documents/asset/records',
        send({
          values: {
            location: hall1,
            costCenter: cost1,
            calculateDepreciation: true,
            ...values,
          },
          ...(books
            ? {
                lines: {
                  financeBooks: [
                    {
                      values: {
                        ...book,
                        depreciationStartDate: `${LAST}-03-31`,
                        expectedValueAfterUsefulLife:
                          (num(values.netPurchaseAmount) * 10) / 100,
                      },
                    },
                  ],
                },
              }
            : {}),
        }),
      );
      ok(saved);
      const id = saved.body.data!.id as string;
      ok(await step(w, 'asset', id, 'submit'));
      return id;
    };
    const a = await card({
      assetName: `Máy cắt A ${mark}`,
      itemCode: item1,
      purchaseDate: `${LAST}-03-01`,
      availableForUseDate: `${LAST}-03-01`,
      netPurchaseAmount: 100_000_000,
    });
    const b = await card({
      assetName: `Máy cắt B ${mark}`,
      itemCode: item1,
      purchaseDate: `${LAST}-03-01`,
      availableForUseDate: `${LAST}-03-01`,
      netPurchaseAmount: 30_000_000,
    });
    const c = await card(
      {
        assetName: `Máy in C ${mark}`,
        itemCode: item2,
        location: hall2,
        costCenter: cost2,
        assetType: 'existingAsset',
        calculateDepreciation: false,
        purchaseDate: `${LAST}-01-15`,
        availableForUseDate: `${LAST}-01-15`,
        netPurchaseAmount: 12_000_000,
        openingAccumulatedDepreciation: 2_000_000,
      },
      false,
    );

    const { readSchedules } =
      await import('../../server/accounting/asset-schedule.js');
    const bookRows = async (asset: string, count: number): Promise<void> => {
      const [live] = await readSchedules(db, asset, ['active']);
      for (const rowOf of live!.rows.slice(0, count))
        ok(
          await call(
            w.admin,
            `/accounting/assets/${asset}/bookDepreciation`,
            send({ rowId: rowOf.id }),
          ),
        );
    };
    await bookRows(a, 3);
    await bookRows(b, 2);
    const adjusted = await call(
      w.admin,
      '/documents/assetValueAdjustment/records',
      send({
        values: {
          asset: a,
          date: `${LAST}-06-30`,
          newAssetValue: 90_500_000,
          differenceAccount: loss,
        },
      }),
    );
    ok(adjusted);
    ok(
      await step(
        w,
        'assetValueAdjustment',
        adjusted.body.data!.id as string,
        'submit',
      ),
    );
    ok(
      await call(
        w.admin,
        `/accounting/assets/${b}/scrap`,
        send({ date: `${LAST}-08-15` }),
      ),
    );

    const numbers: Record<string, string> = {};
    for (const [key, id] of Object.entries({ a, b, c }))
      numbers[key] = String(
        (
          await db.query
            .selectFrom('assets')
            .select(['number'])
            .where('id', '=', id)
            .executeTakeFirstOrThrow<Row>()
        ).number,
      );

    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'assetReportViewer',
      grants: [
        {
          resource: { type: 'settings', id: 'accounting.reports' },
          actions: [{ action: 'view' }],
        },
      ] as never,
    });
    const username = `viewer${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const response = await w.admin.fetch(
      '/users',
      send({
        name: 'viewer',
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(response.status).toBe(201);
    const { data } = (await response.json()) as { data: { id: string } };
    await authz.permissionSets.assign({
      permissionSet: 'assetReportViewer',
      subject: { type: 'user', id: data.id },
    });
    const viewer = await signIn(testApp, { username, password: PASSWORD });
    return { a, b, c, numbers, cat1, cat2, cost1, cost2, hall1, hall2, viewer };
  })();
  return made;
}

test('the register lists the cards of the three, with the depreciation of the ledger and the revaluation', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const result = await read(w, 'register', {
    status: '',
    costCenters: [d.cost1, d.cost2],
  });
  const rows = result.rows as Row[];
  const by = (id: string) => rows.find((row) => row.asset === id)!;
  expect(rows).toHaveLength(3);
  expect(num(by(d.a).netPurchaseAmount)).toBe(100_000_000);
  expect(num(by(d.a).depreciatedAmount)).toBe(4_500_000);
  // 100,000,000 - 0 - 4,500,000 + (-5,000,000)
  expect(num(by(d.a).assetValue)).toBe(90_500_000);
  expect(by(d.a).assetCategory.id).toBe(d.cat1);
  expect(by(d.a).costCenter.id).toBe(d.cost1);
  expect(by(d.a).location.id).toBe(d.hall1);
  expect(by(d.a).purchaseDate).toBe(`${LAST}-03-01`);
  // Scrapped by the end of an unbounded period: no value, but its depreciation stays.
  expect(num(by(d.b).assetValue)).toBe(0);
  expect(num(by(d.b).depreciatedAmount)).toBe(2_467_742);
  expect(num(by(d.c).netPurchaseAmount)).toBe(12_000_000);
  expect(num(by(d.c).openingAccumulatedDepreciation)).toBe(2_000_000);
  expect(num(by(d.c).assetValue)).toBe(10_000_000);
  expect(result.total).toMatchObject({
    netPurchaseAmount: 142_000_000,
    openingAccumulatedDepreciation: 2_000_000,
    depreciatedAmount: 6_967_742,
    assetValue: 100_500_000,
  });
  expect(result).toMatchObject({ count: 3, page: 1, pageCount: 1 });
  // The chart: the months from the first to the last purchase; the cards of one month add up.
  const chart = result.chart as {
    labels: string[];
    assetValue: number[];
    depreciatedAmount: number[];
  };
  expect(chart.labels[0]).toBe(`${LAST}-01`);
  expect(chart.labels.at(-1)).toBe(`${LAST}-03`);
  expect(chart.assetValue[0]).toBe(10_000_000);
  expect(chart.assetValue.at(-1)).toBe(90_500_000);
  expect(chart.depreciatedAmount.at(-1)).toBe(6_967_742);
});

test('the register filters: status, category, cost centre, the existing assets, the period and the dates they are read by', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const both = [d.cost1, d.cost2];
  const ids = async (body: Row): Promise<string[]> =>
    ((await read(w, 'register', { costCenters: both, ...body })).rows as Row[])
      .map((row) => String(row.asset))
      .sort();
  expect(await ids({ status: 'inLocation' })).toEqual([d.a, d.c].sort());
  expect(await ids({ status: 'disposed' })).toEqual([d.b]);
  expect(await ids({ status: '', assetCategory: d.cat2 })).toEqual([d.c]);
  expect(await ids({ status: '', costCenters: [d.cost2] })).toEqual([d.c]);
  expect(await ids({ status: '', onlyExistingAssets: true })).toEqual([d.c]);
  // A date range over the purchase date: the ledger and the revaluation are cut to it too.
  const march = await read(w, 'register', {
    status: '',
    costCenters: both,
    filterBasedOn: 'dateRange',
    fromDate: `${LAST}-03-01`,
    toDate: `${LAST}-03-31`,
  });
  const inMarch = march.rows as Row[];
  expect(inMarch.map((row) => row.asset).sort()).toEqual([d.a, d.b].sort());
  const marchA = inMarch.find((row) => row.asset === d.a)!;
  expect(num(marchA.depreciatedAmount)).toBe(1_500_000);
  expect(num(marchA.assetValue)).toBe(98_500_000);
  // B is scrapped after the end of the range: still worth its cost less March's depreciation.
  expect(num(inMarch.find((row) => row.asset === d.b)!.assetValue)).toBe(
    30_000_000 - 450_000,
  );
  // The same cards by the day they became available.
  const available = await read(w, 'register', {
    status: '',
    costCenters: both,
    filterBasedOn: 'dateRange',
    dateBasedOn: 'availableForUseDate',
    fromDate: `${LAST}-01-01`,
    toDate: `${LAST}-02-28`,
  });
  expect((available.rows as Row[]).map((row) => row.asset)).toEqual([d.c]);
  // A fiscal year.
  const year = (await call(w.admin, '/accounting/reports/defaults')).body.data
    .fiscalYear as Row | null;
  if (year) {
    const read1 = await read(w, 'register', {
      status: '',
      costCenters: both,
      filterBasedOn: 'fiscalYear',
    });
    expect(read1.from).toBe(year.start);
    expect(read1.to).toBe(year.end);
  }
});

test('the register grouped by category and by location adds the cards of a group', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const byCategory = await read(w, 'register', {
    status: '',
    costCenters: [d.cost1, d.cost2],
    groupBy: 'assetCategory',
  });
  const groups = byCategory.rows as Row[];
  const one = groups.find((row) => row.assetCategory.id === d.cat1)!;
  expect(one).toMatchObject({ asset: null, assets: 2 });
  expect(num(one.netPurchaseAmount)).toBe(130_000_000);
  expect(num(one.depreciatedAmount)).toBe(6_967_742);
  expect(num(one.assetValue)).toBe(90_500_000);
  expect(
    num(groups.find((row) => row.assetCategory.id === d.cat2)!.assetValue),
  ).toBe(10_000_000);
  expect(byCategory.chart).toBeNull();
  const byLocation = await read(w, 'register', {
    status: '',
    costCenters: [d.cost1, d.cost2],
    groupBy: 'location',
  });
  expect(
    (byLocation.rows as Row[]).find((row) => row.location.id === d.hall2),
  ).toMatchObject({ assets: 1 });
});

test('the register is cut into pages and the total is of every page', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const body = { status: '', costCenters: [d.cost1, d.cost2], limit: 2 };
  const first = await read(w, 'register', body);
  const second = await read(w, 'register', { ...body, page: 2 });
  expect(first).toMatchObject({ count: 3, page: 1, pageCount: 2 });
  expect((first.rows as Row[]).length).toBe(2);
  expect((second.rows as Row[]).length).toBe(1);
  expect(second.page).toBe(2);
  expect(num((second.total as Row).netPurchaseAmount)).toBe(142_000_000);
  // A page past the last one is the last one.
  expect((await read(w, 'register', { ...body, page: 9 })).page).toBe(2);
});

test('the depreciation ledger runs the accumulated depreciation and the value after it, card by card', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const result = await read(w, 'depreciationLedger', {
    from: `${LAST}-01-01`,
    to: `${LAST}-12-31`,
    costCenters: [d.cost1],
  });
  const rows = result.rows as Row[];
  const of = (id: string) => rows.filter((row) => row.asset === id);
  expect(of(d.a).map((row) => row.depreciationDate)).toEqual([
    `${LAST}-03-31`,
    `${LAST}-04-30`,
    `${LAST}-05-31`,
  ]);
  expect(of(d.a).map((row) => num(row.accumulatedDepreciationAmount))).toEqual([
    1_500_000, 3_000_000, 4_500_000,
  ]);
  expect(of(d.a).map((row) => num(row.openingAccumulatedDepreciation))).toEqual(
    [0, 1_500_000, 3_000_000],
  );
  // The revaluation of 30 June is after the last of the three: the value is the cost less what was depreciated.
  expect(of(d.a).map((row) => num(row.valueAfterDepreciation))).toEqual([
    98_500_000, 97_000_000, 95_500_000,
  ]);
  expect(of(d.b).map((row) => num(row.accumulatedDepreciationAmount))).toEqual([
    450_000, 900_000, 1_350_000, 1_800_000, 2_250_000, 2_467_742,
  ]);
  // The scrap entry of the card is not a cost adjustment.
  expect(num(of(d.b).at(-1)!.valueAfterDepreciation)).toBe(
    30_000_000 - 2_467_742,
  );
  expect(of(d.a)[0]).toMatchObject({
    number: d.numbers.a,
    status: 'partiallyDepreciated',
    depreciationEntry: expect.objectContaining({ id: expect.any(String) }),
  });
  expect(of(d.a)[0]!.assetCategory).toMatchObject({ id: d.cat1 });
  expect(result.total).toEqual({ depreciationAmount: 4_500_000 + 2_467_742 });
  expect(result.count).toBe(9);
  // A period that opens in April starts from what was depreciated before it.
  const april = (
    await read(w, 'depreciationLedger', {
      from: `${LAST}-04-01`,
      to: `${LAST}-12-31`,
      asset: d.a,
    })
  ).rows as Row[];
  expect(april.map((row) => num(row.openingAccumulatedDepreciation))).toEqual([
    1_500_000, 3_000_000,
  ]);
  expect(april.map((row) => num(row.accumulatedDepreciationAmount))).toEqual([
    3_000_000, 4_500_000,
  ]);
  // After the revaluation the value of a later row counts it.
  const later = await read(w, 'depreciationLedger', {
    from: `${LAST}-01-01`,
    to: `${LAST}-12-31`,
    asset: d.a,
  });
  expect((later.rows as Row[]).length).toBe(3);
  // Filters: the category, the cost centre (as given, no branch), nothing in the range.
  expect(
    (
      await read(w, 'depreciationLedger', {
        from: `${LAST}-01-01`,
        to: `${LAST}-12-31`,
        assetCategory: d.cat2,
      })
    ).rows as Row[],
  ).toEqual([]);
  expect(
    (
      await read(w, 'depreciationLedger', {
        from: `${LAST}-01-01`,
        to: `${LAST}-12-31`,
        costCenters: [d.cost2],
      })
    ).count,
  ).toBe(0);
  expect(
    (
      await read(w, 'depreciationLedger', {
        from: `${YEAR + 5}-01-01`,
        to: `${YEAR + 5}-12-31`,
      })
    ).count,
  ).toBe(0);
  const paged = await read(w, 'depreciationLedger', {
    from: `${LAST}-01-01`,
    to: `${LAST}-12-31`,
    costCenters: [d.cost1],
    limit: 5,
    page: 2,
  });
  expect(paged).toMatchObject({ page: 2, pageCount: 2, count: 9 });
  expect((paged.rows as Row[]).length).toBe(4);
});

test('depreciations and balances by category: the value and the accumulated depreciation at both ends of the year', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const result = await read(w, 'balances', {
    from: `${LAST}-01-01`,
    to: `${LAST}-12-31`,
  });
  expect(result.dayBeforeFrom).toBe(`${LAST - 1}-12-31`);
  const rows = result.rows as Row[];
  const one = rows.find((row) => (row.assetCategory as Row).id === d.cat1)!;
  const two = rows.find((row) => (row.assetCategory as Row).id === d.cat2)!;
  expect(one).toMatchObject({
    valueAsOnFromDate: 0,
    valueOfNewPurchase: 130_000_000,
    valueOfSoldAsset: 0,
    valueOfScrappedAsset: 30_000_000,
    valueOfCapitalizedAsset: 0,
    adjustmentDuringPeriod: -5_000_000,
    valueAsOnToDate: 95_000_000,
    accumulatedDepreciationAsOnFromDate: 0,
    depreciationAmountDuringThePeriod: 6_967_742,
    depreciationEliminatedDuringThePeriod: 2_467_742,
    depreciationEliminatedViaReversal: 0,
    accumulatedDepreciationAsOnToDate: 4_500_000,
    netAssetValueAsOnFromDate: 0,
    netAssetValueAsOnToDate: 90_500_000,
  });
  // Bought in the year with 2,000,000 already depreciated: ERPNext puts the 2,000,000 in the opening column, so the opening net is negative.
  expect(two).toMatchObject({
    valueAsOnFromDate: 0,
    valueOfNewPurchase: 12_000_000,
    valueAsOnToDate: 12_000_000,
    accumulatedDepreciationAsOnFromDate: 2_000_000,
    accumulatedDepreciationAsOnToDate: 2_000_000,
    netAssetValueAsOnFromDate: -2_000_000,
    netAssetValueAsOnToDate: 10_000_000,
  });
  // The net value at the end is what the register says of the three cards.
  expect(result.total).toMatchObject({
    valueAsOnToDate: 107_000_000 - 0,
    netAssetValueAsOnToDate: 100_500_000,
  });
  const total = result.total as Row;
  expect(
    num(total.valueAsOnFromDate) +
      num(total.valueOfNewPurchase) -
      num(total.valueOfScrappedAsset) +
      num(total.adjustmentDuringPeriod),
  ).toBe(num(total.valueAsOnToDate));
});

test('depreciations and balances by card, and a year after the disposal', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const result = await read(w, 'balances', {
    from: `${LAST}-01-01`,
    to: `${LAST}-12-31`,
    groupBy: 'asset',
    assetCategory: d.cat2,
  });
  // `assetCategory` is the filter of the category grouping, so every card is still listed by card.
  const cards = result.rows as Row[];
  const of = (id: string) => cards.find((row) => row.asset === id)!;
  expect(of(d.a)).toMatchObject({
    number: d.numbers.a,
    valueAsOnFromDate: 0,
    valueOfNewPurchase: 100_000_000,
    adjustmentDuringPeriod: -5_000_000,
    valueAsOnToDate: 95_000_000,
    depreciationAmountDuringThePeriod: 4_500_000,
    accumulatedDepreciationAsOnToDate: 4_500_000,
    netAssetValueAsOnToDate: 90_500_000,
  });
  expect(of(d.b)).toMatchObject({
    valueOfNewPurchase: 30_000_000,
    valueOfScrappedAsset: 30_000_000,
    valueAsOnToDate: 0,
    depreciationAmountDuringThePeriod: 2_467_742,
    depreciationEliminatedDuringThePeriod: 2_467_742,
    accumulatedDepreciationAsOnToDate: 0,
    netAssetValueAsOnToDate: 0,
  });
  expect(
    (
      await read(w, 'balances', {
        from: `${LAST}-01-01`,
        to: `${LAST}-12-31`,
        groupBy: 'asset',
        asset: d.c,
      })
    ).rows,
  ).toHaveLength(1);
  // The year after: A opens with the cost less the revaluation, B has left.
  const next = await read(w, 'balances', {
    from: `${YEAR}-01-01`,
    to: `${YEAR}-12-31`,
    groupBy: 'asset',
  });
  const nextA = (next.rows as Row[]).find((row) => row.asset === d.a)!;
  expect(nextA).toMatchObject({
    valueAsOnFromDate: 95_000_000,
    valueOfNewPurchase: 0,
    adjustmentDuringPeriod: 0,
    valueAsOnToDate: 95_000_000,
    accumulatedDepreciationAsOnFromDate: 4_500_000,
    accumulatedDepreciationAsOnToDate: 4_500_000,
  });
  const nextB = (next.rows as Row[]).find((row) => row.asset === d.b)!;
  expect(nextB).toMatchObject({
    valueAsOnFromDate: 0,
    valueAsOnToDate: 0,
    accumulatedDepreciationAsOnFromDate: 0,
  });
  // No dates: the fiscal year that holds today.
  const today = await read(w, 'balances', { groupBy: 'asset' });
  expect(today.from).toBe(`${YEAR}-01-01`);
  const paged = await read(w, 'balances', {
    from: `${LAST}-01-01`,
    to: `${LAST}-12-31`,
    groupBy: 'asset',
    limit: 1,
  });
  expect((paged.rows as Row[]).length).toBe(1);
  expect(paged.count).toBeGreaterThanOrEqual(3);
});

test('the routes: 401 without a session, 403 without the reports view, 200 with it, and a bad body is 400', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  const bodies: Record<string, unknown> = {
    register: {},
    depreciationLedger: { from: `${LAST}-01-01`, to: `${LAST}-12-31` },
    balances: {},
  };
  for (const [url, body] of Object.entries(bodies)) {
    const none = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api${BASE}/${url}`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'http://localhost',
          },
          body: JSON.stringify(body),
        },
      ),
    );
    expect({ url, status: none.status }).toEqual({ url, status: 401 });
    const denied = await post(w, url, body, w.stranger);
    expect({
      url,
      status: denied.status,
      reason: denied.body.error?.reason,
    }).toEqual({
      url,
      status: 403,
      reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
    });
    expect({
      url,
      status: (await post(w, url, body, d.viewer)).status,
    }).toEqual({ url, status: 200 });
  }
  expect(
    (await post(w, 'depreciationLedger', { from: 'x', to: 'y' })).status,
  ).toBe(400);
  expect((await post(w, 'register', { nothing: true })).status).toBe(400);
  void anonymous;
});

// On PostgreSQL the migration `202611302100_accounting_asset_reports_indexes` makes the partial index the three reports read the ledger by.
test('on PostgreSQL the ledger lines of a card are read through the partial index of the migration', async ({
  app,
}) => {
  const connection = connectionOf(app);
  if (connection.dialect !== 'postgres') return;
  const knex = await connection.client<import('knex').Knex>();
  const found = await knex.raw<{ rows: { indexdef: string }[] }>(
    "SELECT indexdef FROM pg_indexes WHERE tablename = 'gl_entries' AND indexname = 'gle_asset_card'",
  );
  expect(found.rows).toHaveLength(1);
  expect(found.rows[0]!.indexdef).toContain(
    "against_voucher_type)::text = 'asset'",
  );
});

/** The Excel file of a report, started through the export route and read back: its lines as text and numbers. */
async function fileOf(w: World, body: Row): Promise<ExcelJS.Worksheet> {
  const started = await call(
    w.admin,
    '/accounting/reports/export',
    send({ locale: 'en-US', format: 'xlsx', ...body }),
  );
  expect(started.status).toBe(202);
  const id = started.body.data.id as string;
  const begun = Date.now();
  for (;;) {
    const task = (await call(w.admin, `/excel/tasks/${id}`)).body.data as Row;
    if (!['queued', 'running'].includes(String(task.status))) {
      expect({
        status: task.status,
        error: task.error ?? task.errorMessage,
      }).toEqual({
        status: 'completed',
        error: undefined,
      });
      break;
    }
    if (Date.now() - begun > 90_000) throw new Error('The file did not end.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const file = await w.admin.fetch(`/excel/tasks/${id}/file`);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    Buffer.from(await file.arrayBuffer()) as unknown as ExcelJS.Buffer,
  );
  return workbook.worksheets[0]!;
}
/** The row of the column titles: the company's head, the title and the period stand above it. */
const headerOf = (sheet: ExcelJS.Worksheet, column: string): number => {
  for (let row = 1; row <= sheet.rowCount; row += 1)
    if (
      (sheet.getRow(row).values as unknown[]).some((value) => value === column)
    )
      return row;
  throw new Error(`No column "${column}" in the file.`);
};
const cell = (
  sheet: ExcelJS.Worksheet,
  row: number,
  column: string,
): unknown => {
  const titles = (sheet.getRow(headerOf(sheet, column)).values as unknown[])
    .slice(1)
    .map(String);
  return sheet.getRow(row).getCell(titles.indexOf(column) + 1).value;
};
/** The rows of the table of `column`: from the one under the titles to the total, the signatures left out. */
const bodyOf = (
  sheet: ExcelJS.Worksheet,
  column: string,
): { rows: number[]; total: number } => {
  const rows: number[] = [];
  for (let row = headerOf(sheet, column) + 1; row <= sheet.rowCount; row += 1) {
    if (
      (sheet.getRow(row).values as unknown[]).some((value) => value === 'Total')
    )
      return { rows, total: row };
    rows.push(row);
  }
  throw new Error('The table has no total row.');
};

test('the files of the three asset reports hold the figures of their screens: numbers, dates as dates, a total row', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await setup(w, app, testApp);
  // The register: a row for each card with the figures as numbers, then the total of the three.
  const register = await fileOf(w, {
    report: 'assetRegister',
    filters: { status: '', costCenters: [d.cost1, d.cost2] },
  });
  const cards = bodyOf(register, 'Asset no.');
  expect(cards.rows).toHaveLength(3);
  const byNumber = (number: string): number =>
    cards.rows.find((row) => cell(register, row, 'Asset no.') === number)!;
  const rowA = byNumber(d.numbers.a!);
  expect(cell(register, rowA, 'Net purchase amount')).toBe(100_000_000);
  expect(cell(register, rowA, 'Asset value')).toBe(90_500_000);
  expect(cell(register, rowA, 'Purchase date')).toBeInstanceOf(Date);
  expect(typeof cell(register, rowA, 'Depreciated in the period')).toBe(
    'number',
  );
  expect(cell(register, cards.total, 'Asset name')).toBe('Total');
  expect(cell(register, cards.total, 'Net purchase amount')).toBe(142_000_000);
  expect(cell(register, cards.total, 'Depreciated in the period')).toBe(
    6_967_742,
  );
  // No id and no ISO day anywhere in the file.
  const text = JSON.stringify(register.getSheetValues());
  expect(text).not.toMatch(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu,
  );

  // The depreciation ledger: nine entries and the total depreciation.
  const ledger = await fileOf(w, {
    report: 'assetDepreciationLedger',
    filters: {
      from: `${LAST}-01-01`,
      to: `${LAST}-12-31`,
      costCenters: [d.cost1],
    },
  });
  const entries = bodyOf(ledger, 'Depreciation date');
  expect(entries.rows).toHaveLength(9);
  expect(cell(ledger, entries.rows[0]!, 'Depreciation date')).toBeInstanceOf(
    Date,
  );
  expect(cell(ledger, entries.total, 'Depreciation')).toBe(
    4_500_000 + 2_467_742,
  );

  // The balances by category: the two categories and the total of the year.
  const balances = await fileOf(w, {
    report: 'assetBalances',
    filters: { from: `${LAST}-01-01`, to: `${LAST}-12-31` },
  });
  const categories = bodyOf(balances, 'Asset category');
  expect(cell(balances, categories.total, 'Asset category')).toBe('Total');
  expect(cell(balances, categories.total, 'Value at end')).toBe(
    95_000_000 + 12_000_000,
  );
  expect(cell(balances, categories.total, 'Depreciation in the period')).toBe(
    6_967_742,
  );
});
