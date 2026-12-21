// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { postingServiceToken } from '../../server/accounting/posting.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  YEAR,
  amount,
  call,
  connectionOf,
  create,
  gainLossJournals,
  glOf,
  rowOf,
  send,
  step,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';

/**
 * A foreign currency invoice that takes money paid in advance (TT99, TT133; docs/design/nhap-khau.md 9.1): the part paid in
 * advance is booked at the rate of the day it was paid, the rest at the invoice's, and the part paid in advance makes no exchange
 * difference.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface World {
  admin: Session;
  acc: Record<string, string>;
  names: Map<string, string>;
  item: string;
}

let built: Promise<World> | undefined;
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    // Foreign currency starts off: the accounts in dollars below need it on.
    await foreignCurrencyOn(app);
    expect(
      (
        await call(
          admin,
          '/accounting/charts/load',
          send({ template: 'vn_tt99_2025' }),
        )
      ).status,
    ).toBe(200);
    for (const year of [YEAR - 1, YEAR])
      await create(admin, 'fiscalYear', {
        name: String(year),
        yearStartDate: `${year}-01-01`,
        yearEndDate: `${year}-12-31`,
      });
    const connection = connectionOf(app);
    const rows = await connection.query
      .selectFrom('accounts')
      .select(['id', 'accountNumber', 'parentAccount'])
      .execute<{
        id: string;
        accountNumber: string | null;
        parentAccount: string | null;
      }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    await connection.query
      .updateTable('currencies')
      .set({ active: true })
      .where('name', '=', 'USD')
      .execute();
    for (const [number, beside, accountType, name] of [
      ['331U', '331', 'payable', 'Phải trả bằng USD'],
      ['131U', '131', 'receivable', 'Phải thu bằng USD'],
      ['111U', '111', 'cash', 'Tiền mặt USD'],
    ] as const)
      acc[number] = await create(admin, 'account', {
        name,
        accountNumber: number,
        parentAccount: rows.find((row) => row.id === acc[beside])!
          .parentAccount,
        accountType,
        accountCurrency: 'USD',
      });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const item = await create(admin, 'item', {
      name: `Máy bơm ${mark}`,
      uom,
      itemGroup,
      // Goods that wait for their receipt are entered by it (`purchasing-invoice-goods.test.ts`); here the invoice enters them.
      isStockItem: false,
    });
    const names = new Map(
      Object.entries(acc).map(([number, id]) => [id, number]),
    );
    return { admin, acc, names, item };
  })();
  return built;
}

const day = (month: number) => `${YEAR}-${String(month).padStart(2, '0')}-05`;

type Side = 'purchase' | 'sales';
const TYPE = { purchase: 'purchaseInvoice', sales: 'salesInvoice' } as const;
const PARTY = { purchase: 'supplier', sales: 'customer' } as const;

const party = (w: World, side: Side) =>
  create(w.admin, PARTY[side], { name: `Đối tác ${randomUUID().slice(0, 6)}` });

const ok = (reply: Reply, status: number) =>
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status,
    error: undefined,
  });

async function submit(w: World, type: string, id: string) {
  ok(await step(w.admin, type, id, 'submit'), 200);
}

/** A payment to the supplier, or from the customer, in dollars; with `invoice` it pays that invoice, else it is an advance. */
async function payment(
  w: World,
  side: Side,
  who: string,
  month: number,
  usd: number,
  rate: number,
  invoice?: string,
): Promise<string> {
  const pay = side === 'purchase';
  const made = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: pay ? 'pay' : 'receive',
        postingDate: day(month),
        partyType: PARTY[side],
        party: who,
        paidFrom: pay ? w.acc['111U'] : w.acc['131U'],
        paidTo: pay ? w.acc['331U'] : w.acc['111U'],
        paidAmount: usd,
        receivedAmount: usd,
        sourceExchangeRate: rate,
        targetExchangeRate: rate,
      },
      lines: invoice
        ? {
            references: [
              {
                values: {
                  referenceDoctype: TYPE[side],
                  referenceName: invoice,
                  allocatedAmount: usd,
                },
              },
            ],
          }
        : {},
    }),
  );
  ok(made, 201);
  const id = made.body.data!.id;
  await submit(w, 'paymentEntry', id);
  return id;
}

interface InvoiceInput {
  readonly rate?: number;
  readonly items?: Row[];
  readonly advances?: Row[];
  readonly vat?: boolean;
  readonly values?: Row;
}

/** An approved invoice of 10 000 USD at 25 500, dated in March. */
async function invoice(
  w: World,
  side: Side,
  who: string,
  input: InvoiceInput = {},
): Promise<string> {
  const purchase = side === 'purchase';
  const made = await call(
    w.admin,
    `/documents/${TYPE[side]}/records`,
    send({
      values: {
        [PARTY[side]]: who,
        postingDate: day(3),
        setPostingTime: true,
        currency: 'USD',
        conversionRate: input.rate ?? 25_500,
        [purchase ? 'creditTo' : 'debitTo']: w.acc[purchase ? '331U' : '131U'],
        ...input.values,
      },
      lines: {
        items: (input.items ?? [{ qty: 10, rate: 1_000 }]).map((row) => ({
          values: {
            itemCode: w.item,
            ...(purchase
              ? { expenseAccount: w.acc['156'] }
              : { incomeAccount: w.acc['511'] }),
            ...row,
          },
        })),
        advances: (input.advances ?? []).map((values) => ({ values })),
        taxes: input.vat
          ? [
              {
                values: {
                  chargeType: 'onNetTotal',
                  accountHead: w.acc['33311'],
                  rate: 10,
                  description: 'VAT',
                },
              },
            ]
          : [],
      },
    }),
  );
  ok(made, 201);
  const id = made.body.data!.id;
  await submit(w, TYPE[side], id);
  return id;
}

const taking = (id: string, usd: number): Row => ({
  referenceType: 'paymentEntry',
  referenceName: id,
  allocatedAmount: usd,
});

const live = async (app: Application, id: string) =>
  (await glOf(app, id)).filter(
    (line) => line.isCancelled !== true && line.isCancelled !== 1,
  );

/** The ledger as `{ account number: [debit, credit] }`. */
async function ledger(app: Application, w: World, id: string) {
  const sums: Record<string, [number, number]> = {};
  for (const line of await live(app, id)) {
    const key = w.names.get(String(line.account)) ?? String(line.account);
    const sum = (sums[key] ??= [0, 0]);
    sum[0] += amount(line.debit);
    sum[1] += amount(line.credit);
  }
  return sums;
}

/** The party lines as `[dollars, dong]`. */
async function partyLines(app: Application, id: string, account: string) {
  return (await live(app, id))
    .filter((line) => line.account === account)
    .map((line) => [
      amount(line.debitInAccountCurrency) +
        amount(line.creditInAccountCurrency),
      amount(line.debit) + amount(line.credit),
    ])
    .sort((a, b) => a[1] - b[1]);
}

/** What the payment ledger still holds against an invoice: `[dollars, dong]`. */
async function owed(app: Application, id: string) {
  const rows = await connectionOf(app)
    .query.selectFrom('paymentLedgerEntries')
    .selectAll()
    .where('againstVoucherNo', '=', id)
    .where('delinked', '=', false)
    .execute<Row>();
  return [
    rows.reduce((sum, row) => sum + amount(row.amountInAccountCurrency), 0),
    rows.reduce((sum, row) => sum + amount(row.amount), 0),
  ];
}

const references = (app: Application, paymentId: string) =>
  connectionOf(app)
    .query.selectFrom('paymentEntryReferences')
    .selectAll()
    .where('documentId', '=', paymentId)
    .execute<Row>();

const unreconcile = (
  w: World,
  voucherNo: string,
  side: Side,
  invoiceId: string,
) =>
  call(
    w.admin,
    '/accounting/unreconcile',
    send({
      voucherType: 'paymentEntry',
      voucherNo,
      allocations: [{ referenceDoctype: TYPE[side], referenceName: invoiceId }],
    }),
  );

test('purchase: 4 000 of 10 000 USD paid in advance at 25 000, the rest at 25 500, and no exchange difference', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await party(w, 'purchase');
  const advance = await payment(w, 'purchase', supplier, 2, 4_000, 25_000);
  const id = await invoice(w, 'purchase', supplier, {
    advances: [taking(advance, 4_000)],
  });
  const expected = {
    '156': [253_000_000, 0],
    '331U': [0, 253_000_000],
  };
  expect(await ledger(app, w, id)).toEqual(expected);
  expect(await partyLines(app, id, w.acc['331U'])).toEqual([
    [4_000, 100_000_000],
    [6_000, 153_000_000],
  ]);
  // The invoice's own figures stay at the invoice's rate.
  const head = await rowOf(app, 'purchaseInvoices', id);
  expect(amount(head.baseGrandTotal)).toBe(255_000_000);
  expect(amount(head.baseNetTotal)).toBe(255_000_000);
  expect(amount(head.outstandingAmount)).toBe(6_000);
  expect(await owed(app, id)).toEqual([6_000, 153_000_000]);
  const [reference] = await references(app, advance);
  expect(amount(reference.exchangeRate)).toBe(25_000);
  expect(amount(reference.exchangeGainLoss)).toBe(0);
  expect(await gainLossJournals(app, advance)).toHaveLength(0);

  // Posting again, the ledger and the payment ledger, gives the same.
  const posting = app.container.resolve(postingServiceToken);
  await connectionOf(app).transaction((tx) =>
    posting.repost(tx, { type: 'purchaseInvoice', id }),
  );
  expect(await ledger(app, w, id)).toEqual(expected);
  await connectionOf(app).transaction((tx) =>
    posting.rebuildPaymentLedger(tx, { type: 'purchaseInvoice', id }),
  );
  expect(await owed(app, id)).toEqual([6_000, 153_000_000]);

  // The advance cannot be taken away from under the ledger.
  const refused = await step(w.admin, 'paymentEntry', advance, 'cancel');
  expect(refused.body.error?.reason).toBe('ACCOUNTING_PE_ADVANCE_RATE_BOOKED');
  const apart = await unreconcile(w, advance, 'purchase', id);
  expect(apart.body.error?.reason).toBe('ACCOUNTING_PE_ADVANCE_RATE_BOOKED');
  expect(await owed(app, id)).toEqual([6_000, 153_000_000]);
  expect(await references(app, advance)).toHaveLength(1);

  // The rest paid at 25 600: 600 000 lost, against the invoice's rate.
  const rest = await payment(w, 'purchase', supplier, 4, 6_000, 25_600, id);
  const journals = await gainLossJournals(app, rest);
  expect(journals).toHaveLength(1);
  expect((await ledger(app, w, String(journals[0].id)))['635']).toEqual([
    600_000, 0,
  ]);
  expect(await owed(app, id)).toEqual([0, 0]);

  // Cancelling the invoice reverses exactly what it booked and gives the advance back.
  ok(await step(w.admin, 'purchaseInvoice', id, 'cancel'), 200);
  const all = await glOf(app, id);
  expect(
    all.reduce((sum, l) => sum + amount(l.debit) - amount(l.credit), 0),
  ).toBe(0);
  for (const account of [w.acc['156'], w.acc['331U']])
    expect(
      (await live(app, id))
        .filter((l) => l.account === account)
        .reduce((sum, l) => sum + amount(l.debit) - amount(l.credit), 0),
    ).toBe(0);
  expect(
    amount((await rowOf(app, 'paymentEntries', advance)).unallocatedAmount),
  ).toBe(4_000);
  ok(await step(w.admin, 'paymentEntry', advance, 'cancel'), 200);
});

test('sales with VAT and two advances: the revenue takes the difference, the tax stays at the invoice rate; a return follows', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await party(w, 'sales');
  const first = await payment(w, 'sales', customer, 1, 2_000, 24_000);
  const second = await payment(w, 'sales', customer, 2, 3_000, 25_000);
  const id = await invoice(w, 'sales', customer, {
    vat: true,
    advances: [taking(first, 2_000), taking(second, 3_000)],
  });
  // 2 000 x 24 000 + 3 000 x 25 000 + 6 000 x 25 500 = 276 000 000; the VAT of 1 000 USD at 25 500.
  expect(await partyLines(app, id, w.acc['131U'])).toEqual([
    [2_000, 48_000_000],
    [3_000, 75_000_000],
    [6_000, 153_000_000],
  ]);
  expect(await ledger(app, w, id)).toEqual({
    '131U': [276_000_000, 0],
    '33311': [0, 25_500_000],
    '511': [0, 250_500_000],
  });
  const head = await rowOf(app, 'salesInvoices', id);
  expect(amount(head.baseNetTotal)).toBe(255_000_000);
  expect(amount(head.baseTotalTaxesAndCharges)).toBe(25_500_000);
  for (const advance of [first, second]) {
    expect(amount((await references(app, advance))[0].exchangeGainLoss)).toBe(
      0,
    );
    expect(await gainLossJournals(app, advance)).toHaveLength(0);
  }
  expect(await owed(app, id)).toEqual([6_000, 153_000_000]);

  // A fifth comes back: a fifth of the revenue as it was booked (50 100 000), its tax at the invoice's rate.
  const returned = await invoice(w, 'sales', customer, {
    vat: true,
    items: [{ qty: -2, rate: 1_000 }],
    values: {
      isReturn: true,
      returnAgainst: id,
      postingDate: day(4),
      updateOutstandingForSelf: true,
    },
  });
  // It comes off the debt at the invoice's rate (56 100 000); the 900 000 between the two is an exchange loss.
  // Under TT99 the revenue of returned goods is debited to 521, not 511: TK 521 "Các khoản giảm trừ doanh thu" covers "hàng bán bị
  // trả lại" (storage/legal-sources/tt99/congbao/59646-1-20251573-157499.txt:1166-1168), its debit side takes "Doanh thu của hàng bán
  // bị trả lại … tính trừ vào khoản phải thu khách hàng" (:1237-1239) and the entry is Nợ 521, Nợ 33311, Có 111/112/131 (:1269-1272;
  // the same in 59637-1-20251567-156899.txt:928-931). TT133 has no 521: its 511 takes the deductions on the debit side
  // (storage/legal-sources/tt133/tt133full.txt:4158-4159), so the same return there goes to 5111 (sales-return-invoice-tt133.test.ts).
  expect(await ledger(app, w, returned)).toEqual({
    '131U': [0, 56_100_000],
    '33311': [5_100_000, 0],
    '521': [50_100_000, 0],
    '635': [900_000, 0],
  });
});

test('two item rows, an advance from a journal entry and one that pays the whole invoice: balanced to the dong', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await party(w, 'purchase');
  const entry = await create(
    w.admin,
    'journalEntry',
    { voucherType: 'journalEntry', postingDate: day(1), multiCurrency: true },
    {
      lines: {
        accounts: [
          {
            values: {
              account: w.acc['331U'],
              partyType: 'supplier',
              party: supplier,
              exchangeRate: 24_321,
              debitInAccountCurrency: 33.33,
              isAdvance: 'yes',
            },
          },
          {
            values: {
              account: w.acc['111U'],
              exchangeRate: 24_321,
              creditInAccountCurrency: 33.33,
            },
          },
        ],
      },
    },
  );
  await submit(w, 'journalEntry', entry);
  const row = (
    await connectionOf(app)
      .query.selectFrom('journalEntryAccounts')
      .select(['id'])
      .where('documentId', '=', entry)
      .where('account', '=', w.acc['331U'])
      .executeTakeFirstOrThrow<Row>()
  ).id;
  const money = await payment(w, 'purchase', supplier, 2, 66.67, 25_123);
  const id = await invoice(w, 'purchase', supplier, {
    rate: 25_500,
    items: [
      { qty: 1, rate: 33.33 },
      { qty: 1, rate: 66.67, expenseAccount: w.acc['152'] },
    ],
    advances: [
      {
        referenceType: 'journalEntry',
        referenceName: entry,
        referenceRow: row,
        allocatedAmount: 33.33,
      },
      taking(money, 66.67),
    ],
  });
  // round(33.33 x 24 321) = 810 619; round(66.67 x 25 123) = 1 674 950.
  expect(await partyLines(app, id, w.acc['331U'])).toEqual([
    [33.33, 810_619],
    [66.67, 1_674_950],
  ]);
  // 64 431 less than at 25 500, over rows worth 849 915 and 1 700 085: the last takes what rounding left.
  expect(await ledger(app, w, id)).toEqual({
    '156': [828_440, 0],
    '152': [1_657_129, 0],
    '331U': [0, 2_485_569],
  });
  expect(await owed(app, id)).toEqual([0, 0]);
});

test('no advance, or an advance at the invoice rate: the ledger is as it always was', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await party(w, 'purchase');
  const plain = await invoice(w, 'purchase', supplier);
  expect(await ledger(app, w, plain)).toEqual({
    '156': [255_000_000, 0],
    '331U': [0, 255_000_000],
  });
  expect(await partyLines(app, plain, w.acc['331U'])).toEqual([
    [10_000, 255_000_000],
  ]);
  const same = await payment(w, 'purchase', supplier, 2, 4_000, 25_500);
  const id = await invoice(w, 'purchase', supplier, {
    advances: [taking(same, 4_000)],
  });
  expect(await partyLines(app, id, w.acc['331U'])).toEqual([
    [10_000, 255_000_000],
  ]);
  const [reference] = await references(app, same);
  expect(amount(reference.exchangeRate)).toBe(25_500);
  expect(amount(reference.exchangeGainLoss)).toBe(0);
  // Nothing was booked at another rate, so the advance may be let go of as before.
  ok(await unreconcile(w, same, 'purchase', id), 201);

  // Paid after the invoice, outside its advance table: the difference goes to the exchange accounts, as before.
  const later = await payment(
    w,
    'purchase',
    supplier,
    4,
    10_000,
    25_600,
    plain,
  );
  const journals = await gainLossJournals(app, later);
  expect(journals).toHaveLength(1);
  expect((await ledger(app, w, String(journals[0].id)))['635']).toEqual([
    1_000_000, 0,
  ]);
});

/** What a party's account holds in all, as `[dollars, dong]`, debit positive. */
async function balance(app: Application, account: string, who: string) {
  const rows = (
    await connectionOf(app)
      .query.selectFrom('glEntries')
      .selectAll()
      .where('account', '=', account)
      .where('party', '=', who)
      .execute<Row>()
  ).filter((line) => line.isCancelled !== true && line.isCancelled !== 1);
  return [
    rows.reduce(
      (sum, l) =>
        sum +
        amount(l.debitInAccountCurrency) -
        amount(l.creditInAccountCurrency),
      0,
    ),
    rows.reduce((sum, l) => sum + amount(l.debit) - amount(l.credit), 0),
  ];
}

const giveBack = (w: World, who: string, against: string, month: number) =>
  invoice(w, 'purchase', who, {
    items: [{ qty: -2, rate: 1_000 }],
    values: {
      isReturn: true,
      returnAgainst: against,
      postingDate: day(month),
      updateOutstandingForSelf: false,
    },
  });

test('a fifth returned off the debt, then the rest paid: the payable closes to nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await party(w, 'purchase');
  const advance = await payment(w, 'purchase', supplier, 2, 4_000, 25_000);
  const id = await invoice(w, 'purchase', supplier, {
    advances: [taking(advance, 4_000)],
  });
  const returned = await giveBack(w, supplier, id, 4);
  // The goods at what they were booked for (50 600 000), the debt at the invoice's rate (51 000 000): a gain.
  const expected = {
    '331U': [51_000_000, 0],
    '156': [0, 50_600_000],
    '515': [0, 400_000],
  };
  expect(await ledger(app, w, returned)).toEqual(expected);
  expect(await owed(app, id)).toEqual([4_000, 102_000_000]);
  const posting = app.container.resolve(postingServiceToken);
  await connectionOf(app).transaction((tx) =>
    posting.repost(tx, { type: 'purchaseInvoice', id: returned }),
  );
  expect(await ledger(app, w, returned)).toEqual(expected);

  await payment(w, 'purchase', supplier, 5, 4_000, 25_600, id);
  expect(await owed(app, id)).toEqual([0, 0]);
  expect(await balance(app, w.acc['331U'], supplier)).toEqual([0, 0]);
});

test('a return of what is already paid gives advance money back at its rate, and the refund closes to nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await party(w, 'purchase');
  const advance = await payment(w, 'purchase', supplier, 2, 4_000, 25_000);
  const id = await invoice(w, 'purchase', supplier, {
    advances: [taking(advance, 4_000)],
  });
  await payment(w, 'purchase', supplier, 4, 6_000, 25_500, id);
  const returned = await giveBack(w, supplier, id, 5);
  const expected = {
    '331U': [50_000_000, 0],
    '156': [0, 50_600_000],
    '635': [600_000, 0],
  };
  expect(await ledger(app, w, returned)).toEqual(expected);
  expect(
    amount(
      (await rowOf(app, 'purchaseInvoices', returned)).advanceRateReturned,
    ),
  ).toBe(2_000);
  const posting = app.container.resolve(postingServiceToken);
  await connectionOf(app).transaction((tx) =>
    posting.repost(tx, { type: 'purchaseInvoice', id: returned }),
  );
  expect(await ledger(app, w, returned)).toEqual(expected);

  // The supplier pays the 2 000 back at 25 600.
  const refund = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: day(6),
        partyType: 'supplier',
        party: supplier,
        paidFrom: w.acc['331U'],
        paidTo: w.acc['111U'],
        paidAmount: 2_000,
        receivedAmount: 2_000,
        sourceExchangeRate: 25_600,
        targetExchangeRate: 25_600,
      },
      lines: {
        references: [
          {
            values: {
              referenceDoctype: 'purchaseInvoice',
              referenceName: returned,
              allocatedAmount: -2_000,
            },
          },
        ],
      },
    }),
  );
  ok(refund, 201);
  await submit(w, 'paymentEntry', refund.body.data!.id);
  expect(await owed(app, returned)).toEqual([0, 0]);
  expect(await balance(app, w.acc['331U'], supplier)).toEqual([0, 0]);
});

test('money dated after the invoice is not an advance: the invoice keeps its rate and the difference is a gain or loss', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await party(w, 'purchase');
  const after = await payment(w, 'purchase', supplier, 4, 4_000, 25_000);
  const id = await invoice(w, 'purchase', supplier, {
    advances: [taking(after, 4_000)],
  });
  expect(await partyLines(app, id, w.acc['331U'])).toEqual([
    [10_000, 255_000_000],
  ]);
  const [reference] = await references(app, after);
  expect(amount(reference.exchangeRate)).toBe(25_500);
  const journals = await gainLossJournals(app, after);
  expect(journals).toHaveLength(1);
  expect((await ledger(app, w, String(journals[0].id)))['515']).toEqual([
    0, 2_000_000,
  ]);
  expect(await owed(app, id)).toEqual([6_000, 153_000_000]);
});

test('a deferred expense moves out of 242 what the advance rate put in', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await party(w, 'purchase');
  const advance = await payment(w, 'purchase', supplier, 2, 4_000, 25_000);
  const id = await invoice(w, 'purchase', supplier, {
    items: [
      {
        qty: 10,
        rate: 1_000,
        enableDeferredExpense: true,
        deferredExpenseAccount: w.acc['242'],
        serviceStartDate: `${YEAR}-03-01`,
        serviceEndDate: `${YEAR}-03-31`,
      },
    ],
    advances: [taking(advance, 4_000)],
  });
  expect((await ledger(app, w, id))['242']).toEqual([253_000_000, 0]);
  ok(
    await call(
      w.admin,
      '/accounting/settings',
      send({ automaticallyProcessDeferredAccountingEntry: false }, 'PUT'),
    ),
    200,
  );
  const run = await create(w.admin, 'processDeferredAccounting', {
    type: 'expense',
    startDate: `${YEAR}-03-01`,
    endDate: `${YEAR}-03-31`,
    postingDate: day(4),
  });
  await submit(w, 'processDeferredAccounting', run);
  expect((await ledger(app, w, id))['242']).toEqual([253_000_000, 253_000_000]);
});

test('the card of a fixed asset costs what the ledger holds for it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = randomUUID().slice(0, 6);
  const ofType = async (accountType: string) =>
    String(
      (
        await connectionOf(app)
          .query.selectFrom('accounts')
          .select(['id'])
          .where('accountType', '=', accountType)
          .where('isGroup', '=', false)
          .executeTakeFirstOrThrow<Row>()
      ).id,
    );
  const category = await create(
    w.admin,
    'assetCategory',
    { name: `Máy móc ${mark}` },
    {
      lines: {
        financeBooks: [
          {
            values: {
              depreciationMethod: 'straightLine',
              totalNumberOfDepreciations: 60,
              frequencyOfDepreciation: 1,
            },
          },
        ],
        accounts: [
          {
            values: {
              fixedAssetAccount: await ofType('fixedAsset'),
              accumulatedDepreciationAccount: await ofType(
                'accumulatedDepreciation',
              ),
              depreciationExpenseAccount: await ofType('depreciation'),
            },
          },
        ],
      },
    },
  );
  const item = await create(w.admin, 'item', {
    name: `Máy cắt ${mark}`,
    uom: await create(w.admin, 'uom', { name: `Chiếc ${mark}` }),
    itemGroup: await create(w.admin, 'itemGroup', { name: `TSCĐ ${mark}` }),
    itemType: 'service',
    isFixedAsset: true,
    assetCategory: category,
    autoCreateAssets: true,
    assetNamingSeries: 'TS-',
  });
  const root = await connectionOf(app)
    .query.selectFrom('locations')
    .select(['id'])
    .where('parentLocation', 'is', null)
    .executeTakeFirstOrThrow<Row>();
  const hall = await create(w.admin, 'location', {
    name: `Xưởng ${mark}`,
    parentLocation: root.id,
  });
  const supplier = await party(w, 'purchase');
  const advance = await payment(w, 'purchase', supplier, 2, 4_000, 25_000);
  const id = await invoice(w, 'purchase', supplier, {
    items: [
      {
        itemCode: item,
        qty: 1,
        rate: 10_000,
        assetLocation: hall,
        expenseAccount: undefined,
      },
    ],
    advances: [taking(advance, 4_000)],
  });
  const card = await connectionOf(app)
    .query.selectFrom('assets')
    .selectAll()
    .where('purchaseInvoice', '=', id)
    .executeTakeFirstOrThrow<Row>();
  expect(amount(card.netPurchaseAmount)).toBe(253_000_000);
});
