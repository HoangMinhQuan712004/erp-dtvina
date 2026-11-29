// @vitest-environment node
import { expect } from 'vitest';

import {
  YEAR,
  amount,
  call,
  connectionOf,
  create,
  glOf,
  rowOf,
  saveRate,
  send,
  step,
  test,
  usdInvoice,
  world,
  type Row,
} from './accounting-fx-world.js';

/**
 * B17, the period-end revaluation (gd3-ngoai-te.md 3; ERPNext exchange_rate_revaluation.py): a dollar invoice at 25 000, the rate at
 * month end 26 000, "Get Entries", the document, its journal entry at the new rate against the unrealized account, the reversal, and the
 * ledger figures a financial statement reads.
 */
const END = `${YEAR}-10-31`;

test('a dollar receivable is revalued at the month-end rate; the journal and its reversal move the base balance and back', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const connection = connectionOf(app);
  expect((await saveRate(w, `${YEAR}-10-01`, 25_000)).status).toBe(201);
  expect((await saveRate(w, END, 26_000)).status).toBe(201);
  const invoice = await usdInvoice(w, `${YEAR}-10-02`, 100);
  // The one account the revaluation books to.
  const unrealized = await create(w.admin, 'account', {
    name: 'Chênh lệch tỷ giá chưa thực hiện',
    accountNumber: '4131',
    parentAccount: w.acc['5'],
  });

  // Without the account the journals are refused; the entries ("Get Entries") do not need it.
  const entries = await call(w.admin, `/accounting/exchangeRateRevaluation/entries?postingDate=${END}`);
  expect({ status: entries.status, error: entries.body.error }).toEqual({ status: 200, error: undefined });
  const rows = entries.body.data as unknown as Row[];
  const party = rows.find((row) => row.account === w.receivable)!;
  expect(party.party).toBe(w.customer);
  expect(amount(party.balanceInAccountCurrency)).toBe(100);
  expect(amount(party.currentExchangeRate)).toBe(25_000);
  expect(amount(party.balanceInBaseCurrency)).toBe(2_500_000);
  expect(amount(party.newExchangeRate)).toBe(26_000);
  expect(amount(party.newBalanceInBaseCurrency)).toBe(2_600_000);
  expect(amount(party.gainLoss)).toBe(100_000);

  const doc = await call(
    w.admin,
    '/documents/exchangeRateRevaluation/records',
    send({
      values: { postingDate: END },
      lines: { accounts: rows.map((row) => ({ values: row })) },
    }),
  );
  expect({ status: doc.status, error: doc.body.error }).toEqual({ status: 201, error: undefined });
  const id = doc.body.data!.id;
  const head = await rowOf(app, 'exchangeRateRevaluations', id);
  expect(amount(head.totalGainLoss)).toBe(100_000);
  expect(amount(head.gainLossUnbooked)).toBe(100_000);
  expect((await step(w.admin, 'exchangeRateRevaluation', id, 'submit')).status).toBe(200);

  const noAccount = await call(w.admin, `/accounting/exchangeRateRevaluation/${id}/journals`, send({}));
  expect(noAccount.body.error?.reason).toBe('ACCOUNTING_ERR_UNREALIZED_ACCOUNT');
  await connection.query
    .updateTable('companies')
    .set({ unrealizedExchangeGainLossAccount: unrealized })
    .where('id', '=', 'main')
    .execute();
  const made = await call(w.admin, `/accounting/exchangeRateRevaluation/${id}/journals`, send({}));
  expect({ status: made.status, error: made.body.error }).toEqual({ status: 200, error: undefined });
  const journalId = (made.body.data as unknown as { revaluation: string }).revaluation;
  expect(journalId).toBeTruthy();
  const journal = await rowOf(app, 'journalEntries', journalId);
  expect(journal.voucherType).toBe('exchangeRateRevaluation');
  expect(journal.status).toBe('draft');
  expect((await step(w.admin, 'journalEntry', journalId, 'submit')).status).toBe(200);
  const gl = await glOf(app, journalId);
  const receivableLines = gl.filter((line) => line.account === w.receivable);
  const unrealizedLine = gl.find((line) => line.account === unrealized)!;
  // The party line is debited the 100 000 difference in the company's currency only; the dollars do not move.
  expect(receivableLines.reduce((sum, line) => sum + amount(line.debit) - amount(line.credit), 0)).toBe(100_000);
  expect(receivableLines.reduce((sum, line) => sum + amount(line.debitInAccountCurrency) - amount(line.creditInAccountCurrency), 0)).toBe(0);
  expect(amount(unrealizedLine.credit)).toBe(100_000);
  expect(gl.reduce((sum, line) => sum + amount(line.debit) - amount(line.credit), 0)).toBe(0);

  // Reversing: a draft journal, once; a second press refuses while that draft stands.
  const reversed = await call(w.admin, `/accounting/exchangeRateRevaluation/${id}/reverse`, send({ postingDate: `${YEAR}-11-01` }));
  expect({ status: reversed.status, error: reversed.body.error }).toEqual({ status: 200, error: undefined });
  const [reverseId] = (reversed.body.data as unknown as { journals: string[] }).journals;
  const reverseHead = await rowOf(app, 'journalEntries', reverseId);
  expect(reverseHead.status).toBe('draft');
  expect(reverseHead.reversalOf).toBe(journalId);
  expect((await call(w.admin, `/accounting/exchangeRateRevaluation/${id}/reverse`, send({}))).body.error?.reason).toBe(
    'ACCOUNTING_ERR_REVERSE_DRAFT',
  );
  expect((await step(w.admin, 'journalEntry', reverseId, 'submit')).status).toBe(200);
  const back = await glOf(app, reverseId);
  expect(
    back.filter((line) => line.account === w.receivable).reduce((sum, line) => sum + amount(line.credit) - amount(line.debit), 0),
  ).toBe(100_000);
  // The invoice itself never moved.
  expect(amount((await rowOf(app, 'salesInvoices', invoice)).outstandingAmount)).toBe(100);

  // Cancelling the revaluation cancels no journal (ERPNext, decision 5 of the coordinator).
  expect((await step(w.admin, 'exchangeRateRevaluation', id, 'cancel')).status).toBe(200);
  expect((await rowOf(app, 'journalEntries', journalId)).status).toBe('approved');
});

test('a revaluation with no gain or loss anywhere is refused, and a rate within the rounding allowance is left out', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const day = `${YEAR}-12-15`;
  expect((await saveRate(w, `${YEAR}-12-01`, 25_000)).status).toBe(201);
  await usdInvoice(w, `${YEAR}-12-02`, 10);
  // The rate of the day is the same as the invoice's: the rows hold no gain or loss and the document is refused.
  const doc = await call(
    w.admin,
    '/documents/exchangeRateRevaluation/records',
    send({ values: { postingDate: day, roundingLossAllowance: 1.5 } }),
  );
  expect(doc.body.error?.reason).toBe('ACCOUNTING_ERR_ALLOWANCE');
  const empty = await call(
    w.admin,
    '/documents/exchangeRateRevaluation/records',
    send({ values: { postingDate: day }, lines: { accounts: [] } }),
  );
  if (empty.status === 201) {
    const refused = await step(w.admin, 'exchangeRateRevaluation', empty.body.data!.id, 'submit');
    expect(refused.body.error?.reason).toBe('ACCOUNTING_ERR_NO_GAIN_LOSS');
  } else {
    expect(empty.status).toBe(400);
  }
});

test('the B03 source of the exchange effect reads the revaluation journals: gain, loss and net, by scope and period', async ({
  app,
  testApp,
}) => {
  await world(app, testApp);
  const { reportContext } = await import('../../server/accounting/reports/shared.js');
  const { fxRevaluation } = await import('../../server/accounting/financial/tt99-sources.js');
  const ctx = await reportContext(connectionOf(app));
  const read = async (scope: 'cash' | 'nonCash', kind: 'gain' | 'loss' | 'net', from: string, to: string) => {
    const env = {
      ctx,
      columns: [{ key: 'c', from, to }],
      round: (value: number) => value,
      once: <T>(_key: string, load: () => Promise<T>) => load(),
    };
    const out = await (fxRevaluation as any).compute(env, { scope, kind });
    return amount(out.c.value);
  };
  // Up to the end of October only the revaluation journal is in: 100 000 credited to the unrealized account.
  expect(await read('nonCash', 'gain', `${YEAR}-01-01`, END)).toBe(100_000);
  expect(await read('nonCash', 'loss', `${YEAR}-01-01`, END)).toBe(0);
  expect(await read('nonCash', 'net', `${YEAR}-01-01`, END)).toBe(100_000);
  expect(await read('cash', 'net', `${YEAR}-01-01`, END)).toBe(0);
  // November holds its reversal: 100 000 debited, so the loss is 100 000 and the net is minus that; the whole year nets to nil.
  expect(await read('nonCash', 'loss', `${YEAR}-11-01`, `${YEAR}-11-30`)).toBe(100_000);
  expect(await read('nonCash', 'net', `${YEAR}-11-01`, `${YEAR}-11-30`)).toBe(-100_000);
  expect(await read('nonCash', 'net', `${YEAR}-01-01`, `${YEAR}-12-31`)).toBe(0);
});
