import { companyToday } from '../company-today.js';
import { addDays } from '../date-math.js';
import { profitAndLoss } from '../financial/statements.js';
import {
  agingTotalsWithTop,
  type AccountType,
  type AgingTopOverdue,
} from './aging.js';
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
 * - The cash and bank balance of each of the last 30 days, and the day it fell most: two grouped ledger statements, never one
 *   per day.
 */
export interface HomeFinanceBalance {
  readonly amount: number;
  /** The same accounts' balance at the end of the day before the current month began; the page writes "+x so với đầu tháng". */
  readonly monthStart: number;
  /** The ledger accounts the figure adds up, for the general ledger it opens. */
  readonly accounts: readonly string[];
}

export interface HomeFinanceDebt {
  readonly outstanding: number;
  readonly overdue: number;
  /** What is not yet due: `outstanding` less `overdue`. */
  readonly notDue: number;
  /** The customer (receivable) or supplier (payable) with the most past due; null when nothing is overdue. */
  readonly topOverdue: AgingTopOverdue | null;
}

export interface HomeFinanceDay {
  readonly date: string;
  /** Cash plus bank at the end of that day. */
  readonly balance: number;
}

export interface HomeFinanceDrop {
  /** The day cash and bank fell the most within the series. */
  readonly date: string;
  /** What they fell by that day (negative). */
  readonly amount: number;
  /** The remarks of the largest voucher that took money out that day; null when it has none. */
  readonly note: string | null;
}

/** Days of cash and bank balance the page draws, today included. */
const DAILY_DAYS = 30;

export interface HomeFinance {
  readonly currency: string;
  readonly date: string;
  readonly fiscalYear: FiscalYear;
  readonly cash: HomeFinanceBalance;
  readonly bank: HomeFinanceBalance;
  readonly receivable: HomeFinanceDebt;
  readonly payable: HomeFinanceDebt;
  /** The balance of cash and bank at the end of each of the last 30 days, oldest first (fewer when the books began later). */
  readonly daily: readonly HomeFinanceDay[];
  /** The day of the series with the largest fall; null when no day fell. */
  readonly dropDay: HomeFinanceDrop | null;
  readonly months: readonly {
    readonly from: string;
    readonly to: string;
    readonly revenue: number;
    readonly expense: number;
    /** The month that holds today. */
    readonly current: boolean;
    /** Only on the current month: the day the figures are taken to (today). */
    readonly through?: string;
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
  const { totals, top } = await agingTotalsWithTop(ctx, {
    accountType,
    reportDate,
  });
  return {
    outstanding: totals.outstanding,
    overdue: money(totals.outstanding - totals.notDue),
    notDue: money(totals.notDue),
    topOverdue: top,
  };
}

/**
 * The daily balance of the given cash and bank accounts: the opening (everything before the first day) and the net movement per
 * day, each one grouped statement on the ledger's date index, added up in memory. The day that fell most gets the remarks of
 * its largest outgoing voucher.
 */
async function dailyBalance(
  ctx: ReportContext,
  ids: readonly string[],
  today: string,
  firstPosting: string,
): Promise<{ daily: HomeFinanceDay[]; dropDay: HomeFinanceDrop | null }> {
  const start = addDays(today, 1 - DAILY_DAYS);
  if (!ids.length) return { daily: [], dropDay: null };
  const live = () =>
    ctx
      .knex(GL)
      .where('is_cancelled', false)
      .whereIn('account', [...ids]);
  const [[opening], moves] = await Promise.all([
    rowsOf(
      live()
        .where('posting_date', '<', start)
        .select(ctx.knex.raw('COALESCE(SUM(debit - credit), 0) as net')),
    ),
    rowsOf(
      live()
        .where('posting_date', '>=', start)
        .where('posting_date', '<=', today)
        .select(
          ctx.knex.raw(`${dateOf(ctx, 'posting_date')} as day`),
          ctx.knex.raw('COALESCE(SUM(debit - credit), 0) as net'),
        )
        .groupByRaw(dateOf(ctx, 'posting_date')),
    ),
  ]);
  const net = new Map<string, number>();
  for (const row of moves) {
    const at = day(row.day);
    if (at) net.set(at, Number(row.net));
  }
  const daily: HomeFinanceDay[] = [];
  let running = Number(opening?.net ?? 0);
  let worst: { date: string; amount: number } | null = null;
  for (let at = start; at <= today; at = addDays(at, 1)) {
    const moved = net.get(at) ?? 0;
    running += moved;
    if (at >= firstPosting) daily.push({ date: at, balance: money(running) });
    if (moved < 0 && (!worst || moved < worst.amount))
      worst = { date: at, amount: moved };
  }
  if (!worst) return { daily, dropDay: null };
  const [largest] = await rowsOf(
    live()
      .where('posting_date', worst.date)
      .select('remarks')
      .orderByRaw('(credit - debit) desc')
      .limit(1),
  );
  const note = str(largest?.remarks ?? '').trim();
  return {
    daily,
    dropDay: {
      date: worst.date,
      amount: money(worst.amount),
      note: note ? note.slice(0, 120) : null,
    },
  };
}

async function build(
  ctx: ReportContext,
  today: string,
): Promise<HomeFinance | null> {
  const [entry] = await rowsOf(
    ctx.knex(GL).min({ first: 'posting_date' }).where('is_cancelled', false),
  );
  const firstPosting = day(entry?.first);
  if (!firstPosting) return null;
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
  // The month that holds today. Its start balance is the one the trial balance opens with when the month starts the year, else
  // the trial balance of the year to the day before.
  const monthFrom =
    profit.columns.find((column) => column.from <= to && to <= column.to)
      ?.from ?? year.start;
  const before =
    monthFrom > year.start
      ? await trialBalance(ctx, {
          fiscalYear: year.id,
          from: year.start,
          to: addDays(monthFrom, -1),
        })
      : null;
  const rows = new Map(trial.rows.map((row) => [row.account, row]));
  const rowsBefore = before
    ? new Map(before.rows.map((row) => [row.account, row]))
    : null;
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
      monthStart: money(
        ids.reduce((sum, id) => {
          const row = rowsBefore ? rowsBefore.get(id) : rows.get(id);
          if (!row) return sum;
          return rowsBefore
            ? sum + row.closingDebit - row.closingCredit
            : sum + row.openingDebit - row.openingCredit;
        }, 0),
      ),
    };
  };
  // A series with no figure at all is left out of the statement's chart, so each is found by its name.
  const cash = balance('cash');
  const bank = balance('bank');
  const { daily, dropDay } = await dailyBalance(
    ctx,
    [...cash.accounts, ...bank.accounts],
    today,
    firstPosting,
  );
  const series = (name: string) =>
    profit.chart.datasets.find((item) => item.name === name)?.values;
  const income = series('Income');
  const expense = series('Expense');
  return {
    currency: str(company[0]?.default_currency ?? 'VND'),
    date: today,
    fiscalYear: year,
    cash,
    bank,
    receivable,
    payable,
    daily,
    dropDay,
    // A company that began in the middle of the year has no months before the one of its first entry.
    months: profit.columns
      .map((column, at) => {
        const current = column.from <= today && today <= column.to;
        return {
          from: column.from,
          to: column.to,
          revenue: income?.[at] ?? 0,
          expense: expense?.[at] ?? 0,
          current,
          ...(current ? { through: today } : {}),
        };
      })
      .filter((month) => month.to >= firstPosting),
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
