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
 * Add E2 (2026-11-30): the analysis reports read the finance book and the days that ERPNext's `profitability_analysis` and
 * `dimension_wise_accounts_balance_report` offer. A line with no book is in every book; the profitability keeps the default-book switch
 * and its refusal (`profitability_analysis.py:280`), the balance by dimension reads the book picked and the lines of no book only
 * (`dimension_wise_accounts_balance_report.py:115`). The days may leave the fiscal year, as ERPNext's do.
 */
test('profitability and balance by dimension read the finance book and the days', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const centre = String(
    (
      await connectionOf(app)
        .query.selectFrom('companies')
        .select(['costCenter'])
        .executeTakeFirstOrThrow<Record<string, unknown>>()
    ).costCenter,
  );
  const bank = await create(w.admin, 'account', {
    name: 'Tiền gửi E2',
    accountNumber: '1129',
    parentAccount: w.acc['11'],
  });
  const ifrs = await create(w.admin, 'financeBook', { name: 'IFRS E2' });
  const tax = await create(w.admin, 'financeBook', { name: 'Thuế E2' });
  const entry = async (day: string, amount: number, book?: string) => {
    const id = await create(
      w.admin,
      'journalEntry',
      {
        voucherType: 'journalEntry',
        postingDate: day,
        ...(book ? { financeBook: book } : {}),
      },
      {
        lines: {
          accounts: [
            { values: { account: bank, debitInAccountCurrency: amount } },
            {
              values: {
                account: w.acc['32'],
                creditInAccountCurrency: amount,
                costCenter: centre,
              },
            },
          ],
        },
      },
    );
    expect((await step(w.admin, 'journalEntry', id, 'submit')).status).toBe(
      200,
    );
  };
  await entry(`${YEAR}-03-10`, 1_000);
  await entry(`${YEAR}-03-11`, 20_000, ifrs);
  await entry(`${YEAR}-03-12`, 300_000, tax);
  const profit = (body: Record<string, unknown>) =>
    call(
      w.admin,
      '/accounting/reports/profitability',
      send({ from: `${YEAR}-01-01`, to: `${YEAR}-12-31`, ...body }),
    );
  const income = (reply: Awaited<ReturnType<typeof profit>>) =>
    (reply.body.data as unknown as { total: { income: number } }).total.income;

  // No book picked, the company has no default book: the lines with no book only.
  expect(income(await profit({}))).toBe(1_000);
  // A book picked reads that book and the lines of no book.
  expect(income(await profit({ financeBook: ifrs }))).toBe(21_000);
  expect(
    income(
      await profit({ financeBook: tax, includeDefaultBookEntries: false }),
    ),
  ).toBe(301_000);
  expect(income(await profit({ includeDefaultBookEntries: false }))).toBe(
    1_000,
  );

  // The balance by dimension (cost centre) reads the book picked and the lines of no book, with no switch.
  const balance = async (body: Record<string, unknown>) => {
    const reply = await call(
      w.admin,
      '/accounting/reports/dimensionBalance',
      send({
        from: `${YEAR}-01-01`,
        to: `${YEAR}-12-31`,
        dimension: 'costCenter',
        ...body,
      }),
    );
    expect(reply.status).toBe(200);
    return (
      (
        reply.body.data as unknown as {
          rows: { accountNumber: string | null; total: number }[];
        }
      ).rows.find((row) => row.accountNumber === '32')?.total ?? 0
    );
  };
  expect(await balance({})).toBe(-1_000);
  expect(await balance({ financeBook: ifrs })).toBe(-21_000);
  expect(await balance({ financeBook: tax })).toBe(-301_000);

  // The default book of the company: read with the default entries, another book with them on is refused.
  await connectionOf(app)
    .query.updateTable('companies')
    .set({ defaultFinanceBook: tax })
    .where('id', '=', 'main')
    .execute();
  try {
    expect(income(await profit({}))).toBe(301_000);
    const refused = await profit({ financeBook: ifrs });
    expect(refused.status).toBe(400);
    expect(refused.body.error?.reason).toBe(
      'ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT',
    );
    expect(
      income(
        await profit({ financeBook: ifrs, includeDefaultBookEntries: false }),
      ),
    ).toBe(21_000);
    // The balance by dimension has no switch, so it never refuses.
    expect(await balance({ financeBook: ifrs })).toBe(-21_000);
  } finally {
    await connectionOf(app)
      .query.updateTable('companies')
      .set({ defaultFinanceBook: null })
      .where('id', '=', 'main')
      .execute();
  }

  // The days are the person's own: a range that leaves the fiscal year is read, as ERPNext reads it.
  const wide = await profit({
    fiscalYear: undefined,
    from: `${YEAR - 1}-06-01`,
    to: `${YEAR + 1}-06-30`,
  });
  expect(wide.status).toBe(200);
  expect(income(wide)).toBe(1_000);
  // A range that is turned around is still refused.
  const turned = await profit({ from: `${YEAR}-12-31`, to: `${YEAR}-01-01` });
  expect(turned.body.error?.reason).toBe('ACCOUNTING_REPORT_DATE_ORDER');

  // ERPNext's "Report Template" and "Account Detail Level": a template with an Account Data row is run by the engine, and with the
  // breakdown the accounts of the row stand under it (`show_account_details`).
  const template = await create(
    w.admin,
    'financialReportTemplate',
    { name: 'Thu nhập E2', reportType: 'profitAndLoss', columnLayout: 'period' },
    {
      lines: {
        rows: [
          {
            values: {
              referenceCode: 'inc',
              displayName: 'Thu nhập',
              indentationLevel: 0,
              dataSource: 'accountData',
              balanceType: 'periodMovement',
              reverseSign: true,
              calculationFormula: '["root_type","=","income"]',
            },
          },
        ],
      },
    },
  );
  const run = async (filters: Record<string, unknown>) => {
    const reply = await call(
      w.admin,
      '/accounting/financial/statement',
      send({ template, filters: { filterBasedOn: 'dateRange', periodStartDate: `${YEAR}-01-01`, periodEndDate: `${YEAR}-12-31`, ...filters } }),
    );
    expect(reply.status).toBe(200);
    return (reply.body.data as unknown as { rows: { kind: string; label: string; values: Record<string, number> }[] }).rows;
  };
  const summary = await run({});
  expect(summary.map((row) => row.kind)).toEqual(['line']);
  const main = Object.keys(summary[0]!.values)[0]!;
  expect(summary[0]!.values[main]).toBe(1_000);
  const detailed = await run({ showAccountDetails: 'accountBreakdown' });
  expect(detailed.map((row) => row.kind)).toEqual(['line', 'account']);
  expect(detailed[1]!.label).toContain('32');
  expect(detailed[1]!.values[main]).toBe(1_000);
});
