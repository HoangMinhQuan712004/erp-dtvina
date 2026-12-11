import {
  dimensionBody,
  readDimensionFilters,
  type DimensionFilters,
} from '../reports/dimension-filters.js';
import {
  readFinanceBook,
  type FinanceBookFilters,
} from '../reports/finance-book-filters.js';
import { knownDimensionFieldnames } from '../dimensions/use-dimensions.js';
import { dayText } from '#lib/day-text';

/**
 * What the financial statement screens read and send (docs/design/accounting-fields/gd2-bao-cao.md, sections 1 to 6; the
 * server is `server/routes/accounting-financial.ts`). The filters live on the URL under the server's own names, so a link, a
 * saved filter and a request all say the same thing; a name absent from the URL means the report's first value.
 */

export type StatementKind =
  'balanceSheet' | 'profitAndLoss' | 'cashFlow' | 'grossNet';
export type Periodicity = 'yearly' | 'halfYearly' | 'quarterly' | 'monthly';
export type SelectedView = 'report' | 'growth' | 'margin';
export type CompareWith =
  'none' | 'openingOfYear' | 'priorYear' | 'previousPeriod';

export interface StatementColumn {
  readonly key: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
  /** Grouped by a dimension: the name of the value this column is for (ERPNext `dimension_value`). */
  readonly dimension?: string;
}

export type StatementRowKind =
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

export type StatementDrill =
  | { readonly screen: 'generalLedger'; readonly accounts: readonly string[] }
  | { readonly screen: 'balanceSheet'; readonly accounts: readonly string[] }
  | { readonly screen: 'profitAndLoss' };

export interface StatementRow {
  readonly kind: StatementRowKind;
  readonly label: string;
  readonly account: string | null;
  readonly number: string | null;
  readonly name: string;
  readonly parent: string | null;
  readonly indent: number;
  readonly isGroup: boolean;
  readonly rootType: string | null;
  readonly accountType: string | null;
  readonly values: Readonly<Record<string, number | null>>;
  readonly total: number | null;
  readonly warnIfNegative: boolean;
  readonly drill: StatementDrill | null;
}

/** The series of the chart over a statement (`get_chart_data` of ERPNext): a total for each period column. */
export interface StatementChart {
  readonly labels: readonly string[];
  readonly datasets: readonly {
    readonly name: string;
    readonly values: readonly (number | null)[];
  }[];
}

export interface StatementResult {
  readonly report: StatementKind;
  readonly currency: string;
  readonly columns: readonly StatementColumn[];
  readonly accumulated: boolean;
  readonly rows: readonly StatementRow[];
  readonly message: string | null;
  readonly summary: readonly { label: string; value: number }[];
  readonly chart?: StatementChart;
  readonly drillFilters: {
    readonly costCenters?: readonly string[];
    readonly excludeClosing: boolean;
  };
  readonly unsupported: readonly string[];
}

export interface EngineColumn {
  readonly key: string;
  readonly label: string;
  readonly role: 'main' | 'compare' | 'period';
  readonly from: string;
  readonly to: string;
}

export interface TemplateRow {
  readonly referenceCode: string;
  readonly indicator: string | null;
  readonly kind: 'line' | 'account' | 'blank' | 'columnBreak' | 'sectionBreak';
  readonly label: string;
  readonly indent: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly valueType: 'currency' | 'float' | 'int' | 'percent';
  readonly dataSource: string;
  readonly values: Readonly<Record<string, number | null>>;
  readonly warning: boolean;
  readonly drill: Record<string, unknown> | null;
  readonly details?: Readonly<
    Record<
      string,
      readonly {
        readonly kind: string;
        readonly id?: string;
        readonly label: string;
        readonly amount: number;
      }[]
    >
  >;
  readonly formula?: string;
}

export interface TemplateWarning {
  readonly code:
    | 'ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS'
    | 'ACCOUNTING_REPORT_MISSING_TERM_DATA'
    | 'ACCOUNTING_REPORT_MISSING_CLASSIFICATION';
  readonly accounts: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly name: string;
    readonly amount: number;
    readonly reason?:
      | 'cashFlowRole'
      | 'borrowingCost'
      | 'investmentProperty'
      | 'exchangeDifferenceOpen';
  }[];
}

export interface TemplateResult {
  /** Set for an interim statement of Thông tư 99: its quarter. */
  readonly interim?: {
    readonly form: string;
    readonly quarter: number;
    readonly quarterStart: string;
    readonly quarterEnd: string;
  };
  readonly report: 'financialStatement';
  readonly template: {
    readonly id: string;
    readonly name: string;
    readonly reportType: string;
    readonly columnLayout: 'period' | 'asAt';
    readonly negativeStyle: 'minus' | 'parentheses';
  };
  readonly currency: string;
  readonly columns: readonly EngineColumn[];
  readonly rows: readonly TemplateRow[];
  readonly summary: readonly {
    readonly code: string;
    readonly label: string;
    readonly value: number;
  }[];
  readonly warnings: readonly TemplateWarning[];
  readonly drillFilters: Record<string, unknown>;
  readonly unsupported: readonly string[];
}

export type RunStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export type RunReport =
  | 'balanceSheet'
  | 'profitAndLoss'
  | 'cashFlow'
  | 'grossNet'
  | 'financialStatement';

export interface RunRow {
  readonly id: string;
  readonly report: RunReport;
  readonly template: string | null;
  readonly parameters: {
    readonly template?: string;
    readonly filters: Record<string, unknown>;
  };
  readonly status: RunStatus;
  readonly progress: number;
  readonly rowCount: number | null;
  readonly createdById: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly error: string | null;
}

/** The screens' own filters. */
export interface FinancialFilters extends DimensionFilters, FinanceBookFilters {
  readonly filterBasedOn: 'fiscalYear' | 'dateRange';
  readonly fromFiscalYear: string;
  readonly toFiscalYear: string;
  readonly periodStartDate: string;
  readonly periodEndDate: string;
  readonly periodicity: Periodicity;
  readonly accumulatedValues: boolean;
  readonly costCenters: readonly string[];
  readonly showZeroValues: boolean;
  readonly selectedView: SelectedView;
  readonly showOpeningAndClosingBalance: boolean;
  /** ERPNext's `presentation_currency`: a currency code, or empty for the company's. */
  readonly presentationCurrency: string;
  /** ERPNext's `group_by_dimension`: the columns are the values of one dimension times the periods, or empty. */
  readonly groupByDimension: DimensionGroup;
  readonly asAt: string;
  readonly compareWith: '' | CompareWith;
  /** ERPNext's `report_template`: the id of a template of the report's own type, or empty. */
  readonly reportTemplate: string;
  /** ERPNext's `show_account_details`, only with a template: the lines, or the lines with the accounts under them. */
  readonly showAccountDetails: 'summary' | 'accountBreakdown';
}

/** Whether a report opens with the values accumulated (the balance sheet and the cash flow do, ERPNext's defaults). */
export const ACCUMULATED_BY_DEFAULT: Readonly<Record<StatementKind, boolean>> =
  {
    balanceSheet: true,
    profitAndLoss: false,
    cashFlow: true,
    grossNet: false,
  };

/** `costCenter`, `project` or the `fieldname` of a dimension. */
export type DimensionGroup = string;

const PERIODICITIES: readonly Periodicity[] = [
  'yearly',
  'halfYearly',
  'quarterly',
  'monthly',
];
const COMPARES: readonly CompareWith[] = [
  'none',
  'openingOfYear',
  'priorYear',
  'previousPeriod',
];
const list = (value: string | null): string[] =>
  value ? value.split(',').filter(Boolean) : [];
const isDay = (value: string | null): value is string =>
  Boolean(value && /^\d{4}-\d{2}-\d{2}$/u.test(value));

export function readFinancialFilters(
  params: URLSearchParams,
  kind: StatementKind | 'template',
): FinancialFilters {
  const periodicity = params.get('periodicity');
  const compare = params.get('compareWith');
  const view = params.get('selectedView');
  const accumulated = params.get('accumulatedValues');
  const fallback = kind === 'template' ? false : ACCUMULATED_BY_DEFAULT[kind];
  return {
    ...readFinanceBook(params),
    ...readDimensionFilters(params),
    filterBasedOn:
      params.get('filterBasedOn') === 'dateRange' ? 'dateRange' : 'fiscalYear',
    fromFiscalYear: params.get('fromFiscalYear') ?? '',
    toFiscalYear: params.get('toFiscalYear') ?? '',
    periodStartDate: isDay(params.get('periodStartDate'))
      ? params.get('periodStartDate')!
      : '',
    periodEndDate: isDay(params.get('periodEndDate'))
      ? params.get('periodEndDate')!
      : '',
    periodicity: (PERIODICITIES as readonly string[]).includes(
      periodicity ?? '',
    )
      ? (periodicity as Periodicity)
      : 'yearly',
    accumulatedValues: accumulated === null ? fallback : accumulated === '1',
    costCenters: list(params.get('costCenters')),
    showZeroValues: params.get('showZeroValues') === '1',
    selectedView: view === 'growth' || view === 'margin' ? view : 'report',
    showOpeningAndClosingBalance:
      params.get('showOpeningAndClosingBalance') === '1',
    presentationCurrency: /^[A-Z]{3}$/u.test(
      params.get('presentationCurrency') ?? '',
    )
      ? params.get('presentationCurrency')!
      : '',
    groupByDimension: [
      'costCenter',
      'project',
      ...knownDimensionFieldnames(),
    ].includes(params.get('groupByDimension') ?? '')
      ? (params.get('groupByDimension') as DimensionGroup)
      : '',
    asAt: isDay(params.get('asAt')) ? params.get('asAt')! : '',
    compareWith: (COMPARES as readonly string[]).includes(compare ?? '')
      ? (compare as CompareWith)
      : '',
    reportTemplate: params.get('reportTemplate') ?? '',
    showAccountDetails:
      params.get('showAccountDetails') === 'accountBreakdown'
        ? 'accountBreakdown'
        : 'summary',
  };
}

/** The request body for a statement: only what the person chose; the server fills the rest (the current fiscal year). */
export function financialBody(
  filters: FinancialFilters,
  kind: StatementKind | 'template',
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    periodicity: filters.periodicity,
    accumulatedValues: filters.accumulatedValues,
  };
  if (filters.filterBasedOn === 'dateRange') {
    body.filterBasedOn = 'dateRange';
    if (filters.periodStartDate) body.periodStartDate = filters.periodStartDate;
    if (filters.periodEndDate) body.periodEndDate = filters.periodEndDate;
  } else {
    body.filterBasedOn = 'fiscalYear';
    if (filters.fromFiscalYear) body.fromFiscalYear = filters.fromFiscalYear;
    if (filters.toFiscalYear || filters.fromFiscalYear)
      body.toFiscalYear = filters.toFiscalYear || filters.fromFiscalYear;
  }
  if (filters.costCenters.length) body.costCenters = [...filters.costCenters];
  Object.assign(body, dimensionBody(filters));
  if (filters.financeBook) {
    body.financeBook = filters.financeBook;
    if (!filters.includeDefaultBookEntries)
      body.includeDefaultBookEntries = false;
  }
  if (filters.showZeroValues) body.showZeroValues = true;
  if (kind !== 'template') {
    body.selectedView = filters.selectedView;
    // Neither applies to a report made from a template (`depends_on: "eval: !doc.report_template"`).
    if (!filters.reportTemplate) {
      if (filters.presentationCurrency)
        body.presentationCurrency = filters.presentationCurrency;
      if (filters.groupByDimension)
        body.groupByDimension = filters.groupByDimension;
    }
  }
  if (kind === 'cashFlow' && filters.showOpeningAndClosingBalance)
    body.showOpeningAndClosingBalance = true;
  return body;
}

/**
 * The body of a statement run on a template (ERPNext's `report_template`, which hands the report to the template engine): the same
 * filters, without the views of the account tree, and the account detail level.
 */
export function templateStatementBody(
  filters: FinancialFilters,
  kind: StatementKind,
): Record<string, unknown> {
  const body = financialBody(filters, 'template');
  if (kind === 'cashFlow' && filters.showOpeningAndClosingBalance)
    delete body.showOpeningAndClosingBalance;
  if (filters.showAccountDetails === 'accountBreakdown')
    body.showAccountDetails = 'accountBreakdown';
  return body;
}

/** The body of a B01, B02 or B03 request: a day to close at (B01) or a period (B02, B03), the comparison, the conditions. */
export function tt99Body(
  filters: FinancialFilters,
  report: 'b01' | 'b02' | 'b03',
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (report === 'b01') {
    if (filters.asAt) body.asAt = filters.asAt;
  } else if (filters.filterBasedOn === 'dateRange') {
    body.filterBasedOn = 'dateRange';
    if (filters.periodStartDate) body.periodStartDate = filters.periodStartDate;
    if (filters.periodEndDate) body.periodEndDate = filters.periodEndDate;
  } else if (filters.fromFiscalYear) {
    body.filterBasedOn = 'fiscalYear';
    body.fromFiscalYear = filters.fromFiscalYear;
    body.toFiscalYear = filters.toFiscalYear || filters.fromFiscalYear;
  }
  // No `compareWith`: the form's second column is fixed (B01 "Số đầu năm", B02 and B03 "Năm trước").
  if (filters.costCenters.length) body.costCenters = [...filters.costCenters];
  Object.assign(body, dimensionBody(filters));
  if (filters.showZeroValues) body.showZeroValues = true;
  return body;
}

/** The names the URL carries, for the code that writes one filter at a time. */
export const FINANCIAL_LIST_KEYS = new Set<string>(['costCenters', 'projects']);

const months = (from: string, to: string): number =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7)) +
  1;

/**
 * The name of a column a person reads. The server's own label is English and short ("Jan 26-Mar 26"); the screen names the
 * period in Vietnamese ("Quý 1/2026") when the column is exactly one month, quarter, half or year, a "to the day" label for a
 * balance sheet (it is a balance at that day), and the two days otherwise.
 */
export function columnTitle(
  column: StatementColumn | EngineColumn,
  options: {
    readonly kind: StatementKind | 'asAt' | 'template';
    readonly t: (key: string, values?: Record<string, unknown>) => string;
  },
): string {
  const title = periodTitle(column, options);
  const dimension = 'dimension' in column ? column.dimension : undefined;
  return dimension ? `${dimension} - ${title}` : title;
}

function periodTitle(
  column: StatementColumn | EngineColumn,
  options: {
    readonly kind: StatementKind | 'asAt' | 'template';
    readonly t: (key: string, values?: Record<string, unknown>) => string;
  },
): string {
  const { t } = options;
  const { from, to } = column;
  if (options.kind === 'balanceSheet' || options.kind === 'asAt')
    return t('financial.column.asAt', { date: dayText(to) });
  const span = months(from, to);
  const year = to.slice(0, 4);
  const sameYear = from.slice(0, 4) === year;
  const lastDay = new Date(
    Date.UTC(Number(year), Number(to.slice(5, 7)), 0),
  ).getUTCDate();
  const wholeMonths =
    from.slice(8, 10) === '01' && Number(to.slice(8, 10)) === lastDay;
  if (wholeMonths && sameYear) {
    const first = Number(from.slice(5, 7));
    if (span === 12 && first === 1) return t('financial.column.year', { year });
    if (span === 6 && (first === 1 || first === 7))
      return t(
        first === 1 ? 'financial.column.half1' : 'financial.column.half2',
        { year },
      );
    if (span === 3 && (first - 1) % 3 === 0)
      return t('financial.column.quarter', {
        quarter: (first - 1) / 3 + 1,
        year,
      });
    if (span === 1)
      return t('financial.column.month', {
        month: String(first).padStart(2, '0'),
        year,
      });
    if (first === 1)
      return t('financial.column.untilMonth', {
        month: String(Number(to.slice(5, 7))).padStart(2, '0'),
        year,
      });
  }
  if (wholeMonths && !sameYear && span % 12 === 0)
    return `${from.slice(0, 4)} – ${year}`;
  return `${dayText(from)} – ${dayText(to)}`;
}

/** The name of a row that is not an account: the server's English text replaced by the screen's own words. */
export function rowTitle(
  row: StatementRow,
  report: StatementKind,
  t: (key: string, values?: Record<string, unknown>) => string,
): string {
  switch (row.kind) {
    case 'account':
      return [row.number, row.name].filter(Boolean).join(' ');
    case 'total':
      return t(`financial.row.total.${row.rootType ?? 'asset'}`);
    case 'provisional':
      return t('financial.row.provisional');
    case 'totalCredit':
      return t('financial.row.totalCredit');
    case 'unclosed':
      return t('financial.row.unclosed');
    case 'netProfit':
      return t(
        report === 'grossNet'
          ? 'financial.row.netProfit'
          : report === 'profitAndLoss'
            ? 'financial.row.profit'
            : 'financial.row.profitStart',
      );
    case 'grossProfit':
      return t('financial.row.grossProfit');
    case 'section':
    case 'sectionTotal':
    case 'line':
    case 'opening':
    case 'netChange':
    case 'closing': {
      if (report === 'grossNet' && row.label === 'Included in Gross Profit')
        return t('financial.row.includedInGross');
      if (report === 'grossNet' && row.label === 'Nothing is included in gross')
        return t('financial.row.nothingInGross');
      const known = CASH_LABELS[row.label];
      return known ? t(`financial.cash.${known}`) : row.label;
    }
  }
}

const CHART_SERIES: Readonly<Record<string, string>> = {
  Assets: 'assets',
  Liabilities: 'liabilities',
  Equity: 'equity',
  Income: 'income',
  Expense: 'expense',
  'Net Profit/Loss': 'netProfit',
};

/** The words a chart series is shown under: the cash flow sections have their own, the others are the three totals of a statement. */
export function chartSeriesName(
  name: string,
  t: (key: string, values?: Record<string, unknown>) => string,
): string {
  const own = CHART_SERIES[name];
  if (own) return t(`addE2.chart.series.${own}`);
  const cash = CASH_LABELS[name];
  return cash ? t(`financial.cash.${cash}`) : name;
}

const CASH_LABELS: Readonly<Record<string, string>> = {
  'Cash Flow from Operations': 'operations',
  'Cash Flow from Investing': 'investing',
  'Cash Flow from Financing': 'financing',
  'Net Cash from Operations': 'operationsNet',
  'Net Cash from Investing': 'investingNet',
  'Net Cash from Financing': 'financingNet',
  Depreciation: 'depreciation',
  'Net Change in Accounts Receivable': 'receivable',
  'Net Change in Accounts Payable': 'payable',
  'Net Change in Inventory': 'stock',
  'Net Change in Other Balance Sheet Accounts': 'other',
  'Net Change in Fixed Asset': 'fixedAsset',
  'Net Change in Equity': 'equity',
  Opening: 'opening',
  'Net Change in Cash': 'netChange',
  'Closing (Opening + Total)': 'closing',
};

/** The summary cards of a statement, by the server's English label. */
export const SUMMARY_KEYS: Readonly<Record<string, string>> = {
  'Total Asset': 'asset',
  'Total Liability': 'liability',
  'Total Equity': 'equity',
  'Provisional Profit / Loss (Credit)': 'provisional',
  'Total Income This Year': 'income',
  'Total Expense This Year': 'expense',
  'Profit This Year': 'profit',
  'Total Income': 'income',
  'Total Expense': 'expense',
  'Net Profit': 'profit',
  'Gross Profit': 'grossProfit',
  'Net Cash from Operations': 'operations',
  'Net Cash from Investing': 'investing',
  'Net Cash from Financing': 'financing',
  'Net Change in Cash': 'netChange',
};

/** Ids of the groups open when the report opens: the roots and their first level, as the account tree does. */
export function openGroups(rows: readonly StatementRow[]): Set<string> {
  return new Set(
    rows
      .filter((row) => row.isGroup && row.account && row.indent <= 1)
      .map((row) => row.account!),
  );
}

/** The rows a closed group hides: any row whose ancestor is closed. */
export function visibleStatementRows(
  rows: readonly StatementRow[],
  open: ReadonlySet<string>,
): StatementRow[] {
  const closed = new Set<string>();
  const out: StatementRow[] = [];
  for (const row of rows) {
    if (row.kind === 'account' && row.parent && closed.has(row.parent)) {
      if (row.isGroup && row.account) closed.add(row.account);
      continue;
    }
    out.push(row);
    if (
      row.kind === 'account' &&
      row.isGroup &&
      row.account &&
      !open.has(row.account)
    )
      closed.add(row.account);
  }
  return out;
}

/** Whether a column holds at least one figure: a growth view leaves the first period empty. */
export const hasValue = (value: number | null | undefined): value is number =>
  value !== null && value !== undefined;

/** A figure the growth and margin views write as a percentage, the rest as an amount. */
export const isPercent = (view: SelectedView): boolean => view !== 'report';

/** The query a ledger link carries for one or more accounts of a statement. */
export function ledgerQuery(input: {
  readonly accounts: readonly string[];
  readonly from: string;
  readonly to: string;
  readonly costCenters?: readonly string[];
  readonly excludeClosing?: boolean;
  readonly dimensions?: Readonly<Record<string, readonly string[]>>;
}): string {
  const params = new URLSearchParams({
    from: input.from,
    to: input.to,
    accounts: input.accounts.join(','),
  });
  if (input.costCenters?.length)
    params.set('costCenters', input.costCenters.join(','));
  if (input.excludeClosing) params.set('excludeClosing', '1');
  for (const [name, ids] of Object.entries(input.dimensions ?? {}))
    if (ids.length) params.set(name, ids.join(','));
  return params.toString();
}

/** A value of a loosely typed record (a run's stored filters, a drill's filters) as text; anything else is nothing. */
export const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : '';
