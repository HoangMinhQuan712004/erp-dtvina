import { dimensionFiltersOf } from './dimension-filter.js';
import { precisionOf } from '../posting-math.js';
import type { FinanceBookFilters } from './finance-book.js';
import { applyClosingOpening, closingOpening } from './closing-balances.js';
import { emptySums, net, planLedger, sumsOf, split } from './general-ledger.js';
import {
  ReportError,
  fiscalYearById,
  fiscalYearAt,
  money,
  type FiscalYear,
  type ReportContext,
  str,
  rowsOf,
  type Row,
} from './shared.js';
import { companyToday } from '../company-today.js';

/**
 * The trial balance (`accounts/report/trial_balance/trial_balance.py`): every account with its opening, the period and the closing,
 * a group the sum of what is below it. The sums are three grouped statements on the ledger's date indexes (before the start, the
 * period, the opening-flag lines of the period) and the tree is added up in memory, so the cost does not grow with the number of
 * lines read back, only with the number of accounts.
 *
 * Kept from ERPNext: the dates are held inside the fiscal year, Profit and Loss accounts open from the start of the year only
 * (`show_unclosed_fy_pl_balances` brings the earlier years back), opening-flag lines count in the opening, "net values" put
 * each balance on one side, a zero row stays when a row below it does not, and the total adds the roots of the tree.
 */
export interface TrialBalanceInput extends FinanceBookFilters {
  /** A fiscal year by id. Without it the year that holds `from` (or today). */
  readonly fiscalYear?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly costCenters?: readonly string[] | undefined;
  readonly projects?: readonly string[] | undefined;
  readonly dimension1?: readonly string[] | undefined;
  readonly dimension2?: readonly string[] | undefined;
  readonly dimension3?: readonly string[] | undefined;
  readonly dimension4?: readonly string[] | undefined;
  readonly dimension5?: readonly string[] | undefined;
  readonly showZeroValues?: boolean | undefined;
  /** Default true, as ERPNext's `show_net_values`: one debit or one credit per balance; false shows both. */
  readonly showNetValues?: boolean | undefined;
  /** Default true; false leaves only the accounts that hold lines (`show_group_accounts`). */
  readonly showGroupAccounts?: boolean | undefined;
  /** Keep the opening-flag lines in the period instead of in the opening. */
  readonly showOpeningEntries?: boolean | undefined;
  readonly showUnclosedProfitLoss?: boolean | undefined;
  /** Default true, as ERPNext's `with_period_closing_entry_for_opening`: the closing entries stay in the opening. */
  readonly withPeriodClosingEntryForOpening?: boolean | undefined;
  /** Default true, as `with_period_closing_entry_for_current_period`: the closing entries stay in the period. */
  readonly withPeriodClosingEntryForCurrentPeriod?: boolean | undefined;
}

export interface TrialBalanceRow {
  readonly account: string;
  readonly number: string | null;
  readonly name: string;
  readonly parent: string | null;
  readonly indent: number;
  readonly isGroup: boolean;
  readonly rootType: string | null;
  readonly openingDebit: number;
  readonly openingCredit: number;
  readonly debit: number;
  readonly credit: number;
  readonly closingDebit: number;
  readonly closingCredit: number;
}

export interface TrialBalanceTotal {
  readonly openingDebit: number;
  readonly openingCredit: number;
  readonly debit: number;
  readonly credit: number;
  readonly closingDebit: number;
  readonly closingCredit: number;
}

export interface TrialBalanceResult {
  readonly fiscalYear: FiscalYear;
  readonly from: string;
  readonly to: string;
  /** The dates asked for were outside the year and were moved inside it. */
  readonly clamped: boolean;
  readonly rows: readonly TrialBalanceRow[];
  readonly total: TrialBalanceTotal;
  /** Which of the three pairs of columns do not add up (debit differs from credit): the screen marks them. */
  readonly unbalanced: {
    readonly opening: boolean;
    readonly period: boolean;
    readonly closing: boolean;
  };
}

type Values = {
  -readonly [K in keyof TrialBalanceTotal]: number;
};
const zero = (): Values => ({
  openingDebit: 0,
  openingCredit: 0,
  debit: 0,
  credit: 0,
  closingDebit: 0,
  closingCredit: 0,
});

export async function trialBalance(
  ctx: ReportContext,
  input: TrialBalanceInput,
): Promise<TrialBalanceResult> {
  const today = companyToday();
  let year: FiscalYear | null;
  if (input.fiscalYear) {
    year = await fiscalYearById(ctx, input.fiscalYear);
    if (!year)
      throw new ReportError(
        'ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND',
        'The fiscal year does not exist.',
        400,
        'fiscalYear',
      );
  } else {
    year = await fiscalYearAt(ctx, input.from ?? input.to ?? today);
    if (!year)
      throw new ReportError(
        'ACCOUNTING_REPORT_FISCAL_YEAR_REQUIRED',
        'Choose a fiscal year.',
        400,
        'fiscalYear',
      );
  }
  let from = input.from ?? year.start;
  let to = input.to ?? year.end;
  if (from > to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const clamped =
    from < year.start || from > year.end || to < year.start || to > year.end;
  if (from < year.start || from > year.end) from = year.start;
  if (to < year.start || to > year.end) to = year.end;
  const plan = await planLedger(
    ctx,
    {
      from,
      to,
      ...(input.costCenters?.length ? { costCenters: input.costCenters } : {}),
      ...dimensionFiltersOf(input),
      ...(input.financeBook ? { financeBook: input.financeBook } : {}),
      ...(input.includeDefaultBookEntries !== undefined
        ? { includeDefaultBookEntries: input.includeDefaultBookEntries }
        : {}),
      showOpeningEntries: input.showOpeningEntries === true,
    },
    {
      scope: true,
      bookFlavour: 'statement',
      yearStart: year.start,
      keepEarlierProfitLoss: input.showUnclosedProfitLoss === true,
      excludeClosingInPeriod:
        input.withPeriodClosingEntryForCurrentPeriod === false,
      excludeClosingInOpening:
        input.withPeriodClosingEntryForOpening === false,
    },
  );
  const sums = await sumsOf(plan, { group: ['account'] });
  // The opening from the closing balances of the last closing voucher (none when there is no such voucher, or when Accounts
  // Settings asks for the ledger itself).
  const opening = await closingOpening(ctx, {
    from,
    yearStart: year.start,
    costCenters: input.costCenters?.length ? input.costCenters : null,
    dimensions: dimensionFiltersOf(input),
    book: plan.book,
    withClosingEntries: input.withPeriodClosingEntryForOpening !== false,
    keepEarlierProfitLoss: input.showUnclosedProfitLoss === true,
  });
  if (opening) applyClosingOpening(sums, opening, emptySums);
  const company: Row | undefined = (
    await rowsOf(ctx.knex('companies').select('default_currency').limit(1))
  )[0];
  const precision = precisionOf(str(company?.default_currency ?? 'VND'));
  const cutoff = 0.5 / 10 ** precision;

  const own = new Map<string, Values>();
  for (const [key, value] of sums) {
    const parts = split(value, plan);
    // Gross, not net: the opening is its debits and credits (`opening_debit`, `opening_credit`).
    const moved = plan.showOpening
      ? { d: 0, c: 0 }
      : { d: value.flD, c: value.flC };
    const openingDebit = money(value.preD + moved.d);
    const openingCredit = money(value.preC + moved.c);
    own.set(key, {
      openingDebit,
      openingCredit,
      debit: parts.total.debit,
      credit: parts.total.credit,
      closingDebit: money(openingDebit + parts.total.debit),
      closingCredit: money(openingCredit + parts.total.credit),
    });
  }
  const chart = plan.chart;
  const byId = new Map(
    chart.map((node) => [
      node.id,
      { node, values: own.get(node.id) ?? zero() },
    ]),
  );
  // Children before their parent: the tree order reversed, as `accumulate_values_into_parents`.
  for (const node of [...chart].reverse()) {
    if (!node.parent) continue;
    const parent = byId.get(node.parent);
    const child = byId.get(node.id)!;
    if (!parent) continue;
    for (const key of Object.keys(child.values) as (keyof Values)[])
      parent.values[key] = money(parent.values[key] + child.values[key]);
  }
  const depth = new Map<string, number>();
  for (const node of chart)
    depth.set(node.id, node.parent ? (depth.get(node.parent) ?? 0) + 1 : 0);

  const netted = (values: Values): Values => {
    const opening = net(values.openingDebit, values.openingCredit);
    const closing = net(values.closingDebit, values.closingCredit);
    return {
      ...values,
      openingDebit: opening.debit,
      openingCredit: opening.credit,
      closingDebit: closing.debit,
      closingCredit: closing.credit,
    };
  };
  const rows: (TrialBalanceRow & { has: boolean })[] = chart.map((node) => {
    const raw = byId.get(node.id)!.values;
    // ERPNext's `show_net_values` defaults on (trial_balance.js, `default: 1`): left out, a balance shows on one side only.
    const values = input.showNetValues === false ? raw : netted(raw);
    return {
      account: node.id,
      number: node.number,
      name: node.name,
      parent: node.parent,
      indent: depth.get(node.id) ?? 0,
      isGroup: node.isGroup,
      rootType: node.rootType,
      ...values,
      has: (Object.keys(raw) as (keyof Values)[]).some(
        (key) => Math.abs(raw[key]) >= cutoff,
      ),
    };
  });
  // A zero row stays when a row below it holds a value (`filter_out_zero_value_rows`).
  const keep = new Set<string>();
  const parentOf = new Map(chart.map((node) => [node.id, node.parent]));
  for (const row of rows)
    if (input.showZeroValues || row.has) {
      for (
        let at: string | null = row.account;
        at && !keep.has(at);
        at = parentOf.get(at) ?? null
      )
        keep.add(at);
    }
  const showGroups = input.showGroupAccounts !== false;
  const shown = rows
    .filter((row) => keep.has(row.account))
    .filter((row) => showGroups || !row.isGroup)
    .map(({ has, ...row }): TrialBalanceRow => {
      void has;
      return showGroups ? row : { ...row, indent: 0 };
    });
  const total = zero();
  for (const row of shown)
    if (!showGroups || !row.parent)
      for (const key of Object.keys(total) as (keyof Values)[])
        total[key] = money(total[key] + row[key]);
  return {
    fiscalYear: year,
    from,
    to,
    clamped,
    rows: shown,
    total,
    unbalanced: {
      opening: Math.abs(total.openingDebit - total.openingCredit) >= cutoff,
      period: Math.abs(total.debit - total.credit) >= cutoff,
      closing: Math.abs(total.closingDebit - total.closingCredit) >= cutoff,
    },
  };
}
