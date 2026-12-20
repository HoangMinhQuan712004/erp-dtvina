import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { glRow, insertGl } from '../../server/accounting/ledger-sql.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { buildStockGl } from '../../server/stock/gl.js';
import {
  enqueueRepost,
  stockLedgerServiceToken,
  type StockEntryDraft,
} from '../../server/stock/ledger.js';
import { RepostService } from '../../server/stock/repost.js';
import {
  spreadValueChange,
  type SpreadResult,
} from '../../server/stock/spread.js';
import {
  stockPeriodServiceToken,
  stockRatesServiceToken,
} from '../../server/stock/services.js';
import {
  call,
  connectionOf,
  create,
  enableLegacyMethods,
  send,
  type Session,
} from './accounting-fx-world.js';

export const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

export const day = (n: number): string =>
  `2026-03-${String(n).padStart(2, '0')}`;

export interface World {
  admin: Session;
  a: string;
  b: string;
  uom: string;
  itemGroup: string;
  /** The stock account every warehouse posts to here (155: every method is open to it). */
  stock: string;
  payable: string;
  expense: string;
  other: string;
}

let built: Promise<World> | undefined;
export function world(
  testApp: Parameters<typeof signIn>[0],
  app: Application,
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (
        await call(
          admin,
          '/accounting/charts/load',
          send({ template: 'vn_tt99_2025' }),
        )
      ).status,
    ).toBe(200);
    const knex = await connectionOf(app).client<Knex>();
    const account = async (number: string): Promise<string> =>
      String(
        (await knex('accounts').where('account_number', number).first('id')).id,
      );
    const stock = await account('155');
    await knex('companies')
      .where('id', 'main')
      .update({ default_inventory_account: stock });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const a = await create(admin, 'warehouse', { name: `Kho A ${mark}` });
    const b = await create(admin, 'warehouse', { name: `Kho B ${mark}` });
    const rates = app.container.resolve(stockRatesServiceToken);
    for (const warehouse of [a, b])
      await rates.createMargin(
        { warehouse, marginPercent: 10, effectiveFrom: '2026-01-01' },
        null,
      );
    return {
      admin,
      a,
      b,
      uom,
      itemGroup,
      stock,
      payable: await account('3388'),
      expense: await account('632'),
      other: await account('811'),
    };
  })();
  return built;
}

export async function newItem(
  app: Application,
  w: World,
  method: string,
): Promise<string> {
  const batched = method === 'Specific Identification';
  const item = await create(w.admin, 'item', {
    name: `${method} ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    valuationMethod: method,
    ...(batched ? { hasBatchNo: true } : {}),
  });
  const knex = await connectionOf(app).client<Knex>();
  if (method === 'Retail')
    await knex('items').where('id', item).update({ standard_price: 2000 });
  if (method === 'Standard Cost' || method === 'Book Rate')
    await app.container.resolve(stockRatesServiceToken).createCost(
      {
        itemCode: item,
        kind: method === 'Book Rate' ? 'book' : 'standard',
        rate: 1000,
        effectiveDate: '2026-01-01',
      },
      null,
    );
  return item;
}

export interface Line {
  account: string;
  amount: number;
  detail: string | null;
}

/** Writes entries of a voucher as they are given: `amount` positive is a debit. */
export async function book(
  app: Application,
  w: World,
  type: string,
  id: string,
  postingDate: string,
  lines: readonly Line[],
): Promise<void> {
  const connection = connectionOf(app);
  await connection.transaction((tx) =>
    insertGl(
      tx,
      lines.map((line, sort) =>
        glRow({
          line: {
            account: line.account,
            debit: Math.max(line.amount, 0),
            credit: Math.max(-line.amount, 0),
            accountCurrency: 'VND',
            debitInAccountCurrency: Math.max(line.amount, 0),
            creditInAccountCurrency: Math.max(-line.amount, 0),
            transactionCurrency: 'VND',
            transactionExchangeRate: 1,
            debitInTransactionCurrency: Math.max(line.amount, 0),
            creditInTransactionCurrency: Math.max(-line.amount, 0),
            partyType: null,
            party: null,
            costCenter: null,
            project: null,
            dimensions: {},
            against: w.payable,
            againstVoucherType: null,
            againstVoucher: null,
            voucherDetailNo: line.detail,
            remarks: null,
            isOpening: false,
            isAdvance: false,
            dueDate: null,
            financeBook: null,
          },
          postingDate,
          fiscalYear: null,
          voucherType: type,
          voucherNo: id,
          voucherNumber: id,
          voucherSubtype: null,
          isCancelled: false,
          sort,
          createdAt: new Date(),
        }),
      ),
    ),
  );
}

/** A stock voucher of the ledger with its entries, the way a stock entry writes both. */
export async function post(
  app: Application,
  w: World,
  id: string,
  postingDate: string,
  entries: readonly StockEntryDraft[],
  counter?: string,
  time = '10:00:00',
): Promise<void> {
  const service = app.container.resolve(stockLedgerServiceToken);
  const connection = connectionOf(app);
  await connection.transaction((tx) =>
    service.post(tx, {
      voucherType: 'stockTest',
      voucherId: id,
      postingDate,
      postingTime: time,
      entries,
    }),
  );
  const lines = await connection.transaction((tx) =>
    buildStockGl(tx, { type: 'stockTest', id }),
  );
  await book(
    app,
    w,
    'stockTest',
    id,
    postingDate,
    lines.map((line) => ({
      account: counter && line.account === w.expense ? counter : line.account,
      amount: line.debit - line.credit,
      detail: line.voucherDetailNo,
    })),
  );
}

export const move = (
  item: string,
  warehouse: string,
  actualQty: number,
  id: string,
  extra: Partial<StockEntryDraft> = {},
): StockEntryDraft => ({
  itemCode: item,
  warehouse,
  actualQty,
  voucherDetailNo: `${id}-l`,
  ...extra,
});

export async function transfer(
  app: Application,
  w: World,
  id: string,
  postingDate: string,
  item: string,
  qty: number,
  batchNo?: string,
): Promise<void> {
  await post(app, w, id, postingDate, [
    move(item, w.a, -qty, id, { batchNo }),
    move(item, w.b, qty, id, { batchNo, incomingRateFromIndex: 0 }),
  ]);
}

export interface Changed {
  result: SpreadResult;
  id: string;
}

/** A voucher that changes the value of receipt lines, entered as its caller would: the accounts returned against the payable. */
export async function change(
  app: Application,
  w: World,
  id: string,
  postingDate: string,
  lines: readonly { receipt: string; amount: number; detail?: string }[],
  extra: { receivedQty?: number; postingTime?: string } = {},
): Promise<Changed> {
  const service = app.container.resolve(stockLedgerServiceToken);
  const result = await connectionOf(app).transaction((tx) =>
    spreadValueChange(tx, service, {
      voucher: { voucherType: 'changeTest', voucherId: id },
      postingDate,
      postingTime: extra.postingTime,
      lines: lines.map((line, index) => ({
        receipt: {
          voucherType: 'stockTest',
          voucherId: line.receipt,
          detailNo: line.detail ?? `${line.receipt}-l`,
        },
        amount: line.amount,
        detailNo: `${id}-${index}`,
        receivedQty: extra.receivedQty,
      })),
    }),
  );
  const amount = lines.reduce((sum, line) => sum + line.amount, 0);
  await book(app, w, 'changeTest', id, postingDate, [
    ...[...result.adjustments, ...result.issued].map((part) => ({
      account: part.account,
      amount: part.amount,
      detail: `${id}-0`,
    })),
    { account: w.payable, amount: -amount, detail: `${id}-0` },
  ]);
  // To the unit: nothing of the change is lost or made.
  expect(
    [...result.adjustments, ...result.issued].reduce(
      (sum, part) => sum + part.amount,
      0,
    ),
  ).toBe(amount);
  for (const line of result.lines)
    expect(line.toStock + line.toIssued).toBe(line.amount);
  return { result, id };
}

export async function cancelChange(
  app: Application,
  id: string,
): Promise<void> {
  const service = app.container.resolve(stockLedgerServiceToken);
  const connection = connectionOf(app);
  await connection.transaction((tx) =>
    service.cancel(tx, { voucherType: 'changeTest', voucherId: id }),
  );
  await (
    await connection.client<Knex>()
  )('gl_entries')
    .where({ voucher_type: 'changeTest', voucher_no: id })
    .update({ is_cancelled: true });
}

export async function settle(app: Application): Promise<void> {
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
}

export async function repostAll(
  app: Application,
  w: World,
  item: string,
): Promise<void> {
  const connection = connectionOf(app);
  await connection.transaction(async (tx) => {
    for (const warehouse of [w.a, w.b])
      await enqueueRepost(tx, {
        itemCode: item,
        warehouse,
        from: { postingDatetime: new Date('2026-01-01T00:00:00Z'), seq: 0 },
        reason: 'Test',
      });
  });
  await settle(app);
}

export const live = async (app: Application, item: string) =>
  (await connectionOf(app).client<Knex>())('stock_ledger_entries')
    .where({ item_code: item, is_cancelled: false })
    .orderBy('posting_datetime')
    .orderBy('seq');

/** What the ledger holds of the item. */
export async function held(app: Application, item: string): Promise<number> {
  return (await live(app, item)).reduce(
    (sum, row) => sum + Number(row.stock_value_difference),
    0,
  );
}

/** What the stock account holds from the vouchers of a scenario (their ids start with its mark). */
export async function inBooks(
  app: Application,
  w: World,
  mark: string,
): Promise<number> {
  const rows = await (
    await connectionOf(app).client<Knex>()
  )('gl_entries')
    .where({ account: w.stock, is_cancelled: false })
    .where('voucher_no', 'like', `${mark}%`);
  return rows.reduce(
    (sum, row) => sum + Number(row.debit) - Number(row.credit),
    0,
  );
}

/** The ledger and the stock account say the same; returns it. */
export async function agree(
  app: Application,
  w: World,
  item: string,
  mark: string,
): Promise<number> {
  const value = await held(app, item);
  expect(await inBooks(app, w, mark)).toBeCloseTo(value, 2);
  return Math.round(value * 100) / 100;
}

export async function closeMonth(
  app: Application,
  period: string,
): Promise<void> {
  const service = app.container.resolve(stockPeriodServiceToken);
  await service.request(period, null);
  for (let turn = 0; turn < 400; turn += 1) {
    await service.runPending();
    const view = await service.get(period);
    if (view.status === 'Closed') break;
    if (view.status === 'Failed') throw new Error(JSON.stringify(view));
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await settle(app);
}
