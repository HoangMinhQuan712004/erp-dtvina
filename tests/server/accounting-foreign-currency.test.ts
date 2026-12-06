// @vitest-environment node
import { expect } from 'vitest';

import {
  YEAR,
  amount,
  call,
  connectionOf,
  glOf,
  type Row,
  gainLossJournals,
  rowOf,
  saveRate,
  send,
  step,
  test,
  usdInvoice,
  world,
} from './accounting-fx-world.js';

/**
 * Foreign currency (B17, docs/design/accounting-fields/gd3-ngoai-te.md): the rate of the day, an invoice in dollars, a payment at another
 * rate and the exchange gain or loss journal it makes, and what cancelling gives back. Company currency VND, one account in USD.
 */
test('an invoice in dollars takes the rate of its day and posts the pair of amounts', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  expect((await saveRate(w, `${YEAR}-06-14`, 24_800)).status).toBe(201);
  expect((await saveRate(w, `${YEAR}-06-15`, 25_000)).status).toBe(201);
  const id = await usdInvoice(w, `${YEAR}-06-16`, 100);
  const head = await rowOf(app, 'salesInvoices', id);
  // The newest rate on or before the day: the 15th.
  expect(amount(head.conversionRate)).toBe(25_000);
  expect(head.currency).toBe('USD');
  expect(amount(head.grandTotal)).toBe(100);
  expect(amount(head.baseGrandTotal)).toBe(2_500_000);
  expect(amount(head.outstandingAmount)).toBe(100);
  const gl = await glOf(app, id);
  const party = gl.find((line) => line.account === w.receivable)!;
  expect(amount(party.debit)).toBe(2_500_000);
  expect(amount(party.debitInAccountCurrency)).toBe(100);
  expect(party.accountCurrency).toBe('USD');
  expect(party.transactionCurrency).toBe('USD');
  expect(amount(party.transactionExchangeRate)).toBe(25_000);
  const income = gl.find((line) => line.account !== w.receivable)!;
  expect(amount(income.credit)).toBe(2_500_000);
  expect(amount(income.creditInTransactionCurrency)).toBe(100);
  expect(gl.reduce((sum, line) => sum + amount(line.debit) - amount(line.credit), 0)).toBe(0);
});

test('the ageing in party currency (in_party_currency) reads the dollars of a dollar invoice and says the currency', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  expect((await saveRate(w, `${YEAR}-07-01`, 25_000)).status).toBe(201);
  const id = await usdInvoice(w, `${YEAR}-07-02`, 100);
  const read = async (extra: string) => {
    const reply = await call(
      w.admin,
      `/accounting/reports/aging?accountType=receivable&mode=detail&reportDate=${YEAR}-07-31${extra}`,
    );
    expect({ status: reply.status, error: reply.body.error }).toEqual({ status: 200, error: undefined });
    const rows = (reply.body.data as unknown as { rows: Row[] }).rows;
    return rows.find((row) => row.voucherNo === id)!;
  };
  // Off: the company's money (accounts_receivable.py:527).
  expect(await read('')).toMatchObject({ invoiced: 2_500_000, outstanding: 2_500_000, currency: 'VND' });
  // On: the account's currency, and the row says which.
  expect(await read('&inPartyCurrency=true')).toMatchObject({ invoiced: 100, outstanding: 100, currency: 'USD' });
  // A party account picked reads the same way (:303, :524).
  expect(await read(`&partyAccount=${w.receivable}`)).toMatchObject({ outstanding: 100, currency: 'USD' });
  // The summary carries the currency of the party's rows.
  const summary = await call(
    w.admin,
    `/accounting/reports/aging?accountType=receivable&mode=summary&reportDate=${YEAR}-07-31&inPartyCurrency=true`,
  );
  const party = (summary.body.data as unknown as { rows: Row[] }).rows.find((row) => row.party === w.customer)!;
  // The world is shared with the tests before: other dollar invoices of the customer stay open, so the sum is dollars, not dong.
  expect(party.currency).toBe('USD');
  expect(Number(party.outstanding)).toBeGreaterThanOrEqual(100);
  expect(Number(party.outstanding)).toBeLessThan(10_000);
});

test('a receipt at a higher rate books the gain to the gain account; cancelling it takes the journal back', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await saveRate(w, `${YEAR}-07-01`, 25_000, { forBuying: false });
  const inv = await usdInvoice(w, `${YEAR}-07-02`, 100);
  const paid = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: `${YEAR}-07-10`,
        partyType: 'customer',
        party: w.customer,
        paidFrom: w.receivable,
        paidTo: w.cash,
        paidAmount: 100,
        sourceExchangeRate: 26_000,
        targetExchangeRate: 26_000,
      },
      lines: {
        references: [{ values: { referenceDoctype: 'salesInvoice', referenceName: inv, allocatedAmount: 100 } }],
      },
    }),
  );
  expect({ status: paid.status, error: paid.body.error }).toEqual({ status: 201, error: undefined });
  const id = paid.body.data!.id;
  const head = await rowOf(app, 'paymentEntries', id);
  expect(amount(head.basePaidAmount)).toBe(2_600_000);
  expect(amount(head.baseReceivedAmount)).toBe(2_600_000);
  expect(head.paidFromAccountCurrency).toBe('USD');
  // The remark of the payment names the dollars and the invoice by its number, never by its id.
  const invoiceNumber = String((await rowOf(app, 'salesInvoices', inv)).number);
  expect(String(head.remarks)).toContain('Thu USD 100 từ');
  expect(String(head.remarks)).toContain(`vào hoá đơn bán hàng ${invoiceNumber}`);
  // The remark names the kind of document in words, never the key of its type.
  expect(String(head.remarks)).not.toContain('salesInvoice');
  expect(String(head.remarks)).not.toContain(inv);
  const refs = await connectionOf(app)
    .query.selectFrom('paymentEntryReferences')
    .selectAll()
    .where('documentId', '=', id)
    .execute<Row>();
  expect(amount(refs[0].exchangeRate)).toBe(25_000);
  expect(amount(refs[0].exchangeGainLoss)).toBe(100_000);
  expect((await step(w.admin, 'paymentEntry', id, 'submit')).status).toBe(200);
  const gl = await glOf(app, id);
  const party = gl.find((line) => line.account === w.receivable)!;
  expect(amount(party.credit)).toBe(2_600_000);
  expect(amount(party.creditInAccountCurrency)).toBe(100);
  // The invoice is paid in dollars though 100 000 đồng remain on it until the journal comes.
  expect(amount((await rowOf(app, 'salesInvoices', inv)).outstandingAmount)).toBe(0);
  const journals = await gainLossJournals(app, id);
  expect(journals).toHaveLength(1);
  const journal = journals[0];
  expect(journal.voucherType).toBe('exchangeGainOrLoss');
  expect(journal.status).toBe('approved');
  expect(String(journal.remark)).toContain(`theo hoá đơn bán hàng ${invoiceNumber}`);
  expect(String(journal.remark)).not.toContain('salesInvoice');
  expect(amount(journal.totalDebit)).toBe(100_000);
  expect(amount(journal.totalCredit)).toBe(100_000);
  const lines = await glOf(app, String(journal.id));
  const partyLine = lines.find((line) => line.account === w.receivable)!;
  const gainLine = lines.find((line) => line.account === w.acc['32'])!;
  expect(amount(partyLine.debit)).toBe(100_000);
  expect(amount(partyLine.debitInAccountCurrency)).toBe(0);
  expect(partyLine.againstVoucher).toBe(inv);
  expect(amount(gainLine.credit)).toBe(100_000);
  // The base outstanding of the invoice is nil: 2 500 000 - 2 600 000 + 100 000.
  const ledger = await connectionOf(app)
    .query.selectFrom('paymentLedgerEntries')
    .selectAll()
    .where('againstVoucherNo', '=', inv)
    .where('delinked', '=', false)
    .execute<Row>();
  expect(ledger.reduce((sum, line) => sum + amount(line.amount), 0)).toBe(0);
  expect(ledger.reduce((sum, line) => sum + amount(line.amountInAccountCurrency), 0)).toBe(0);
  // Cancelling the payment cancels the journal.
  expect((await step(w.admin, 'paymentEntry', id, 'cancel')).status).toBe(200);
  // The journal is cancelled in the cancellation's own transaction: it is already cancelled when the answer comes.
  expect((await gainLossJournals(app, id)).map((row) => row.status)).toEqual(['cancelled']);
});

test('a receipt at a lower rate books the loss to the loss account', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await saveRate(w, `${YEAR}-08-01`, 25_000);
  const inv = await usdInvoice(w, `${YEAR}-08-02`, 100);
  const paid = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: `${YEAR}-08-10`,
        partyType: 'customer',
        party: w.customer,
        paidFrom: w.receivable,
        paidTo: w.cash,
        paidAmount: 100,
        sourceExchangeRate: 24_000,
        targetExchangeRate: 24_000,
      },
      lines: {
        references: [{ values: { referenceDoctype: 'salesInvoice', referenceName: inv, allocatedAmount: 100 } }],
      },
    }),
  );
  expect({ status: paid.status, error: paid.body.error }).toEqual({ status: 201, error: undefined });
  const id = paid.body.data!.id;
  expect((await step(w.admin, 'paymentEntry', id, 'submit')).status).toBe(200);
  const journals = await gainLossJournals(app, id);
  expect(journals).toHaveLength(1);
  const lines = await glOf(app, String(journals[0].id));
  const partyLine = lines.find((line) => line.account === w.receivable)!;
  const lossLine = lines.find((line) => line.account === w.acc['45'])!;
  // 100 USD paid at 24 000 against an invoice of 25 000: 100 000 short, the party line is credited back.
  expect(amount(partyLine.credit)).toBe(100_000);
  expect(amount(lossLine.debit)).toBe(100_000);
});

test('the company settings route takes the exchange accounts, the revaluation switch and the default finance book', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const saved = await call(
    w.admin,
    '/accounting/company',
    send(
      {
        exchangeGainAccount: w.acc['32'],
        exchangeLossAccount: w.acc['45'],
        autoExchangeRateRevaluation: true,
        autoErrFrequency: 'monthly',
      },
      'PUT',
    ),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({ status: 200, error: undefined });
  expect(saved.body.data).toMatchObject({
    exchangeGainAccount: w.acc['32'],
    exchangeLossAccount: w.acc['45'],
    autoExchangeRateRevaluation: true,
    autoErrFrequency: 'monthly',
  });
  const refused = await call(w.admin, '/accounting/company', send({ autoErrFrequency: 'yearly' }, 'PUT'));
  expect(refused.status).toBe(400);
  const off = await call(
    w.admin,
    '/accounting/company',
    send({ autoExchangeRateRevaluation: false, autoErrFrequency: null }, 'PUT'),
  );
  expect(off.status).toBe(200);
});

test('a payment whose gain or loss journal cannot be made is not approved at all: the journal is made in the approval\'s transaction', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await saveRate(w, `${YEAR}-09-01`, 25_000, { forBuying: false });
  const inv = await usdInvoice(w, `${YEAR}-09-02`, 100);
  const company = (body: Record<string, unknown>) => call(w.admin, '/accounting/company', send(body, 'PUT'));
  const paid = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: `${YEAR}-09-10`,
        partyType: 'customer',
        party: w.customer,
        paidFrom: w.receivable,
        paidTo: w.cash,
        paidAmount: 100,
        sourceExchangeRate: 26_000,
        targetExchangeRate: 26_000,
      },
      lines: {
        references: [{ values: { referenceDoctype: 'salesInvoice', referenceName: inv, allocatedAmount: 100 } }],
      },
    }),
  );
  expect(paid.status).toBe(201);
  const id = paid.body.data!.id;
  const gain = (await connectionOf(app).query.selectFrom('companies').select(['exchangeGainAccount', 'exchangeLossAccount', 'exchangeGainLossAccount']).executeTakeFirstOrThrow()) as Record<string, unknown>;
  expect((await company({ exchangeGainAccount: null, exchangeLossAccount: null, exchangeGainLossAccount: null })).status).toBe(200);
  try {
    const refused = await step(w.admin, 'paymentEntry', id, 'submit');
    expect(refused.status).toBeGreaterThanOrEqual(400);
    // Nothing of the approval stays: the payment is a draft, it posted no ledger line and no journal was left behind.
    expect((await rowOf(app, 'paymentEntries', id)).status).toBe('draft');
    expect(await glOf(app, id)).toHaveLength(0);
    expect(await gainLossJournals(app, id)).toHaveLength(0);
  } finally {
    await company({
      exchangeGainAccount: gain.exchangeGainAccount,
      exchangeLossAccount: gain.exchangeLossAccount,
      exchangeGainLossAccount: gain.exchangeGainLossAccount,
    });
  }
  // With the accounts back the same payment is approved, with its journal.
  expect((await step(w.admin, 'paymentEntry', id, 'submit')).status).toBe(200);
  expect(await gainLossJournals(app, id)).toHaveLength(1);
});
