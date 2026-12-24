import { companyDate } from '#lib/company-day';
/**
 * What the two ageing reports (Công nợ phải thu, Công nợ phải trả) share (docs/design/accounting-ui.md 8.3): the shapes the
 * ageing API answers with, how the filters live on the URL, how the age bar and the "only this age range" choice work on the
 * rows already read, and how a row of the summary becomes the detail of its party.
 */

import {
  dimensionFilterCount,
  dimensionQuery,
  isDimensionFilterName,
  readDimensionFilters,
  type DimensionFilters,
} from './dimension-filters.js';
import {
  financeBookQuery,
  readFinanceBook,
  type FinanceBookFilters,
} from './finance-book-filters.js';

import { todayKey } from './model.js';

export type AgingKind = 'receivable' | 'payable';
export type AgingMode = 'detail' | 'summary';
export type AgeBasis = 'dueDate' | 'postingDate' | 'supplierInvoiceDate';

/** An amount in a currency that is not the company's (server/accounting/reports/aging.ts). */
export interface OriginalAmount {
  readonly currency: string;
  readonly amount: number;
}

export interface AgingRow {
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string | null;
  readonly account: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly postingDate: string | null;
  readonly dueDate: string | null;
  readonly billNo: string | null;
  readonly billDate: string | null;
  readonly costCenter: string | null;
  readonly remarks: string | null;
  /** The currency of the amounts of the row (the party account's with "In Party Currency"). */
  readonly currency: string;
  readonly original?: OriginalAmount;
  readonly invoiced: number;
  readonly paid: number;
  readonly creditNote: number;
  readonly outstanding: number;
  readonly age: number;
  readonly notDue: number;
  readonly buckets: readonly number[];
  readonly futureRef?: string | null;
  readonly futureAmount?: number;
  readonly remainingBalance?: number;
}

export interface AgingSummaryRow {
  readonly partyType: string;
  readonly party: string;
  readonly partyName: string | null;
  readonly group: string | null;
  readonly groupName: string | null;
  readonly territory: string | null;
  readonly territoryName: string | null;
  readonly creditLimit: number | null;
  readonly advance: number;
  readonly currency: string;
  readonly originals?: readonly OriginalAmount[];
  readonly invoiced: number;
  readonly paid: number;
  readonly creditNote: number;
  readonly outstanding: number;
  readonly notDue: number;
  readonly buckets: readonly number[];
  readonly glBalance: number;
  readonly difference: number;
  readonly futureAmount?: number;
  readonly remainingBalance?: number;
}

export interface AgingTotals {
  readonly invoiced: number;
  readonly paid: number;
  readonly creditNote: number;
  readonly outstanding: number;
  readonly notDue: number;
  readonly buckets: readonly number[];
}

interface AgingPageBase {
  readonly reportDate: string;
  readonly ageAt: string;
  readonly ageingBasedOn: AgeBasis;
  /** The upper bounds of the ranges in days: 30, 60, 90, 120. */
  readonly ranges: readonly number[];
  /** How many rows the whole report has (a page holds some of them). */
  readonly total: number;
  readonly totals: AgingTotals;
  /** Of the rows the chosen age range keeps: the total row under the table. */
  readonly shownTotals: AgingTotals;
  readonly allRows: number;
  /** Of the whole result (before an age range cuts it): the amount and rows of each range, for the tabs. */
  readonly sliceTotals: readonly {
    readonly slice: 'notDue' | number;
    readonly amount: number;
    readonly rows: number;
  }[];
  readonly page: number;
  readonly pageCount: number;
  /** With `groupBy=party`: the groups on the page, each head carrying the figures of the whole group. */
  readonly groups: readonly AgingPageGroup[];
}
export interface AgingPageGroup {
  readonly key: string;
  readonly label: string;
  readonly rows: number;
  readonly outstanding: number;
  /** The page opens with the middle of this group: its head is drawn again with "(tiếp)". */
  readonly continued: boolean;
  readonly complete: boolean;
}
export interface AgingDetailPage extends AgingPageBase {
  readonly rows: readonly AgingRow[];
}
export interface AgingSummaryPage extends AgingPageBase {
  readonly rows: readonly AgingSummaryRow[];
}
export type AgingPage = AgingDetailPage | AgingSummaryPage;

/** The most rows one request asks for (the API's own ceiling). */
export const AGING_PAGE_ROWS = 1000;

// ---- The age bar ----

/** One slice of the age bar: the amount not yet due, or one range of days. */
export interface AgeSlice {
  /** `notDue`, or the index of the range (0 is "0 to 30 days"). */
  readonly key: 'notDue' | number;
  readonly amount: number;
}

/**
 * The words of the ranges, "0–30", "31–60", …, "121+" (en dash). The last one is open ended.
 * With the ranges 30, 60, 90, 120 the labels are 0–30, 31–60, 61–90, 91–120, 121+.
 */
export function rangeLabels(ranges: readonly number[]): readonly string[] {
  return [...ranges, Number.POSITIVE_INFINITY].map((upper, index) => {
    const from = index === 0 ? 0 : (ranges[index - 1] ?? 0) + 1;
    return Number.isFinite(upper) ? `${from}–${upper}` : `${from}+`;
  });
}

/** The slices in the order of the bar: not yet due first, then the ranges from the youngest to the oldest. */
export function slicesOf(totals: AgingTotals): readonly AgeSlice[] {
  return [
    { key: 'notDue', amount: totals.notDue },
    ...totals.buckets.map((amount, index) => ({ key: index, amount })),
  ];
}

/** Whether a row of either shape holds something in the chosen slice. */
export function inSlice(
  row: { readonly notDue: number; readonly buckets: readonly number[] },
  slice: 'notDue' | number,
): boolean {
  return slice === 'notDue'
    ? Math.abs(row.notDue) >= 0.005
    : Math.abs(row.buckets[slice] ?? 0) >= 0.005;
}

/** The sum of rows' amounts, field by field, for the total line under a table that is filtered on the screen. */
export function totalsOf(
  rows: readonly {
    readonly invoiced: number;
    readonly paid: number;
    readonly creditNote: number;
    readonly outstanding: number;
    readonly notDue: number;
    readonly buckets: readonly number[];
  }[],
  width: number,
): AgingTotals {
  const buckets = Array.from({ length: width }, () => 0);
  let invoiced = 0;
  let paid = 0;
  let creditNote = 0;
  let outstanding = 0;
  let notDue = 0;
  for (const row of rows) {
    invoiced += row.invoiced;
    paid += row.paid;
    creditNote += row.creditNote;
    outstanding += row.outstanding;
    notDue += row.notDue;
    row.buckets.forEach((value, index) => {
      buckets[index] = (buckets[index] ?? 0) + value;
    });
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    invoiced: round(invoiced),
    paid: round(paid),
    creditNote: round(creditNote),
    outstanding: round(outstanding),
    notDue: round(notDue),
    buckets: buckets.map(round),
  };
}

// ---- Filters on the URL ----

export interface AgingFilters extends DimensionFilters, FinanceBookFilters {
  readonly kind: AgingKind;
  readonly mode: AgingMode;
  readonly reportDate: string;
  readonly ageingBasedOn: AgeBasis;
  /** Which day the age counts to: the report day (the default) or today. */
  readonly ageAsOn: 'reportDate' | 'today';
  /** Empty means the Cài đặt kế toán's ranges. */
  readonly ranges: readonly number[];
  readonly parties: readonly string[];
  readonly partyAccount: string;
  readonly costCenters: readonly string[];
  /** The customer group or the supplier group (a group means its branch). */
  readonly group: string;
  readonly territory: string;
  readonly paymentTermsTemplate: string;
  /** The slice the table is cut to: `notDue`, the index of a range, or none. */
  readonly slice: 'notDue' | number | null;
  readonly groupByParty: boolean;
  readonly showRemarks: boolean;
  readonly showGlBalance: boolean;
  /** "Group By Voucher" (`ignore_accounts`), detail only. */
  readonly ignoreAccounts: boolean;
  /** "Show Future Payments" (`show_future_payments`). */
  readonly showFuturePayments: boolean;
  /** "Show exchange rate revaluation journals" (`for_revaluation_journals`). */
  readonly forRevaluationJournals: boolean;
  /** "In Party Currency" (`in_party_currency`): the amounts in the currency of the party account. */
  readonly inPartyCurrency: boolean;
  /** Set when the detail was opened from the summary, so there is a way back to it. */
  readonly via: 'summary' | '';
  /** The parties the summary was filtered to before one was opened. */
  readonly was: readonly string[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const BASES: readonly AgeBasis[] = [
  'dueDate',
  'postingDate',
  'supplierInvoiceDate',
];

const list = (value: string | null): readonly string[] =>
  value
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

/** `30,60, 90` as [30, 60, 90], in the order written (ERPNext does not sort or check them); nothing when a part is not a whole number of days. */
export function parseRanges(text: string | null): readonly number[] {
  const numbers = list(text).map(Number);
  if (!numbers.length || numbers.length > 10) return [];
  if (numbers.some((n) => !Number.isInteger(n) || n < 0 || n > 100_000))
    return [];
  return numbers;
}

export function readAgingFilters(
  params: URLSearchParams,
  kind: AgingKind,
  now: Date = companyDate(),
): AgingFilters {
  const reportDate = params.get('reportDate');
  const basis = params.get('ageingBasedOn') as AgeBasis | null;
  const slice = params.get('slice');
  const sliceIndex = slice === null ? NaN : Number(slice);
  return {
    kind,
    mode: params.get('mode') === 'summary' ? 'summary' : 'detail',
    reportDate: reportDate && DAY.test(reportDate) ? reportDate : todayKey(now),
    ageingBasedOn:
      basis &&
      BASES.includes(basis) &&
      (basis !== 'supplierInvoiceDate' || kind === 'payable')
        ? basis
        : 'dueDate',
    ageAsOn: params.get('ageAsOn') === 'today' ? 'today' : 'reportDate',
    ranges: parseRanges(params.get('ranges')),
    parties: list(params.get('parties')),
    partyAccount: params.get('partyAccount') ?? '',
    costCenters: list(params.get('costCenters')),
    group: params.get('group') ?? '',
    territory: kind === 'receivable' ? (params.get('territory') ?? '') : '',
    paymentTermsTemplate: params.get('paymentTermsTemplate') ?? '',
    slice:
      slice === 'notDue'
        ? 'notDue'
        : Number.isInteger(sliceIndex) && sliceIndex >= 0 && sliceIndex <= 10
          ? sliceIndex
          : null,
    groupByParty: params.get('groupByParty') === '1',
    showRemarks: params.get('showRemarks') === '1',
    showGlBalance: params.get('showGlBalance') === '1',
    ignoreAccounts: params.get('ignoreAccounts') === '1',
    showFuturePayments: params.get('showFuturePayments') === '1',
    forRevaluationJournals: params.get('forRevaluationJournals') === '1',
    inPartyCurrency: params.get('inPartyCurrency') === '1',
    via: params.get('via') === 'summary' ? 'summary' : '',
    was: list(params.get('was')),
    ...readFinanceBook(params),
    ...readDimensionFilters(params),
  };
}

/** The parameters `GET /api/accounting/reports/aging` takes for the filters; what only the screen uses stays out. */
export function agingQuery(filters: AgingFilters): Record<string, string> {
  return {
    accountType: filters.kind,
    mode: filters.mode,
    reportDate: filters.reportDate,
    ageingBasedOn: filters.ageingBasedOn,
    ...(filters.ageAsOn === 'today' ? { ageAsOn: 'today' } : {}),
    ...(filters.ranges.length ? { ranges: filters.ranges.join(',') } : {}),
    ...(filters.parties.length ? { parties: filters.parties.join(',') } : {}),
    ...(filters.partyAccount ? { partyAccount: filters.partyAccount } : {}),
    ...(filters.costCenters.length
      ? { costCenters: filters.costCenters.join(',') }
      : {}),
    ...(filters.group
      ? {
          [filters.kind === 'receivable' ? 'customerGroup' : 'supplierGroup']:
            filters.group,
        }
      : {}),
    ...(filters.territory ? { territory: filters.territory } : {}),
    ...(filters.paymentTermsTemplate
      ? { paymentTermsTemplate: filters.paymentTermsTemplate }
      : {}),
    ...(filters.slice !== null ? { slice: String(filters.slice) } : {}),
    ...(filters.groupByParty && filters.mode === 'detail'
      ? { groupBy: 'party' }
      : {}),
    ...(filters.ignoreAccounts && filters.mode === 'detail'
      ? { ignoreAccounts: 'true' }
      : {}),
    ...(filters.showFuturePayments ? { showFuturePayments: 'true' } : {}),
    ...(filters.forRevaluationJournals
      ? { forRevaluationJournals: 'true' }
      : {}),
    ...(filters.inPartyCurrency ? { inPartyCurrency: 'true' } : {}),
    ...financeBookQuery(filters),
    ...dimensionQuery(filters),
  };
}

/** The body of the export's `filters`: the same request, minus the paging and the mode (the report name says it). */
export function agingExportFilters(
  query: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(query)) {
    if (['mode', 'limit', 'offset', 'page', 'groupBy'].includes(name)) continue;
    if (name === 'ranges') out[name] = value.split(',').map(Number);
    else if (
      name === 'parties' ||
      name === 'costCenters' ||
      isDimensionFilterName(name)
    )
      out[name] = value.split(',').filter(Boolean);
    else out[name] = value;
  }
  return out;
}

/** How many of the filters the folded part of the bar holds are on (the number on "Lọc"). */
export function foldedCount(filters: AgingFilters): number {
  return [
    filters.ageAsOn === 'today',
    filters.ranges.length > 0,
    filters.costCenters.length > 0,
    dimensionFilterCount(filters) > 0,
    filters.group !== '',
    filters.territory !== '',
    filters.paymentTermsTemplate !== '',
    filters.partyAccount !== '',
    filters.groupByParty,
    filters.showRemarks,
    filters.showGlBalance,
    filters.ignoreAccounts,
    filters.showFuturePayments,
    filters.forRevaluationJournals,
    filters.inPartyCurrency,
  ].filter(Boolean).length;
}

// ---- Rows the screen draws ----

export type AgingItem<R> =
  | {
      readonly kind: 'group';
      readonly key: string;
      readonly label: string;
      readonly outstanding: number;
      readonly rows: number;
    }
  | { readonly kind: 'row'; readonly key: string; readonly row: R };

/** The detail rows in groups, one per party, when the person asked for "nhóm theo đối tượng" (`group_by_party`). */
export function groupedByParty(
  rows: readonly AgingRow[],
): readonly AgingItem<AgingRow>[] {
  const groups = new Map<string, AgingRow[]>();
  for (const row of rows) {
    const key = `${row.partyType}:${row.party}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.entries()]
    .sort((a, b) =>
      (a[1][0]?.partyName ?? '').localeCompare(b[1][0]?.partyName ?? ''),
    )
    .flatMap(([key, items]) => [
      {
        kind: 'group' as const,
        key: `g:${key}`,
        label: items[0]?.partyName ?? items[0]?.party ?? '',
        outstanding:
          Math.round(
            items.reduce((sum, item) => sum + item.outstanding, 0) * 100,
          ) / 100,
        rows: items.length,
      },
      ...items.map((row) => ({
        kind: 'row' as const,
        key: `${row.voucherType}:${row.voucherNo}:${row.account}`,
        row,
      })),
    ]);
}

export function plainRows(
  rows: readonly AgingRow[],
): readonly AgingItem<AgingRow>[] {
  return rows.map((row) => ({
    kind: 'row' as const,
    key: `${row.voucherType}:${row.voucherNo}:${row.account}`,
    row,
  }));
}
