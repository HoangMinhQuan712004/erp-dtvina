import { companyToday } from '../company-today.js';
import {
  applyFinanceBook,
  financeBookCondition,
  type BookCondition,
  type FinanceBookFilters,
} from '../reports/finance-book.js';
import { precisionOf, roundTo } from '../posting-math.js';
import type { DimensionGroup } from './presentation.js';
import {
  applyDimensionFilters,
  dimensionFiltersOf,
  type DimensionFilters,
} from '../reports/dimension-filter.js';
import {
  GL,
  costCentersWithChildren,
  loadAccounts,
  money,
  rowsOf,
  str,
  sumOf,
  type AccountNode,
  type ReportContext,
} from '../reports/shared.js';
import {
  addDaysText,
  loadFiscalYears,
  periodList,
  totalKeys,
  yearAt,
  type FiscalYearSpan,
  type Period,
  type PeriodFilters,
} from './periods.js';
import { readBalances, reportSettings, type Bucket } from './read-balances.js';

/**
 * Balance Sheet, Profit and Loss and Cash Flow by the account tree (docs/design/accounting-fields/gd2-bao-cao.md 2, 3, 4; ERPNext
 * accounts/report/{balance_sheet,profit_and_loss_statement,cash_flow}). The sums come from {@link readBalances} (one statement for the
 * ledger whatever the number of columns, one for the closing balances); the tree is added up in memory.
 *
 * Kept from ERPNext: the period list and its keys, accumulated values, the sign of each root (assets and expenses debit, the rest credit),
 * zero rows hidden unless a row below holds a value, the total row of each root, the provisional profit or loss and the note about
 * an earlier year that was not closed, the profit of the year, the growth and margin views, and the three sections of the cash flow by
 * account type.
 *
 * Differences from ERPNext, each on purpose: one rounding to the currency's decimals at the end instead of three decimals on every row
 * (so a group is never a unit away from its children); at most twelve columns; no finance book, presentation currency or per-user
 * ledger restriction; the cash flow reads the ledger once for every account type instead of once for each.
 */

export interface StatementFilters
  extends PeriodFilters, DimensionFilters, FinanceBookFilters {
  readonly costCenters?: readonly string[] | undefined;
  readonly showZeroValues?: boolean | undefined;
  readonly selectedView?: 'report' | 'growth' | 'margin' | undefined;
  /** Cash flow: the opening and the closing cash under the net change. */
  readonly showOpeningAndClosingBalance?: boolean | undefined;
  /** `presentation_currency`: the code of the currency the figures are shown in; blank is the company currency. */
  readonly presentationCurrency?: string | undefined;
  /** `group_by_dimension`: the columns are the values of this dimension times the periods. */
  readonly groupByDimension?: DimensionGroup | undefined;
}

export interface Column {
  readonly key: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
  /** Grouped by a dimension: the value this column is for, and the key of its period (ERPNext `dimension_value`, `period`). */
  readonly dimension?: string;
  readonly period?: string;
}

export type RowKind =
  | 'account'
  | 'total'
  | 'provisional'
  | 'totalCredit'
  | 'unclosed'
  | 'netProfit'
  | 'section'
  | 'sectionTotal'
  | 'grossProfit'
  | 'line'
  | 'netChange'
  | 'opening'
  | 'closing';

export interface StatementRow {
  readonly kind: RowKind;
  /** The text of a row that is not an account (ERPNext's English); a screen translates by `kind` and `rootType`. */
  readonly label: string;
  readonly account: string | null;
  readonly number: string | null;
  readonly name: string;
  readonly parent: string | null;
  readonly indent: number;
  readonly isGroup: boolean;
  readonly rootType: string | null;
  readonly accountType: string | null;
  /** Each column by key (null in the growth and margin views where there is nothing to say). */
  readonly values: Readonly<Record<string, number | null>>;
  readonly total: number | null;
  readonly warnIfNegative: boolean;
  /** An account row opens the general ledger; a cash flow line opens the balance sheet on its accounts. */
  readonly drill: Drill | null;
}

export type Drill =
  | { readonly screen: 'generalLedger'; readonly accounts: readonly string[] }
  | { readonly screen: 'balanceSheet'; readonly accounts: readonly string[] }
  | { readonly screen: 'profitAndLoss' };

export interface SummaryCard {
  readonly label: string;
  readonly value: number;
}

export interface StatementResult {
  readonly report: 'balanceSheet' | 'profitAndLoss' | 'cashFlow' | 'grossNet';
  readonly currency: string;
  readonly columns: readonly Column[];
  readonly accumulated: boolean;
  readonly rows: readonly StatementRow[];
  readonly message: string | null;
  readonly summary: readonly SummaryCard[];
  readonly chart: {
    readonly labels: readonly string[];
    readonly datasets: readonly { name: string; values: (number | null)[] }[];
  };
  /** The filters the figures answer to, which the drill-down carries on. */
  readonly drillFilters: {
    readonly costCenters?: readonly string[];
    readonly excludeClosing: boolean;
  } & DimensionFilters;
  /** Filters a screen may offer that this application does not have; asked for, they are ignored. */
  readonly unsupported: readonly string[];
}

const todayText = (): string => companyToday();

/** What a statement needs from the books before it reads any figure. */
export interface StatementContext {
  readonly ctx: ReportContext;
  readonly years: readonly FiscalYearSpan[];
  readonly accounts: readonly AccountNode[];
  readonly currency: string;
  readonly precision: number;
  /** The presentation currency's multiplier on a ledger line (1 in the company currency). */
  readonly rate: number;
  readonly costCenters: readonly string[] | undefined;
  readonly dimensions: DimensionFilters;
  /** B17: what the finance book filter lets through (financial_statements.py:826); null reads every line. */
  readonly book: BookCondition | null;
  readonly today: string;
}

export async function statementContext(
  ctx: ReportContext,
  filters: StatementFilters,
): Promise<StatementContext> {
  const company = (
    await rowsOf(ctx.knex('companies').select('default_currency').limit(1))
  )[0];
  const currency =
    ctx.presentation?.currency ?? str(company?.default_currency ?? 'VND');
  // A cost centre that does not exist matches nothing (an empty list would mean "no filter").
  const found = filters.costCenters?.length
    ? await costCentersWithChildren(ctx, filters.costCenters)
    : undefined;
  const centers = found && found.length === 0 ? ['__no_cost_center__'] : found;
  return {
    ctx,
    years: await loadFiscalYears(ctx),
    accounts: await loadAccounts(ctx),
    currency,
    precision: ctx.presentation?.precision ?? precisionOf(currency),
    rate: ctx.presentation?.rate ?? 1,
    costCenters: centers,
    dimensions: dimensionFiltersOf(filters),
    book: await financeBookCondition(ctx, filters, 'statement'),
    today: todayText(),
  };
}

// The statements serve the presentation currency and the grouping by a dimension (presentation.ts), so nothing is left unsupported.
const UNSUPPORTED = [] as const;
export const unsupportedOf = (filters: object): string[] =>
  UNSUPPORTED.filter(
    (key) => (filters as Record<string, unknown>)[key] !== undefined,
  );

const DEBIT_ROOTS = new Set(['asset', 'expense']);
const ROOT_LABEL: Readonly<Record<string, string>> = {
  asset: 'Asset',
  liability: 'Liability',
  equity: 'Equity',
  income: 'Income',
  expense: 'Expense',
};

const zeroCutoff = (precision: number): number => 0.5 / 10 ** precision;

/** Everything one root type of the tree reads, added up: the rows of `get_data` before the total row. */
interface Tree {
  readonly rootType: string;
  readonly nodes: readonly AccountNode[];
  /** The raw net (debit minus credit) of each node by bucket key, groups included. */
  readonly raw: Map<string, Record<string, number>>;
}

function buildTree(
  accounts: readonly AccountNode[],
  rootType: string,
  sums: ReadonlyMap<string, Readonly<Record<string, number>>>,
  keys: readonly string[],
): Tree {
  const nodes = accounts.filter((node) => node.rootType === rootType);
  const raw = new Map<string, Record<string, number>>();
  for (const node of nodes) {
    const own = sums.get(node.id);
    const row: Record<string, number> = {};
    for (const key of keys) row[key] = node.isGroup ? 0 : (own?.[key] ?? 0);
    raw.set(node.id, row);
  }
  // Children before their parent: the tree order reversed (`accumulate_values_into_parents`).
  for (const node of [...nodes].reverse()) {
    if (!node.parent) continue;
    const parent = raw.get(node.parent);
    const row = raw.get(node.id)!;
    if (!parent) continue;
    for (const key of keys) parent[key] = money(parent[key] + row[key]);
  }
  return { rootType, nodes, raw };
}

const sign = (rootType: string): 1 | -1 => (DEBIT_ROOTS.has(rootType) ? 1 : -1);

interface TreeRows {
  readonly rows: StatementRow[];
  /** The total row of the root (null when the tree is empty after the zero filter). */
  readonly total: StatementRow | null;
  readonly opening: number;
}

/**
 * `prepare_data`, `filter_out_zero_value_rows` and `add_total_row` for one root type. `openingKey` is the bucket of what stood before
 * the first year (the balance sheet's check of an earlier year that was not closed).
 */
function treeRows(
  tree: Tree,
  scope: StatementContext,
  columns: readonly Column[],
  totalOf: readonly string[],
  showZero: boolean,
  openingKey?: string,
): TreeRows {
  const direction = sign(tree.rootType);
  const cutoff = zeroCutoff(scope.precision);
  const depth = new Map<string, number>();
  const present = new Set(tree.nodes.map((node) => node.id));
  for (const node of tree.nodes)
    depth.set(
      node.id,
      node.parent && present.has(node.parent)
        ? (depth.get(node.parent) ?? 0) + 1
        : 0,
    );
  type Built = StatementRow & { has: boolean };
  const built: Built[] = tree.nodes.map((node) => {
    const raw = tree.raw.get(node.id)!;
    const values: Record<string, number> = {};
    let has = false;
    for (const column of columns) {
      const value = roundTo(raw[column.key] * direction, scope.precision);
      values[column.key] = value === 0 ? 0 : value;
      if (Math.abs(raw[column.key]) >= cutoff) has = true;
    }
    return {
      kind: 'account',
      label: '',
      account: node.id,
      number: node.number,
      name: node.name,
      parent: node.parent && present.has(node.parent) ? node.parent : null,
      indent: depth.get(node.id) ?? 0,
      isGroup: node.isGroup,
      rootType: node.rootType,
      accountType: node.accountType,
      values,
      total: roundTo(
        totalOf.reduce((sum, key) => sum + raw[key] * direction, 0),
        scope.precision,
      ),
      warnIfNegative: false,
      drill: { screen: 'generalLedger', accounts: [node.id] },
      has,
    };
  });
  const show = new Set<string>();
  const parentOf = new Map(built.map((row) => [row.account!, row.parent]));
  for (const row of built)
    if (showZero || row.has)
      for (
        let at: string | null = row.account;
        at && !show.has(at);
        at = parentOf.get(at) ?? null
      )
        show.add(at);
  const rows = built
    .filter((row) => show.has(row.account!))
    .map(({ has, ...row }) => {
      void has;
      return row;
    });
  if (!rows.length) return { rows: [], total: null, opening: 0 };
  const totals: Record<string, number> = {};
  let total = 0;
  for (const column of columns) totals[column.key] = 0;
  for (const row of rows)
    if (!row.parent) {
      for (const column of columns)
        totals[column.key] += row.values[column.key] ?? 0;
      total += row.total ?? 0;
    }
  const label = `Total ${ROOT_LABEL[tree.rootType] ?? tree.rootType} (${direction === 1 ? 'Debit' : 'Credit'})`;
  const opening = openingKey
    ? tree.nodes
        .filter((node) => !node.parent || !present.has(node.parent))
        .reduce(
          (sum, node) => sum + (tree.raw.get(node.id)![openingKey] ?? 0),
          0,
        )
    : 0;
  return {
    rows,
    total: {
      kind: 'total',
      label,
      account: null,
      number: null,
      name: label,
      parent: null,
      indent: 0,
      isGroup: false,
      rootType: tree.rootType,
      accountType: null,
      values: Object.fromEntries(
        Object.entries(totals).map(([key, value]) => [
          key,
          roundTo(value, scope.precision),
        ]),
      ),
      total: roundTo(total, scope.precision),
      warnIfNegative: false,
      drill: null,
    },
    opening,
  };
}

const columnsOf = (periods: readonly Period[]): Column[] =>
  periods.map((period) => ({
    key: period.key,
    label: period.label,
    from: period.from,
    to: period.to,
  }));

/** `compute_growth_view_data`: the percentage a column grew over the one before; the first column stays as it is. */
function growth(
  rows: StatementRow[],
  columns: readonly Column[],
): StatementRow[] {
  return rows.map((row) => {
    if (!Object.keys(row.values).length) return row;
    const values: Record<string, number | null> = { ...row.values };
    for (let at = 1; at < columns.length; at += 1) {
      const previous = row.values[columns[at - 1].key];
      const current = row.values[columns[at].key];
      if (current === undefined || current === null) {
        values[columns[at].key] = null;
        continue;
      }
      let rate = 0;
      if (previous === 0 && current > 0) rate = 1;
      else if (previous !== undefined && previous !== null && previous > 0)
        rate = (current - previous) / previous;
      values[columns[at].key] = Math.round(rate * 10_000) / 100;
    }
    return { ...row, values };
  });
}

/** `compute_margin_view_data`: every row as a percentage of the base row's value in the same column. */
function margin(
  rows: StatementRow[],
  columns: readonly Column[],
  base: StatementRow | null,
): StatementRow[] {
  if (!base) return rows;
  return rows.map((row) => {
    if (!Object.keys(row.values).length) return row;
    const values: Record<string, number | null> = {};
    for (const column of columns) {
      const baseValue = base.values[column.key];
      const current = row.values[column.key];
      if (
        baseValue === undefined ||
        baseValue === null ||
        current === undefined ||
        current === null
      )
        values[column.key] = null;
      else if (baseValue === 0) values[column.key] = current === 0 ? 0 : null;
      else
        values[column.key] = Math.round((current / baseValue) * 10_000) / 100;
    }
    return { ...row, values };
  });
}

const blankRow = (
  kind: RowKind,
  label: string,
  values: Record<string, number | null>,
  total: number | null,
  extra: Partial<StatementRow> = {},
): StatementRow => ({
  kind,
  label,
  account: null,
  number: null,
  name: label,
  parent: null,
  indent: 0,
  isGroup: false,
  rootType: null,
  accountType: null,
  values,
  total,
  warnIfNegative: false,
  drill: null,
  ...extra,
});

const chartOf = (
  columns: readonly Column[],
  series: readonly { name: string; row: StatementRow | null }[],
) => ({
  labels: columns.map((column) => column.label),
  datasets: series.flatMap(({ name, row }) =>
    row
      ? [
          {
            name,
            values: columns.map((column) => row.values[column.key] ?? null),
          },
        ]
      : [],
  ),
});

const sumKeys = (
  row: StatementRow | null | undefined,
  keys: readonly string[],
): number =>
  row ? keys.reduce((sum, key) => sum + (row.values[key] ?? 0), 0) : 0;

/** R1: Balance Sheet. */
export async function balanceSheet(
  ctx: ReportContext,
  filters: StatementFilters,
): Promise<StatementResult> {
  const scope = await statementContext(ctx, filters);
  const accumulated = filters.accumulatedValues !== false;
  const periods = periodList(
    scope.years,
    { ...filters, accumulatedValues: accumulated },
    scope.today,
  );
  const first = periods[0];
  const buckets: Bucket[] = periods.map((period) => ({
    key: period.key,
    from: accumulated ? null : period.from,
    to: period.to,
  }));
  const OPENING = '__opening';
  buckets.push({
    key: OPENING,
    from: null,
    to: addDaysText(first.yearStart, -1),
  });
  const read = await readBalances(ctx, {
    buckets,
    rootTypes: ['asset', 'liability', 'equity'],
    closingBefore: first.yearStart,
    pcvEntries: 'keep',
    costCenters: scope.costCenters,
    dimensions: scope.dimensions,
    book: scope.book,
    rate: scope.rate,
  });
  const keys = [...periods.map((period) => period.key), OPENING];
  const columns = columnsOf(periods);
  const totalOf = totalKeys(periods, accumulated);
  const showZero = filters.showZeroValues === true;
  const built = (['asset', 'liability', 'equity'] as const).map((root) =>
    treeRows(
      buildTree(scope.accounts, root, read.sums, keys),
      scope,
      columns,
      totalOf,
      showZero,
      OPENING,
    ),
  );
  const [asset, liability, equity] = built;
  const rows: StatementRow[] = [];
  for (const part of built)
    if (part.rows.length) rows.push(...part.rows, part.total!);

  // `get_provisional_profit_loss`: assets less what is owed and owned; a screen opens the profit and loss statement on it.
  let provisional: StatementRow | null = null;
  let totalCredit: StatementRow | null = null;
  if (asset.total) {
    const values: Record<string, number | null> = {};
    const credit: Record<string, number | null> = {};
    let hasValue = false;
    for (const column of columns) {
      const effective =
        (liability.total?.values[column.key] ?? 0) +
        (equity.total?.values[column.key] ?? 0);
      const profit = (asset.total.values[column.key] ?? 0) - effective;
      values[column.key] = roundTo(profit, scope.precision);
      credit[column.key] = roundTo(profit + effective, scope.precision);
      if (profit) hasValue = true;
    }
    const profitTotal = sumKeys(
      blankRow('provisional', '', values, null),
      totalOf,
    );
    const creditTotal = sumKeys(
      blankRow('totalCredit', '', credit, null),
      totalOf,
    );
    if (hasValue)
      provisional = blankRow(
        'provisional',
        'Provisional Profit / Loss (Credit)',
        values,
        roundTo(profitTotal, scope.precision),
        { warnIfNegative: true, drill: { screen: 'profitAndLoss' } },
      );
    totalCredit = blankRow(
      'totalCredit',
      'Total (Credit)',
      credit,
      roundTo(creditTotal, scope.precision),
      { warnIfNegative: true },
    );
  }

  // `check_opening_balance`: what stood before the first year, assets less what is owed and owned.
  const openingBalance = roundTo(
    asset.opening + liability.opening + equity.opening,
    2,
  );
  const message = openingBalance
    ? 'Previous Financial Year is not closed'
    : null;
  let unclosed: StatementRow | null = null;
  if (openingBalance && accumulated) {
    // `get_unclosed_profit_loss`: the earlier years' result, taken out of the provisional profit or loss.
    const values: Record<string, number | null> = {};
    for (const column of columns) values[column.key] = openingBalance;
    unclosed = blankRow(
      'unclosed',
      'Unclosed Fiscal Years Profit / Loss (Credit)',
      values,
      openingBalance,
      { warnIfNegative: true, drill: { screen: 'profitAndLoss' } },
    );
    if (provisional) {
      const adjusted: Record<string, number | null> = {};
      for (const column of columns)
        adjusted[column.key] =
          (provisional.values[column.key] ?? 0) - openingBalance;
      provisional = {
        ...provisional,
        values: adjusted,
        total: roundTo(
          (provisional.total ?? 0) - openingBalance,
          scope.precision,
        ),
      };
    }
  }
  if (unclosed) rows.push(unclosed);
  if (provisional) rows.push(provisional);
  if (totalCredit) rows.push(totalCredit);

  const view = filters.selectedView ?? 'report';
  const shown = view === 'growth' ? growth(rows, columns) : rows;
  const profitCard = sumKeys(provisional, totalOf);
  return {
    report: 'balanceSheet',
    currency: scope.currency,
    columns,
    accumulated,
    rows: shown,
    message,
    summary: [
      { label: 'Total Asset', value: sumKeys(asset.total, totalOf) },
      { label: 'Total Liability', value: sumKeys(liability.total, totalOf) },
      { label: 'Total Equity', value: sumKeys(equity.total, totalOf) },
      { label: 'Provisional Profit / Loss (Credit)', value: profitCard },
    ].map((card) => ({
      ...card,
      value: roundTo(card.value, scope.precision),
    })),
    chart: chartOf(columns, [
      { name: 'Assets', row: asset.total },
      { name: 'Liabilities', row: liability.total },
      { name: 'Equity', row: equity.total },
    ]),
    drillFilters: drillOf(scope, false),
    unsupported: unsupportedOf(filters),
  };
}

function drillOf(scope: StatementContext, excludeClosing: boolean) {
  return {
    excludeClosing,
    ...(scope.costCenters ? { costCenters: scope.costCenters } : {}),
    ...scope.dimensions,
  };
}

/** The ledger read of an income statement: the periods, their columns and the sums of income and expense accounts by period. */
interface ProfitRead {
  readonly columns: Column[];
  readonly totalOf: string[];
  readonly periods: Period[];
  readonly accumulated: boolean;
  readonly keys: string[];
  readonly sums: ReadonlyMap<string, Readonly<Record<string, number>>>;
}

/**
 * `get_data` for Income and Expense reads, closing entries ignored. `forCashFlow` reads accumulated values from the first day of each
 * period's own fiscal year (`ignore_accumulated_values_for_fy`), as the cash flow does.
 */
async function readProfit(
  scope: StatementContext,
  filters: StatementFilters,
  accumulatedDefault: boolean,
  forCashFlow: boolean,
): Promise<ProfitRead> {
  const accumulated = filters.accumulatedValues ?? accumulatedDefault;
  const periods = periodList(
    scope.years,
    { ...filters, accumulatedValues: accumulated },
    scope.today,
  );
  const buckets: Bucket[] = periods.map((period) => ({
    key: period.key,
    from: accumulated
      ? forCashFlow
        ? period.toYearStart
        : period.yearStart
      : period.from,
    to: period.to,
  }));
  const read = await readBalances(scope.ctx, {
    buckets,
    rootTypes: ['income', 'expense'],
    closingBefore: null,
    pcvEntries: 'drop',
    costCenters: scope.costCenters,
    dimensions: scope.dimensions,
    book: scope.book,
    rate: scope.rate,
  });
  return {
    columns: columnsOf(periods),
    totalOf: totalKeys(periods, accumulated),
    periods,
    accumulated,
    keys: periods.map((period) => period.key),
    sums: read.sums,
  };
}

/** The lines of an income statement before the view: income, expense and the profit of the period. */
interface ProfitParts {
  readonly income: TreeRows;
  readonly expense: TreeRows;
  readonly net: StatementRow | null;
  readonly columns: Column[];
  readonly totalOf: string[];
  readonly periods: Period[];
  readonly accumulated: boolean;
}

/** `get_data` for Income and Expense, and `get_net_profit_loss`. */
async function profitParts(
  scope: StatementContext,
  filters: StatementFilters,
  accumulatedDefault: boolean,
  forCashFlow: boolean,
): Promise<ProfitParts> {
  const { columns, totalOf, periods, accumulated, keys, sums } =
    await readProfit(scope, filters, accumulatedDefault, forCashFlow);
  const showZero = filters.showZeroValues === true;
  const income = treeRows(
    buildTree(scope.accounts, 'income', sums, keys),
    scope,
    columns,
    totalOf,
    showZero,
  );
  const expense = treeRows(
    buildTree(scope.accounts, 'expense', sums, keys),
    scope,
    columns,
    totalOf,
    showZero,
  );
  // `get_net_profit_loss`: income less expense, one label for profit and for loss.
  const values: Record<string, number | null> = {};
  let hasValue = false;
  for (const column of columns) {
    const net =
      (income.total?.values[column.key] ?? 0) -
      (expense.total?.values[column.key] ?? 0);
    values[column.key] = roundTo(net, scope.precision);
    if (net) hasValue = true;
  }
  const net = hasValue
    ? blankRow(
        'netProfit',
        'Profit for the year',
        values,
        roundTo(
          totalOf.reduce((sum, key) => sum + (values[key] ?? 0), 0),
          scope.precision,
        ),
        { warnIfNegative: true },
      )
    : null;
  return { income, expense, net, columns, totalOf, periods, accumulated };
}

/** R2: Profit and Loss Statement. */
export async function profitAndLoss(
  ctx: ReportContext,
  filters: StatementFilters,
): Promise<StatementResult> {
  const scope = await statementContext(ctx, filters);
  const parts = await profitParts(scope, filters, false, false);
  const rows: StatementRow[] = [];
  if (parts.income.rows.length)
    rows.push(...parts.income.rows, parts.income.total!);
  if (parts.expense.rows.length)
    rows.push(...parts.expense.rows, parts.expense.total!);
  if (parts.net) rows.push(parts.net);
  const view = filters.selectedView ?? 'report';
  const shown =
    view === 'growth'
      ? growth(rows, parts.columns)
      : view === 'margin'
        ? margin(rows, parts.columns, parts.income.total)
        : rows;
  const single =
    parts.periods.length === 1 &&
    (filters.periodicity ?? 'yearly') === 'yearly';
  const income = sumKeys(parts.income.total, parts.totalOf);
  const expense = sumKeys(parts.expense.total, parts.totalOf);
  const profit = sumKeys(parts.net, parts.totalOf);
  return {
    report: 'profitAndLoss',
    currency: scope.currency,
    columns: parts.columns,
    accumulated: parts.accumulated,
    rows: shown,
    message: null,
    summary: [
      {
        label: single ? 'Total Income This Year' : 'Total Income',
        value: income,
      },
      {
        label: single ? 'Total Expense This Year' : 'Total Expense',
        value: expense,
      },
      { label: single ? 'Profit This Year' : 'Net Profit', value: profit },
    ].map((card) => ({
      ...card,
      value: roundTo(card.value, scope.precision),
    })),
    chart: chartOf(parts.columns, [
      { name: 'Income', row: parts.income.total },
      { name: 'Expense', row: parts.expense.total },
      { name: 'Net Profit/Loss', row: parts.net },
    ]),
    drillFilters: drillOf(scope, true),
    unsupported: unsupportedOf(filters),
  };
}

/**
 * R16, Gross and Net Profit (ERPNext `accounts/report/gross_and_net_profit_report/gross_and_net_profit_report.py`): the income and
 * expense trees split by the "Include in gross" flag of the account (`get_revenue`: a flagged account, and the groups that keep a child
 * of that kind), the gross profit of the flagged ones, the others below it, and the net profit of all four. A column for each period.
 * ERPNext leaves a blank row between the blocks and returns no chart; this answers the blocks one after the other.
 */
export async function grossNetProfit(
  ctx: ReportContext,
  filters: StatementFilters,
): Promise<StatementResult> {
  const scope = await statementContext(ctx, filters);
  const { columns, totalOf, accumulated, keys, sums } = await readProfit(
    scope,
    filters,
    false,
    false,
  );
  const showZero = filters.showZeroValues === true;
  const part = (rootType: 'income' | 'expense', gross: boolean): TreeRows => {
    const own = scope.accounts.filter((node) => node.rootType === rootType);
    const byId = new Map(own.map((node) => [node.id, node]));
    const keep = new Set(
      own
        .filter((node) => !node.isGroup && node.includeInGross === gross)
        .map((node) => node.id),
    );
    // `remove_parent_with_no_child`: a group stays only while something of this kind is below it.
    for (const id of [...keep])
      for (
        let at = byId.get(id)?.parent ?? null;
        at && !keep.has(at);
        at = byId.get(at)?.parent ?? null
      )
        keep.add(at);
    return treeRows(
      buildTree(
        own.filter((node) => keep.has(node.id)),
        rootType,
        sums,
        keys,
      ),
      scope,
      columns,
      totalOf,
      showZero,
    );
  };
  const grossIncome = part('income', true);
  const grossExpense = part('expense', true);
  const otherIncome = part('income', false);
  const otherExpense = part('expense', false);
  // The roots of a block (indent 0) add up to the figure ERPNext reads from them.
  const roots = (rows: TreeRows, key: string): number =>
    rows.rows
      .filter((row) => !row.parent)
      .reduce((sum, row) => sum + (row.values[key] ?? 0), 0);
  const profit = (
    kind: RowKind,
    label: string,
    incomes: readonly TreeRows[],
    expenses: readonly TreeRows[],
  ): StatementRow | null => {
    const values: Record<string, number | null> = {};
    let hasValue = false;
    for (const key of keys) {
      const value = roundTo(
        incomes.reduce((sum, rows) => sum + roots(rows, key), 0) -
          expenses.reduce((sum, rows) => sum + roots(rows, key), 0),
        scope.precision,
      );
      values[key] = value;
      if (value) hasValue = true;
    }
    if (!hasValue) return null;
    return blankRow(
      kind,
      label,
      values,
      roundTo(
        totalOf.reduce((sum, key) => sum + (values[key] ?? 0), 0),
        scope.precision,
      ),
      { warnIfNegative: true },
    );
  };
  const rows: StatementRow[] = [];
  const hasGross = grossIncome.rows.length > 0 || grossExpense.rows.length > 0;
  const gross = hasGross
    ? profit('grossProfit', 'Gross Profit', [grossIncome], [grossExpense])
    : null;
  if (hasGross) {
    rows.push(
      blankRow('section', 'Included in Gross Profit', {}, null),
      ...grossIncome.rows,
      ...grossExpense.rows,
    );
    if (gross) rows.push(gross);
  } else
    rows.push(blankRow('section', 'Nothing is included in gross', {}, null));
  rows.push(...otherIncome.rows, ...otherExpense.rows);
  const net = profit(
    'netProfit',
    'Net Profit',
    [grossIncome, otherIncome],
    [grossExpense, otherExpense],
  );
  if (net) rows.push(net);
  return {
    report: 'grossNet',
    currency: scope.currency,
    columns,
    accumulated,
    rows,
    message: null,
    summary: [
      { label: 'Gross Profit', value: sumKeys(gross, totalOf) },
      { label: 'Net Profit', value: sumKeys(net, totalOf) },
    ].map((card) => ({ ...card, value: roundTo(card.value, scope.precision) })),
    chart: { labels: [], datasets: [] },
    drillFilters: drillOf(scope, true),
    unsupported: unsupportedOf(filters),
  };
}

/**
 * The sections of `get_cash_flow_accounts` (cash_flow.py:177-209): which account type each line reads. `OTHER` is every balance sheet
 * account no line names, so the net change equals the movement of cash and bank (`get_row_account_condition`).
 */
const OTHER = 'otherBalanceSheetAccounts';
const CASH_SECTIONS = [
  {
    header: 'Cash Flow from Operations',
    footer: 'Net Cash from Operations',
    lines: [
      { type: 'depreciation', label: 'Depreciation' },
      { type: 'receivable', label: 'Net Change in Accounts Receivable' },
      { type: 'payable', label: 'Net Change in Accounts Payable' },
      { type: 'stock', label: 'Net Change in Inventory' },
      { type: OTHER, label: 'Net Change in Other Balance Sheet Accounts' },
    ],
  },
  {
    header: 'Cash Flow from Investing',
    footer: 'Net Cash from Investing',
    lines: [{ type: 'fixedAsset', label: 'Net Change in Fixed Asset' }],
  },
  {
    header: 'Cash Flow from Financing',
    footer: 'Net Cash from Financing',
    lines: [{ type: 'equity', label: 'Net Change in Equity' }],
  },
] as const;
const MAPPED_TYPES = new Set(
  CASH_SECTIONS.flatMap((section) =>
    section.lines.map((line) => line.type),
  ).filter((type) => type !== OTHER),
);

/** `get_row_account_condition`: does a ledger account belong to the line of this type? */
export function belongsToLine(node: AccountNode, type: string): boolean {
  if (node.isGroup) return false;
  if (type !== OTHER) return node.accountType === type;
  const excluded = new Set([...MAPPED_TYPES, 'cash', 'bank']);
  const balanceSheet =
    (node.rootType === 'asset' ||
      node.rootType === 'liability' ||
      node.rootType === 'equity') &&
    !excluded.has(node.accountType ?? '');
  return balanceSheet || node.accountType === 'depreciation';
}

/** R3: Cash Flow, by account type. */
export async function cashFlow(
  ctx: ReportContext,
  filters: StatementFilters,
): Promise<StatementResult> {
  const scope = await statementContext(ctx, filters);
  const profit = await profitParts(scope, filters, true, true);
  const { periods, columns, accumulated } = profit;
  const settings = await reportSettings(ctx);
  // Every account of a balance sheet type, once, with a column for each period: `credit - debit` from the period's start to its end,
  // the closing voucher's lines and the opening-flag lines left out (`get_account_type_based_gl_data`).
  const accounts = scope.accounts.filter(
    (node) =>
      !node.isGroup &&
      CASH_SECTIONS.some((section) =>
        section.lines.some((line) => belongsToLine(node, line.type)),
      ),
  );
  const ids = new Set(accounts.map((node) => node.id));
  const query = ctx
    .knex(GL)
    .select('account')
    .where('is_cancelled', false)
    .whereNot('voucher_type', 'periodClosingVoucher')
    .groupBy('account');
  let lower = periods[0].from;
  for (const period of periods) {
    const from = accumulated ? period.toYearStart : period.from;
    if (from < lower) lower = from;
    query.select(
      ctx.knex.raw(
        `COALESCE(SUM(CASE WHEN posting_date >= ? AND posting_date <= ? THEN (credit - debit) * ? ELSE 0 END), 0) AS "${period.key}"`,
        [from, period.to, scope.rate],
      ),
    );
  }
  query
    .where('posting_date', '>=', lower)
    .where('posting_date', '<=', periods[periods.length - 1].to);
  if (!settings.ignoreIsOpening) query.where('is_opening', false);
  if (scope.costCenters?.length)
    query.whereIn('cost_center', [...scope.costCenters]);
  applyDimensionFilters(query, scope.dimensions);
  applyFinanceBook(query, scope.book);
  const byAccount = new Map<string, Record<string, number>>();
  for (const row of await rowsOf(query))
    if (ids.has(str(row.account)))
      byAccount.set(
        str(row.account),
        Object.fromEntries(
          periods.map((period) => [period.key, sumOf(row[period.key])]),
        ),
      );
  const cashKeys = cashTotalKeys(periods, accumulated, scope.years);
  const rows: StatementRow[] = [];
  const sectionTotals: Record<string, number>[] = [];
  const netProfit = profit.net;
  for (const [sectionIndex, section] of CASH_SECTIONS.entries()) {
    rows.push(
      blankRow('section', section.header, {}, null, { name: section.header }),
    );
    const own: StatementRow[] = [];
    if (sectionIndex === 0 && netProfit) {
      const line = {
        ...netProfit,
        indent: 1,
        parent: section.header,
        drill: { screen: 'profitAndLoss' } as Drill,
      };
      rows.push(line);
      own.push(line);
    }
    for (const line of section.lines) {
      const members = accounts.filter((node) => belongsToLine(node, line.type));
      const values: Record<string, number | null> = {};
      for (const period of periods) {
        let amount = 0;
        for (const node of members)
          amount += byAccount.get(node.id)?.[period.key] ?? 0;
        if (amount && line.type === 'depreciation') amount *= -1;
        values[period.key] = roundTo(amount, scope.precision);
      }
      const row = blankRow(
        'line',
        line.label,
        values,
        roundTo(
          cashKeys.reduce((sum, key) => sum + (values[key] ?? 0), 0),
          scope.precision,
        ),
        {
          indent: 1,
          parent: section.header,
          drill: {
            screen: members.length === 1 ? 'generalLedger' : 'balanceSheet',
            accounts: members.map((node) => node.id),
          } as Drill,
        },
      );
      rows.push(row);
      own.push(row);
    }
    const totals: Record<string, number> = {};
    for (const period of periods)
      totals[period.key] = own.reduce(
        (sum, row) => sum + (row.values[period.key] ?? 0),
        0,
      );
    rows.push(
      blankRow(
        'sectionTotal',
        section.footer,
        Object.fromEntries(
          Object.entries(totals).map(([key, value]) => [
            key,
            roundTo(value, scope.precision),
          ]),
        ),
        roundTo(
          own.reduce((sum, row) => sum + (row.total ?? 0), 0),
          scope.precision,
        ),
      ),
    );
    sectionTotals.push(totals);
  }
  const change: Record<string, number | null> = {};
  for (const period of periods)
    change[period.key] = roundTo(
      sectionTotals.reduce((sum, totals) => sum + totals[period.key], 0),
      scope.precision,
    );
  const changeRow = blankRow(
    'netChange',
    'Net Change in Cash',
    change,
    roundTo(
      rows
        .filter((row) => row.kind === 'sectionTotal')
        .reduce((sum, row) => sum + (row.total ?? 0), 0),
      scope.precision,
    ),
  );
  let openingRow: StatementRow | null = null;
  let closingRow: StatementRow | null = null;
  if (filters.showOpeningAndClosingBalance) {
    // `get_opening_balance`: cash and bank before the first period, plus their opening-flag lines.
    const cash = scope.accounts
      .filter(
        (node) =>
          !node.isGroup &&
          (node.accountType === 'cash' || node.accountType === 'bank'),
      )
      .map((node) => node.id);
    const open = ctx
      .knex(GL)
      .sum({ d: 'debit', c: 'credit' })
      .where('is_cancelled', false)
      .whereIn('account', cash);
    if (settings.ignoreIsOpening)
      open.where('posting_date', '<', periods[0].from);
    else
      open.where(function () {
        this.where('posting_date', '<', periods[0].from).orWhere(
          'is_opening',
          true,
        );
      });
    if (scope.costCenters?.length)
      open.whereIn('cost_center', [...scope.costCenters]);
    applyDimensionFilters(open, scope.dimensions);
    applyFinanceBook(open, scope.book);
    const row = (await rowsOf(open))[0];
    const openingAmount = cash.length
      ? (sumOf(row?.d) - sumOf(row?.c)) * scope.rate
      : 0;
    const opening: Record<string, number | null> = {};
    const closing: Record<string, number | null> = {};
    let running = openingAmount;
    for (const [at, period] of periods.entries()) {
      opening[period.key] = roundTo(
        at === 0 ? openingAmount : running,
        scope.precision,
      );
      running += change[period.key] ?? 0;
      closing[period.key] = roundTo(running, scope.precision);
    }
    openingRow = blankRow(
      'opening',
      'Opening',
      opening,
      opening[periods[0].key] ?? 0,
    );
    closingRow = blankRow(
      'closing',
      'Closing (Opening + Total)',
      closing,
      closing[periods[periods.length - 1].key] ?? 0,
    );
    rows.push(openingRow, changeRow, closingRow);
  } else rows.push(changeRow);
  return {
    report: 'cashFlow',
    currency: scope.currency,
    columns,
    accumulated,
    rows,
    message: null,
    summary: [
      ...rows
        .filter((row) => row.kind === 'sectionTotal')
        .map((row) => ({
          label: row.label,
          value: roundTo(
            cashKeys.reduce((sum, key) => sum + (row.values[key] ?? 0), 0),
            scope.precision,
          ),
        })),
      {
        label: 'Net Change in Cash',
        value: roundTo(
          cashKeys.reduce((sum, key) => sum + (change[key] ?? 0), 0),
          scope.precision,
        ),
      },
    ],
    chart: chartOf(
      columns,
      cashChartRows(rows, changeRow, openingRow, closingRow).map((row) => ({
        name: row.label,
        row,
      })),
    ),
    drillFilters: drillOf(scope, true),
    unsupported: unsupportedOf(filters),
  };
}

/**
 * The series of the cash flow chart as `cash_flow.py:get_chart_data` makes them (:494-510), quirks and all: every row of `data` with no
 * parent section and a currency, which is the three section headers (no figures: their series are all null), the three section
 * totals and the net change (and, with the opening and closing balance, the opening, the net change a second time and the closing,
 * as `show_opening_and_closing_balance` appends them), and then `datasets[:-2]` drops the last two. So without the opening and
 * closing the chart ends at the header of the financing section and has neither the financing total nor the net change.
 */
function cashChartRows(
  rows: readonly StatementRow[],
  change: StatementRow,
  opening: StatementRow | null,
  closing: StatementRow | null,
): StatementRow[] {
  const data = [
    ...rows.filter(
      (row) => row.kind === 'section' || row.kind === 'sectionTotal',
    ),
    change,
    ...(opening && closing ? [opening, change, closing] : []),
  ];
  return data.slice(0, -2);
}

/**
 * `get_total_keys` of the cash flow: accumulated values restart each fiscal year, so the last period of every fiscal year; otherwise
 * every period.
 */
function cashTotalKeys(
  periods: readonly Period[],
  accumulated: boolean,
  years: readonly FiscalYearSpan[],
): string[] {
  if (!accumulated) return periods.map((period) => period.key);
  const last = new Map<string, string>();
  for (const period of periods)
    last.set(yearAt(years, period.to)?.id ?? period.toYearStart, period.key);
  return [...last.values()];
}
