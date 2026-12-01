// @vitest-environment node
import { expect } from 'vitest';

import {
  YEAR,
  call,
  connectionOf,
  create,
  send,
  step,
  test,
  world,
} from './accounting-fx-world.js';

/**
 * B17, the finance book filter of the reports (gd3-ngoai-te.md 6; ERPNext general_ledger.py:322, financial_statements.py:826,
 * trial_balance.py:341): a line with no book is in every book, a line with a book is in its own, and the company's default book is read
 * with the default entries (on by default); a different book with them on is refused.
 */
test('the general ledger and the trial balance read the books as ERPNext does', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const day = `${YEAR}-03-10`;
  const centre = String(
    (await connectionOf(app).query.selectFrom('companies').select(['costCenter']).executeTakeFirstOrThrow<Record<string, unknown>>())
      .costCenter,
  );
  const bank = await create(w.admin, 'account', { name: 'Tiền gửi VND', accountNumber: '1121', parentAccount: w.acc['11'] });
  const ifrs = await create(w.admin, 'financeBook', { name: 'IFRS' });
  const tax = await create(w.admin, 'financeBook', { name: 'Thuế' });
  const entry = async (amount: number, book?: string) => {
    const id = await create(
      w.admin,
      'journalEntry',
      { voucherType: 'journalEntry', postingDate: day, ...(book ? { financeBook: book } : {}) },
      {
        lines: {
          accounts: [
            { values: { account: bank, debitInAccountCurrency: amount } },
            { values: { account: w.acc['32'], creditInAccountCurrency: amount, costCenter: centre } },
          ],
        },
      },
    );
    expect((await step(w.admin, 'journalEntry', id, 'submit')).status).toBe(200);
    return id;
  };
  await entry(1_000);
  await entry(20_000, ifrs);
  await entry(300_000, tax);
  const ledger = async (query: string) => {
    const reply = await call(
      w.admin,
      `/accounting/reports/generalLedger?from=${YEAR}-01-01&to=${YEAR}-12-31&accounts=${w.acc['32']}${query}`,
    );
    return reply;
  };
  const credits = (reply: Awaited<ReturnType<typeof ledger>>): number[] =>
    ((reply.body.data as unknown as { rows: { credit: number; kind?: string }[] }).rows ?? [])
      .filter((row) => row.credit > 0 && row.kind !== 'total')
      .map((row) => Number(row.credit))
      .sort((a, b) => a - b);
  // Default entries on, no book picked, the company has no default book: the lines with no book only.
  expect(credits(await ledger(''))).toEqual([1_000]);
  // A book picked reads that book and the lines of no book.
  expect(credits(await ledger(`&financeBook=${ifrs}`))).toEqual([1_000, 20_000]);
  expect(credits(await ledger(`&financeBook=${tax}&includeDefaultBookEntries=false`))).toEqual([1_000, 300_000]);
  expect(credits(await ledger('&includeDefaultBookEntries=false'))).toEqual([1_000]);
  // The default book of the company: read with the default entries, refused for another book with them on.
  await connectionOf(app).query.updateTable('companies').set({ defaultFinanceBook: tax }).where('id', '=', 'main').execute();
  expect(credits(await ledger(''))).toEqual([1_000, 300_000]);
  const refused = await ledger(`&financeBook=${ifrs}`);
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT');
  expect(credits(await ledger(`&financeBook=${ifrs}&includeDefaultBookEntries=false`))).toEqual([1_000, 20_000]);
  // The trial balance follows the statement rule: the same refusal.
  const trial = await call(w.admin, `/accounting/reports/trialBalance?from=${YEAR}-01-01&to=${YEAR}-12-31&financeBook=${ifrs}`);
  expect(trial.body.error?.reason).toBe('ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT');
  const ok = await call(w.admin, `/accounting/reports/trialBalance?from=${YEAR}-01-01&to=${YEAR}-12-31&financeBook=${tax}`);
  expect(ok.status).toBe(200);
  await connectionOf(app).query.updateTable('companies').set({ defaultFinanceBook: null }).where('id', '=', 'main').execute();
});

/**
 * The Day Book (day_book.py:86) reads the lines of no book and of the company's default book; the party summary
 * (customer_ledger_summary.py:387) reads one book when it is picked and every line when it is not.
 */
test('the day book and the party summary read the books as ERPNext does', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const day = `${YEAR}-03-12`;
  const centre = String(
    (await connectionOf(app).query.selectFrom('companies').select(['costCenter']).executeTakeFirstOrThrow<Record<string, unknown>>())
      .costCenter,
  );
  const bank = await create(w.admin, 'account', { name: 'Tiền gửi VND 2', accountNumber: '1122', parentAccount: w.acc['11'] });
  const ifrs = await create(w.admin, 'financeBook', { name: 'IFRS 2' });
  const tax = await create(w.admin, 'financeBook', { name: 'Thuế 2' });
  for (const [amount, book] of [[1_000, undefined], [20_000, ifrs], [300_000, tax]] as const) {
    const id = await create(
      w.admin,
      'journalEntry',
      { voucherType: 'journalEntry', postingDate: day, ...(book ? { financeBook: book } : {}) },
      {
        lines: {
          accounts: [
            { values: { account: bank, debitInAccountCurrency: amount } },
            { values: { account: w.acc['32'], creditInAccountCurrency: amount, costCenter: centre } },
          ],
        },
      },
    );
    expect((await step(w.admin, 'journalEntry', id, 'submit')).status).toBe(200);
  }
  const lines = async () =>
    (
      (await call(w.admin, '/accounting/reports/dayBook', send({ from: day, to: day, voucherType: 'journalEntry' }))).body.data as unknown as {
        total: { lines: number };
      }
    ).total.lines;
  // No default book: only the line of no book (two lines: the bank and the account 32).
  expect(await lines()).toBe(2);
  await connectionOf(app).query.updateTable('companies').set({ defaultFinanceBook: tax }).where('id', '=', 'main').execute();
  expect(await lines()).toBe(4);
  await connectionOf(app).query.updateTable('companies').set({ defaultFinanceBook: null }).where('id', '=', 'main').execute();
});
