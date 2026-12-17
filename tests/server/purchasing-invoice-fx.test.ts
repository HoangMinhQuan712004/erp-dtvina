// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, rowOf, send } from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  buildWorld,
  entries,
  makeOrder,
  makeReceipt,
  newItem,
  orderLines,
  receiptLines,
  stockValue,
  today,
  usdSupplier,
  type World,
} from './purchasing-cases.js';

/**
 * An invoice linked to a receipt in another currency (docs/design/ngoai-te.md), imported goods received before the import
 * invoice, and the month end: 331, the stock account and 1331 agree with the debts, the stock ledger and the 01/GTGT.
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const world = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

const accountId = async (app: Application, number: string) => {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts')
    .where({ account_number: number })
    .first('id');
  return String(row.id);
};

/** An approved receipt of an order of ten at `rate`, and what an invoice row names to link to it. */
async function received(
  app: Application,
  w: World,
  rate: number,
  values: Record<string, unknown> = {},
  ordered10 = 10,
) {
  const item = await newItem(w);
  const order = await makeOrder(
    w,
    [{ itemCode: item, qty: ordered10, rate }],
    values,
  );
  await approve(w, 'purchaseOrder', order);
  const receipt = await makeReceipt(app, w, order, [{ qty: 10 }], values);
  await approve(w, 'purchaseReceipt', receipt);
  const [ordered] = await orderLines(app, order);
  const [line] = await receiptLines(app, receipt);
  return {
    receipt,
    row: {
      itemCode: item,
      qty: 10,
      rate,
      purchaseOrder: order,
      purchaseOrderItem: String(ordered.id),
      purchaseReceiptItem: String(line.id),
    } as Record<string, unknown>,
  };
}

async function invoice(
  w: World,
  values: Record<string, unknown>,
  items: Record<string, unknown>[],
  taxes: Record<string, unknown>[] = [],
) {
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: w.supplier, postingDate: today, ...values },
      lines: {
        items: items.map((row) => ({ values: row })),
        ...(taxes.length
          ? { taxes: taxes.map((row) => ({ values: row })) }
          : {}),
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseInvoice', id);
  return id;
}

test('an invoice in dollars takes the rate of its receipt', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const usd = await usdSupplier(app, w);
  const money = { supplier: usd.supplier, currency: 'USD' };
  const goods = await received(app, w, 100, {
    ...money,
    conversionRate: 25_000,
  });
  // The rate typed on the invoice gives way: the debt the receipt entered stays.
  const bill = await invoice(w, { ...money, conversionRate: 26_000 }, [
    goods.row,
  ]);
  const head = await rowOf(app, 'purchaseInvoices', bill);
  expect(Number(head.conversionRate)).toBe(25_000);
  expect(await entries(app, bill)).toEqual([]);
});

test('imported goods received first take the import taxes when the invoice comes', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const usd = await usdSupplier(app, w);
  const money = {
    supplier: usd.supplier,
    currency: 'USD',
    conversionRate: 25_000,
  };
  const goods = await received(app, w, 100, money);
  const before = await stockValue(app);
  const bill = await invoice(
    w,
    {
      ...money,
      isImport: true,
      customsDeclarationNo: '105678901230',
      customsDeclarationDate: today,
      customsExchangeRate: 26_000,
    },
    [{ ...goods.row, importDutyRate: 10, importVatRate: 10 }],
  );
  // Duty is 10% of 1 000 USD at 26 000; import VAT is 10% of goods and duty.
  expect((await stockValue(app)) - before).toBe(2_600_000);
  expect(await entries(app, bill)).toEqual(
    expect.arrayContaining([
      '156 D 2600000',
      '3333 C 2600000',
      '33312 C 2860000',
      '1331 D 2860000',
    ]),
  );
});

test('at month end the books agree with the debts, the stock and the 01/GTGT', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const indicator = async () => {
    const reply = await call(
      w.admin,
      '/accounting/reports/vatReturn',
      send({ periodKind: 'month', year, period: month }),
    );
    expect(reply.status).toBe(200);
    const data = reply.body.data as unknown as {
      indicators: { key: string; value: number }[];
    };
    return data.indicators.find((one) => one.key === '24')!.value;
  };
  const vat = {
    chargeType: 'onNetTotal',
    accountHead: await accountId(app, '1331'),
    rate: 10,
    description: 'VAT 10%',
  };
  const taxBefore = {
    account: await accountBalance(app, '1331'),
    declared: await indicator(),
  };

  const dearer = await received(app, w, 1000);
  await invoice(w, {}, [{ ...dearer.row, rate: 1100 }], [vat]);
  const short = await received(app, w, 1000, {}, 12);
  const bill = await invoice(
    w,
    {},
    [{ ...short.row, qty: 12, missingHandling: 'await' }],
    [vat],
  );
  // The tax of the awaited part is booked when the goods come, or at the month end on 151.
  const arrival = await call(
    w.admin,
    `/purchasing/invoices/${bill}/receipt`,
    send({ setWarehouse: w.warehouse }),
  );
  expect(arrival.status).toBe(200);
  await approve(w, 'purchaseReceipt', arrival.body.data!.id);

  expect((await accountBalance(app, '1331')) - taxBefore.account).toBe(
    (await indicator()) - taxBefore.declared,
  );
  expect(await accountBalance(app, '156')).toBe(await stockValue(app));

  const knex = await connectionOf(app).client<Knex>();
  const debts = await knex('payment_ledger_entries')
    .where({ delinked: false })
    .sum({ total: 'amount' })
    .first();
  // Receipts not yet invoiced are in 331 and in the debts alike.
  expect(-(await accountBalance(app, '331'))).toBe(Number(debts?.total ?? 0));
});
