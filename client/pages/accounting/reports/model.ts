/**
 * What the accounting report screens share (docs/design/accounting-ui.md section 8): the shapes the report API answers
 * with, how a screen's filters live on the URL, how an amount and a balance are written, and where a voucher opens.
 */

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
}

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
export const todayKey = (now: Date = new Date()): string => dayKey(now);
/** The first day of the month before `now`'s (ERPNext's default start of the general ledger). */
export const previousMonthStart = (now: Date = new Date()): string =>
  dayKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
export const yearStart = (now: Date = new Date()): string =>
  `${now.getFullYear()}-01-01`;

// ---- Filters on the URL ----

export type ReportKind = 'generalLedger' | 'partyLedger' | 'trialBalance';

export interface LedgerFilters {
  readonly from: string;
  readonly to: string;
  readonly accounts: readonly string[];
  readonly partyType: PartyType | '';
  readonly parties: readonly string[];
  readonly voucher: string;
  readonly costCenters: readonly string[];
  readonly groupBy: GroupBy;
  readonly showCancelled: boolean;
  readonly showOpeningEntries: boolean;
}

export interface TrialFilters {
  readonly from: string;
  readonly to: string;
  readonly costCenters: readonly string[];
  readonly showZeroValues: boolean;
  readonly showNetValues: boolean;
  readonly showOpeningEntries: boolean;
  readonly showUnclosedProfitLoss: boolean;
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
  now: Date = new Date(),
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
    costCenters: list(params.get('costCenters')),
    groupBy:
      kind === 'partyLedger'
        ? 'party'
        : group && GROUPS.includes(group)
          ? group
          : 'none',
    showCancelled: flag(params.get('showCancelled')),
    showOpeningEntries: flag(params.get('showOpeningEntries')),
  };
}

export function readTrialFilters(
  params: URLSearchParams,
  now: Date = new Date(),
): TrialFilters {
  return {
    from: day(params.get('from'), yearStart(now)),
    to: day(params.get('to'), todayKey(now)),
    costCenters: list(params.get('costCenters')),
    showZeroValues: flag(params.get('showZeroValues')),
    // Net (one side per balance) unless the URL turns it off, as ERPNext's `show_net_values` default.
    showNetValues: params.get('showNetValues') !== 'false',
    showOpeningEntries: flag(params.get('showOpeningEntries')),
    showUnclosedProfitLoss: flag(params.get('showUnclosedProfitLoss')),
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
    ...(filters.costCenters.length
      ? { costCenters: filters.costCenters.join(',') }
      : {}),
    ...(kind === 'generalLedger' ? { groupBy: filters.groupBy } : {}),
    ...(filters.showCancelled ? { showCancelled: 'true' } : {}),
    ...(filters.showOpeningEntries ? { showOpeningEntries: 'true' } : {}),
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
    ...(filters.showOpeningEntries ? { showOpeningEntries: 'true' } : {}),
    ...(filters.showUnclosedProfitLoss
      ? { showUnclosedProfitLoss: 'true' }
      : {}),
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
    else if (['accounts', 'parties', 'costCenters'].includes(name))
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

/** Rows a page asks for: the server's default is 200; this many keep one page light on a phone. */
export const PAGE_ROWS = 200;

/**
 * Where the choices of each party type come from: the accounting options, open to whoever may view the reports (the lists
 * the invoices' party fields use need the right to view invoices, which a person who only reads reports need not have).
 */
export const PARTY_SOURCE: Record<PartyType, string> = {
  customer: 'accounting/options/customer',
  supplier: 'accounting/options/supplier',
};

/**
 * The narrowest width of a ledger at which the table shows every column it must (date, voucher, text, three amounts and
 * the account, party and due columns the report has); narrower, the lines are cards.
 */
export function neededWidth(columns: {
  /** The account and party column: the account over the party's name. */
  readonly who: boolean;
  readonly due: boolean;
}): number {
  return 700 + (columns.who ? 180 : 0) + (columns.due ? 80 : 0);
}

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

/** First sight of the trial balance: the roots are open, so the accounts of the first level show. */
export const defaultOpen = (rows: readonly TrialRow[]): ReadonlySet<string> =>
  new Set(
    rows
      .filter((row) => row.isGroup && row.indent === 0)
      .map((row) => row.account),
  );
