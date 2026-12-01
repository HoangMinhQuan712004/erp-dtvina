import { companyDate } from '#lib/company-day';
/**
 * What the accounting report screens share (docs/design/accounting-ui.md section 8): the shapes the report API answers
 * with, how a screen's filters live on the URL, how an amount and a balance are written, and where a voucher opens.
 */

import {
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

export interface DrCr {
  readonly debit: number;
  readonly credit: number;
}

/** Debit minus credit: positive is a debit balance ("Nợ"), negative a credit balance ("Có"). */
export const netOf = (value: DrCr): number => value.debit - value.credit;

export type GroupBy = 'none' | 'account' | 'party' | 'voucher';
export type PartyType = 'customer' | 'supplier';

export interface LedgerRow {
  readonly id: string;
  readonly postingDate: string;
  readonly account: string;
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly voucherSubtype: string | null;
  readonly costCenterName: string | null;
  readonly against: string | null;
  readonly dueDate: string | null;
  readonly billNo: string | null;
  readonly remarks: string | null;
  readonly isCancelled: boolean;
  readonly debit: number;
  readonly credit: number;
  /** Running balance, debit minus credit, right across pages. */
  readonly balance: number;
  /** The key of the group the row belongs to (`LedgerGroup.key`); empty when ungrouped. */
  readonly group: string | null;
  /** The project and the dimensions of the line (record ids by dimension fieldname): only when the report includes them, and never on a row that is several lines. */
  readonly project?: string | null;
  readonly dimensions?: Readonly<Record<string, string | null>>;
}

export interface LedgerGroup {
  readonly key: string;
  readonly account: string | null;
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly opening: DrCr;
  readonly total: DrCr;
  readonly closing: DrCr;
  /** The page opens in the middle of this group: its head is drawn again with "(tiếp)" and has no opening line. */
  readonly continued?: boolean;
}

/** The columns the server sorts a ledger by (`sortBy`); `date` ascending is the ledger's own order. */
export type LedgerSortKey =
  | 'date'
  | 'voucher'
  | 'remarks'
  | 'account'
  | 'party'
  | 'against'
  | 'due'
  | 'debit'
  | 'credit';
export interface LedgerSort {
  readonly by: LedgerSortKey;
  readonly dir: 'asc' | 'desc';
}
export const LEDGER_SORT_KEYS: readonly LedgerSortKey[] = [
  'date',
  'voucher',
  'remarks',
  'account',
  'party',
  'against',
  'due',
  'debit',
  'credit',
];
/** What a voucher grouping can sort by: the columns its consolidated rows have. */
export const VOUCHER_SORT_KEYS: readonly LedgerSortKey[] = [
  'date',
  'voucher',
  'account',
  'debit',
  'credit',
];

/** The sort on the URL (`sortBy`, `sortDir`), or none; a sort the grouping cannot do is dropped. */
export function readLedgerSort(
  params: URLSearchParams,
  groupBy: GroupBy,
): LedgerSort | null {
  const by = params.get('sortBy') as LedgerSortKey | null;
  if (!by || !LEDGER_SORT_KEYS.includes(by)) return null;
  if (groupBy === 'voucher' && !VOUCHER_SORT_KEYS.includes(by)) return null;
  return { by, dir: params.get('sortDir') === 'desc' ? 'desc' : 'asc' };
}

/** Whether a sort leaves the ledger's own order (date, ascending), so the running balance stops meaning anything. */
export const breaksBalance = (sort: LedgerSort | null): boolean =>
  sort !== null && !(sort.by === 'date' && sort.dir === 'asc');

export interface LedgerPage {
  readonly from: string;
  readonly to: string;
  readonly groupBy: GroupBy;
  readonly openingCounted: boolean;
  readonly summary: {
    readonly opening: DrCr;
    readonly total: DrCr;
    readonly closing: DrCr;
  };
  readonly groups: readonly LedgerGroup[];
  readonly rows: readonly LedgerRow[];
  readonly nextCursor: string | null;
  readonly prevCursor?: string | null;
  /** The page this is, from 1. */
  readonly page: number;
  /** How many rows the report has, counted up to 5 000 (`totalCapped`). */
  readonly total: number;
  readonly totalCapped: boolean;
  /** The sort the page was read in; null for the ledger's own order. */
  readonly sort?: LedgerSort | null;
}

export interface TrialRow {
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

export interface TrialTotal {
  readonly openingDebit: number;
  readonly openingCredit: number;
  readonly debit: number;
  readonly credit: number;
  readonly closingDebit: number;
  readonly closingCredit: number;
}

export interface TrialResult {
  readonly fiscalYear: {
    readonly id: string;
    readonly name: string;
    readonly start: string;
    readonly end: string;
  };
  readonly from: string;
  readonly to: string;
  readonly clamped: boolean;
  readonly rows: readonly TrialRow[];
  readonly total: TrialTotal;
  readonly unbalanced: {
    readonly opening: boolean;
    readonly period: boolean;
    readonly closing: boolean;
  };
}

// ---- Days ----

const pad = (value: number): string => String(value).padStart(2, '0');
/** A local day as `yyyy-mm-dd`. */
export const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const todayKey = (now: Date = companyDate()): string => dayKey(now);
/** The first day of the month before `now`'s (ERPNext's default start of the general ledger). */
export const previousMonthStart = (now: Date = companyDate()): string =>
  dayKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
export const yearStart = (now: Date = companyDate()): string =>
  `${now.getFullYear()}-01-01`;

// ---- Filters on the URL ----

export type ReportKind = 'generalLedger' | 'partyLedger' | 'trialBalance';

export interface LedgerFilters extends DimensionFilters, FinanceBookFilters {
  readonly from: string;
  readonly to: string;
  readonly accounts: readonly string[];
  readonly partyType: PartyType | '';
  readonly parties: readonly string[];
  readonly voucher: string;
  /** The counter-voucher: the document a line is booked against (`against_voucher`). */
  readonly againstVoucher: string;
  readonly costCenters: readonly string[];
  readonly groupBy: GroupBy;
  readonly showCancelled: boolean;
  readonly showOpeningEntries: boolean;
  /** The reversal lines of cancelled vouchers under the immutable ledger; on unless the URL says `showReversals=0`. */
  readonly showReversals: boolean;
  /** The columns of the project and the dimensions (`include_dimensions`); on unless the URL says `includeDimensions=0`. */
  readonly includeDimensions: boolean;
  /** Leaves out the lines of period closing vouchers (a drill from the profit and loss, whose figures never had them). */
  readonly excludeClosing: boolean;
}

export interface TrialFilters extends DimensionFilters, FinanceBookFilters {
  readonly from: string;
  readonly to: string;
  readonly costCenters: readonly string[];
  readonly showZeroValues: boolean;
  readonly showNetValues: boolean;
  /** The group accounts are shown with their sums unless the URL turns them off (the server's default). */
  readonly showGroupAccounts: boolean;
  readonly showOpeningEntries: boolean;
  readonly showUnclosedProfitLoss: boolean;
  /** The period closing entries are part of the opening, and of the period (both on unless the URL turns them off). */
  readonly withPeriodClosingEntryForOpening: boolean;
  readonly withPeriodClosingEntryForCurrentPeriod: boolean;
}

const list = (value: string | null): readonly string[] =>
  value
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
const flag = (value: string | null): boolean => value === '1';
const GROUPS: readonly GroupBy[] = ['none', 'account', 'party', 'voucher'];
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const day = (value: string | null, fallback: string): string =>
  value && DAY.test(value) ? value : fallback;

export function readLedgerFilters(
  params: URLSearchParams,
  kind: 'generalLedger' | 'partyLedger',
  now: Date = companyDate(),
): LedgerFilters {
  const group = params.get('groupBy') as GroupBy | null;
  const partyType = params.get('partyType');
  return {
    from: day(params.get('from'), previousMonthStart(now)),
    to: day(params.get('to'), todayKey(now)),
    accounts: list(params.get('accounts')),
    partyType:
      partyType === 'customer' || partyType === 'supplier'
        ? partyType
        : kind === 'partyLedger'
          ? 'customer'
          : '',
    parties: list(params.get('parties')),
    voucher: params.get('voucher') ?? '',
    againstVoucher: params.get('againstVoucher') ?? '',
    costCenters: list(params.get('costCenters')),
    groupBy:
      kind === 'partyLedger'
        ? 'party'
        : group && GROUPS.includes(group)
          ? group
          : 'none',
    showCancelled: flag(params.get('showCancelled')),
    showOpeningEntries: flag(params.get('showOpeningEntries')),
    showReversals: params.get('showReversals') !== '0',
    includeDimensions: params.get('includeDimensions') !== '0',
    excludeClosing: flag(params.get('excludeClosing')),
    ...readFinanceBook(params),
    ...readDimensionFilters(params),
  };
}

export function readTrialFilters(
  params: URLSearchParams,
  now: Date = companyDate(),
): TrialFilters {
  return {
    from: day(params.get('from'), yearStart(now)),
    to: day(params.get('to'), todayKey(now)),
    costCenters: list(params.get('costCenters')),
    showZeroValues: flag(params.get('showZeroValues')),
    // Net (one side per balance) unless the URL turns it off, as ERPNext's `show_net_values` default.
    showNetValues: params.get('showNetValues') !== 'false',
    showGroupAccounts: params.get('showGroupAccounts') !== 'false',
    showOpeningEntries: flag(params.get('showOpeningEntries')),
    showUnclosedProfitLoss: flag(params.get('showUnclosedProfitLoss')),
    withPeriodClosingEntryForOpening:
      params.get('withPeriodClosingEntryForOpening') !== 'false',
    withPeriodClosingEntryForCurrentPeriod:
      params.get('withPeriodClosingEntryForCurrentPeriod') !== 'false',
    ...readFinanceBook(params),
    ...readDimensionFilters(params),
  };
}

/** The parameters the report API takes for the filters (arrays comma-joined, flags only when on). */
export function ledgerQuery(
  filters: LedgerFilters,
  kind: 'generalLedger' | 'partyLedger',
): Record<string, string> {
  return {
    from: filters.from,
    to: filters.to,
    ...(filters.accounts.length
      ? { accounts: filters.accounts.join(',') }
      : {}),
    ...(kind === 'partyLedger' || filters.partyType
      ? { partyType: filters.partyType || 'customer' }
      : {}),
    ...(filters.parties.length ? { parties: filters.parties.join(',') } : {}),
    ...(filters.voucher ? { voucher: filters.voucher } : {}),
    ...(filters.againstVoucher
      ? { againstVoucher: filters.againstVoucher }
      : {}),
    ...(filters.costCenters.length
      ? { costCenters: filters.costCenters.join(',') }
      : {}),
    ...(kind === 'generalLedger' ? { groupBy: filters.groupBy } : {}),
    ...(filters.showCancelled ? { showCancelled: 'true' } : {}),
    ...(filters.showOpeningEntries ? { showOpeningEntries: 'true' } : {}),
    ...(filters.showReversals ? {} : { showReversals: 'false' }),
    ...(filters.excludeClosing ? { excludeClosing: 'true' } : {}),
    ...(kind === 'generalLedger' && !filters.includeDimensions
      ? { includeDimensions: 'false' }
      : {}),
    ...financeBookQuery(filters),
    ...dimensionQuery(filters),
  };
}

export function trialQuery(filters: TrialFilters): Record<string, string> {
  return {
    from: filters.from,
    to: filters.to,
    ...(filters.costCenters.length
      ? { costCenters: filters.costCenters.join(',') }
      : {}),
    ...(filters.showZeroValues ? { showZeroValues: 'true' } : {}),
    ...(filters.showNetValues ? {} : { showNetValues: 'false' }),
    ...(filters.showGroupAccounts ? {} : { showGroupAccounts: 'false' }),
    ...(filters.showOpeningEntries ? { showOpeningEntries: 'true' } : {}),
    ...(filters.showUnclosedProfitLoss
      ? { showUnclosedProfitLoss: 'true' }
      : {}),
    ...(filters.withPeriodClosingEntryForOpening
      ? {}
      : { withPeriodClosingEntryForOpening: 'false' }),
    ...(filters.withPeriodClosingEntryForCurrentPeriod
      ? {}
      : { withPeriodClosingEntryForCurrentPeriod: 'false' }),
    ...financeBookQuery(filters),
    ...dimensionQuery(filters),
  };
}

/** The body of `POST /api/accounting/reports/export` `filters`: the same filters as the screen, booleans as booleans. */
export function exportFilters(
  query: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(query)) {
    if (value === 'true') out[name] = true;
    else if (value === 'false') out[name] = false;
    else if (
      ['accounts', 'parties', 'costCenters'].includes(name) ||
      isDimensionFilterName(name)
    )
      out[name] = value.split(',').filter(Boolean);
    else out[name] = value;
  }
  return out;
}

/** An account's label: "131 Phải thu của khách hàng"; a group with no number has its name only. */
export const accountLabel = (
  number: string | null,
  name: string | null,
): string => [number, name].filter(Boolean).join(' ');

// ---- Vouchers ----

/** The vouchers that have a screen, and the child route of the report that shows each in a drawer. */
export const VOUCHER_ROUTES = {
  salesInvoice: 'sales-invoices',
  purchaseInvoice: 'purchase-invoices',
  journalEntry: 'journal-entries',
} as const;
export type LinkedVoucherType = keyof typeof VOUCHER_ROUTES;
export const isLinkedVoucher = (type: string): type is LinkedVoucherType =>
  Object.prototype.hasOwnProperty.call(VOUCHER_ROUTES, type);

// ---- Amounts ----

/**
 * Where the choices of each party type come from: the accounting options, open to whoever may view the reports (the lists
 * the invoices' party fields use need the right to view invoices, which a person who only reads reports need not have).
 */
export const PARTY_SOURCE: Record<PartyType, string> = {
  customer: 'accounting/options/customer',
  supplier: 'accounting/options/supplier',
};

/** The accounts a person sees in the trial balance: a row shows when every group above it is open. */
export function visibleRows(
  rows: readonly TrialRow[],
  open: ReadonlySet<string>,
): readonly TrialRow[] {
  const shown = new Set<string>();
  return rows.filter((row) => {
    const visible =
      row.parent === null || (shown.has(row.parent) && open.has(row.parent));
    if (visible) shown.add(row.account);
    return visible;
  });
}

/**
 * Without the group accounts the server still names each leaf's parent, which the answer no longer holds: on the screen the
 * leaves are all roots, or `visibleRows` would hide every one of them.
 */
export const leavesAsRoots = (rows: readonly TrialRow[]): readonly TrialRow[] =>
  rows.map((row) => ({ ...row, parent: null }));

/** First sight of the trial balance: the roots are open, so the accounts of the first level show. */
export const defaultOpen = (rows: readonly TrialRow[]): ReadonlySet<string> =>
  new Set(
    rows
      .filter((row) => row.isGroup && row.indent === 0)
      .map((row) => row.account),
  );

/** The columns of the trial balance and which way it is sorted; the tree sorts inside each level. */
export interface TrialSort {
  readonly by:
    | 'account'
    | 'openingDebit'
    | 'openingCredit'
    | 'debit'
    | 'credit'
    | 'closingDebit'
    | 'closingCredit';
  readonly dir: 'asc' | 'desc';
}

/**
 * The trial balance in the order a sort gives it, a parent always above its children: the accounts below each parent
 * (the roots included) are sorted among themselves by the column, and each one is followed by its own branch. Without a
 * sort the rows stay as the server wrote them (the chart's order).
 */
export function sortTrialRows(
  rows: readonly TrialRow[],
  sort: TrialSort | null,
): readonly TrialRow[] {
  if (!sort) return rows;
  const children = new Map<string | null, TrialRow[]>();
  for (const row of rows) {
    const own = children.get(row.parent);
    if (own) own.push(row);
    else children.set(row.parent, [row]);
  }
  const sign = sort.dir === 'desc' ? -1 : 1;
  const compare = (a: TrialRow, b: TrialRow): number => {
    if (sort.by === 'account')
      return (
        sign *
        (a.number ?? a.name).localeCompare(b.number ?? b.name, 'vi', {
          numeric: true,
        })
      );
    return sign * (a[sort.by] - b[sort.by]);
  };
  const out: TrialRow[] = [];
  const walk = (parent: string | null) => {
    const own = [...(children.get(parent) ?? [])].sort(compare);
    for (const row of own) {
      out.push(row);
      walk(row.account);
    }
  };
  walk(null);
  // A row whose parent is not in the list (a cut tree) would be lost: keep it where the server had it.
  return out.length === rows.length ? out : rows;
}
