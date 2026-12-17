/**
 * The examples of the task, number by number (docs/design/ngoai-te.md, "Quyết định của điều phối"): a dollar debt on the dong
 * accounts 131 and 331, a dollar bank account on the dong ledger, in one book of each regime with Kế toán on or off.
 */
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { autoReconcileServiceToken } from '../../server/accounting/auto-reconcile.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { checkForeignBooks } from './accounting-fx-books-check.js';
import {
  YEAR,
  amount,
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';

interface Book {
  readonly regime: 'TT99' | 'TT133';
  readonly books: boolean;
  readonly app: Application;
  readonly admin: Session;
  readonly item: string;
  readonly bank: string;
  readonly vnd: string;
  readonly usd: string;
}

export function fxMatrix(regime: 'TT99' | 'TT133', books: boolean): void {
  const test = createAppTest({
    createServer: createStandaloneServer,
    config: {
      app: { publicOrigin: 'http://localhost' },
      auth: { secret: 'test-auth-secret-at-least-32-characters' },
      features: {
        disabled: books ? ['itemGroup'] : ['accounting', 'itemGroup'],
        accountingRegime: regime,
      },
    },
  });

  test(
    `${regime}, Kế toán ${books ? 'on' : 'off'}: dollar debts and a dollar bank account`,
    { timeout: 180_000 },
    async ({ app, testApp }) => {
      const book = await openBook(
        regime,
        books,
        app,
        await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS),
      );
      await purchaseSide(book);
      await salesSide(book);
      await splitPayments(book);
      await prepayment(book);
      await cancelAndReverse(book);
      await mixedCurrencies(book);
      await dollarBank(book);
      await bankDocuments(book);
      await writeOffDollars(book);
      await advanceByJournal(book);
      await revaluedPrepayment(book);
      await paidAtOnce(book);
      await takenAtApproval(book, 'journalEntry');
      await takenAtApproval(book, 'paymentEntry');
      await provisionedDebt(book);
      await wholeLedger(book);
      if (book.books) await checkForeignBooks(book);
    },
  );
}

const day = (month: number, date: number): string =>
  `${YEAR}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;

async function ok(
  reply: ReturnType<typeof call>,
): Promise<{ id: string } & Row> {
  const answer = await reply;
  expect({ error: answer.body.error, ok: answer.status < 300 }).toEqual({
    error: undefined,
    ok: true,
  });
  return answer.body.data as { id: string } & Row;
}

async function openBook(
  regime: 'TT99' | 'TT133',
  books: boolean,
  app: Application,
  admin: Session,
): Promise<Book> {
  await ok(
    call(
      admin,
      '/erp/setup',
      send({
        companyName: 'Công ty đô',
        taxId: '0101234567',
        ...(books
          ? {
              chart: regime === 'TT99' ? 'vn_tt99_2025' : 'vn_tt133_2016',
              fiscalYearStart: day(1, 1),
            }
          : {}),
      }),
    ),
  );
  const db = connectionOf(app);
  await db.query
    .updateTable('currencies')
    .set({ active: true })
    .where('name', '=', 'USD')
    .execute();
  const found = await db.query
    .selectFrom('fiscalYears')
    .select(['id'])
    .execute<Row>();
  if (!found.length)
    await create(admin, 'fiscalYear', {
      name: String(YEAR),
      yearStartDate: day(1, 1),
      yearEndDate: day(12, 31),
    });
  const uom = await create(admin, 'uom', { name: 'Cái đô' });
  const item = await create(admin, 'item', {
    name: 'Dịch vụ đô',
    uom,
    isStockItem: false,
  });
  const bank = await create(admin, 'bank', { name: 'Ngân hàng đô' });
  const ledger = async (number: string) =>
    String(
      (
        await db.query
          .selectFrom('accounts')
          .select(['id'])
          .where('accountNumber', '=', number)
          .executeTakeFirstOrThrow<Row>()
      ).id,
    );
  const vndLedger = books
    ? await ledger(regime === 'TT99' ? '112' : '1121')
    : null;
  const usdLedger = books
    ? await ledger(regime === 'TT99' ? '112' : '1122')
    : null;
  const account = (
    name: string,
    currency: string,
    companyAccount: string | null,
  ) =>
    create(admin, 'bankAccount', {
      bank,
      name,
      currency,
      isCompanyAccount: true,
      ...(companyAccount ? { companyAccount } : {}),
    });
  const vnd = await account('Tài khoản đồng', 'VND', vndLedger);
  const usd = await account('Tài khoản đô', 'USD', usdLedger);
  for (const [date, rate] of [
    [day(1, 5), 25_000],
    [day(1, 31), 25_400],
    [day(2, 28), 25_600],
  ] as const)
    await ok(
      call(
        admin,
        '/documents/currencyExchange/records',
        send({
          values: {
            date,
            fromCurrency: 'USD',
            toCurrency: 'VND',
            exchangeRate: rate,
          },
        }),
      ),
    );
  if (books) {
    // Capital in the dong account: the ledger account must stay on the debit side.
    const capital = await create(
      admin,
      'journalEntry',
      {
        voucherType: 'journalEntry',
        postingDate: day(1, 1),
      },
      {
        lines: {
          accounts: [
            {
              values: {
                account: vndLedger,
                bankAccount: vnd,
                debitInAccountCurrency: 900_000_000,
              },
            },
            {
              values: {
                account: String(
                  (
                    await db.query
                      .selectFrom('accounts')
                      .select(['id'])
                      .where('accountNumber', 'like', '4111%')
                      .where('isGroup', '=', false)
                      .orderBy('accountNumber')
                      .executeTakeFirstOrThrow<Row>()
                  ).id,
                ),
                creditInAccountCurrency: 900_000_000,
              },
            },
          ],
        },
      },
    );
    await ok(step(admin, 'journalEntry', capital, 'submit'));
  }
  return { regime, books, app, admin, item, bank, vnd, usd };
}

// ---- documents ------------------------------------------------------------------------------------------------------

type Side = 'supplier' | 'customer';
const INVOICE = {
  supplier: 'purchaseInvoice',
  customer: 'salesInvoice',
} as const;

async function party(book: Book, side: Side, name: string): Promise<string> {
  return create(book.admin, side, { name: `${name} ${side}` });
}

async function invoice(
  book: Book,
  side: Side,
  id: string,
  date: string,
  price: number,
  currency = 'USD',
  rate = 25_000,
) {
  const made = await ok(
    call(
      book.admin,
      `/documents/${INVOICE[side]}/records`,
      send({
        values: {
          postingDate: date,
          [side]: id,
          currency,
          ...(currency === 'VND' ? {} : { conversionRate: rate }),
        },
        lines: {
          items: [{ values: { itemCode: book.item, qty: 1, rate: price } }],
        },
      }),
    ),
  );
  await ok(step(book.admin, INVOICE[side], made.id, 'submit'));
  return made.id;
}

interface Payment {
  readonly side: Side;
  readonly party: string;
  readonly date: string;
  /** In the debt's currency. */
  readonly amount: number;
  readonly rate: number;
  readonly invoice?: string;
  readonly from?: 'vnd' | 'usd';
}

async function payment(book: Book, input: Payment): Promise<string> {
  const from = input.from ?? 'vnd';
  const money = from === 'vnd' ? input.amount * input.rate : input.amount;
  const out = input.side === 'supplier';
  const made = await ok(
    call(
      book.admin,
      '/documents/paymentEntry/records',
      send({
        values: {
          paymentType: out ? 'pay' : 'receive',
          postingDate: input.date,
          partyType: input.side,
          party: input.party,
          partyCurrency: 'USD',
          bankAccount: from === 'vnd' ? book.vnd : book.usd,
          paidAmount: out ? money : input.amount,
          receivedAmount: out ? input.amount : money,
          ...(out
            ? { targetExchangeRate: input.rate }
            : { sourceExchangeRate: input.rate }),
          ...(from === 'usd'
            ? { sourceExchangeRate: input.rate, targetExchangeRate: input.rate }
            : {}),
          chequeNo: 'UNC',
          chequeDate: input.date,
        },
        ...(input.invoice
          ? {
              lines: {
                references: [
                  {
                    values: {
                      referenceDoctype: INVOICE[input.side],
                      referenceName: input.invoice,
                      allocatedAmount: input.amount,
                    },
                  },
                ],
              },
            }
          : {}),
      }),
    ),
  );
  await ok(step(book.admin, 'paymentEntry', made.id, 'submit'));
  return made.id;
}

/** Revalue the parties (or bank accounts) named, and approve what it books. */
async function revalue(
  book: Book,
  date: string,
  wanted: readonly string[],
  includeAdvances = false,
  provisionedAmount = 0,
) {
  const answer = await call(
    book.admin,
    `/accounting/exchangeRateRevaluation/entries?postingDate=${date}${includeAdvances ? '&includeAdvances=true' : ''}`,
  );
  expect(answer.body.error).toBeUndefined();
  const rows = (answer.body.data as unknown as Row[]).filter((row) =>
    wanted.includes(String(row.party ?? row.bankAccount)),
  );
  const doc = await ok(
    call(
      book.admin,
      '/documents/exchangeRateRevaluation/records',
      send({
        values: { postingDate: date },
        lines: {
          accounts: rows.map((values) => ({
            values: provisionedAmount
              ? { ...values, provisionedAmount }
              : values,
          })),
        },
      }),
    ),
  );
  await ok(step(book.admin, 'exchangeRateRevaluation', doc.id, 'submit'));
  const made = await call(
    book.admin,
    `/accounting/exchangeRateRevaluation/${doc.id}/journals`,
    send({}),
  );
  expect(made.body.error).toBeUndefined();
  for (const journal of Object.values(
    made.body.data as unknown as Record<string, string | null>,
  ))
    if (journal) await ok(step(book.admin, 'journalEntry', journal, 'submit'));
  return { id: doc.id, rows };
}

// ---- reading --------------------------------------------------------------------------------------------------------

const gl = (book: Book) =>
  connectionOf(book.app)
    .query.selectFrom('glEntries')
    .selectAll()
    .where('isCancelled', '=', false)
    .execute<Row>();

/** What a party owes (positive) in both currencies, from the general ledger and from the payment ledger: they must agree. */
async function debt(book: Book, side: Side, id: string, currency = 'USD') {
  const sign = side === 'customer' ? 1 : -1;
  const lines = (await gl(book)).filter(
    (row) => row.party === id && row.accountCurrency === currency,
  );
  const dong = lines.reduce(
    (sum, row) => sum + sign * (amount(row.debit) - amount(row.credit)),
    0,
  );
  const own = lines.reduce(
    (sum, row) =>
      sum +
      sign *
        (amount(row.debitInAccountCurrency) -
          amount(row.creditInAccountCurrency)),
    0,
  );
  const ledger = (
    await connectionOf(book.app)
      .query.selectFrom('paymentLedgerEntries')
      .selectAll()
      .where('party', '=', id)
      .where('accountCurrency', '=', currency)
      .where('delinked', '=', false)
      .execute<Row>()
  ).reduce(
    (sum, row) => ({
      dong: sum.dong + amount(row.amount),
      own: sum.own + amount(row.amountInAccountCurrency),
    }),
    { dong: 0, own: 0 },
  );
  const round = (value: number) => Math.round(value * 100) / 100 + 0;
  expect([round(ledger.dong), round(ledger.own)]).toEqual([
    round(dong),
    round(own),
  ]);
  return [round(own), round(dong)];
}

/** Net financial income (positive) or expense that a party's vouchers have booked, by the accounts 515 and 635. */
async function result(book: Book, from: ReadonlySet<string>): Promise<number> {
  const rows = await connectionOf(book.app)
    .query.selectFrom('accounts')
    .select(['id', 'accountNumber'])
    .where('accountNumber', 'in', ['515', '635'])
    .execute<Row>();
  const ids = new Set(rows.map((row) => String(row.id)));
  return (await gl(book))
    .filter(
      (row) => ids.has(String(row.account)) && !from.has(String(row.voucherNo)),
    )
    .reduce((sum, row) => sum + amount(row.credit) - amount(row.debit), 0);
}
const vouchersNow = async (book: Book) =>
  new Set((await gl(book)).map((row) => String(row.voucherNo)));

// ---- the examples ---------------------------------------------------------------------------------------------------

/** 1.000 USD bought at 25.000; 25.400 at the period end loses 400.000; paid at 26.000 loses 600.000 more. */
async function purchaseSide(book: Book) {
  const supplier = await party(book, 'supplier', 'Ví dụ 1');
  const bill = await invoice(book, 'supplier', supplier, day(1, 6), 1000);
  expect(await debt(book, 'supplier', supplier)).toEqual([1000, 25_000_000]);
  let before = await vouchersNow(book);
  // Revaluation is the accounting module's: without it the whole difference shows at the payment.
  if (book.books) {
    const { rows } = await revalue(book, day(1, 31), [supplier]);
    expect(rows.map((row) => amount(row.gainLoss))).toEqual([-400_000]);
    expect(await debt(book, 'supplier', supplier)).toEqual([1000, 25_400_000]);
    expect(await result(book, before)).toBe(-400_000);
    before = await vouchersNow(book);
  }
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 10),
    amount: 1000,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
  expect(await result(book, before)).toBe(book.books ? -600_000 : -1_000_000);
}

async function salesSide(book: Book) {
  // Selling is the accounting module's: there are no customers without it.
  if (!book.books) return;
  const customer = await party(book, 'customer', 'Ví dụ 1');
  const bill = await invoice(book, 'customer', customer, day(1, 6), 1000);
  expect(await debt(book, 'customer', customer)).toEqual([1000, 25_000_000]);
  let before = await vouchersNow(book);
  if (book.books) {
    await revalue(book, day(1, 31), [customer]);
    expect(await debt(book, 'customer', customer)).toEqual([1000, 25_400_000]);
    expect(await result(book, before)).toBe(400_000);
    before = await vouchersNow(book);
  }
  await payment(book, {
    side: 'customer',
    party: customer,
    date: day(2, 10),
    amount: 1000,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'customer', customer)).toEqual([0, 0]);
  expect(await result(book, before)).toBe(book.books ? 600_000 : 1_000_000);
}

/** Two period ends and two payments, 400 then 600. */
async function splitPayments(book: Book) {
  const supplier = await party(book, 'supplier', 'Trả hai lần');
  const bill = await invoice(book, 'supplier', supplier, day(1, 7), 1000);
  if (book.books) await revalue(book, day(1, 31), [supplier]);
  let before = await vouchersNow(book);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 10),
    amount: 400,
    rate: 26_000,
    invoice: bill,
  });
  // 400 at (26.000 - 25.400), or from 25.000 where nothing is revalued.
  expect(await result(book, before)).toBe(book.books ? -240_000 : -400_000);
  expect(await debt(book, 'supplier', supplier)).toEqual([
    600,
    book.books ? 15_240_000 : 15_000_000,
  ]);
  if (book.books) {
    before = await vouchersNow(book);
    await revalue(book, day(2, 28), [supplier]);
    expect(await result(book, before)).toBe(-120_000);
    expect(await debt(book, 'supplier', supplier)).toEqual([600, 15_360_000]);
  }
  before = await vouchersNow(book);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(3, 10),
    amount: 600,
    rate: 26_000,
    invoice: bill,
  });
  expect(await result(book, before)).toBe(book.books ? -240_000 : -600_000);
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
}

/** 300 USD prepaid at 24.800 is not revalued, is set against the invoice, and the rest is paid. */
async function prepayment(book: Book) {
  const supplier = await party(book, 'supplier', 'Trả trước');
  const advance = await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(1, 8),
    amount: 300,
    rate: 24_800,
  });
  const bill = await invoice(book, 'supplier', supplier, day(1, 9), 1000);
  if (book.books) {
    const { rows } = await revalue(book, day(1, 31), [supplier]);
    expect(rows.map((row) => amount(row.balanceInAccountCurrency))).toEqual([
      -1000,
    ]);
  }
  const { data } = (
    await call(
      book.admin,
      `${matching(book)}/entries?${book.books ? 'partyType=supplier&' : ''}party=${supplier}${book.books ? `&receivablePayableAccount=${await payableOf(book, bill)}` : ''}`,
    )
  ).body as unknown as { data: { payments: Row[]; invoices: Row[] } };
  expect(
    data.payments.map((row) => [
      row.referenceName,
      row.currency,
      amount(row.amount),
    ]),
  ).toEqual([[advance, 'USD', 300]]);
  const pairs = await ok(
    call(
      book.admin,
      `${matching(book)}/allocate`,
      send({ payments: data.payments, invoices: data.invoices }),
    ),
  );
  await ok(
    call(
      book.admin,
      `${matching(book)}/reconcile`,
      send({
        ...(book.books ? { partyType: 'supplier' } : {}),
        party: supplier,
        ...onAccount(book, await payableOf(book, bill)),
        allocations: pairs as unknown as Row[],
      }),
    ),
  );
  expect((await debt(book, 'supplier', supplier))[0]).toBe(700);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 10),
    amount: 700,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
}

/** Matching by hand: the accounting tool, or Mua hàng's own when Kế toán is off (which finds the payable account itself). */
const matching = (book: Book): string =>
  `/${book.books ? 'accounting' : 'purchasing'}/reconciliation`;
const onAccount = (book: Book, account: string) =>
  book.books ? { receivablePayableAccount: account } : {};

const payableOf = async (book: Book, bill: string): Promise<string> =>
  String(
    (
      await connectionOf(book.app)
        .query.selectFrom('purchaseInvoices')
        .select(['creditTo'])
        .where('id', '=', bill)
        .executeTakeFirstOrThrow<Row>()
    ).creditTo,
  );

/** A payment cancelled gives the revalued debt back; a revaluation made by mistake and reversed counts for nothing. */
async function cancelAndReverse(book: Book) {
  const supplier = await party(book, 'supplier', 'Huỷ và đảo');
  const bill = await invoice(book, 'supplier', supplier, day(1, 10), 1000);
  if (book.books) {
    const wrong = await revalue(book, day(1, 31), [supplier]);
    const reversed = await call(
      book.admin,
      `/accounting/exchangeRateRevaluation/${wrong.id}/reverse`,
      send({}),
    );
    expect(reversed.body.error).toBeUndefined();
    for (const journal of (
      reversed.body.data as unknown as { journals: string[] }
    ).journals)
      await ok(step(book.admin, 'journalEntry', journal, 'submit'));
    expect(await debt(book, 'supplier', supplier)).toEqual([1000, 25_000_000]);
    await revalue(book, day(1, 31), [supplier]);
  }
  const paid = await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 10),
    amount: 1000,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
  await ok(step(book.admin, 'paymentEntry', paid, 'cancel'));
  await expect
    .poll(() => debt(book, 'supplier', supplier), { timeout: 10_000 })
    .toEqual([1000, book.books ? 25_400_000 : 25_000_000]);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 11),
    amount: 1000,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
}

/** A supplier owed dong and dollars: every place that picks a voucher keeps them apart. */
async function mixedCurrencies(book: Book) {
  const supplier = await party(book, 'supplier', 'Hai loại tiền');
  const dong = await invoice(
    book,
    'supplier',
    supplier,
    day(1, 11),
    5_000_000,
    'VND',
  );
  const dollars = await invoice(book, 'supplier', supplier, day(1, 12), 100);
  const advance = await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(1, 13),
    amount: 40,
    rate: 25_000,
  });
  const payable = await payableOf(book, dong);
  expect(await payableOf(book, dollars)).toBe(payable);
  const { data } = (
    await call(
      book.admin,
      `${matching(book)}/entries?${book.books ? 'partyType=supplier&' : ''}party=${supplier}${book.books ? `&receivablePayableAccount=${payable}` : ''}`,
    )
  ).body as unknown as { data: { payments: Row[]; invoices: Row[] } };
  expect(
    data.invoices
      .map((row) => [row.currency, amount(row.outstandingAmount)])
      .sort(),
  ).toEqual([
    ['USD', 100],
    ['VND', 5_000_000],
  ]);
  const pairs = (await ok(
    call(
      book.admin,
      `${matching(book)}/allocate`,
      send({ payments: data.payments, invoices: data.invoices }),
    ),
  )) as unknown as Row[];
  expect(
    pairs.map((row) => [
      row.referenceName,
      row.invoiceNumber,
      amount(row.allocatedAmount),
    ]),
  ).toEqual([[advance, dollars, 40]]);
  const crossed = await call(
    book.admin,
    `${matching(book)}/reconcile`,
    send({
      ...(book.books ? { partyType: 'supplier' } : {}),
      party: supplier,
      ...onAccount(book, payable),
      allocations: [{ ...pairs[0], invoiceNumber: dong }],
    }),
  );
  expect(crossed.body.error?.reason).toBe('ACCOUNTING_RECON_CURRENCY_MISMATCH');
  // A dollar payment cannot name the dong invoice.
  const wrong = await call(
    book.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'pay',
        postingDate: day(1, 14),
        partyType: 'supplier',
        party: supplier,
        partyCurrency: 'USD',
        bankAccount: book.vnd,
        paidAmount: 2_500_000,
        receivedAmount: 100,
        targetExchangeRate: 25_000,
        chequeNo: 'UNC',
        chequeDate: day(1, 14),
      },
      lines: {
        references: [
          {
            values: {
              referenceDoctype: 'purchaseInvoice',
              referenceName: dong,
              allocatedAmount: 100,
            },
          },
          {
            values: {
              referenceDoctype: 'purchaseInvoice',
              referenceName: dollars,
              allocatedAmount: 60,
            },
          },
        ],
      },
    }),
  );
  expect(wrong.body.error?.reason).toBe('ACCOUNTING_PE_REFERENCE_CURRENCY');
  if (!book.books) return;
  const summary = await call(
    book.admin,
    `/accounting/reports/aging?reportDate=${day(1, 31)}&accountType=payable&parties=${supplier}&inPartyCurrency=true&mode=summary`,
  );
  if (summary.status === 200) {
    const rows = (summary.body.data as unknown as { rows: Row[] }).rows;
    expect(
      rows
        .map((row) => [
          row.currency,
          amount(row.outstanding),
          amount(row.difference),
        ])
        .sort(),
    ).toEqual([
      ['USD', 60, 0],
      ['VND', 5_000_000, 0],
    ]);
  } else
    expect([summary.status, summary.body.error?.reason]).toEqual([
      200,
      undefined,
    ]);
  await pickers(book, supplier, dong, dollars, advance, payable);
}

/** The other places that pick a voucher, for the same supplier: USD 100 owed and USD 40 paid ahead, VND 5.000.000 owed. */
async function pickers(
  book: Book,
  supplier: string,
  dong: string,
  dollars: string,
  advance: string,
  payable: string,
) {
  const get = async (url: string) => {
    const answer = await call(book.admin, url);
    expect({ url, error: answer.body.error }).toEqual({
      url,
      error: undefined,
    });
    return answer.body.data as unknown;
  };
  // The advances an invoice can take: the dong invoice takes no dollar advance.
  const advances = async (bill: string) =>
    (
      (await get(
        `/accounting/invoices/purchaseInvoice/${bill}/advances`,
      )) as Row[]
    ).map((row) => row.id);
  expect(await advances(dong)).toEqual([]);
  expect(await advances(dollars)).toEqual([advance]);

  // A payment request: it asks for the debt's own currency.
  const asked = (await get(
    `/accounting/paymentRequests/fromInvoice?referenceDoctype=purchaseInvoice&referenceName=${dollars}`,
  )) as { values: Row };
  expect([asked.values.currency, asked.values.partyAccountCurrency]).toEqual([
    'USD',
    'USD',
  ]);

  // The voucher picker of a journal entry names the currency; writing off takes dong debts only.
  const choices = (await get(
    `/accounting/journalEntries/referenceChoices?type=purchaseInvoice&account=${payable}&party=${supplier}`,
  )) as Row[];
  expect(
    choices.map((row) => [row.id, String(row.name).includes('(USD)')]).sort(),
  ).toEqual(
    [
      [dong, false],
      [dollars, true],
    ].sort(),
  );
  const writeOff = (await get(
    '/accounting/journalEntries/outstandingInvoices?basedOn=payable',
  )) as { items: Row[] };
  const offered = writeOff.items.map((row) => row.id);
  expect([offered.includes(dong), offered.includes(dollars)]).toEqual([
    true,
    true,
  ]);

  // Automatic matching pairs the dollar advance with the dollar invoice alone.
  await ok(
    call(
      book.admin,
      '/accounting/settings',
      send({ autoReconcilePayments: true }, 'PUT'),
    ),
  );
  const job = await ok(
    call(
      book.admin,
      '/documents/processPaymentReconciliation/records',
      send({
        values: {
          partyType: 'supplier',
          party: supplier,
          receivablePayableAccount: payable,
        },
      }),
    ),
  );
  await ok(step(book.admin, 'processPaymentReconciliation', job.id, 'submit'));
  await book.app.container.resolve(autoReconcileServiceToken).run(job.id);
  const owed = async (bill: string) =>
    amount(
      (
        await connectionOf(book.app)
          .query.selectFrom('purchaseInvoices')
          .select(['outstandingAmount'])
          .where('id', '=', bill)
          .executeTakeFirstOrThrow<Row>()
      ).outstandingAmount,
    );
  await expect.poll(() => owed(dollars), { timeout: 20_000 }).toBe(60);
  expect(await owed(dong)).toBe(5_000_000);
  expect(await debt(book, 'supplier', supplier)).toEqual([60, 1_500_000]);
  expect(await debt(book, 'supplier', supplier, 'VND')).toEqual([
    5_000_000, 5_000_000,
  ]);

  // Unmatching shows the dollars and gives them back.
  const linked = (await get(
    `/accounting/unreconcile/linked?voucherType=paymentEntry&voucherNo=${advance}`,
  )) as Row[];
  expect(
    linked.map((row) => [
      row.referenceName,
      row.accountCurrency,
      amount(row.allocatedAmount),
    ]),
  ).toEqual([[dollars, 'USD', 40]]);
  const undone = await ok(
    call(
      book.admin,
      '/documents/unreconcilePayment/records',
      send({
        values: { voucherType: 'paymentEntry', voucherNo: advance },
        lines: {
          allocations: [
            {
              values: {
                referenceDoctype: 'purchaseInvoice',
                referenceName: dollars,
              },
            },
          ],
        },
      }),
    ),
  );
  await ok(step(book.admin, 'unreconcilePayment', undone.id, 'submit'));
  expect(await owed(dollars)).toBe(100);
  expect(await debt(book, 'supplier', supplier)).toEqual([60, 1_500_000]);

  // A dollar return is matched against dollar invoices only.
  const back = await ok(
    call(
      book.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: {
          postingDate: day(1, 20),
          supplier,
          currency: 'USD',
          conversionRate: 25_000,
          isReturn: true,
        },
        lines: {
          items: [{ values: { itemCode: book.item, qty: -1, rate: 30 } }],
        },
      }),
    ),
  );
  await ok(step(book.admin, 'purchaseInvoice', back.id, 'submit'));
  const open = (await get(
    `/accounting/reconciliation/entries?partyType=supplier&party=${supplier}&receivablePayableAccount=${payable}`,
  )) as { payments: Row[]; invoices: Row[] };
  expect(
    open.payments.find((row) => row.referenceName === back.id)?.currency,
  ).toBe('USD');
  const pairs = (await ok(
    call(
      book.admin,
      '/accounting/reconciliation/allocate',
      send({ payments: open.payments, invoices: open.invoices }),
    ),
  )) as unknown as Row[];
  expect(new Set(pairs.map((row) => row.invoiceNumber))).toEqual(
    new Set([dollars]),
  );
}

/** Buy dollars with dong, receive and pay in dollars, then revalue the balance of the dollar account. */
async function dollarBank(book: Book) {
  const bought = await ok(
    call(
      book.admin,
      '/documents/paymentEntry/records',
      send({
        values: {
          paymentType: 'internalTransfer',
          postingDate: day(1, 15),
          paidFromBankAccount: book.vnd,
          paidToBankAccount: book.usd,
          paidAmount: 50_000_000,
          receivedAmount: 2000,
          targetExchangeRate: 25_000,
          chequeNo: 'MUA',
          chequeDate: day(1, 15),
        },
      }),
    ),
  );
  await ok(step(book.admin, 'paymentEntry', bought.id, 'submit'));
  if (book.books) {
    const customer = await party(book, 'customer', 'Thu đô');
    const sale = await invoice(book, 'customer', customer, day(1, 16), 500);
    await payment(book, {
      side: 'customer',
      party: customer,
      date: day(1, 17),
      amount: 500,
      rate: 25_000,
      invoice: sale,
      from: 'usd',
    });
    expect(await debt(book, 'customer', customer)).toEqual([0, 0]);
  }
  const supplier = await party(book, 'supplier', 'Chi đô');
  const bill = await invoice(book, 'supplier', supplier, day(1, 16), 700);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(1, 17),
    amount: 700,
    rate: 25_000,
    invoice: bill,
    from: 'usd',
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
  const held = async () => {
    const lines = (await gl(book)).filter(
      (row) => row.bankAccount === book.usd,
    );
    return [
      lines.reduce(
        (sum, row) =>
          sum +
          amount(row.debitInAccountCurrency) -
          amount(row.creditInAccountCurrency),
        0,
      ),
      lines.reduce(
        (sum, row) => sum + amount(row.debit) - amount(row.credit),
        0,
      ),
    ];
  };
  if (!book.books) return;
  const [dollars, dong] = await held();
  const { rows } = await revalue(book, day(1, 31), [book.usd]);
  expect(rows.map((row) => amount(row.gainLoss))).toEqual([
    dollars * 25_400 - dong,
  ]);
  expect(await held()).toEqual([dollars, dollars * 25_400]);
}

/**
 * The vouchers made straight from a transaction of a bank account: journal entries, transfers between the dollar and the dong
 * account both ways, one and many at a time, and each account's reconciliation statement in its own money.
 */
async function bankDocuments(book: Book) {
  if (!book.books) return;
  const db = connectionOf(book.app);
  const accountOf = async (number: string) =>
    String(
      (
        await db.query
          .selectFrom('accounts')
          .select(['id'])
          .where('accountNumber', 'like', `${number}%`)
          .where('isGroup', '=', false)
          .orderBy('accountNumber')
          .executeTakeFirstOrThrow<Row>()
      ).id,
    );
  const ledgerOf = async (bankAccount: string) =>
    String(
      (
        await db.query
          .selectFrom('bankAccounts')
          .select(['companyAccount'])
          .where('id', '=', bankAccount)
          .executeTakeFirstOrThrow<Row>()
      ).companyAccount,
    );
  const income = await accountOf('515');
  const expense = await accountOf('635');
  const txn = async (values: Row) => {
    const id = await create(book.admin, 'bankTransaction', {
      referenceNumber: 'SAOKE',
      ...values,
    });
    await ok(step(book.admin, 'bankTransaction', id, 'submit'));
    return id;
  };
  const post = async (path: string, body: unknown) => {
    const answer = await call(
      book.admin,
      `/accounting/bank/transactions${path}`,
      send(body),
    );
    expect({ path, error: answer.body.error }).toEqual({
      path,
      error: undefined,
    });
    return answer.body.data as unknown as Row;
  };
  const made = (date: string) => ({
    referenceNumber: 'GD',
    referenceDate: date,
    postingDate: date,
  });
  /** What the ledger holds on a bank account: dollars and dong. */
  const held = async (bankAccount: string): Promise<[number, number]> => {
    const ledger = await ledgerOf(bankAccount);
    const dollar = bankAccount === book.usd;
    const lines = (await gl(book)).filter(
      (row) =>
        String(row.account) === ledger &&
        String(row.postingDate).slice(0, 10) <= day(2, 28) &&
        (dollar
          ? row.accountCurrency === 'USD'
          : row.accountCurrency !== 'USD'),
    );
    const sum = (debit: string, credit: string) =>
      Math.round(
        lines.reduce(
          (total, row) => total + amount(row[debit]) - amount(row[credit]),
          0,
        ) * 100,
      ) / 100;
    return [
      sum('debitInAccountCurrency', 'creditInAccountCurrency'),
      sum('debit', 'credit'),
    ];
  };
  /** A step moved the two accounts by exactly this: [dollars, dong of the dollar account], [dong of the dong account]. */
  const moves = async (
    step_: () => Promise<unknown>,
    dollars: number,
    dollarDong: number,
    dong: number,
  ) => {
    const before = [await held(book.usd), await held(book.vnd)];
    await step_();
    const after = [await held(book.usd), await held(book.vnd)];
    expect([
      Math.round((after[0]![0] - before[0]![0]) * 100) / 100,
      after[0]![1] - before[0]![1],
      after[1]![1] - before[1]![1],
    ]).toEqual([dollars, dollarDong, dong]);
  };
  const done = async (id: string, size: number) => {
    const row = await db.query
      .selectFrom('bankTransactions')
      .select(['allocatedAmount', 'unallocatedAmount', 'bankTransactionStatus'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow<Row>();
    expect([
      row.bankTransactionStatus,
      amount(row.allocatedAmount),
      amount(row.unallocatedAmount),
    ]).toEqual(['reconciled', size, 0]);
  };

  // Rate of February: 25.400.
  // A dollar deposit with cents against a dong income account.
  const gift = await txn({
    date: day(2, 2),
    bankAccount: book.usd,
    deposit: 100.5,
  });
  await moves(
    () =>
      post(`/${gift}/journal`, { ...made(day(2, 2)), secondAccount: income }),
    100.5,
    2_552_700,
    0,
  );
  await done(gift, 100.5);
  // Bulk bank entry and the entry the screen builds itself.
  const fee = await txn({
    date: day(2, 3),
    bankAccount: book.usd,
    withdrawal: 10.25,
  });
  await moves(
    () =>
      post('/bulk-bank-entry', { bankTransactions: [fee], account: expense }),
    -10.25,
    -260_350,
    0,
  );
  await done(fee, 10.25);
  const usdLedger = await ledgerOf(book.usd);
  const charge = await txn({
    date: day(2, 4),
    bankAccount: book.usd,
    withdrawal: 33.33,
  });
  await moves(
    () =>
      post(`/${charge}/bank-entry`, {
        chequeDate: day(2, 4),
        postingDate: day(2, 4),
        chequeNo: 'PHI',
        entries: [
          {
            account: usdLedger,
            credit: 33.33,
            debit: 0,
          },
          { account: expense, debit: 33.33, credit: 0 },
        ],
      }),
    -33.33,
    -846_582,
    0,
  );
  await done(charge, 33.33);
  // Dollars sold: the dong account takes their value at the day's rate.
  const sold = await txn({
    date: day(2, 5),
    bankAccount: book.usd,
    withdrawal: 200,
  });
  await moves(
    async () =>
      post(`/${sold}/transfer`, {
        postingDate: day(2, 5),
        referenceDate: day(2, 5),
        referenceNo: 'BAN',
        paidTo: await ledgerOf(book.vnd),
      }),
    -200,
    -5_080_000,
    5_080_000,
  );
  await done(sold, 200);
  // Dollars bought, a round sum.
  const bought = await txn({
    date: day(2, 6),
    bankAccount: book.vnd,
    withdrawal: 2_540_000,
  });
  await moves(
    async () =>
      post(`/${bought}/transfer`, {
        postingDate: day(2, 6),
        referenceDate: day(2, 6),
        referenceNo: 'MUA2',
        paidTo: await ledgerOf(book.usd),
      }),
    100,
    2_540_000,
    -2_540_000,
  );
  await done(bought, 2_540_000);
  // A sum that is no whole number of cents: the two dong left over are booked as the difference.
  const odd = await txn({
    date: day(2, 7),
    bankAccount: book.vnd,
    withdrawal: 1_000_000,
  });
  await moves(
    async () =>
      post(`/${odd}/transfer`, {
        postingDate: day(2, 7),
        referenceDate: day(2, 7),
        referenceNo: 'MUA3',
        paidTo: await ledgerOf(book.usd),
      }),
    39.37,
    999_998,
    -1_000_000,
  );
  await done(odd, 1_000_000);
  // Many at once: the other side is named as a bank account.
  const sweep = await txn({
    date: day(2, 8),
    bankAccount: book.usd,
    withdrawal: 50,
  });
  await moves(
    () =>
      post('/bulk-transfer', {
        bankTransactions: [sweep],
        bankAccount: book.vnd,
      }),
    -50,
    -1_270_000,
    1_270_000,
  );
  await done(sweep, 50);
  // Both statements of one transfer: the dong are the other bank's figure, not a worked-out one.
  const left = await txn({
    date: day(2, 9),
    bankAccount: book.usd,
    withdrawal: 20,
  });
  const arrived = await txn({
    date: day(2, 9),
    bankAccount: book.vnd,
    deposit: 507_000,
  });
  await moves(
    async () =>
      post(`/${left}/transfer`, {
        postingDate: day(2, 9),
        referenceDate: day(2, 9),
        referenceNo: 'BAN2',
        paidTo: await ledgerOf(book.vnd),
        mirrorTransactionId: arrived,
      }),
    -20,
    -508_000,
    507_000,
  );
  await done(left, 20);
  await done(arrived, 507_000);

  // Each statement is in its account's money and starts from that account's own balance.
  for (const bankAccount of [book.usd, book.vnd]) {
    const answer = await call(
      book.admin,
      `/accounting/bank/reports/bankReconciliationStatement?account=${bankAccount}&reportDate=${day(2, 28)}`,
    );
    const report = answer.body.data as unknown as Row;
    const [dollars, dong] = await held(bankAccount);
    const dollar = bankAccount === book.usd;
    expect([report.foreign, report.accountCurrency]).toEqual([
      dollar,
      dollar ? 'USD' : 'VND',
    ]);
    expect(Math.round(amount(report.balanceAsPerSystem) * 100) / 100).toBe(
      dollar ? dollars : dong,
    );
    // A transfer matched on one bank's statement only waits for the other one, on both statements (one clearance date per
    // voucher); everything else made from a transaction is cleared, the mirrored transfer with it.
    expect(
      (report.rows as Row[])
        .filter((row) =>
          ['GD', 'PHI', 'SAOKE', 'BAN', 'BAN2', 'MUA2', 'MUA3'].includes(
            String(row.referenceNo),
          ),
        )
        .map((row) => [row.referenceNo, amount(row.debit), amount(row.credit)]),
    ).toEqual(
      dollar
        ? [
            ['BAN', 0, 200],
            ['MUA2', 100, 0],
            ['MUA3', 39.37, 0],
            ['SAOKE', 0, 50],
          ]
        : [
            ['BAN', 5_080_000, 0],
            ['MUA2', 0, 2_540_000],
            ['MUA3', 0, 1_000_000],
            ['SAOKE', 1_270_000, 0],
          ],
    );
    expect(Math.round(amount(report.calculatedBankBalance) * 100)).toBe(
      Math.round(
        (amount(report.balanceAsPerSystem) -
          amount(report.totalDebit) +
          amount(report.totalCredit) +
          amount(report.amountsNotReflectedInSystem)) *
          100,
      ),
    );
  }
}

/**
 * "Lấy hoá đơn còn nợ" offers dollar debts with their booked value; after the write-off entry nothing remains in either
 * currency. A dollar bill partly paid at another rate and revalued is the hard one.
 */
async function writeOffDollars(book: Book) {
  if (!book.books) return;
  const db = connectionOf(book.app);
  const expense = String(
    (
      await db.query
        .selectFrom('accounts')
        .select(['id'])
        .where('accountNumber', 'like', '635%')
        .where('isGroup', '=', false)
        .orderBy('accountNumber')
        .executeTakeFirstOrThrow<Row>()
    ).id,
  );
  const costCenter = (
    await db.query
      .selectFrom('companies')
      .select(['costCenter'])
      .executeTakeFirstOrThrow<Row>()
  ).costCenter;
  for (const side of ['customer', 'supplier'] as const) {
    const who = await party(book, side, 'Xoá nợ đô');
    const bill = await invoice(book, side, who, day(1, 20), 100);
    await payment(book, {
      side,
      party: who,
      date: day(2, 10),
      amount: 39.99,
      rate: 25_400,
      invoice: bill,
    });
    await revalue(book, day(2, 28), [who]);
    // 60,01 dollars left, carried at the rate of 28/02.
    expect(await debt(book, side, who)).toEqual([60.01, 1_536_256]);
    const offered = (await ok(
      call(
        book.admin,
        `/accounting/journalEntries/outstandingInvoices?basedOn=${side === 'customer' ? 'receivable' : 'payable'}`,
      ),
    )) as unknown as { items: Row[] };
    const row = offered.items.find((item) => item.id === bill)!;
    expect([
      row.currency,
      amount(row.outstanding),
      amount(row.bookValue),
    ]).toEqual(['USD', 60.01, 1_536_256]);
    const sales = side === 'customer';
    const entry = await create(
      book.admin,
      'journalEntry',
      { voucherType: 'writeOffEntry', postingDate: day(3, 2) },
      {
        lines: {
          accounts: [
            {
              values: {
                account: row.account,
                partyType: side,
                party: who,
                referenceType: sales ? 'salesInvoice' : 'purchaseInvoice',
                referenceName: bill,
                accountCurrency: row.currency,
                exchangeRate: row.exchangeRate,
                debitInAccountCurrency: sales ? 0 : row.outstanding,
                creditInAccountCurrency: sales ? row.outstanding : 0,
              },
            },
            {
              values: {
                account: expense,
                costCenter,
                debitInAccountCurrency: sales ? row.bookValue : 0,
                creditInAccountCurrency: sales ? 0 : row.bookValue,
              },
            },
          ],
        },
      },
    );
    await ok(step(book.admin, 'journalEntry', entry, 'submit'));
    expect(await debt(book, side, who)).toEqual([0, 0]);
  }
}

/** The approved advance applied to a dollar bill by hand: what is offered, then matched. */
async function applyAdvance(
  book: Book,
  supplier: string,
  bill: string,
  advance: string,
) {
  const payable = await payableOf(book, bill);
  const { data } = (
    await call(
      book.admin,
      `${matching(book)}/entries?partyType=supplier&party=${supplier}&receivablePayableAccount=${payable}`,
    )
  ).body as unknown as { data: { payments: Row[]; invoices: Row[] } };
  const payments = data.payments.filter((row) => row.referenceName === advance);
  expect(payments.map((row) => row.currency)).toEqual(['USD']);
  const pairs = await ok(
    call(
      book.admin,
      `${matching(book)}/allocate`,
      send({ payments, invoices: data.invoices }),
    ),
  );
  await ok(
    call(
      book.admin,
      `${matching(book)}/reconcile`,
      send({
        partyType: 'supplier',
        party: supplier,
        receivablePayableAccount: payable,
        allocations: pairs as unknown as Row[],
      }),
    ),
  );
}

/** An advance booked by a journal entry at 24.800, applied to a bill at 25.000, the rest paid at 26.000. */
async function advanceByJournal(book: Book) {
  if (!book.books) return;
  const supplier = await party(book, 'supplier', 'Ứng bằng phiếu kế toán');
  const bill = await invoice(book, 'supplier', supplier, day(1, 20), 1000);
  const bank = await connectionOf(book.app)
    .query.selectFrom('bankAccounts')
    .select(['companyAccount'])
    .where('id', '=', book.vnd)
    .executeTakeFirstOrThrow<Row>();
  const advance = await create(
    book.admin,
    'journalEntry',
    {
      voucherType: 'bankEntry',
      postingDate: day(1, 18),
      chequeNo: 'UNG',
      chequeDate: day(1, 18),
    },
    {
      lines: {
        accounts: [
          {
            values: {
              account: await payableOf(book, bill),
              partyType: 'supplier',
              party: supplier,
              accountCurrency: 'USD',
              exchangeRate: 24_800,
              debitInAccountCurrency: 100,
              isAdvance: 'yes',
            },
          },
          {
            values: {
              account: bank.companyAccount,
              bankAccount: book.vnd,
              creditInAccountCurrency: 2_480_000,
            },
          },
        ],
      },
    },
  );
  await ok(step(book.admin, 'journalEntry', advance, 'submit'));
  expect(await debt(book, 'supplier', supplier)).toEqual([900, 22_520_000]);
  await applyAdvance(book, supplier, bill, advance);
  // The bill keeps 900 dollars at its own rate; the 20.000 between the two rates are a gain.
  await expect
    .poll(() => debt(book, 'supplier', supplier), { timeout: 10_000 })
    .toEqual([900, 22_500_000]);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 12),
    amount: 900,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
}

/** A prepayment of 300 dollars at 24.800 taken into the month-end revaluation (25.400), then applied to the bill. */
async function revaluedPrepayment(book: Book) {
  if (!book.books) return;
  const supplier = await party(book, 'supplier', 'Trả trước đánh giá lại');
  const advance = await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(1, 8),
    amount: 300,
    rate: 24_800,
  });
  const bill = await invoice(book, 'supplier', supplier, day(1, 9), 1000);
  const { rows } = await revalue(book, day(1, 31), [supplier], true);
  expect(
    rows
      .map((row) => [
        amount(row.balanceInAccountCurrency),
        amount(row.gainLoss),
      ])
      .sort((a, b) => a[0]! - b[0]!),
  ).toEqual([
    [-1000, -400_000],
    [300, 180_000],
  ]);
  expect(await debt(book, 'supplier', supplier)).toEqual([700, 17_780_000]);
  await applyAdvance(book, supplier, bill, advance);
  await expect
    .poll(() => debt(book, 'supplier', supplier), { timeout: 10_000 })
    .toEqual([700, 17_780_000]);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 12),
    amount: 700,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
}

/**
 * The same advance, revalued, taken by the bill when it is approved: the bill books that part at the advance's rate, so the
 * 180.000 the revaluation had added goes back out as a loss and 700 dollars stay owed at the bill's own rate.
 */
async function takenAtApproval(
  book: Book,
  kind: 'journalEntry' | 'paymentEntry',
) {
  if (!book.books) return;
  const supplier = await party(book, 'supplier', `Cấn lúc duyệt ${kind}`);
  const db = connectionOf(book.app);
  let advance: string;
  let line: string | null = null;
  if (kind === 'paymentEntry')
    advance = await payment(book, {
      side: 'supplier',
      party: supplier,
      date: day(1, 8),
      amount: 300,
      rate: 24_800,
    });
  else {
    const bank = await db.query
      .selectFrom('bankAccounts')
      .select(['companyAccount'])
      .where('id', '=', book.vnd)
      .executeTakeFirstOrThrow<Row>();
    const any = await db.query
      .selectFrom('purchaseInvoices')
      .select(['creditTo'])
      .where('status', '=', 'approved')
      .executeTakeFirstOrThrow<Row>();
    advance = await create(
      book.admin,
      'journalEntry',
      {
        voucherType: 'bankEntry',
        postingDate: day(1, 8),
        chequeNo: 'UNG2',
        chequeDate: day(1, 8),
      },
      {
        lines: {
          accounts: [
            {
              values: {
                account: any.creditTo,
                partyType: 'supplier',
                party: supplier,
                accountCurrency: 'USD',
                exchangeRate: 24_800,
                debitInAccountCurrency: 300,
                isAdvance: 'yes',
              },
            },
            {
              values: {
                account: bank.companyAccount,
                bankAccount: book.vnd,
                creditInAccountCurrency: 7_440_000,
              },
            },
          ],
        },
      },
    );
    await ok(step(book.admin, 'journalEntry', advance, 'submit'));
    line = String(
      (
        await db.query
          .selectFrom('journalEntryAccounts')
          .select(['id'])
          .where('documentId', '=', advance)
          .where('party', '=', supplier)
          .executeTakeFirstOrThrow<Row>()
      ).id,
    );
  }
  await revalue(book, day(1, 31), [supplier], true);
  expect(await debt(book, 'supplier', supplier)).toEqual([-300, -7_620_000]);
  const made = await ok(
    call(
      book.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: {
          postingDate: day(2, 16),
          supplier,
          currency: 'USD',
          conversionRate: 25_000,
        },
        lines: {
          items: [{ values: { itemCode: book.item, qty: 1, rate: 1000 } }],
          advances: [
            {
              values: {
                referenceType: kind,
                referenceName: advance,
                referenceRow: line,
                allocatedAmount: 300,
              },
            },
          ],
        },
      }),
    ),
  );
  await ok(step(book.admin, 'purchaseInvoice', made.id, 'submit'));
  await expect
    .poll(() => debt(book, 'supplier', supplier), { timeout: 10_000 })
    .toEqual([700, 17_500_000]);
  await payment(book, {
    side: 'supplier',
    party: supplier,
    date: day(2, 17),
    amount: 700,
    rate: 26_000,
    invoice: made.id,
  });
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
}

/**
 * A customer owes 1.000 dollars of which 400 are provided for: month end revalues the other 600 only (240.000 of gain), and
 * collecting the whole debt still brings both currencies to nil.
 */
async function provisionedDebt(book: Book) {
  if (!book.books) return;
  const customer = await party(book, 'customer', 'Đã lập dự phòng');
  const bill = await invoice(book, 'customer', customer, day(1, 12), 1000);
  const { rows } = await revalue(book, day(1, 31), [customer], false, 400);
  expect(rows.map((row) => amount(row.gainLoss))).toEqual([400_000]);
  expect(await debt(book, 'customer', customer)).toEqual([1000, 25_240_000]);
  await payment(book, {
    side: 'customer',
    party: customer,
    date: day(2, 18),
    amount: 1000,
    rate: 26_000,
    invoice: bill,
  });
  expect(await debt(book, 'customer', customer)).toEqual([0, 0]);
}

/** A bill of 100 dollars paid at once from the dollar account: the account loses 100 dollars and their 2.540.000 dong. */
async function paidAtOnce(book: Book) {
  if (!book.books) return;
  const usd = await connectionOf(book.app)
    .query.selectFrom('bankAccounts')
    .select(['companyAccount'])
    .where('id', '=', book.usd)
    .executeTakeFirstOrThrow<Row>();
  const supplier = await party(book, 'supplier', 'Trả ngay bằng đô');
  const made = await ok(
    call(
      book.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: {
          postingDate: day(2, 15),
          supplier,
          currency: 'USD',
          conversionRate: 25_400,
          isPaid: true,
          cashBankAccount: usd.companyAccount,
        },
        lines: {
          items: [{ values: { itemCode: book.item, qty: 1, rate: 100 } }],
        },
      }),
    ),
  );
  await ok(step(book.admin, 'purchaseInvoice', made.id, 'submit'));
  expect(await debt(book, 'supplier', supplier)).toEqual([0, 0]);
  const lines = (await gl(book)).filter(
    (row) =>
      String(row.voucherNo) === made.id &&
      String(row.account) === String(usd.companyAccount),
  );
  expect(
    lines.map((row) => [
      row.accountCurrency,
      amount(row.creditInAccountCurrency),
      amount(row.credit),
      row.bankAccount,
    ]),
  ).toEqual([['USD', 100, 2_540_000, book.usd]]);

  // The dollar account's statement carries it, its bank transaction finds it, and matching clears it.
  const get = async (url: string) =>
    (await call(book.admin, url)).body.data as unknown as Row;
  const waiting = async () =>
    (
      (
        await get(
          `/accounting/bank/reports/bankReconciliationStatement?account=${book.usd}&reportDate=${day(2, 28)}`,
        )
      ).rows as Row[]
    )
      .filter((row) => row.paymentEntry === made.id)
      .map((row) => [amount(row.debit), amount(row.credit)]);
  expect(await waiting()).toEqual([[0, 100]]);
  const line = await create(book.admin, 'bankTransaction', {
    date: day(2, 15),
    bankAccount: book.usd,
    withdrawal: 100,
    referenceNumber: 'TN',
  });
  await ok(step(book.admin, 'bankTransaction', line, 'submit'));
  const found = (await get(
    `/accounting/bank/transactions/${line}/suggestions?documentTypes=purchaseInvoice`,
  )) as unknown as { rows: Row[] };
  expect(
    found.rows
      .filter((row) => row.id === made.id)
      .map((row) => [row.currency, amount(row.paidAmount)]),
  ).toEqual([['USD', 100]]);
  const matched = await ok(
    call(
      book.admin,
      `/accounting/bank/transactions/${line}/reconcile`,
      send({
        vouchers: [
          { paymentDocument: 'purchaseInvoice', paymentName: made.id },
        ],
      }),
    ),
  );
  expect([matched.status, amount(matched.unallocatedAmount)]).toEqual([
    'reconciled',
    0,
  ]);
  expect(await waiting()).toEqual([]);
}

/** Every voucher balances, and account 413 holds nothing. */
async function wholeLedger(book: Book) {
  const rows = await gl(book);
  const by = new Map<string, number>();
  for (const row of rows)
    by.set(
      String(row.voucherNo),
      (by.get(String(row.voucherNo)) ?? 0) +
        amount(row.debit) -
        amount(row.credit),
    );
  expect([...by.values()].filter((value) => Math.abs(value) > 0.001)).toEqual(
    [],
  );
  const unrealized = await connectionOf(book.app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', 'like', '413%')
    .execute<Row>();
  const ids = new Set(unrealized.map((row) => String(row.id)));
  expect(
    rows
      .filter((row) => ids.has(String(row.account)))
      .reduce((sum, row) => sum + amount(row.debit) - amount(row.credit), 0),
  ).toBe(0);
}
