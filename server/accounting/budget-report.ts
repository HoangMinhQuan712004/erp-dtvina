import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRegistry } from '../documents/registry.js';
import {
  againstTargets,
  nodesOf,
  tableOf,
  treeOf,
  type AgainstTarget,
} from './budget-actual.js';
import {
  BUDGET_AGAINST,
  type BudgetAgainst,
} from './budget-types.js';
import { AccountingError } from './errors.js';
import { addMonths } from './date-math.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { readCompany } from './company.js';
import { dateText, text } from './records.js';

type Row = Record<string, unknown>;

/** budget_variance_report.js `period`: the months each column takes (`get_period_date_ranges`). */
export const REPORT_PERIODS = ['monthly', 'quarterly', 'halfYearly', 'yearly'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
const PERIOD_MONTHS: Readonly<Record<ReportPeriod, number>> = {
  monthly: 1,
  quarterly: 3,
  halfYearly: 6,
  yearly: 12,
};

const BATCH = 500;
const MAX_PAGE = 200;

export interface BudgetReportFilters {
  readonly fromFiscalYear: string;
  readonly toFiscalYear: string;
  readonly period: ReportPeriod;
  readonly budgetAgainst: BudgetAgainst;
  /** `budget_against_filter`: only these values (a cost centre brings the ones under it). */
  readonly values?: readonly string[];
  /** `show_cumulative`: each period shows what the periods before it added up to (not with a yearly period). */
  readonly cumulative?: boolean;
  readonly limit?: number;
  readonly offset?: number;
}

export interface ReportPeriodColumn {
  readonly fiscalYear: string;
  readonly from: string;
  readonly to: string;
}

export interface ReportAmounts {
  readonly budget: number;
  readonly actual: number;
  readonly variance: number;
}

export interface BudgetReportRow {
  readonly value: string;
  readonly valueLabel: string;
  readonly account: string;
  readonly accountLabel: string;
  readonly periods: readonly ReportAmounts[];
  /** Not with a yearly period (budget_variance_report.py: `total_*`). */
  readonly total: ReportAmounts | null;
}

export interface BudgetReport {
  readonly against: BudgetAgainst;
  readonly againstLabel: string;
  readonly periods: readonly ReportPeriodColumn[];
  readonly rows: readonly BudgetReportRow[];
  /** Rows before paging. */
  readonly total: number;
  /** The columns of `build_comparison_chart_data`: the sum of every row, over all pages. */
  readonly chart: readonly ReportAmounts[];
}

const monthKey = (day: string): string => day.slice(0, 7);

/** `get_period_date_ranges`: the fiscal year cut into runs of months from its first day; the last one ends with the year. */
function periodRanges(
  period: ReportPeriod,
  start: string,
  end: string,
): { from: string; to: string }[] {
  const step = PERIOD_MONTHS[period];
  const ranges: { from: string; to: string }[] = [];
  for (let at = 0; ; at += step) {
    const from = addMonths(start, at);
    if (from > end) break;
    const next = addMonths(start, at + step);
    // The day before the next range begins, but never past the end of the year.
    const last = new Date(`${next}T00:00:00Z`);
    last.setUTCDate(last.getUTCDate() - 1);
    const to = last.toISOString().slice(0, 10);
    ranges.push({ from, to: to < end ? to : end });
  }
  return ranges;
}

/** The months a distribution row covers, one `YYYY-MM` each (`get_months_in_range`). */
function monthsOf(start: string, end: string): string[] {
  const months: string[] = [];
  for (let at = 0; ; at += 1) {
    const day = addMonths(start, at);
    if (day > end) break;
    months.push(monthKey(day));
  }
  return months;
}

const fail = (reason: 'ACCOUNTING_BUDGET_REPORT_FILTER', message: string): never => {
  throw new AccountingError(reason, message);
};

/**
 * "Ngân sách và thực tế": `budget_variance_report.py` (`execute`). The budget of each period is the periods of the approved budgets of the
 * chosen dimension spread equally over their months (`build_budget_map`); the actual is the account's debit less credit at the budget's
 * value, in the months the budget covers, without the period closing vouchers, in no finance book or the company's default one. A
 * cost centre budget counts the cost centres under it. Variance is budget less actual (a negative figure is an overspend).
 *
 * Two differences from ERPNext: the actual is one grouped statement for all budgets (ERPNext runs one query for each budget), and the
 * rows are paged (`limit`, `offset`) while the chart sums every row.
 */
export async function budgetReport(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  filters: BudgetReportFilters,
): Promise<BudgetReport> {
  const knex = await tx.client<Knex>();
  const targets = await againstTargets(tx);
  const target = targets.get(filters.budgetAgainst);
  if (!(BUDGET_AGAINST as readonly string[]).includes(filters.budgetAgainst) || !target?.active)
    return fail(
      'ACCOUNTING_BUDGET_REPORT_FILTER',
      `${filters.budgetAgainst} is not a valid Accounting Dimension.`,
    );

  const years = await fiscalYearsBetween(knex, filters.fromFiscalYear, filters.toFiscalYear);
  if (!years.length)
    return fail('ACCOUNTING_BUDGET_REPORT_FILTER', 'Choose the first and the last fiscal year.');
  const periods: ReportPeriodColumn[] = years.flatMap((year) =>
    periodRanges(filters.period, year.start, year.end).map((range) => ({
      fiscalYear: year.id,
      ...range,
    })),
  );
  const from = periods[0].from;
  const to = periods[periods.length - 1].to;

  // The budgets: approved, of the dimension, over the years, of the values asked for.
  const column = filters.budgetAgainst;
  const snakeColumn = target.column;
  const info = await treeOf(tx, registry, target.catalog);
  let values: string[] | undefined;
  if (filters.values?.length) {
    values = [...filters.values];
    if (info) {
      // `get_cost_center_with_children`: each value brings the records under it.
      const nodes = await nodesOf(knex, info, values);
      const expanded = new Set(values);
      for (const node of nodes.values()) {
        const below = (await knex(info.table)
          .select('id')
          .where('lft', '>=', node.lft)
          .where('rgt', '<=', node.rgt)) as Row[];
        for (const row of below) expanded.add(String(row.id));
      }
      values = [...expanded];
    }
  }
  const budgetQuery = knex('budgets')
    .select('id', 'account', { value: snakeColumn }, 'budget_start_date', 'budget_end_date')
    .where('status', 'approved')
    .where('budget_against', column)
    .where('budget_start_date', '<=', to)
    .where('budget_end_date', '>=', from)
    .whereNotNull(snakeColumn);
  if (values) budgetQuery.whereIn(snakeColumn, values);
  const budgets = (await budgetQuery.orderBy('id')) as Row[];

  // The budget by month of each budget.
  const ids = budgets.map((row) => String(row.id));
  const budgetMonths = new Map<string, Map<string, number>>();
  for (let at = 0; at < ids.length; at += BATCH) {
    const rows = (await knex('budget_distributions')
      .select('document_id', 'start_date', 'end_date', 'amount')
      .whereIn('document_id', ids.slice(at, at + BATCH))) as Row[];
    for (const row of rows) {
      const start = dateText(row.start_date);
      const end = dateText(row.end_date);
      if (!start || !end) continue;
      const months = monthsOf(start, end);
      if (!months.length) continue;
      const each = numberOf(row.amount) / months.length;
      const map = budgetMonths.get(String(row.document_id)) ?? new Map<string, number>();
      for (const month of months) map.set(month, (map.get(month) ?? 0) + each);
      budgetMonths.set(String(row.document_id), map);
    }
  }

  // The actual by month of each budget: one statement for a batch of budgets.
  const company = await readCompany(tx);
  const actualMonths = new Map<string, Map<string, number>>();
  const tree = info
    ? { table: info.table }
    : undefined;
  for (let at = 0; at < ids.length; at += BATCH) {
    const batch = ids.slice(at, at + BATCH);
    const query = knex('budgets as b')
      .join('gl_entries as g', function () {
        this.on('g.account', 'b.account');
      })
      .whereIn('b.id', batch)
      .where('g.is_cancelled', false)
      .where('g.voucher_type', '<>', 'periodClosingVoucher')
      .whereRaw('g.posting_date between b.budget_start_date and b.budget_end_date')
      .whereBetween('g.posting_date', [from, to])
      .where(function () {
        this.whereNull('g.finance_book').orWhere('g.finance_book', '');
        if (company.defaultFinanceBook)
          this.orWhere('g.finance_book', company.defaultFinanceBook);
      })
      .select({ budget_id: 'b.id' })
      .select(knex.raw('substr(cast(g.posting_date as text), 1, 7) as ym'))
      .sum({ debit: 'g.debit', credit: 'g.credit' })
      .groupBy('b.id', knex.raw('substr(cast(g.posting_date as text), 1, 7)'));
    if (tree) {
      query
        .join(`${tree.table} as tb`, `tb.id`, `b.${snakeColumn}`)
        .join(`${tree.table} as tg`, function () {
          this.on('tg.id', `g.${snakeColumn}`)
            .andOn('tg.lft', '>=', 'tb.lft')
            .andOn('tg.rgt', '<=', 'tb.rgt');
        });
    } else query.whereRaw(`g.${snakeColumn} = b.${snakeColumn}`);
    for (const row of (await query) as Row[]) {
      const map = actualMonths.get(String(row.budget_id)) ?? new Map<string, number>();
      map.set(String(row.ym), numberOf(row.debit) - numberOf(row.credit));
      actualMonths.set(String(row.budget_id), map);
    }
  }

  // The keys: (value, account), the budgets of one key added up.
  interface Cell {
    value: string;
    account: string;
    budget: Map<string, number>;
    actual: Map<string, number>;
  }
  const cells = new Map<string, Cell>();
  for (const row of budgets) {
    const id = String(row.id);
    const key = `${String(row.value)}|${String(row.account)}`;
    const cell = cells.get(key) ?? {
      value: String(row.value),
      account: String(row.account),
      budget: new Map<string, number>(),
      actual: new Map<string, number>(),
    };
    // A month is in the report only where the budget has a period for it (`build_budget_map` adds the actual to months it made).
    for (const [month, amount] of budgetMonths.get(id) ?? [])
      cell.budget.set(month, (cell.budget.get(month) ?? 0) + amount);
    for (const [month, amount] of actualMonths.get(id) ?? [])
      if (budgetMonths.get(id)?.has(month))
        cell.actual.set(month, (cell.actual.get(month) ?? 0) + amount);
    cells.set(key, cell);
  }

  const labels = await labelsFor(tx, knex, registry, target, [...cells.values()]);
  const precision = precisionOf(company.defaultCurrency);
  const cumulative = filters.cumulative === true && filters.period !== 'yearly';
  const amounts = (budget: number, actual: number): ReportAmounts => ({
    budget: roundTo(budget, precision),
    actual: roundTo(actual, precision),
    variance: roundTo(budget - actual, precision),
  });

  const rows: BudgetReportRow[] = [];
  const chart = periods.map(() => ({ budget: 0, actual: 0 }));
  for (const cell of cells.values()) {
    let running = { budget: 0, actual: 0 };
    let sum = { budget: 0, actual: 0 };
    const columns: ReportAmounts[] = [];
    periods.forEach((period, index) => {
      const first = monthKey(period.from);
      const last = monthKey(period.to);
      let budget = 0;
      let actual = 0;
      for (const [month, amount] of cell.budget)
        if (month >= first && month <= last) budget += amount;
      for (const [month, amount] of cell.actual)
        if (month >= first && month <= last) actual += amount;
      running = { budget: running.budget + budget, actual: running.actual + actual };
      sum = { budget: sum.budget + budget, actual: sum.actual + actual };
      const shown = cumulative ? running : { budget, actual };
      columns.push(amounts(shown.budget, shown.actual));
      chart[index].budget += shown.budget;
      chart[index].actual += shown.actual;
    });
    rows.push({
      value: cell.value,
      valueLabel: labels.value.get(cell.value) ?? cell.value,
      account: cell.account,
      accountLabel: labels.account.get(cell.account) ?? cell.account,
      periods: columns,
      total: filters.period === 'yearly' ? null : amounts(sum.budget, sum.actual),
    });
  }
  rows.sort(
    (a, b) =>
      a.valueLabel.localeCompare(b.valueLabel) ||
      a.accountLabel.localeCompare(b.accountLabel),
  );
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), MAX_PAGE);
  const offset = Math.max(filters.offset ?? 0, 0);
  return {
    against: filters.budgetAgainst,
    againstLabel: target.label,
    periods,
    rows: rows.slice(offset, offset + limit),
    total: rows.length,
    chart: chart.map((item) => amounts(item.budget, item.actual)),
  };
}

async function fiscalYearsBetween(
  knex: Knex,
  fromId: string,
  toId: string,
): Promise<{ id: string; start: string; end: string }[]> {
  const found = (await knex('fiscal_years')
    .select('id', 'year_start_date', 'year_end_date')
    .whereIn('id', [fromId, toId])) as Row[];
  const from = found.find((row) => String(row.id) === fromId);
  const to = found.find((row) => String(row.id) === toId);
  const first = from ? dateText(from.year_start_date) : null;
  const last = to ? dateText(to.year_start_date) : null;
  if (!first || !last || first > last) return [];
  const rows = (await knex('fiscal_years')
    .select('id', 'year_start_date', 'year_end_date')
    .whereBetween('year_start_date', [first, last])
    .orderBy('year_start_date')) as Row[];
  return rows.flatMap((row) => {
    const start = dateText(row.year_start_date);
    const end = dateText(row.year_end_date);
    return start && end ? [{ id: String(row.id), start, end }] : [];
  });
}

async function labelsFor(
  tx: DatabaseConnection,
  knex: Knex,
  registry: DocumentRegistry,
  target: AgainstTarget,
  cells: readonly { value: string; account: string }[],
): Promise<{ value: Map<string, string>; account: Map<string, string> }> {
  const account = new Map<string, string>();
  const value = new Map<string, string>();
  const accountIds = [...new Set(cells.map((cell) => cell.account))];
  for (let at = 0; at < accountIds.length; at += BATCH) {
    const rows = (await knex('accounts')
      .select('id', 'name', 'account_number')
      .whereIn('id', accountIds.slice(at, at + BATCH))) as Row[];
    for (const row of rows) {
      const number = text(row.account_number);
      account.set(String(row.id), number ? `${number} ${String(row.name)}` : String(row.name));
    }
  }
  const type = registry.get(target.catalog);
  const valueIds = [...new Set(cells.map((cell) => cell.value))];
  if (type)
    for (let at = 0; at < valueIds.length; at += BATCH) {
      const rows = (await knex(await tableOf(tx, type.collection))
        .select('id', 'name')
        .whereIn('id', valueIds.slice(at, at + BATCH))) as Row[];
      for (const row of rows) value.set(String(row.id), String(row.name));
    }
  return { value, account };
}
