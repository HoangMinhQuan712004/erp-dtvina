import { isDimensionFieldname } from '../dimension-schema.js';
import type { Knex } from 'knex';
import {
  GL,
  PLE,
  ReportError,
  addDays,
  dateOf,
  costCentersWithChildren,
  fiscalYearAt,
  fiscalYearById,
  loadAccounts,
  money,
  namesOf,
  partyNames,
  rowsOf,
  str,
  sumOf,
  type AccountNode,
  type FiscalYear,
  type ReportContext,
} from './shared.js';
import { fxBookContext } from './fx-books.js';
import {
  applyFinanceBook,
  financeBookCondition,
  type FinanceBookFilters,
} from './finance-book.js';
import { companyToday } from '../company-today.js';

/**
 * R13 balances by dimension, R14 profitability, R15 financial ratios and R20 the summary of the parties (B16 part 2,
 * docs/design/accounting-fields/gd2-bao-cao.md 9.2, 9.3, 9.4 and 9.6). R16 is a seeded template of the report engine
 * (`gross-net-template.ts`), not code here.
 */
/** `costCenter`, `project`, or the `fieldname` of an accounting dimension. */
export type DimensionKey = string;
export const isDimensionKey = (name: string): boolean =>
  name === 'costCenter' || name === 'project' || isDimensionFieldname(name);

/** The ledger column of a dimension. */
const columnOf = (dimension: DimensionKey): string =>
  dimension === 'costCenter' ? 'cost_center' : dimension;

async function yearOf(
  ctx: ReportContext,
  id: string | undefined,
  from: string | undefined,
  to: string | undefined,
): Promise<{ from: string; to: string; year: FiscalYear | null }> {
  const year = id
    ? await fiscalYearById(ctx, id)
    : await fiscalYearAt(ctx, companyToday());
  if (id && !year)
    throw new ReportError(
      'ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND',
      'The fiscal year was not found.',
      404,
      'fiscalYear',
    );
  const start = from ?? year?.start;
  const end = to ?? year?.end;
  if (!start || !end)
    throw new ReportError(
      'ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND',
      'No fiscal year for the period.',
      400,
      'fiscalYear',
    );
  if (start > end)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  // ERPNext lets the dates leave the fiscal year (the year only fills them in); so does this.
  return { from: start, to: end, year };
}

/** The label of a value of a dimension: cost centres and projects have names; the other dimensions show the value. */
export async function labelsOf(
  ctx: ReportContext,
  dimension: DimensionKey,
  values: readonly string[],
): Promise<Map<string, string>> {
  const table =
    dimension === 'costCenter'
      ? 'cost_centers'
      : dimension === 'project'
        ? 'projects'
        : null;
  const names: Map<string, Record<string, unknown>> = table
    ? await namesOf(ctx, table, values)
    : new Map<string, Record<string, unknown>>();
  return new Map(
    values.map((value) => [value, str(names.get(value)?.name ?? value)]),
  );
}

export interface DimensionBalanceFilters {
  /** The book picked: the lines of that book and of no book are read (`dimension_wise_accounts_balance_report.py:115`). */
  readonly financeBook?: string | undefined;
  readonly fiscalYear?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly dimension: DimensionKey;
}

export interface DimensionBalanceRow {
  readonly account: string;
  readonly accountNumber: string | null;
  readonly name: string;
  readonly indent: number;
  readonly isGroup: boolean;
  /** Debit minus credit for each dimension value. */
  readonly values: Readonly<Record<string, number>>;
  readonly total: number;
}

export interface DimensionBalance {
  readonly from: string;
  readonly to: string;
  readonly dimension: DimensionKey;
  readonly columns: readonly { key: string; label: string }[];
  readonly rows: readonly DimensionBalanceRow[];
  readonly total: Readonly<Record<string, number>>;
}

/**
 * `dimension_wise_accounts_balance_report`: the account tree with a column for each value of the dimension and one for the sum, the
 * debit minus the credit of the lines with that value in the period. ONE statement on the ledger grouped by account and value.
 */
export async function dimensionBalance(
  ctx: ReportContext,
  filters: DimensionBalanceFilters,
  /**
   * The records of the dimension's catalog, one column each (`get_dimensions`), read by the caller that knows the document types;
   * without them the columns are the values the ledger holds.
   */
  records?: readonly { id: string; name: string }[],
): Promise<DimensionBalance> {
  const range = await yearOf(ctx, filters.fiscalYear, filters.from, filters.to);
  const column = columnOf(filters.dimension);
  const query = ctx
    .knex(GL)
    .select('account', `${column} as dim`)
    .sum({ debit: 'debit', credit: 'credit' })
    .where('is_cancelled', false)
    .where('posting_date', '>=', range.from)
    .where('posting_date', '<=', range.to)
    .whereNotNull(column)
    .groupBy('account', column);
  // ERPNext reads the book picked and the lines of no book, with no default-book switch and no refusal.
  applyFinanceBook(
    query,
    await financeBookCondition(
      ctx,
      { financeBook: filters.financeBook, includeDefaultBookEntries: false },
      'statement',
    ),
  );
  const lines = await rowsOf(query);
  const valueKeys = records
    ? records.map((record) => record.id)
    : [...new Set(lines.map((line) => str(line.dim)))].sort();
  const labels = records
    ? new Map(records.map((record) => [record.id, record.name]))
    : await labelsOf(ctx, filters.dimension, valueKeys);
  const chart = await loadAccounts(ctx);
  const byId = new Map(chart.map((node) => [node.id, node]));
  const own = new Map<string, Map<string, number>>();
  for (const line of lines) {
    const account = str(line.account);
    const values = own.get(account) ?? new Map<string, number>();
    values.set(
      str(line.dim),
      money(
        (values.get(str(line.dim)) ?? 0) +
          sumOf(line.debit) -
          sumOf(line.credit),
      ),
    );
    own.set(account, values);
  }
  // Each account takes the lines of itself and of everything below it (`lft` and `rgt`), so no walk up the tree is needed.
  const depth = new Map<string, number>();
  const depthOf = (node: AccountNode): number => {
    const known = depth.get(node.id);
    if (known !== undefined) return known;
    const parent = node.parent ? byId.get(node.parent) : undefined;
    const value = parent ? depthOf(parent) + 1 : 0;
    depth.set(node.id, value);
    return value;
  };
  const rows: DimensionBalanceRow[] = [];
  const totals: Record<string, number> = Object.fromEntries(
    valueKeys.map((key) => [key, 0]),
  );
  for (const node of chart) {
    const values: Record<string, number> = Object.fromEntries(
      valueKeys.map((key) => [key, 0]),
    );
    for (const other of chart) {
      if (other.lft < node.lft || other.rgt > node.rgt) continue;
      const mine = own.get(other.id);
      if (!mine) continue;
      for (const key of valueKeys)
        values[key] = money((values[key] ?? 0) + (mine.get(key) ?? 0));
    }
    const total = money(valueKeys.reduce((sum, key) => sum + values[key], 0));
    // ERPNext `filter_out_zero_value_rows`: a row with nothing in any column is always left out.
    if (total === 0 && valueKeys.every((key) => values[key] === 0)) continue;
    const level = depthOf(node);
    if (!node.parent || !byId.get(node.parent))
      for (const key of valueKeys)
        totals[key] = money(totals[key] + values[key]);
    rows.push({
      account: node.id,
      accountNumber: node.number,
      name: node.name,
      indent: level,
      isGroup: node.isGroup,
      values,
      total,
    });
  }
  return {
    from: range.from,
    to: range.to,
    dimension: filters.dimension,
    columns: valueKeys.map((key) => ({ key, label: labels.get(key) ?? key })),
    rows,
    total: totals,
  };
}

export interface ProfitabilityFilters extends FinanceBookFilters {
  readonly fiscalYear?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly basedOn: DimensionKey;
  readonly showZeroValues?: boolean | undefined;
}

export interface ProfitabilityRow {
  readonly key: string | null;
  readonly label: string;
  readonly parent: string | null;
  readonly indent: number;
  readonly income: number;
  readonly expense: number;
  readonly profit: number;
  /** Profit divided by income, as a percentage (null without income). */
}

export interface Profitability {
  readonly from: string;
  readonly to: string;
  readonly basedOn: DimensionKey;
  readonly rows: readonly ProfitabilityRow[];
  readonly total: { income: number; expense: number; profit: number };
}

/**
 * `profitability_analysis`: income, expense and profit for each value of the dimension, the cost centre tree rolled up to the parent.
 * The period closing vouchers and the vouchers that close to 911 by hand are left out, so the total is the profit of the statement
 * of results; lines with no value are the row "no dimension" (ERPNext hides them), so the total agrees with B02.
 */
export async function profitability(
  ctx: ReportContext,
  filters: ProfitabilityFilters,
): Promise<Profitability> {
  const range = await yearOf(ctx, filters.fiscalYear, filters.from, filters.to);
  const column = columnOf(filters.basedOn);
  const chart = await loadAccounts(ctx);
  const closing = chart
    .filter((node) => !node.isGroup && node.number === '911')
    .map((node) => node.id);
  const query = ctx
    .knex(`${GL} as g`)
    .join('accounts as a', 'a.id', 'g.account')
    .select(`g.${column} as dim`, 'a.root_type')
    .sum({ debit: 'g.debit', credit: 'g.credit' })
    .where('g.is_cancelled', false)
    .whereIn('a.root_type', ['income', 'expense'])
    .whereNot('g.voucher_type', 'periodClosingVoucher')
    .where('g.posting_date', '>=', range.from)
    .where('g.posting_date', '<=', range.to)
    .groupBy(`g.${column}`, 'a.root_type');
  applyFinanceBook(
    query,
    await financeBookCondition(ctx, filters, 'statement'),
    'g',
  );
  if (closing.length)
    query.whereNotExists(function () {
      this.select(ctx.knex.raw('1'))
        .from(`${GL} as k`)
        .whereRaw('k.voucher_type = g.voucher_type')
        .whereRaw('k.voucher_no = g.voucher_no')
        .where('k.is_cancelled', false)
        .whereIn('k.account', closing);
    });
  const lines = await rowsOf(query);
  const figures = new Map<string | null, { income: number; expense: number }>();
  for (const line of lines) {
    const key =
      line.dim === null || line.dim === undefined ? null : str(line.dim);
    const figure = figures.get(key) ?? { income: 0, expense: 0 };
    const debit = sumOf(line.debit);
    const credit = sumOf(line.credit);
    if (line.root_type === 'income')
      figure.income = money(figure.income + credit - debit);
    else figure.expense = money(figure.expense + debit - credit);
    figures.set(key, figure);
  }
  const rows: ProfitabilityRow[] = [];
  const keys = [...figures.keys()].filter((key): key is string => key !== null);
  const labels = await labelsOf(ctx, filters.basedOn, keys);
  if (filters.basedOn === 'costCenter') {
    const centres = (
      await rowsOf(
        ctx
          .knex('cost_centers')
          .select('id', 'name', 'lft', 'rgt', 'parent_cost_center')
          .orderBy('lft'),
      )
    ).map((row) => ({
      id: str(row.id),
      name: str(row.name),
      lft: Number(row.lft),
      rgt: Number(row.rgt),
      parent: row.parent_cost_center ? str(row.parent_cost_center) : null,
    }));
    const byId = new Map(centres.map((c) => [c.id, c]));
    const depthOf = (id: string): number => {
      const parent = byId.get(id)?.parent;
      return parent && byId.has(parent) ? depthOf(parent) + 1 : 0;
    };
    for (const centre of centres) {
      let income = 0;
      let expense = 0;
      for (const other of centres) {
        if (other.lft < centre.lft || other.rgt > centre.rgt) continue;
        const figure = figures.get(other.id);
        if (!figure) continue;
        income = money(income + figure.income);
        expense = money(expense + figure.expense);
      }
      if (!filters.showZeroValues && income === 0 && expense === 0) continue;
      const profit = money(income - expense);
      rows.push({
        key: centre.id,
        label: centre.name,
        parent: centre.parent,
        indent: depthOf(centre.id),
        income,
        expense,
        profit,
      });
    }
  } else {
    for (const key of keys.sort()) {
      const figure = figures.get(key)!;
      if (
        !filters.showZeroValues &&
        figure.income === 0 &&
        figure.expense === 0
      )
        continue;
      const profit = money(figure.income - figure.expense);
      rows.push({
        key,
        label: labels.get(key) ?? key,
        parent: null,
        indent: 0,
        income: figure.income,
        expense: figure.expense,
        profit,
      });
    }
  }
  const none = figures.get(null);
  if (
    none &&
    (none.income !== 0 || none.expense !== 0 || filters.showZeroValues)
  ) {
    const profit = money(none.income - none.expense);
    rows.push({
      key: null,
      label: 'none',
      parent: null,
      indent: 0,
      income: none.income,
      expense: none.expense,
      profit,
    });
  }
  let income = 0;
  let expense = 0;
  for (const figure of figures.values()) {
    income = money(income + figure.income);
    expense = money(expense + figure.expense);
  }
  return {
    from: range.from,
    to: range.to,
    basedOn: filters.basedOn,
    rows,
    total: { income, expense, profit: money(income - expense) },
  };
}

export interface PartySummaryFilters {
  readonly partyType: 'customer' | 'supplier' | 'employee';
  readonly parties?: readonly string[] | undefined;
  readonly from: string;
  readonly to: string;
  readonly accounts?: readonly string[] | undefined;
  readonly costCenters?: readonly string[] | undefined;
  readonly financeBook?: string | undefined;
  readonly hideZero?: boolean | undefined;
  readonly page?: number | undefined;
  readonly limit?: number | undefined;
}

export interface PartySummaryRow {
  readonly party: string;
  readonly name: string | null;
  readonly opening: number;
  readonly debit: number;
  readonly credit: number;
  readonly closing: number;
  readonly invoiced: number;
  readonly paid: number;
  readonly returned: number;
  /** The closing balance in the currencies of the debts that are not the company's ("Nguyên tệ"); left out with none. */
  readonly originals?: readonly { currency: string; amount: number }[];
}

export interface PartySummary {
  readonly partyType: string;
  readonly from: string;
  readonly to: string;
  readonly rows: readonly PartySummaryRow[];
  readonly total: Omit<PartySummaryRow, 'party' | 'name' | 'originals'>;
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
}

const INVOICE_TYPES = ['salesInvoice', 'purchaseInvoice'];
export const PARTY_PAGE = 500;

/**
 * "Tổng hợp công nợ theo đối tượng": `customer_ledger_summary`, `supplier_ledger_summary` and `trial_balance_for_party` in one. A
 * line of the payment ledger is a debit when its amount is positive (receivable) and a credit when it is negative; the opening is
 * what stands before `from`. Two statements: the parties of the page and one `SUM` for the footer. The invoiced, paid and returned
 * columns of the summaries are in the natural direction of the party (a customer's sale, a supplier's purchase).
 */
export async function partySummary(
  ctx: ReportContext,
  filters: PartySummaryFilters,
): Promise<PartySummary> {
  if (filters.from > filters.to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const { knex } = ctx;
  const sign = filters.partyType === 'supplier' ? -1 : 1;
  const type = filters.partyType === 'supplier' ? 'payable' : 'receivable';
  let accounts = filters.accounts;
  if (!accounts?.length && filters.partyType !== 'employee')
    accounts = (await loadAccounts(ctx))
      .filter((node) => node.accountType === type && !node.isGroup)
      .map((node) => node.id);
  const costIds = filters.costCenters?.length
    ? await costCentersWithChildren(ctx, filters.costCenters)
    : null;
  const inRange = `posting_date >= ? AND posting_date <= ?`;
  const natural = `(${sign} * amount)`;
  const invoice = `voucher_type IN (${INVOICE_TYPES.map(() => '?').join(', ')})`;
  const sums = (): Record<string, [string, unknown[]]> => ({
    opening: [
      'COALESCE(SUM(CASE WHEN posting_date < ? THEN amount ELSE 0 END), 0)',
      [filters.from],
    ],
    debit: [
      `COALESCE(SUM(CASE WHEN ${inRange} AND amount > 0 THEN amount ELSE 0 END), 0)`,
      [filters.from, filters.to],
    ],
    credit: [
      `COALESCE(SUM(CASE WHEN ${inRange} AND amount < 0 THEN -amount ELSE 0 END), 0)`,
      [filters.from, filters.to],
    ],
    invoiced: [
      `COALESCE(SUM(CASE WHEN ${inRange} AND ${invoice} AND ${natural} > 0 THEN ${natural} ELSE 0 END), 0)`,
      [filters.from, filters.to, ...INVOICE_TYPES],
    ],
    returned: [
      `COALESCE(SUM(CASE WHEN ${inRange} AND ${invoice} AND ${natural} < 0 THEN -${natural} ELSE 0 END), 0)`,
      [filters.from, filters.to, ...INVOICE_TYPES],
    ],
    paid: [
      `COALESCE(SUM(CASE WHEN ${inRange} AND NOT (${invoice}) AND ${natural} < 0 THEN -${natural} ELSE 0 END), 0)`,
      [filters.from, filters.to, ...INVOICE_TYPES],
    ],
  });
  // B17, customer_ledger_summary.py:387: a book picked reads that book only; none picked reads every line.
  const book = await financeBookCondition(
    ctx,
    { financeBook: filters.financeBook },
    'partyLedger',
  );
  const base = (query: Knex.QueryBuilder): void => {
    applyFinanceBook(query, book);
    query
      .where('delinked', false)
      .where('party_type', filters.partyType)
      .where('posting_date', '<=', filters.to);
    if (filters.parties?.length) query.whereIn('party', [...filters.parties]);
    if (accounts?.length) query.whereIn('account', [...accounts]);
    if (costIds) query.whereIn('cost_center', costIds);
  };
  const selects = (query: Knex.QueryBuilder): void => {
    for (const [name, [sql, bindings]] of Object.entries(sums()))
      query.select(knex.raw(`${sql} AS ${name}`, bindings as never[]));
  };
  const hide = filters.hideZero !== false;

  const grouped = knex(PLE).select('party').groupBy('party').orderBy('party');
  selects(grouped);
  base(grouped);
  if (hide)
    grouped.havingRaw(
      'COALESCE(SUM(amount), 0) <> 0 OR COALESCE(SUM(CASE WHEN posting_date >= ? THEN ABS(amount) ELSE 0 END), 0) <> 0',
      [filters.from],
    );
  const all = await rowsOf(grouped);
  const limit = Math.min(
    Math.max(Math.trunc(filters.limit ?? PARTY_PAGE), 1),
    PARTY_PAGE,
  );
  const pageCount = Math.max(1, Math.ceil(all.length / limit));
  const page = Math.min(Math.max(Math.trunc(filters.page ?? 1), 1), pageCount);
  const slice = all.slice((page - 1) * limit, page * limit);
  const names = await partyNames(
    ctx,
    slice.map((row) => ({
      partyType: filters.partyType,
      party: str(row.party),
    })),
  );
  const figure = (row: Record<string, unknown>) => {
    const opening = sumOf(row.opening);
    const debit = sumOf(row.debit);
    const credit = sumOf(row.credit);
    return {
      opening,
      debit,
      credit,
      closing: money(opening + debit - credit),
      invoiced: sumOf(row.invoiced),
      paid: sumOf(row.paid),
      returned: sumOf(row.returned),
    };
  };
  const company = (await fxBookContext(ctx)).companyCurrency;
  const foreign = knex(PLE)
    .select('party', 'account_currency')
    .sum({ amount: 'amount_in_account_currency' })
    .whereNot('account_currency', company)
    .groupBy('party', 'account_currency')
    .orderBy('account_currency');
  base(foreign);
  const originals = new Map<string, { currency: string; amount: number }[]>();
  for (const row of await rowsOf(foreign)) {
    const amount = money(sumOf(row.amount));
    if (!amount) continue;
    const own = originals.get(str(row.party)) ?? [];
    own.push({ currency: str(row.account_currency), amount });
    originals.set(str(row.party), own);
  }
  // The footer adds up every party, not only the ones of the page: computed from all, no second pass over the ledger.
  const total = all.reduce<PartySummary['total']>(
    (sum, row) => {
      const f = figure(row);
      return {
        opening: money(sum.opening + f.opening),
        debit: money(sum.debit + f.debit),
        credit: money(sum.credit + f.credit),
        closing: money(sum.closing + f.closing),
        invoiced: money(sum.invoiced + f.invoiced),
        paid: money(sum.paid + f.paid),
        returned: money(sum.returned + f.returned),
      };
    },
    {
      opening: 0,
      debit: 0,
      credit: 0,
      closing: 0,
      invoiced: 0,
      paid: 0,
      returned: 0,
    },
  );
  return {
    partyType: filters.partyType,
    from: filters.from,
    to: filters.to,
    rows: slice.map((row) => ({
      party: str(row.party),
      name: names.get(`${filters.partyType}:${str(row.party)}`) ?? null,
      ...figure(row),
      ...(originals.has(str(row.party))
        ? { originals: originals.get(str(row.party))! }
        : {}),
    })),
    total,
    count: all.length,
    page,
    pageCount,
  };
}

export interface RatioYear {
  readonly id: string;
  readonly name: string;
  readonly start: string;
  readonly end: string;
}

export interface RatioRow {
  readonly key: string;
  readonly group: 'liquidity' | 'solvency' | 'turnover';
  /** `percent` is already multiplied by 100; `times` is a ratio or a number of turns. */
  readonly unit: 'percent' | 'times';
  readonly values: Readonly<Record<string, number | null>>;
}

export interface FinancialRatios {
  readonly years: readonly RatioYear[];
  readonly ratios: readonly RatioRow[];
  /** The B01 and B02 figures each ratio is made of, for the year, so a number can be checked. */
  readonly inputs: Readonly<
    Record<string, Readonly<Record<string, number | null>>>
  >;
}

export type StatementRunner = (
  report: 'b01' | 'b02',
  filters: Record<string, unknown>,
) => Promise<{
  columns: readonly { key: string }[];
  rows: readonly {
    referenceCode: string;
    values: Readonly<Record<string, number | null>>;
  }[];
}>;

/**
 * `financial_ratios` on B01 and B02: each year of the range runs the statements (a fixed number of statements each) and the ratios
 * come from their lines, so they always agree with the reported statements. The averages (receivables, payables, inventory) use the
 * closing of the year before; with none, the closing of the year alone.
 */
/** The codes of the indicators the ratios read: B01-DN of Circular 99 and B01b-DNN of Circular 133 number them differently. */
const RATIO_CODES = {
  tt99: {
    current: 'ms_100',
    stock: 'ms_141',
    shortDebt: 'ms_310',
    fixed: 'ms_220',
    assets: 'ms_280',
    debt: 'ms_300',
    equity: 'ms_400',
    receivable: 'ms_131',
    payable: 'ms_311',
  },
  tt133: {
    current: 'ms_100',
    stock: 'ms_141',
    shortDebt: 'ms_410',
    fixed: 'ms_220',
    assets: 'ms_300',
    debt: 'ms_400',
    equity: 'ms_500',
    receivable: 'ms_131',
    payable: 'ms_411',
  },
} as const;

export async function financialRatios(
  ctx: ReportContext,
  run: StatementRunner,
  filters: { fromFiscalYear: string; toFiscalYear: string },
  framework: 'tt99' | 'tt133' = 'tt99',
): Promise<FinancialRatios> {
  const codes = RATIO_CODES[framework];
  const first = await fiscalYearById(ctx, filters.fromFiscalYear);
  const last = await fiscalYearById(ctx, filters.toFiscalYear);
  if (!first || !last)
    throw new ReportError(
      'ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND',
      'The fiscal year was not found.',
      404,
      'fromFiscalYear',
    );
  if (first.start > last.start)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The first year is after the last year.',
      400,
      'fromFiscalYear',
    );
  const years = (
    await rowsOf(
      ctx
        .knex('fiscal_years')
        .select(
          'id',
          'name',
          ctx.knex.raw(`${dateOf(ctx, 'year_start_date')} as start`),
          ctx.knex.raw(`${dateOf(ctx, 'year_end_date')} as "end"`),
        )
        .where('year_start_date', '>=', first.start)
        .where('year_start_date', '<=', last.start)
        .orderBy('year_start_date'),
    )
  ).map((row) => ({
    id: str(row.id),
    name: str(row.name),
    start: str(row.start),
    end: str(row.end),
  }));
  const valueOf = (
    result: Awaited<ReturnType<StatementRunner>>,
    code: string,
  ): number | null => {
    const row = result.rows.find((item) => item.referenceCode === code);
    const key = result.columns[0]?.key;
    return row && key !== undefined ? (row.values[key] ?? null) : null;
  };
  const balance = async (year: RatioYear | FiscalYear) =>
    run('b01', {
      fromFiscalYear: year.id,
      toFiscalYear: year.id,
      asAt: year.end,
      compareWith: 'none',
    });
  const closing = new Map<string, Awaited<ReturnType<StatementRunner>>>();
  const inputs: Record<string, Record<string, number | null>> = {};
  const ratios = new Map<string, RatioRow>();
  const put = (
    key: string,
    group: RatioRow['group'],
    unit: RatioRow['unit'],
    year: string,
    value: number | null,
  ): void => {
    const row = ratios.get(key) ?? { key, group, unit, values: {} };
    ratios.set(key, { ...row, values: { ...row.values, [year]: value } });
  };
  const div = (a: number | null, b: number | null, scale = 1): number | null =>
    a === null || b === null || b === 0
      ? null
      : Math.round((a / b) * scale * 100) / 100;
  const before = await fiscalYearAt(ctx, addDays(years[0].start, -1));
  if (before) closing.set(before.id, await balance(before));
  for (const year of years) closing.set(year.id, await balance(year));
  for (const [at, year] of years.entries()) {
    const b01 = closing.get(year.id)!;
    const previous =
      at === 0
        ? before
          ? closing.get(before.id)!
          : null
        : closing.get(years[at - 1].id)!;
    const b02 = await run('b02', {
      fromFiscalYear: year.id,
      toFiscalYear: year.id,
    });
    const current = valueOf(b01, codes.current);
    const stock = valueOf(b01, codes.stock);
    const shortDebt = valueOf(b01, codes.shortDebt);
    const fixed = valueOf(b01, codes.fixed);
    const assets = valueOf(b01, codes.assets);
    const debt = valueOf(b01, codes.debt);
    const equity = valueOf(b01, codes.equity);
    const receivable = valueOf(b01, codes.receivable);
    const payable = valueOf(b01, codes.payable);
    const revenue = valueOf(b02, 'ms_10');
    const cost = valueOf(b02, 'ms_11');
    const profit = valueOf(b02, 'ms_60');
    const average = (code: string, now: number | null): number | null => {
      const old = previous ? valueOf(previous, code) : null;
      return now === null ? null : old === null ? now : (now + old) / 2;
    };
    inputs[year.id] = {
      currentAssets: current,
      inventory: stock,
      shortTermLiabilities: shortDebt,
      fixedAssets: fixed,
      totalAssets: assets,
      liabilities: debt,
      equity,
      receivables: receivable,
      payables: payable,
      netRevenue: revenue,
      costOfGoodsSold: cost,
      profitAfterTax: profit,
    };
    const grossProfit =
      revenue === null || cost === null ? null : revenue - cost;
    put('currentRatio', 'liquidity', 'times', year.id, div(current, shortDebt));
    put(
      'quickRatio',
      'liquidity',
      'times',
      year.id,
      current === null ? null : div(current - (stock ?? 0), shortDebt),
    );
    put('debtEquity', 'solvency', 'times', year.id, div(debt, equity));
    put(
      'grossProfit',
      'solvency',
      'percent',
      year.id,
      div(grossProfit, revenue, 100),
    );
    put('netProfit', 'solvency', 'percent', year.id, div(profit, revenue, 100));
    put(
      'returnOnAssets',
      'solvency',
      'percent',
      year.id,
      div(profit, assets, 100),
    );
    put(
      'returnOnEquity',
      'solvency',
      'percent',
      year.id,
      div(profit, equity, 100),
    );
    put(
      'fixedAssetTurnover',
      'turnover',
      'times',
      year.id,
      div(revenue, fixed),
    );
    put(
      'debtorTurnover',
      'turnover',
      'times',
      year.id,
      div(revenue, average(codes.receivable, receivable)),
    );
    put(
      'creditorTurnover',
      'turnover',
      'times',
      year.id,
      div(cost, average(codes.payable, payable)),
    );
    put(
      'inventoryTurnover',
      'turnover',
      'times',
      year.id,
      div(cost, average(codes.stock, stock)),
    );
  }
  return {
    years,
    ratios: [...ratios.values()],
    inputs,
  };
}
