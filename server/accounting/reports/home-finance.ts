import { companyToday } from '../company-today.js';
import { profitAndLoss } from '../financial/statements.js';
import { agingTotals, type AccountType } from './aging.js';
import { cachedResult } from './result-cache.js';
import {
  GL,
  dateOf,
  day,
  fiscalYearAt,
  loadAccounts,
  money,
  rowsOf,
  str,
  type FiscalYear,
  type ReportContext,
} from './shared.js';
import { trialBalance } from './trial-balance.js';

/**
 * "Tình hình tài chính" of the home page. It has no arithmetic of its own: every figure is the one an existing report shows
 * when it is opened for today, so the home page and the report it links to never differ.
 *
 * - Cash and bank: the closing balance of the accounts of type `cash` and `bank` in the trial balance, from the start of the
 *   fiscal year to today.
 * - Receivable and payable: the totals of the ageing report at today; overdue is what is not in its "not due" column.
 * - Revenue and expense by month: the profit and loss statement of the fiscal year, monthly (which leaves period closing
 *   entries out).
 */
export interface HomeFinanceBalance {
  readonly amount: number;
  /** The ledger accounts the figure adds up, for the general ledger it opens. */
  readonly accounts: readonly string[];
}

export interface HomeFinanceDebt {
  readonly outstanding: number;
  readonly overdue: number;
}

export interface HomeFinance {
  readonly currency: string;
  readonly date: string;
  readonly fiscalYear: FiscalYear;
  readonly cash: HomeFinanceBalance;
  readonly bank: HomeFinanceBalance;
  readonly receivable: HomeFinanceDebt;
  readonly payable: HomeFinanceDebt;
  readonly months: readonly {
    readonly from: string;
    readonly to: string;
    readonly revenue: number;
    readonly expense: number;
  }[];
}

/** The fiscal year of today; past the last year's end (a new one not yet made) the latest year that has started. */
async function yearOf(
  ctx: ReportContext,
  today: string,
): Promise<FiscalYear | null> {
  const holding = await fiscalYearAt(ctx, today);
  if (holding) return holding;
  const [last] = await rowsOf(
    ctx
      .knex('fiscal_years')
      .select(ctx.knex.raw(`${dateOf(ctx, 'year_end_date')} as "end"`))
      .where('active', true)
      .where('year_start_date', '<=', today)
      .orderBy('year_start_date', 'desc')
      .limit(1),
  );
  const end = day(last?.end);
  return end ? fiscalYearAt(ctx, end) : null;
}

async function debtOf(
  ctx: ReportContext,
  accountType: AccountType,
  reportDate: string,
): Promise<HomeFinanceDebt> {
  const totals = await agingTotals(ctx, { accountType, reportDate });
  return {
    outstanding: totals.outstanding,
    overdue: money(totals.outstanding - totals.notDue),
  };
}

async function build(
  ctx: ReportContext,
  today: string,
): Promise<HomeFinance | null> {
  const [entry] = await rowsOf(
    ctx.knex(GL).select('id').where('is_cancelled', false).limit(1),
  );
  if (!entry) return null;
  const year = await yearOf(ctx, today);
  if (!year) return null;
  const to = today < year.end ? today : year.end;
  const [accounts, trial, receivable, payable, profit, company] =
    await Promise.all([
      loadAccounts(ctx),
      trialBalance(ctx, { fiscalYear: year.id, from: year.start, to }),
      debtOf(ctx, 'receivable', today),
      debtOf(ctx, 'payable', today),
      profitAndLoss(ctx, {
        filterBasedOn: 'fiscalYear',
        fromFiscalYear: year.id,
        toFiscalYear: year.id,
        periodicity: 'monthly',
        accumulatedValues: false,
      }),
      rowsOf(ctx.knex('companies').select('default_currency').limit(1)),
    ]);
  const rows = new Map(trial.rows.map((row) => [row.account, row]));
  const balance = (type: string): HomeFinanceBalance => {
    const ids = accounts
      .filter((node) => node.accountType === type && !node.isGroup)
      .map((node) => node.id);
    return {
      accounts: ids,
      amount: money(
        ids.reduce((sum, id) => {
          const row = rows.get(id);
          return row ? sum + row.closingDebit - row.closingCredit : sum;
        }, 0),
      ),
    };
  };
  // A series with no figure at all is left out of the statement's chart, so each is found by its name.
  const series = (name: string) =>
    profit.chart.datasets.find((item) => item.name === name)?.values;
  const income = series('Income');
  const expense = series('Expense');
  return {
    currency: str(company[0]?.default_currency ?? 'VND'),
    date: today,
    fiscalYear: year,
    cash: balance('cash'),
    bank: balance('bank'),
    receivable,
    payable,
    months: profit.columns.map((column, at) => ({
      from: column.from,
      to: column.to,
      revenue: income?.[at] ?? 0,
      expense: expense?.[at] ?? 0,
    })),
  };
}

/** Null while the books hold no entry: the page then shows no block rather than noughts. Held 60 seconds (`result-cache.ts`). */
export function homeFinance(
  ctx: ReportContext,
  today: string = companyToday(),
): Promise<HomeFinance | null> {
  return cachedResult(ctx.knex, `homeFinance:${today}`, () =>
    build(ctx, today),
  );
}
