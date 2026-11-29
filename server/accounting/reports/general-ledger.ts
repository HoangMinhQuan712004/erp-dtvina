import type { Knex } from 'knex';

import { numberOf } from '../posting-math.js';
import { DIMENSION_COLUMNS } from '../posting-types.js';
import {
  applyFinanceBook,
  financeBookCondition,
  type BookCondition,
  type BookFlavour,
  type FinanceBookFilters,
} from './finance-book.js';
import {
  applyDimensionFilters,
  dimensionFiltersOf,
  type DimensionFilters,
} from './dimension-filter.js';
import {
  GL,
  ReportError,
  clampLimit,
  costCentersWithChildren,
  dateOf,
  day,
  decodeCursor,
  encodeCursor,
  fiscalYearAt,
  lexical,
  loadAccounts,
  money,
  namesOf,
  partyNames,
  sumOf,
  text,
  withChildren,
  type AccountNode,
  type ReportContext,
  str,
  rowsOf,
} from './shared.js';

/**
 * The general ledger (`accounts/report/general_ledger/general_ledger.py`) over `gl_entries`, made to run on a ledger of millions of
 * lines: a page is one statement with a keyset (never an offset), the balance at the top of a page is one indexed sum, and the
 * totals are sums grouped on the indexes of the ledger, never a read of the rows.
 *
 * What it keeps from ERPNext: the three kinds of line (opening, the period, closing), the opening only when the report is
 * about one account or party (or grouped by them), the Profit and Loss accounts starting again at the fiscal year, opening-flag
 * lines counted into the opening unless "show opening entries", the opening and closing shown net on one side, the four
 * groupings (none, account, party, voucher consolidated), and a running balance that starts again at each group.
 * Deviations are in `.agents/rules/accounting.md`, "Báo cáo (B9)".
 */
export type LedgerGroupBy = 'none' | 'account' | 'party' | 'voucher';

export interface LedgerFilters extends DimensionFilters, FinanceBookFilters {
  readonly from: string;
  readonly to: string;
  /** Account ids; a group account means its whole branch. */
  readonly accounts?: readonly string[];
  readonly partyType?: string;
  readonly parties?: readonly string[];
  /** A voucher by id or by the number it shows. */
  readonly voucher?: string;
  readonly againstVoucher?: string;
  readonly costCenters?: readonly string[];
  readonly groupBy?: LedgerGroupBy;
  readonly showCancelled?: boolean;
  readonly showOpeningEntries?: boolean;
  /** An immutable ledger only: false hides the reversal lines of cancelled vouchers. */
  readonly showReversals?: boolean;
  /**
   * Leave out the lines of period closing vouchers, in the period and before it: what the Profit and Loss drill sends so the lines
   * add up to the statement (ERPNext's report reads the result before the closing; B16 part 2, step 0.4).
   */
  readonly excludeClosing?: boolean;
  /** Show the project and the dimensions of each line (the screen's `include_dimensions`); default: unless Accounts Settings disable it. */
  readonly includeDimensions?: boolean;
}

/**
 * The columns a ledger can be sorted by on the server (docs/design/table.md, "Tương tác cột": every data column sorts).
 * `date` ascending is the ledger's own order, the only one in which the running balance means anything.
 */
export const LEDGER_SORTS = [
  'date',
  'voucher',
  'remarks',
  'account',
  'party',
  'against',
  'due',
  'debit',
  'credit',
] as const;
export type LedgerSortKey = (typeof LEDGER_SORTS)[number];
export interface LedgerSort {
  readonly by: LedgerSortKey;
  readonly dir: 'asc' | 'desc';
}

export interface LedgerPageInput {
  readonly filters: LedgerFilters;
  readonly cursor?: string | undefined;
  readonly limit?: number | undefined;
  /**
   * The page by number, from 1. With `cursor` (the `nextCursor` of the page before) the page is one indexed statement; without,
   * the server finds the cursor of page `page` itself with one `OFFSET` on the ledger's key (docs/design/accounting-ui.md,
   * "Phân trang báo cáo bằng số trang"), up to `LEDGER_SKIP_MAX` lines deep.
   */
  readonly page?: number | undefined;
  /** Leave the count out (`total` 0): the export reads page after page and needs none. */
  readonly skipCount?: boolean | undefined;
  readonly sort?: LedgerSort | undefined;
}

/** How many lines the answer counts before it says "more than that" (`totalCapped`). */
export const LEDGER_TOTAL_CAP = 5000;
/** The deepest a page may start without a cursor: a page past it is `ACCOUNTING_REPORT_PAGE_TOO_DEEP`. */
export const LEDGER_SKIP_MAX = 20_000;

export interface Side {
  readonly debit: number;
  readonly credit: number;
}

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
  readonly costCenter: string | null;
  readonly costCenterName: string | null;
  /** The numbers of the other accounts of the voucher. */
  readonly against: string | null;
  readonly againstVoucherType: string | null;
  readonly againstVoucher: string | null;
  readonly againstVoucherNumber: string | null;
  /** The supplier's invoice number of the purchase invoice the line is for. */
  readonly billNo: string | null;
  readonly dueDate: string | null;
  readonly remarks: string | null;
  /** A reversal written when a voucher was cancelled in an immutable ledger (the original line stays). */
  readonly reversal: boolean;
  readonly isOpening: boolean;
  readonly isCancelled: boolean;
  readonly debit: number;
  readonly credit: number;
  /** Debit minus credit so far in the group (the whole report when it is not grouped), the opening included. */
  readonly balance: number;
  /** The group the row belongs to (`LedgerGroup.key`), null when the report is not grouped. */
  readonly group: string | null;
  /** How many ledger lines a consolidated row stands for. */
  readonly lines: number;
  /** The project and the five dimensions of the line, when the report includes them (a consolidated row has none). */
  readonly project?: string | null;
  readonly dimensions?: readonly (string | null)[];
}

export interface LedgerGroup {
  readonly key: string;
  readonly account: string | null;
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly opening: Side;
  readonly total: Side;
  readonly closing: Side;
  /** The page opens in the middle of this group: its head is drawn again with "(tiếp)" and has no opening line. */
  readonly continued: boolean;
}

export interface LedgerResult {
  readonly from: string;
  readonly to: string;
  readonly groupBy: LedgerGroupBy;
  /** Whether the opening was counted (the report is about an account or a party, or grouped by one). */
  readonly openingCounted: boolean;
  /** Of the whole report, not of the page: the same on every page, so the strip above the table never moves. */
  readonly summary: { opening: Side; total: Side; closing: Side } | null;
  readonly groups: readonly LedgerGroup[];
  readonly rows: readonly LedgerRow[];
  readonly nextCursor: string | null;
  /** The cursor of the page before (null on page 1 and 2: page 1 has none). */
  readonly prevCursor: string | null;
  /** The page this is, from 1. */
  readonly page: number;
  /** How many lines (rows, in a voucher grouping) the report has, up to `LEDGER_TOTAL_CAP`. */
  readonly total: number;
  /** The report has more than `total`: the footer then says "Trang N" with no "/ M". */
  readonly totalCapped: boolean;
  /**
   * The sort the page was read in, or null for the ledger's own order (date, ascending). Under any other sort the
   * running balance is not worked out (every row's `balance` is 0): it only means something in the date order.
   */
  readonly sort: LedgerSort | null;
}

export interface Plan {
  readonly ctx: ReportContext;
  readonly from: string;
  readonly to: string;
  readonly accounts: readonly string[] | null;
  readonly partyType: string | null;
  readonly parties: readonly string[];
  readonly voucher: string | null;
  readonly againstVoucher: string | null;
  readonly costCenters: readonly string[] | null;
  /** The project and dimension filters. */
  readonly dimensions: DimensionFilters;
  /** B17: what the finance book filter lets through (null: every line). */
  readonly book: BookCondition | null;
  /** The lines carry `project` and `dimensions`. */
  readonly includeDimensions: boolean;
  readonly groupBy: LedgerGroupBy;
  readonly showCancelled: boolean;
  readonly showOpening: boolean;
  /**
   * The ledger is immutable (`enable_immutable_ledger`): a cancel leaves the entry and adds a reversal dated the day of the cancel,
   * so the voucher-consolidated report must not add the two together (general_ledger.py:526, :621 add `creation` to the key).
   */
  readonly immutable: boolean;
  readonly excludeClosingInPeriod: boolean;
  readonly excludeClosingInOpening: boolean;
  /** In an immutable ledger, show the reversal lines (default); false leaves them out. */
  readonly showReversals: boolean;
  /** The opening is counted for every line before `from` (an account or a party is chosen, or grouped by one). */
  readonly scope: boolean;
  readonly yearStart: string | null;
  readonly profitLoss: readonly string[];
  readonly chart: readonly AccountNode[];
}

/** The order of a page: by day, then by the number the voucher shows, then in the order its lines were written. */
const VSORT = 'COALESCE(voucher_number, voucher_no)';
/**
 * The date of a line qualified by its table: the select list names the date `posting_date` as text, and ORDER BY and the keyset
 * would read that output column, not the date, and sort with no help from the index.
 */
const PDATE = 'gl_entries.posting_date';
const LINE_KEY = [PDATE, VSORT, 'sort', 'id'] as const;
/** What a reversal line's remarks begin with (posting.ts writes it on cancel). */
export const REVERSAL_REMARKS = 'On cancellation of ';
/** The key of a voucher-consolidated row; an immutable ledger adds the line's own `id`, which no two lines share (see `Plan.immutable`). */
const voucherKey = (plan: Plan): readonly string[] =>
  plan.immutable ? [...VOUCHER_KEY, 'id'] : VOUCHER_KEY;
const VOUCHER_KEY = [
  PDATE,
  VSORT,
  'voucher_type',
  'voucher_no',
  'account',
  "COALESCE(party_type, '')",
  "COALESCE(party, '')",
] as const;

/** A sort other than the ledger's own order (date, ascending), which is the only one with a running balance. */
const customSortOf = (sort: LedgerSort | undefined): LedgerSort | null =>
  sort && !(sort.by === 'date' && sort.dir === 'asc') ? sort : null;

/** What each sortable column orders by, written so a missing value sorts as an empty one (a keyset needs non-null keys). */
function sortExpression(
  ctx: ReportContext,
  key: LedgerSortKey,
  consolidated: boolean,
): string {
  switch (key) {
    case 'date':
      return PDATE;
    case 'voucher':
      return VSORT;
    case 'account':
      return "COALESCE((SELECT a.account_number FROM accounts a WHERE a.id = gl_entries.account), '')";
    case 'debit':
      return consolidated ? 'SUM(debit)' : 'debit';
    case 'credit':
      return consolidated ? 'SUM(credit)' : 'credit';
    case 'remarks':
      return "COALESCE(remarks, '')";
    case 'party':
      return "COALESCE((SELECT c.name FROM customers c WHERE gl_entries.party_type = 'customer' AND c.id = gl_entries.party), (SELECT s.name FROM suppliers s WHERE gl_entries.party_type = 'supplier' AND s.id = gl_entries.party), '')";
    case 'against':
      // The lowest account number among the counter accounts (the column holds their ids, comma-joined).
      return "COALESCE((SELECT MIN(a.account_number) FROM accounts a WHERE gl_entries.against LIKE '%' || a.id || '%'), '')";
    case 'due':
      return `COALESCE(${dateOf(ctx, 'due_date')}, '')`;
  }
}

const NUMERIC_SORTS: readonly LedgerSortKey[] = ['debit', 'credit'];

/** The columns a voucher-consolidated report can sort by: the ones its rows have. */
const CONSOLIDATED_SORTS: readonly LedgerSortKey[] = [
  'date',
  'voucher',
  'account',
  'debit',
  'credit',
];

/**
 * The rows after a key when the ledger is sorted by `expression` (a keyset over the sort value and then the ledger's own
 * key, which breaks ties and keeps the order total): `(E > v) OR (E = v AND key > k)`, with `<` first for a descending sort.
 */
function afterSorted(
  expression: string,
  dir: 'asc' | 'desc',
  value: unknown,
  columns: readonly string[],
  keys: readonly unknown[],
): { sql: string; bindings: unknown[] } {
  const tail = lexical(columns, keys, true);
  return {
    sql: `(${expression} ${dir === 'asc' ? '>' : '<'} ? OR (${expression} = ? AND ${tail.sql}))`,
    bindings: [value, value, ...tail.bindings],
  };
}

/** The value the sort column had on a fetched row, as a cursor keeps it. */
function sortValueOf(sort: LedgerSort, row: Record<string, unknown>): unknown {
  if (NUMERIC_SORTS.includes(sort.by)) return numberOf(row.sortv);
  // PostgreSQL answers a date as a local `Date`; the keyset compares the day text.
  return sort.by === 'date'
    ? (day(row.sortv) ?? str(row.sortv))
    : str(row.sortv);
}

const accountKeyOf = (account: string): string => `a:${account}`;
const partyKeyOf = (type: string, party: string): string =>
  `p:${type}:${party}`;

/** What a caller that is not the ledger itself (the trial balance) sets by hand. */
export interface PlanOverrides {
  /** Count every line before the start into the opening, whatever the filters. */
  readonly scope?: boolean;
  /** Leave the Profit and Loss lines of an earlier year in the opening (`show_unclosed_fy_pl_balances`). */
  readonly keepEarlierProfitLoss?: boolean;
  /** The start of the fiscal year the report is for, when it is not the one that holds `from`. */
  readonly yearStart?: string;
  /** `with_period_closing_entry_for_current_period` off: the lines a period closing voucher wrote do not count in the period. */
  readonly excludeClosingInPeriod?: boolean;
  /** `with_period_closing_entry_for_opening` off: they do not count in the opening either. */
  readonly excludeClosingInOpening?: boolean;
  /** Which report's finance book condition is followed (default: the general ledger's). */
  readonly bookFlavour?: BookFlavour;
}

export async function planLedger(
  ctx: ReportContext,
  filters: LedgerFilters,
  overrides: PlanOverrides = {},
): Promise<Plan> {
  if (filters.from > filters.to)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'from',
    );
  const chart = await loadAccounts(ctx);
  let accounts: string[] | null = null;
  if (filters.accounts?.length) {
    for (const id of filters.accounts)
      if (!chart.some((node) => node.id === id))
        throw new ReportError(
          'ACCOUNTING_REPORT_ACCOUNT_NOT_FOUND',
          `The account ${id} does not exist.`,
          400,
          'accounts',
        );
    accounts = withChildren(chart, filters.accounts);
  }
  const costCenters = filters.costCenters?.length
    ? await costCentersWithChildren(ctx, filters.costCenters)
    : null;
  const groupBy = filters.groupBy ?? 'none';
  const parties = [...(filters.parties ?? [])];
  const year = await fiscalYearAt(ctx, filters.from);
  const settings = (await rowsOf(
    ctx.knex('account_settings').select('enable_immutable_ledger', 'disable_include_dimensions').limit(1),
  ))[0];
  const immutable = settings?.enable_immutable_ledger === true || settings?.enable_immutable_ledger === 1;
  const dimensionsOff =
    settings?.disable_include_dimensions === true ||
    settings?.disable_include_dimensions === 1;
  return {
    ctx,
    from: filters.from,
    to: filters.to,
    accounts,
    partyType: filters.partyType ?? null,
    parties,
    voucher: filters.voucher?.trim() || null,
    againstVoucher: filters.againstVoucher?.trim() || null,
    costCenters,
    dimensions: dimensionFiltersOf(filters),
    book: await financeBookCondition(ctx, filters, overrides.bookFlavour ?? 'ledger'),
    includeDimensions: filters.includeDimensions ?? !dimensionsOff,
    groupBy,
    showCancelled: filters.showCancelled === true,
    showOpening: filters.showOpeningEntries === true,
    immutable,
    excludeClosingInPeriod:
      overrides.excludeClosingInPeriod === true ||
      filters.excludeClosing === true,
    excludeClosingInOpening:
      overrides.excludeClosingInOpening === true ||
      filters.excludeClosing === true,
    showReversals: filters.showReversals !== false,
    scope:
      overrides.scope ??
      (accounts !== null ||
        parties.length > 0 ||
        groupBy === 'account' ||
        groupBy === 'party'),
    yearStart: overrides.yearStart ?? year?.start ?? null,
    profitLoss: overrides.keepEarlierProfitLoss
      ? []
      : chart
          .filter((node) => node.reportType === 'profitAndLoss')
          .map((node) => node.id),
    chart,
  };
}

/** The filters of the report that hold for every line, before the date. */
function applyBase(query: Knex.QueryBuilder, plan: Plan): Knex.QueryBuilder {
  if (!plan.showCancelled) query.where('is_cancelled', false);
  if (plan.immutable && !plan.showReversals)
    query.where(function () {
      this.whereNull('remarks').orWhere('remarks', 'not like', `${REVERSAL_REMARKS}%`);
    });
  if (plan.accounts) query.whereIn('account', [...plan.accounts]);
  if (plan.partyType) query.where('party_type', plan.partyType);
  if (plan.parties.length) query.whereIn('party', [...plan.parties]);
  if (plan.costCenters) query.whereIn('cost_center', [...plan.costCenters]);
  applyDimensionFilters(query, plan.dimensions);
  applyFinanceBook(query, plan.book);
  if (plan.voucher) {
    const value = plan.voucher;
    query.where(function () {
      this.where('voucher_no', value).orWhere('voucher_number', value);
    });
  }
  if (plan.againstVoucher) {
    const value = plan.againstVoucher;
    query.where(function () {
      this.where('against_voucher', value);
    });
  }
  if (plan.groupBy === 'party') {
    query.whereNotNull('party');
    if (!plan.partyType) query.whereIn('party_type', ['customer', 'supplier']);
  }
  return query;
}

/** The lines of the period, by the day (an opening-flag line is in it unless it moves to the opening). */
function inPeriod(query: Knex.QueryBuilder, plan: Plan): Knex.QueryBuilder {
  query
    .where('posting_date', '>=', plan.from)
    .where('posting_date', '<=', plan.to);
  if (plan.excludeClosingInPeriod)
    query.whereNot('voucher_type', 'periodClosingVoucher');
  return query;
}

export interface Sums {
  preD: number;
  preC: number;
  perD: number;
  perC: number;
  perN: number;
  flD: number;
  flC: number;
  flN: number;
}
export const emptySums = (): Sums => ({
  preD: 0,
  preC: 0,
  perD: 0,
  perC: 0,
  perN: 0,
  flD: 0,
  flC: 0,
  flN: 0,
});

interface SumOptions {
  /** Group the sums by these columns; none for one total. */
  readonly group: readonly string[];
  /** Only the lines of one group. */
  readonly only?: (query: Knex.QueryBuilder) => void;
  /** Only the period lines up to and including this key (the top of a page). */
  readonly upTo?: { columns: readonly string[]; values: readonly unknown[] };
}

const keyOf = (row: Record<string, unknown>, group: readonly string[]) =>
  group.map((column) => str(row[column] ?? '')).join('\u0001');

/**
 * The three sums that make the opening and the period (`get_accountwise_gle`): the lines before the start (all of them when the
 * report is about an account or a party, the opening-flag ones otherwise, never a Profit and Loss line of an earlier year), the
 * lines of the period, and the opening-flag lines of the period, which move into the opening unless they are shown. Each is one
 * grouped statement on the date indexes; the PostgreSQL covering index answers them without reading the table.
 */
export async function sumsOf(
  plan: Plan,
  options: SumOptions,
): Promise<Map<string, Sums>> {
  const { knex } = plan.ctx;
  const group = options.group;
  const select = (query: Knex.QueryBuilder) => {
    for (const column of group) query.select(column).groupBy(column);
    return query.sum({ d: 'debit', c: 'credit' }).count({ n: '*' });
  };
  const start = (): Knex.QueryBuilder => {
    const query = applyBase(knex(GL), plan);
    options.only?.(query);
    return select(query);
  };
  const result = new Map<string, Sums>();
  const at = (row: Record<string, unknown>): Sums => {
    const key = keyOf(row, group);
    let found = result.get(key);
    if (!found) result.set(key, (found = emptySums()));
    return found;
  };
  const limit = (query: Knex.QueryBuilder) => {
    if (options.upTo) {
      const cond = lexical(options.upTo.columns, options.upTo.values, false);
      query.whereRaw(cond.sql, cond.bindings as Knex.RawBinding[]);
    }
    return query;
  };

  const pre = start().where('posting_date', '<', plan.from);
  if (plan.yearStart && plan.profitLoss.length) {
    const { yearStart, profitLoss } = plan;
    // A Profit and Loss line of an earlier year was closed with its year: it is not an opening (`pl_accounts`).
    pre.whereNot(function () {
      this.where('posting_date', '<', yearStart).whereIn('account', [
        ...profitLoss,
      ]);
    });
  }
  if (!plan.scope) pre.where('is_opening', true);
  if (plan.excludeClosingInOpening)
    pre.whereNot('voucher_type', 'periodClosingVoucher');
  // The opening is the same whatever page is on top, so the sum up to a key leaves it out.
  if (!options.upTo)
    for (const row of (await pre) as Record<string, unknown>[]) {
      const sums = at(row);
      sums.preD += sumOf(row.d);
      sums.preC += sumOf(row.c);
    }
  for (const row of (await limit(inPeriod(start(), plan))) as Record<
    string,
    unknown
  >[]) {
    const sums = at(row);
    sums.perD += sumOf(row.d);
    sums.perC += sumOf(row.c);
    sums.perN += numberOf(row.n);
  }
  if (!plan.showOpening)
    for (const row of (await limit(
      inPeriod(start(), plan).where('is_opening', true),
    )) as Record<string, unknown>[]) {
      const sums = at(row);
      sums.flD += sumOf(row.d);
      sums.flC += sumOf(row.c);
      sums.flN += numberOf(row.n);
    }
  return result;
}

export const net = (debit: number, credit: number): Side => {
  const balance = money(debit - credit);
  return balance >= 0
    ? { debit: balance, credit: 0 }
    : { debit: 0, credit: money(-balance) };
};

/** An opening line is shown net on one side, as ERPNext's (`update_value_in_dict(..., show_net_values=True)`). */
export function split(sums: Sums, plan: Plan) {
  const moved = plan.showOpening
    ? { d: 0, c: 0 }
    : { d: sums.flD, c: sums.flC };
  const openingDebit = sums.preD + moved.d;
  const openingCredit = sums.preC + moved.c;
  const total = {
    debit: money(sums.perD - moved.d),
    credit: money(sums.perC - moved.c),
  };
  const periodLines = sums.perN - (plan.showOpening ? 0 : sums.flN);
  const opening = net(openingDebit, openingCredit);
  const closing = net(openingDebit + total.debit, openingCredit + total.credit);
  return { opening, total, closing, periodLines };
}

const SELECT = [
  'id',
  'account',
  'party_type',
  'party',
  'cost_center',
  'voucher_type',
  'voucher_no',
  'voucher_number',
  'voucher_subtype',
  'against',
  'against_voucher_type',
  'against_voucher',
  'remarks',
  'is_opening',
  'is_cancelled',
  'debit',
  'credit',
  'sort',
] as const;

interface Enriched {
  readonly accounts: Map<string, AccountNode>;
  readonly parties: Map<string, string>;
  readonly costCenters: Map<string, Record<string, unknown>>;
  readonly againstNumbers: Map<string, string>;
  readonly billNos: Map<string, string>;
}

/** Everything a page needs to name its lines, in one statement for each kind of name. */
async function enrich(
  plan: Plan,
  rows: readonly Record<string, unknown>[],
): Promise<Enriched> {
  const { ctx } = plan;
  const accounts = new Map(plan.chart.map((node) => [node.id, node]));
  const parties = await partyNames(
    ctx,
    rows.map((row) => ({
      partyType: text(row.party_type),
      party: text(row.party),
    })),
  );
  const costCenters = await namesOf(
    ctx,
    'cost_centers',
    rows.map((row) => text(row.cost_center)),
  );
  const against = [
    ...new Set(
      rows.flatMap((row) =>
        row.against_voucher ? [str(row.against_voucher)] : [],
      ),
    ),
  ];
  const againstNumbers = new Map<string, string>();
  const billNos = new Map<string, string>();
  for (let at = 0; at < against.length; at += 500) {
    const chunk = against.slice(at, at + 500);
    const numbers = await rowsOf(
      ctx
        .knex(GL)
        .select('voucher_no')
        .min({ number: 'voucher_number' })
        .whereIn('voucher_no', chunk)
        .groupBy('voucher_no'),
    );
    for (const row of numbers)
      if (row.number) againstNumbers.set(str(row.voucher_no), str(row.number));
  }
  const purchaseIds = [
    ...new Set([
      ...against,
      ...rows.flatMap((row) =>
        row.voucher_type === 'purchaseInvoice' ? [str(row.voucher_no)] : [],
      ),
    ]),
  ];
  for (let at = 0; at < purchaseIds.length; at += 500) {
    const bills = await rowsOf(
      ctx
        .knex('purchase_invoices')
        .select('id', 'bill_no')
        .whereIn('id', purchaseIds.slice(at, at + 500))
        .whereNotNull('bill_no'),
    );
    for (const row of bills)
      if (row.bill_no) billNos.set(str(row.id), str(row.bill_no));
  }
  return { accounts, parties, costCenters, againstNumbers, billNos };
}

function lineOf(
  row: Record<string, unknown>,
  named: Enriched,
  balance: number,
  group: string | null,
  dueDate: string | null,
): LedgerRow {
  const account = named.accounts.get(str(row.account));
  const partyType = text(row.party_type);
  const party = text(row.party);
  const cost = row.cost_center
    ? named.costCenters.get(str(row.cost_center))
    : undefined;
  const againstVoucher = text(row.against_voucher);
  const voucherNo = str(row.voucher_no);
  const against = text(row.against)
    ? str(row.against)
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((id) => named.accounts.get(id)?.number ?? id)
        .join(', ')
    : null;
  return {
    id: str(row.id),
    postingDate: str(row.posting_date),
    account: str(row.account),
    accountNumber: account?.number ?? null,
    accountName: account?.name ?? null,
    partyType,
    party,
    partyName:
      partyType && party
        ? (named.parties.get(`${partyType}:${party}`) ?? null)
        : null,
    voucherType: str(row.voucher_type),
    voucherNo,
    voucherNumber: text(row.voucher_number),
    voucherSubtype: text(row.voucher_subtype),
    costCenter: text(row.cost_center),
    costCenterName: cost ? str(cost.name) : null,
    against,
    againstVoucherType: text(row.against_voucher_type),
    againstVoucher,
    againstVoucherNumber: againstVoucher
      ? (named.againstNumbers.get(againstVoucher) ?? null)
      : null,
    billNo:
      (againstVoucher ? named.billNos.get(againstVoucher) : undefined) ??
      (row.voucher_type === 'purchaseInvoice'
        ? named.billNos.get(voucherNo)
        : undefined) ??
      null,
    dueDate,
    remarks: row.remarks ? str(row.remarks).slice(0, 500) : null,
    reversal: str(row.remarks).startsWith(REVERSAL_REMARKS),
    isOpening: Boolean(row.is_opening) && row.is_opening !== '0',
    isCancelled: Boolean(row.is_cancelled) && row.is_cancelled !== '0',
    debit: sumOf(row.debit),
    credit: sumOf(row.credit),
    balance: money(balance),
    group,
    lines: numberOf(row.lines ?? 1),
    ...(row.dimension1 !== undefined || row.project !== undefined
      ? {
          project: text(row.project),
          dimensions: DIMENSION_COLUMNS.map((column) => text(row[column])),
        }
      : {}),
  };
}

/** The columns of a page of lines; the date is text. */
function lineSelect(plan: Plan): (string | Knex.Raw)[] {
  const { knex } = plan.ctx;
  return [
    ...SELECT,
    knex.raw(`${dateOf(plan.ctx, 'posting_date')} as posting_date`),
    knex.raw(`${dateOf(plan.ctx, 'due_date')} as due_date`),
    knex.raw(`${VSORT} as vsort`),
    ...(plan.includeDimensions ? ['project', ...DIMENSION_COLUMNS] : []),
  ];
}

interface LineCursor {
  /** The group the last row of the previous page was in. */
  g?: string;
  k: unknown[];
  /** The value of the sort column on that row, when the page was sorted. */
  s?: unknown;
}

const lineKeyOf = (row: Record<string, unknown>): unknown[] => [
  str(row.posting_date),
  str(row.vsort),
  numberOf(row.sort),
  str(row.id),
];

interface GroupInfo {
  readonly key: string;
  readonly account: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly opening: Side;
  readonly total: Side;
  readonly closing: Side;
  readonly label: string;
  /** Lines the group has in the period (an opening line counts only when openings are shown). */
  readonly lines: number;
  readonly order: number;
}

/**
 * What one request asks of the same plan more than once (the groups, their line counts, the figures of the whole report) is
 * computed once: a grouped page 3 asked for two cursors and then the page itself, each of which re-ran the same grouped sums.
 * Keyed by the plan object, which lives for one request, so nothing outlives it.
 */
const memo = new WeakMap<Plan, Map<string, Promise<unknown>>>();
function once<T>(plan: Plan, key: string, build: () => Promise<T>): Promise<T> {
  let mine = memo.get(plan);
  if (!mine) {
    mine = new Map();
    memo.set(plan, mine);
  }
  const held = mine.get(key);
  if (held) return held as Promise<T>;
  const made = build();
  mine.set(key, made);
  // A failure is not kept: the next ask runs it again.
  made.catch(() => mine.delete(key));
  return made;
}

/** The sums of every group of a grouped report: one set of statements a request, shared by the groups and the whole report. */
function groupSums(plan: Plan): Promise<Map<string, Sums>> {
  return once(plan, 'sums', () =>
    sumsOf(plan, {
      group: plan.groupBy === 'account' ? ['account'] : ['party_type', 'party'],
    }),
  );
}

/** The figures of the whole grouped report, added up from its groups (the groups cover every line), so no second pass over the period. */
async function wholeOfGroups(plan: Plan): Promise<Sums> {
  const whole = emptySums();
  for (const sums of (await groupSums(plan)).values())
    for (const key of Object.keys(whole) as (keyof Sums)[])
      whole[key] += sums[key];
  return whole;
}

/** The groups that have a line in the period, in the order they are shown (accounts as the chart, parties by name). */
function groupsOf(plan: Plan): Promise<GroupInfo[]> {
  return once(plan, 'groups', () => buildGroups(plan));
}

async function buildGroups(plan: Plan): Promise<GroupInfo[]> {
  const byAccount = plan.groupBy === 'account';
  const sums = await groupSums(plan);
  const order = new Map(plan.chart.map((node, index) => [node.id, index]));
  const labels = new Map<string, string>();
  const shown: GroupInfo[] = [];
  const pairs: { partyType: string | null; party: string | null }[] = [];
  for (const [key] of sums)
    if (!byAccount) {
      const [partyType, party] = key.split('\u0001');
      pairs.push({ partyType, party });
    }
  const names = byAccount
    ? new Map<string, string>()
    : await partyNames(plan.ctx, pairs);
  for (const [key, value] of sums) {
    const parts = key.split('\u0001');
    const made = split(value, plan);
    if (made.periodLines <= 0) continue;
    const account = byAccount ? parts[0] : null;
    const partyType = byAccount ? null : parts[0];
    const party = byAccount ? null : parts[1];
    const label = byAccount
      ? (plan.chart.find((node) => node.id === account)?.number ?? parts[0])
      : (names.get(`${partyType}:${party}`) ?? str(party));
    labels.set(key, label);
    shown.push({
      key: byAccount ? accountKeyOf(parts[0]) : partyKeyOf(parts[0], parts[1]),
      account,
      partyType,
      party,
      opening: made.opening,
      total: made.total,
      closing: made.closing,
      label,
      lines: made.periodLines,
      order: byAccount ? (order.get(parts[0]) ?? 0) : 0,
    });
  }
  return shown.sort((a, b) =>
    plan.groupBy === 'account'
      ? a.order - b.order
      : `${a.partyType}`.localeCompare(`${b.partyType}`) ||
        a.label.localeCompare(b.label, 'vi') ||
        str(a.party).localeCompare(str(b.party)),
  );
}

function groupOnly(group: GroupInfo) {
  return (query: Knex.QueryBuilder) => {
    if (group.account) query.where('account', group.account);
    else query.where('party_type', group.partyType).where('party', group.party);
  };
}

type LedgerCore = Omit<
  LedgerResult,
  'page' | 'prevCursor' | 'total' | 'totalCapped'
>;

/** One page of the general ledger. */
export async function generalLedger(
  ctx: ReportContext,
  input: LedgerPageInput,
): Promise<LedgerResult> {
  const plan = await planLedger(ctx, input.filters);
  const limit = clampLimit(input.limit);
  const page = Math.max(1, Math.trunc(input.page ?? 1));
  const sort = customSortOf(input.sort);
  // A cursor in hand is the cheap way to the page; without one the server finds where page N starts.
  let cursor = input.cursor;
  // The cursor of the page before is only worked out for a jump (a link, a typed page number): a person turning pages has it
  // already, from the answers before this one, and a locate is a sort of the whole period.
  let prevCursor: string | null = null;
  if (!cursor && page > 1) {
    if (plan.groupBy === 'none' && page >= 3) {
      const both = await locateTwo(plan, sort, (page - 2) * limit, limit);
      if (both.page === null) return emptyPage(plan, sort, page);
      cursor = both.page;
      prevCursor = both.previous;
    } else {
      const found = await locate(plan, sort, (page - 1) * limit);
      if (found === null) return emptyPage(plan, sort, page);
      cursor = found;
      prevCursor =
        page >= 3 ? await locate(plan, sort, (page - 2) * limit) : null;
    }
  }
  const run = { ...input, cursor };
  const core: LedgerCore =
    plan.groupBy === 'voucher'
      ? await consolidated(plan, run, limit)
      : plan.groupBy === 'none'
        ? await ungrouped(plan, run, limit)
        : await grouped(plan, run, limit);
  const counted = input.skipCount
    ? { total: 0, totalCapped: false }
    : await countRows(plan);
  return { ...core, page, prevCursor, ...counted };
}

/** The page asked for is past the last line: no rows, but the figures of the report still stand. */
async function emptyPage(
  plan: Plan,
  sort: LedgerSort | null,
  page: number,
): Promise<LedgerResult> {
  const whole = (await sumsOf(plan, { group: [] })).get('') ?? emptySums();
  const all = split(whole, plan);
  return {
    from: plan.from,
    to: plan.to,
    groupBy: plan.groupBy,
    openingCounted: plan.scope,
    summary: { opening: all.opening, total: all.total, closing: all.closing },
    groups: [],
    rows: [],
    nextCursor: null,
    prevCursor: null,
    page,
    total: 0,
    totalCapped: false,
    sort,
  };
}

/** The lines of the period in the ledger's key order (or the sort's), without a limit: a page, a locate and a count share it. */
function lineQuery(
  plan: Plan,
  sort: LedgerSort | null,
  lean = false,
): { query: Knex.QueryBuilder; expression: string | null } {
  const { knex } = plan.ctx;
  const query = inPeriod(applyBase(knex(GL), plan), plan).select(
    lean
      ? [
          knex.raw(`${dateOf(plan.ctx, 'posting_date')} as posting_date`),
          knex.raw(`${VSORT} as vsort`),
          'sort',
          'id',
        ]
      : lineSelect(plan),
  );
  const expression = sort ? sortExpression(plan.ctx, sort.by, false) : null;
  if (sort && expression)
    query
      .select(knex.raw(`${expression} as sortv`))
      .orderByRaw(`${expression} ${sort.dir}`);
  query.orderByRaw(PDATE).orderByRaw(VSORT).orderBy('sort').orderBy('id');
  if (!plan.showOpening) query.where('is_opening', false);
  return { query, expression };
}

/** The voucher-consolidated rows of the period, in the key order (or the sort's), without a limit. */
function voucherQuery(
  plan: Plan,
  sort: LedgerSort | null,
  lean = false,
): { query: Knex.QueryBuilder; expression: string | null } {
  const { knex } = plan.ctx;
  const query = inPeriod(applyBase(knex(GL), plan), plan).select(
    knex.raw(`${dateOf(plan.ctx, 'posting_date')} as posting_date`),
    knex.raw(`${VSORT} as vsort`),
    'voucher_type',
    'voucher_no',
    'account',
    knex.raw("COALESCE(party_type, '') as party_type"),
    knex.raw("COALESCE(party, '') as party"),
  );
  if (plan.immutable) query.select('id').groupBy('id');
  if (!lean)
    query
      .min({ voucher_number: 'voucher_number' })
      .sum({ debit: 'debit', credit: 'credit' })
      .count({ lines: '*' });
  query.groupBy(
    'posting_date',
    knex.raw(VSORT),
    'voucher_type',
    'voucher_no',
    'account',
    knex.raw("COALESCE(party_type, '')"),
    knex.raw("COALESCE(party, '')"),
  );
  const expression = sort ? sortExpression(plan.ctx, sort.by, true) : null;
  if (sort && expression)
    query
      .select(knex.raw(`${expression} as sortv`))
      .orderByRaw(`${expression} ${sort.dir}`);
  query
    .orderByRaw(PDATE)
    .orderByRaw(VSORT)
    .orderBy('voucher_type')
    .orderBy('voucher_no')
    .orderBy('account')
    .orderByRaw("COALESCE(party_type, '')")
    .orderByRaw("COALESCE(party, '')");
  if (plan.immutable) query.orderBy('id');
  if (!plan.showOpening) query.where('is_opening', false);
  return { query, expression };
}

const voucherKeyOf = (
  row: Record<string, unknown>,
  plan: Plan,
): unknown[] => [
  str(row.posting_date),
  str(row.vsort),
  str(row.voucher_type),
  str(row.voucher_no),
  str(row.account),
  str(row.party_type),
  str(row.party),
  ...(plan.immutable ? [str(row.id)] : []),
];

/**
 * The cursor that opens the page after the first `skip` rows: the key of row number `skip` (the last row of the page before),
 * found with one `OFFSET skip-1 LIMIT 1` on the key columns alone, in the order of the page. `null` when the report has no such
 * row; `ACCOUNTING_REPORT_PAGE_TOO_DEEP` past `LEDGER_SKIP_MAX`.
 */
async function locate(
  plan: Plan,
  sort: LedgerSort | null,
  skip: number,
): Promise<string | null> {
  if (skip <= 0) return null;
  if (skip > LEDGER_SKIP_MAX)
    throw new ReportError(
      'ACCOUNTING_REPORT_PAGE_TOO_DEEP',
      'The page is too deep. Narrow the period or export the report.',
      400,
      'page',
      { max: LEDGER_SKIP_MAX },
    );
  if (plan.groupBy === 'voucher') {
    if (sort && !CONSOLIDATED_SORTS.includes(sort.by)) return null;
    const { query } = voucherQuery(plan, sort, true);
    const [row] = (await query.offset(skip - 1).limit(1)) as Record<
      string,
      unknown
    >[];
    return row
      ? encodeCursor({
          k: voucherKeyOf(row, plan),
          ...(sort ? { s: sortValueOf(sort, row) } : {}),
        })
      : null;
  }
  if (plan.groupBy === 'none') {
    const { query } = lineQuery(plan, sort, true);
    const [row] = (await query.offset(skip - 1).limit(1)) as Record<
      string,
      unknown
    >[];
    return row
      ? encodeCursor({
          k: lineKeyOf(row),
          ...(sort ? { s: sortValueOf(sort, row) } : {}),
        })
      : null;
  }
  // Grouped: the lines of each group in the order of the groups, so the count of each group says which one holds the row.
  let before = 0;
  for (const group of await groupsOf(plan)) {
    const lines = group.lines;
    if (skip <= before + lines) {
      const { query } = lineQuery(plan, sort, true);
      groupOnly(group)(query);
      const [row] = (await query.offset(skip - before - 1).limit(1)) as Record<
        string,
        unknown
      >[];
      return row
        ? encodeCursor({
            g: group.key,
            k: lineKeyOf(row),
            ...(sort ? { s: sortValueOf(sort, row) } : {}),
          })
        : null;
    }
    before += lines;
  }
  return null;
}

/**
 * The cursors of two pages in one statement, for an ungrouped ledger: the key of row number `skip` and of row `skip + limit`
 * (the last rows of the page before the one asked for and of the page before that), one `OFFSET` and `limit + 1` keys, so the
 * period is sorted once and not twice.
 */
async function locateTwo(
  plan: Plan,
  sort: LedgerSort | null,
  skip: number,
  limit: number,
): Promise<{ previous: string | null; page: string | null }> {
  if (skip + limit > LEDGER_SKIP_MAX)
    throw new ReportError(
      'ACCOUNTING_REPORT_PAGE_TOO_DEEP',
      'The page is too deep. Narrow the period or export the report.',
      400,
      'page',
      { max: LEDGER_SKIP_MAX },
    );
  const { query } = lineQuery(plan, sort, true);
  const rows = (await query.offset(skip - 1).limit(limit + 1)) as Record<
    string,
    unknown
  >[];
  const cursorOf = (row: Record<string, unknown> | undefined): string | null =>
    row
      ? encodeCursor({
          k: lineKeyOf(row),
          ...(sort ? { s: sortValueOf(sort, row) } : {}),
        })
      : null;
  return { previous: cursorOf(rows[0]), page: cursorOf(rows[limit]) };
}

/** How many rows the report has, counting no further than `LEDGER_TOTAL_CAP` (the page's own footer needs no more). */
async function countRows(
  plan: Plan,
): Promise<{ total: number; totalCapped: boolean }> {
  const { knex } = plan.ctx;
  let inner: Knex.QueryBuilder;
  if (plan.groupBy === 'voucher') {
    inner = inPeriod(applyBase(knex(GL), plan), plan)
      .select(knex.raw('1 as one'))
      .groupBy(
        'posting_date',
        knex.raw(VSORT),
        'voucher_type',
        'voucher_no',
        'account',
        knex.raw("COALESCE(party_type, '')"),
        knex.raw("COALESCE(party, '')"),
      );
  } else {
    // Ordered by the date so the count stops early on an index in key order, and not on a sequential scan that happens to meet
    // its first 5 001 lines (which it would, until the table grows past the part of it the period covers).
    inner = inPeriod(applyBase(knex(GL), plan), plan)
      .select(knex.raw('1 as one'))
      .orderByRaw(PDATE);
  }
  if (!plan.showOpening) inner.where('is_opening', false);
  inner.limit(LEDGER_TOTAL_CAP + 1);
  const [row] = (await knex
    .count({ n: '*' })
    .from(inner.as('capped'))) as Record<string, unknown>[];
  const n = numberOf(row?.n);
  return {
    total: Math.min(n, LEDGER_TOTAL_CAP),
    totalCapped: n > LEDGER_TOTAL_CAP,
  };
}

async function ungrouped(
  plan: Plan,
  input: LedgerPageInput,
  limit: number,
): Promise<LedgerCore> {
  const cursor = decodeCursor<LineCursor>(input.cursor);
  // Opening and the period of the whole report: one total when the report is not grouped.
  const whole = (await sumsOf(plan, { group: [] })).get('') ?? emptySums();
  const all = split(whole, plan);
  const sort = customSortOf(input.sort);
  let running = all.opening.debit - all.opening.credit;
  // Only the ledger's own order has a running balance; under another sort the page holds no balance.
  if (cursor && !sort) {
    const upTo = (
      await sumsOf(plan, {
        group: [],
        upTo: { columns: LINE_KEY, values: cursor.k },
      })
    ).get('');
    if (upTo) {
      const moved = plan.showOpening
        ? { d: 0, c: 0 }
        : { d: upTo.flD, c: upTo.flC };
      running += upTo.perD - moved.d - (upTo.perC - moved.c);
    }
  }
  const { query, expression } = lineQuery(plan, sort);
  query.limit(limit + 1);
  if (cursor) {
    const cond =
      sort && expression
        ? afterSorted(expression, sort.dir, cursor.s, LINE_KEY, cursor.k)
        : lexical(LINE_KEY, cursor.k, true);
    query.whereRaw(cond.sql, cond.bindings as Knex.RawBinding[]);
  }
  const fetched = (await query) as Record<string, unknown>[];
  const more = fetched.length > limit;
  const rows = fetched.slice(0, limit);
  const named = await enrich(plan, rows);
  const lines = rows.map((row) => {
    running += numberOf(row.debit) - numberOf(row.credit);
    return lineOf(row, named, sort ? 0 : running, null, text(row.due_date));
  });
  const last = rows[rows.length - 1];
  return {
    from: plan.from,
    to: plan.to,
    groupBy: 'none',
    openingCounted: plan.scope,
    summary: { opening: all.opening, total: all.total, closing: all.closing },
    groups: [],
    rows: lines,
    nextCursor:
      more && last
        ? encodeCursor({
            k: lineKeyOf(last),
            ...(sort ? { s: sortValueOf(sort, last) } : {}),
          })
        : null,
    sort,
  };
}

async function grouped(
  plan: Plan,
  input: LedgerPageInput,
  limit: number,
): Promise<LedgerCore> {
  const cursor = decodeCursor<LineCursor>(input.cursor);
  const groups = await groupsOf(plan);
  const whole = await wholeOfGroups(plan);
  const all = split(whole, plan);
  let at = 0;
  if (cursor?.g) {
    at = groups.findIndex((group) => group.key === cursor.g);
    if (at < 0)
      throw new ReportError(
        'ACCOUNTING_REPORT_CURSOR_INVALID',
        'The page marker is not valid. Start from the first page.',
      );
  }
  const rows: LedgerRow[] = [];
  const raw: Record<string, unknown>[] = [];
  const shown = new Map<string, GroupInfo>();
  const resumedKeys = new Set<string>();
  const owners: string[] = [];
  const balances: number[] = [];
  let lastKey: unknown[] | null = null;
  let lastSort: unknown = null;
  let lastGroup: string | null = null;
  let more = false;
  const sort = customSortOf(input.sort);
  const expression = sort ? sortExpression(plan.ctx, sort.by, false) : null;
  for (let index = at; index < groups.length && !more; index += 1) {
    const group = groups[index];
    let running = group.opening.debit - group.opening.credit;
    const resumed = index === at && cursor?.g === group.key;
    if (resumed && !sort) {
      const upTo = (
        await sumsOf(plan, {
          group: [],
          only: groupOnly(group),
          upTo: { columns: LINE_KEY, values: cursor.k },
        })
      ).get('');
      if (upTo) {
        const moved = plan.showOpening
          ? { d: 0, c: 0 }
          : { d: upTo.flD, c: upTo.flC };
        running += upTo.perD - moved.d - (upTo.perC - moved.c);
      }
    }
    const remaining = limit + 1 - raw.length;
    // Sorted, the lines of each group are in the sort's order; the groups themselves keep theirs.
    const { query } = lineQuery(plan, sort);
    query.limit(remaining);
    groupOnly(group)(query);
    if (resumed) {
      const cond =
        sort && expression
          ? afterSorted(expression, sort.dir, cursor.s, LINE_KEY, cursor.k)
          : lexical(LINE_KEY, cursor.k, true);
      query.whereRaw(cond.sql, cond.bindings as Knex.RawBinding[]);
    }
    for (const row of (await query) as Record<string, unknown>[]) {
      if (raw.length === limit) {
        more = true;
        break;
      }
      running += numberOf(row.debit) - numberOf(row.credit);
      raw.push(row);
      owners.push(group.key);
      balances.push(running);
      shown.set(group.key, group);
      if (resumed) resumedKeys.add(group.key);
      lastKey = lineKeyOf(row);
      lastSort = sort ? sortValueOf(sort, row) : null;
      lastGroup = group.key;
    }
  }
  const named = await enrich(plan, raw);
  raw.forEach((row, index) =>
    rows.push(
      lineOf(
        row,
        named,
        sort ? 0 : balances[index],
        owners[index],
        text(row.due_date),
      ),
    ),
  );
  return {
    from: plan.from,
    to: plan.to,
    groupBy: plan.groupBy,
    openingCounted: plan.scope,
    summary: { opening: all.opening, total: all.total, closing: all.closing },
    groups: [...shown.values()].map((group) => {
      const account = group.account
        ? named.accounts.get(group.account)
        : undefined;
      return {
        key: group.key,
        account: group.account,
        accountNumber: account?.number ?? null,
        accountName: account?.name ?? null,
        partyType: group.partyType,
        party: group.party,
        partyName: group.party ? group.label : null,
        opening: group.opening,
        total: group.total,
        closing: group.closing,
        continued: resumedKeys.has(group.key),
      };
    }),
    rows,
    nextCursor:
      more && lastKey
        ? encodeCursor({
            g: lastGroup,
            k: lastKey,
            ...(sort ? { s: lastSort } : {}),
          })
        : null,
    sort,
  };
}

/** "Categorize by Voucher (Consolidated)": the lines of one voucher on one account and party are one row. */
async function consolidated(
  plan: Plan,
  input: LedgerPageInput,
  limit: number,
): Promise<LedgerCore> {
  const cursor = decodeCursor<LineCursor>(input.cursor);
  const whole = (await sumsOf(plan, { group: [] })).get('') ?? emptySums();
  const all = split(whole, plan);
  let running = all.opening.debit - all.opening.credit;
  const sort = customSortOf(input.sort);
  if (sort && !CONSOLIDATED_SORTS.includes(sort.by))
    throw new ReportError(
      'ACCOUNTING_REPORT_SORT_UNSUPPORTED',
      'A report by voucher cannot be sorted by this column.',
      400,
      'sortBy',
    );
  const expression = sort ? sortExpression(plan.ctx, sort.by, true) : null;
  if (cursor && !sort) {
    const upTo = (
      await sumsOf(plan, {
        group: [],
        upTo: { columns: voucherKey(plan), values: cursor.k },
      })
    ).get('');
    if (upTo) {
      const moved = plan.showOpening
        ? { d: 0, c: 0 }
        : { d: upTo.flD, c: upTo.flC };
      running += upTo.perD - moved.d - (upTo.perC - moved.c);
    }
  }
  const { query } = voucherQuery(plan, sort);
  query.limit(limit + 1);
  if (cursor) {
    const cond =
      sort && expression
        ? afterSorted(expression, sort.dir, cursor.s, voucherKey(plan), cursor.k)
        : lexical(voucherKey(plan), cursor.k, true);
    // A sum is a condition on the groups, not on the lines before they are summed.
    if (sort && NUMERIC_SORTS.includes(sort.by))
      query.havingRaw(cond.sql, cond.bindings as Knex.RawBinding[]);
    else query.whereRaw(cond.sql, cond.bindings as Knex.RawBinding[]);
  }
  const fetched = (await query) as Record<string, unknown>[];
  const more = fetched.length > limit;
  const page = fetched.slice(0, limit);
  const prepared: Record<string, unknown>[] = page.map((row) => ({
    ...row,
    id: plan.immutable
      ? str(row.id)
      : [row.voucher_no, row.account, row.party_type, row.party]
          .map(str)
          .join(':'),
    party_type: row.party_type || null,
    party: row.party || null,
    is_opening: false,
    is_cancelled: false,
    sort: 0,
  }));
  const named = await enrich(plan, prepared);
  const rows = prepared.map((row) => {
    running += numberOf(row.debit) - numberOf(row.credit);
    return lineOf(row, named, sort ? 0 : running, null, null);
  });
  const last = page[page.length - 1];
  return {
    from: plan.from,
    to: plan.to,
    groupBy: 'voucher',
    openingCounted: plan.scope,
    summary: { opening: all.opening, total: all.total, closing: all.closing },
    groups: [],
    rows,
    nextCursor:
      more && last
        ? encodeCursor({
            k: voucherKeyOf(last, plan),
            ...(sort ? { s: sortValueOf(sort, last) } : {}),
          })
        : null,
    sort,
  };
}
