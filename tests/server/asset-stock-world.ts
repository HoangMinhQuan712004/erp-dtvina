// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { call, connectionOf, create, send, type Row } from './accounting-fx-world.js';
import { buildWorld, today } from './purchasing-cases.js';

/** The world the tests of K57d share: a store with 10 pieces of a part, a category with its accounts, a service item that is a fixed asset, and a card. */
const mark = () => randomUUID().replaceAll('-', '').slice(0, 8);

export interface Kit {
  readonly w: World;
  readonly store: string;
  readonly part: string;
  readonly category: string;
  readonly machine: string;
  readonly card: string;
  readonly hall: string;
}
let kit: Promise<Kit> | undefined;

export const accountId = async (app: Application, number: string): Promise<string> => {
  const knex = await connectionOf(app).client<Knex>();
  const found = await knex('accounts')
    .where({ account_number: number, is_group: false })
    .first('id');
  if (!found) throw new Error(`The chart has no account ${number}.`);
  return String(found.id);
};

/** `assetStock` starts off (the manifest): the test turns it on, as an administrator does. */
export async function switchOn(app: Application): Promise<void> {
  const query = connectionOf(app).query;
  const values = {
    disabled: '[]',
    enabled: JSON.stringify(['assetStock']),
    version: Date.now() % 1_000_000_000,
    updatedAt: new Date(),
  };
  const row = await query.selectFrom('featureToggles').select(['id']).where('id', '=', 'main').execute();
  if (row.length) await query.updateTable('featureToggles').set(values).where('id', '=', 'main').execute();
  else await query.insertInto('featureToggles').values({ id: 'main', ...values }).execute();
}

export const world = (
  app: Application,
  testApp: Parameters<typeof buildWorld>[1],
  chart: 'vn_tt99_2025' | 'vn_tt133_2016' = 'vn_tt99_2025',
) =>
  (kit ??= (async () => {
    const w = await buildWorld(app, testApp, chart);
    const db = connectionOf(app);
    await switchOn(app);
    const store = await create(w.admin, 'warehouse', {
      name: `Kho ${mark()}`,
      account: await accountId(app, '152'),
    });
    const part = await create(w.admin, 'item', {
      name: `Vòng bi ${mark()}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      valuationRate: 1000,
    });
    // 10 pieces at 1,000 in the store, by a receipt that enters the books (a chart that keeps 152 debit-only needs the balance there).
    const made = await call(
      w.admin,
      '/documents/stockEntry/records',
      send({
        values: { stockEntryType: 'stock-entry-type-receipt', postingDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: part,
                qty: 10,
                tWarehouse: store,
                basicRate: 1000,
                expenseAccount: await accountId(app, '3388'),
              },
            },
          ],
        },
      }),
    );
    expect(made.status).toBe(201);
    const opened = await call(
      w.admin,
      `/documents/stockEntry/records/${String(made.body.data!.id)}/transitions/submit`,
      send({}),
    );
    expect(opened.status).toBe(200);
    const book = {
      depreciationMethod: 'straightLine',
      totalNumberOfDepreciations: 60,
      frequencyOfDepreciation: 1,
      salvageValuePercentage: 10,
    };
    const category = await create(
      w.admin,
      'assetCategory',
      { name: `Máy móc ${mark()}` },
      {
        lines: {
          financeBooks: [{ values: book }],
          accounts: [
            {
              values: {
                fixedAssetAccount: await accountId(app, chart === 'vn_tt99_2025' ? '211' : '2111'),
                accumulatedDepreciationAccount: await accountId(app, '2141'),
                depreciationExpenseAccount: await accountId(app, chart === 'vn_tt99_2025' ? '6274' : '6422'),
              },
            },
          ],
        },
      },
    );
    const uom = w.uom;
    const machine = await create(w.admin, 'item', {
      name: `Máy tiện ${mark()}`,
      uom,
      itemGroup: w.itemGroup,
      itemType: 'service',
      isFixedAsset: true,
      assetCategory: category,
      autoCreateAssets: true,
      assetNamingSeries: 'TS-',
    });
    const root = await db.query
      .selectFrom('locations')
      .select(['id'])
      .where('parentLocation', 'is', null)
      .executeTakeFirstOrThrow<Row>();
    const hall = await create(w.admin, 'location', {
      name: `Xưởng ${mark()}`,
      parentLocation: root.id,
    });
    const card = await create(w.admin, 'asset', {
      assetName: 'Máy tiện của xưởng',
      itemCode: machine,
      location: hall,
      purchaseDate: today,
      availableForUseDate: today,
      netPurchaseAmount: 30_000_000,
      calculateDepreciation: false,
      assetQuantity: 1,
    });
    const submitted = await call(
      w.admin,
      `/documents/asset/records/${card}/transitions/submit`,
      send({}),
    );
    expect({ status: submitted.status, error: submitted.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    return { w, store, part, category, machine, card, hall };
  })());

/** A repair of the card, completed today, with the rows of material written to its table. */
export async function repair(
  app: Application,
  k: Kit,
  rows: readonly Row[],
  values: Row = {},
): Promise<string> {
  const made = await call(
    k.w.admin,
    '/documents/assetRepair/records',
    send({
      values: {
        asset: k.card,
        failureDate: `${today}T01:00:00.000Z`,
        completionDate: `${today}T05:00:00.000Z`,
        repairStatus: 'completed',
        description: 'Thay vòng bi',
        ...values,
      },
      lines: { stockItems: rows.map((row) => ({ values: row })) },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  void app;
  return String(made.body.data!.id);
}

export const submit = (k: Kit, id: string, name = 'submit') =>
  call(
    k.w.admin,
    `/documents/assetRepair/records/${id}/transitions/${name}`,
    send(name === 'cancel' ? { reason: 'test' } : {}),
  );

export const binQty = async (app: Application, item: string, warehouse: string) => {
  const knex = await connectionOf(app).client<Knex>();
  const found = await knex('stock_bins')
    .where({ item_code: item, warehouse })
    .first('actual_qty');
  return Number(found?.actual_qty ?? 0);
};

export const cardOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('assets')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow<Row>();


export function ok(reply: { status: number; body: { error?: unknown } }): void {
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
}
