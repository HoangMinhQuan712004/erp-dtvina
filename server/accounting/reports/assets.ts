import type { Knex } from 'knex';

import { numberOf } from '../posting-math.js';
import { companyToday } from '../company-today.js';
import { DISPOSED_ASSET_STATUSES } from '../asset-types.js';
import {
  applyFinanceBook,
  financeBookCondition,
  type BookCondition,
} from './finance-book.js';
import {
  addDays,
  clampLimit,
  costCentersWithChildren,
  dateOf,
  fiscalYearAt,
  fiscalYearById,
  money,
  namesOf,
  ReportError,
  rowsOf,
  str,
  text,
  type ReportContext,
  type Row,
} from './shared.js';

/**
 * The three asset reports of ERPNext, read straight from the cards, the schedules and the general ledger (gd3-tai-san.md, 13: "Báo cáo
 * làm cuối B20-4, đọc trực tiếp lịch và thẻ; không viết ngược vào sổ cái"). Each is a translation of its `.py`, query for query:
 *
 * - `assetRegister`: `assets/report/fixed_asset_register/fixed_asset_register.py` (the register, grouped or not, with its monthly chart);
 * - `assetDepreciationLedger`: `accounts/report/asset_depreciation_ledger/asset_depreciation_ledger.py`;
 * - `assetBalances`: `accounts/report/asset_depreciations_and_balances/asset_depreciations_and_balances.py`.
 *
 * What differs from ERPNext, and why:
 * - one company, so no company filter; the card's depreciation entries name it in `against_voucher` (type `asset`) as in ERPNext;
 * - a card is "approved" (`status = approved`) where ERPNext has `docstatus = 1`; a card status is `assetStatus` here;
 * - the stock entries of a repair (`get_repair_stock_entries`) are not read: there is no stock yet (B20-4 has no Kho);
 * - the asset schedules of a finance book exclude the cancelled ones; ERPNext lists every row of the doctype;
 * - a report holds at most `ASSET_ROWS_MAX` rows (413 past it); the Excel export has no cap.
 */

export const ASSET_ROWS_MAX = 50_000;

const ASSET_TABLE = 'assets';
const GL = 'gl_entries';

type Basis = 'purchaseDate' | 'availableForUseDate';
type Period = '' | 'fiscalYear' | 'dateRange';
type Group = '' | 'assetCategory' | 'location';

export interface AssetRegisterFilters {
  /** `inLocation` (not sold, scrapped nor capitalized), `disposed`, or every card. */
  readonly status?: 'inLocation' | 'disposed' | '' | undefined;
  readonly assetCategory?: string | undefined;
  readonly costCenters?: readonly string[] | undefined;
  readonly groupBy?: Group | undefined;
  readonly onlyExistingAssets?: boolean | undefined;
  readonly financeBook?: string | undefined;
  readonly includeDefaultBookAssets?: boolean | undefined;
  readonly filterBasedOn?: Period | undefined;
  readonly fromDate?: string | undefined;
  readonly toDate?: string | undefined;
  readonly fromFiscalYear?: string | undefined;
  readonly toFiscalYear?: string | undefined;
  readonly dateBasedOn?: Basis | undefined;
}

export interface AssetPage {
  readonly page?: number | undefined;
  readonly limit?: number | undefined;
  /** The Excel export: every row, no cap. */
  readonly unlimited?: boolean | undefined;
}

interface Named {
  readonly id: string | null;
  readonly name: string | null;
}

export interface AssetRegisterRow {
  /** The card (`asset_id`); null on a grouped row. */
  readonly asset: string | null;
  readonly number: string | null;
  readonly assetName: string | null;
  readonly assetCategory: Named | null;
  readonly status: string | null;
  readonly purchaseDate: string | null;
  readonly availableForUseDate: string | null;
  readonly netPurchaseAmount: number;
  readonly assetValue: number;
  readonly openingAccumulatedDepreciation: number;
  readonly depreciatedAmount: number;
  readonly costCenter: Named | null;
  readonly department: string | null;
  readonly vendorName: string | null;
  readonly location: Named | null;
  /** On a grouped row, the cards it holds. */
  readonly assets?: number;
}

export interface AssetRegisterResult {
  readonly groupBy: Group;
  readonly rows: readonly AssetRegisterRow[];
  readonly total: Totals;
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
  /** ERPNext's stacked bar of asset value and depreciated amount by month; none when grouped. */
  readonly chart: {
    readonly labels: readonly string[];
    readonly assetValue: readonly number[];
    readonly depreciatedAmount: readonly number[];
  } | null;
  readonly from: string | null;
  readonly to: string | null;
}

interface Totals {
  readonly netPurchaseAmount: number;
  readonly openingAccumulatedDepreciation: number;
  readonly depreciatedAmount: number;
  readonly assetValue: number;
}

const day = (value: unknown): string | null => {
  const found = text(value);
  return found ? found.slice(0, 10) : null;
};

const isDay = (value: string | undefined): value is string =>
  value !== undefined && /^\d{4}-\d{2}-\d{2}$/u.test(value);

function page<T>(
  rows: readonly T[],
  input: AssetPage,
): { rows: readonly T[]; page: number; pageCount: number; count: number } {
  const count = rows.length;
  if (input.unlimited) return { rows, page: 1, pageCount: 1, count };
  const limit = clampLimit(input.limit);
  const pageCount = Math.max(1, Math.ceil(count / limit));
  const shown = Math.min(Math.max(1, Math.trunc(input.page ?? 1)), pageCount);
  return {
    rows: rows.slice((shown - 1) * limit, shown * limit),
    page: shown,
    pageCount,
    count,
  };
}

function guard(count: number, input: AssetPage): void {
  if (input.unlimited || count <= ASSET_ROWS_MAX) return;
  throw new ReportError(
    'ACCOUNTING_REPORT_TOO_LARGE',
    `The report has more than ${ASSET_ROWS_MAX} rows. Narrow the filters or export it.`,
    413,
  );
}

const sumOf = (rows: readonly Record<string, number>[], key: string): number =>
  money(rows.reduce((total, row) => total + (row[key] ?? 0), 0));

async function companyOf(
  ctx: ReportContext,
): Promise<{ expense: string | null; book: string | null }> {
  const row: Row | undefined = (
    await rowsOf(
      ctx
        .knex('companies')
        .select('depreciation_expense_account', 'default_finance_book')
        .limit(1),
    )
  )[0];
  return {
    expense: text(row?.depreciation_expense_account),
    book: text(row?.default_finance_book),
  };
}

// ----------------------------------------------------------------------------------------------------- Fixed Asset Register

interface Period2 {
  readonly start: string | null;
  readonly end: string | null;
}

/** The dates the register reads (`get_conditions`): the range, or the fiscal years, or neither. */
async function registerPeriod(
  ctx: ReportContext,
  filters: AssetRegisterFilters,
): Promise<Period2> {
  if (filters.filterBasedOn === 'dateRange') {
    const today = companyToday();
    const from = isDay(filters.fromDate)
      ? filters.fromDate
      : isDay(filters.toDate)
        ? addDays(filters.toDate, -365)
        : addDays(today, -365);
    const to = isDay(filters.toDate) ? filters.toDate : today;
    return { start: from, end: to };
  }
  if (filters.filterBasedOn === 'fiscalYear') {
    const current = await fiscalYearAt(ctx, companyToday());
    const fromId = filters.fromFiscalYear ?? filters.toFiscalYear ?? current?.id;
    const toId = filters.toFiscalYear ?? filters.fromFiscalYear ?? current?.id;
    const first = fromId ? await fiscalYearById(ctx, fromId) : null;
    const last = toId ? await fiscalYearById(ctx, toId) : null;
    if (!first || !last)
      throw new ReportError(
        'ACCOUNTING_REPORT_FISCAL_YEAR_MISSING',
        'The fiscal year does not exist.',
        400,
        'fromFiscalYear',
      );
    // validate_fiscal_year: the first year may not come after the last.
    if (first.start > last.end)
      throw new ReportError(
        'ACCOUNTING_REPORT_FISCAL_YEAR_ORDER',
        'From Fiscal Year cannot be greater than To Fiscal Year.',
        400,
        'fromFiscalYear',
      );
    return { start: first.start, end: last.end };
  }
  return { start: null, end: null };
}

/** The conditions the register puts on the cards and on the ledger rows of a card (`get_conditions`, and the two `*_map` queries). */
function cardConditions(
  query: Knex.QueryBuilder,
  filters: AssetRegisterFilters,
  costCenters: readonly string[],
): void {
  query.where('a.status', 'approved');
  if (filters.onlyExistingAssets) query.where('a.asset_type', 'existingAsset');
  if (filters.assetCategory) query.where('a.asset_category', filters.assetCategory);
  if (costCenters.length) query.whereIn('a.cost_center', [...costCenters]);
  if (filters.status === 'inLocation')
    query.whereNotIn('a.asset_status', [...DISPOSED_ASSET_STATUSES]);
  else if (filters.status === 'disposed')
    query.whereIn('a.asset_status', [...DISPOSED_ASSET_STATUSES]);
}

/** `get_asset_depreciation_amount_map` and `get_asset_value_adjustment_map`: the net ledger amount of each card, in one book. */
async function ledgerMap(
  ctx: ReportContext,
  kind: 'depreciation' | 'adjustment',
  filters: AssetRegisterFilters,
  costCenters: readonly string[],
  book: string | null,
  period: Period2,
  expense: string | null,
): Promise<Map<string, number>> {
  const query = ctx
    .knex(`${GL} as gle`)
    .join(`${ASSET_TABLE} as a`, 'gle.against_voucher', 'a.id')
    .join('asset_category_accounts as aca', 'aca.document_id', 'a.asset_category')
    .select('a.id as asset')
    .sum({ amount: ctx.knex.raw('gle.debit - gle.credit') })
    .where('gle.against_voucher_type', 'asset')
    .where('gle.is_cancelled', false)
    .where('gle.is_opening', false)
    .groupBy('a.id');
  cardConditions(query, filters, costCenters);
  if (kind === 'depreciation')
    query.whereRaw('gle.account = coalesce(aca.depreciation_expense_account, ?)', [
      expense ?? '',
    ]);
  else query.whereRaw('gle.account = aca.fixed_asset_account');
  applyFinanceBook(
    query,
    { values: book ? [book, ''] : [''], orNull: true },
    'gle',
  );
  if (period.start && period.end)
    query.where('gle.posting_date', '>=', period.start).where('gle.posting_date', '<=', period.end);
  const found = new Map<string, number>();
  for (const row of await rowsOf(query)) found.set(str(row.asset), money(numberOf(row.amount)));
  return found;
}

/** `is_disposed_by` and `get_asset_value`: a card disposed of by the end of the period carries no value. */
function valueOf(
  card: Row,
  depreciated: number,
  revaluation: number,
  end: string | null,
): number {
  const disposed = DISPOSED_ASSET_STATUSES.includes(
    str(card.asset_status),
  );
  const disposalDate = day(card.disposal_date);
  if (disposed && !(end && disposalDate && disposalDate > end)) return 0;
  return money(
    numberOf(card.net_purchase_amount) -
      numberOf(card.opening_accumulated_depreciation) -
      depreciated +
      revaluation,
  );
}

async function linkedToBook(
  ctx: ReportContext,
  condition: BookCondition | null,
): Promise<Set<string>> {
  const query = ctx.knex('asset_finance_books').distinct('document_id');
  applyFinanceBook(query, condition);
  return new Set((await rowsOf(query)).map((row) => str(row.document_id)));
}

/** `get_first_finance_books`: the first book of each card that is in neither the picked book nor the blank one. */
async function firstBooks(
  ctx: ReportContext,
  linked: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const rows = await rowsOf(
    ctx
      .knex('asset_finance_books')
      .select('document_id', 'finance_book')
      .orderBy([
        { column: 'document_id' },
        { column: 'sort' },
        { column: 'id' },
      ]),
  );
  const first = new Map<string, string>();
  const seen = new Set<string>();
  for (const row of rows) {
    const asset = str(row.document_id);
    if (seen.has(asset)) continue;
    seen.add(asset);
    const book = text(row.finance_book);
    if (book && !linked.has(asset)) first.set(asset, book);
  }
  return first;
}

export async function assetRegister(
  ctx: ReportContext,
  filters: AssetRegisterFilters,
  input: AssetPage = {},
): Promise<AssetRegisterResult> {
  const groupBy: Group = filters.groupBy ?? '';
  const period = await registerPeriod(ctx, filters);
  const basis: Basis = filters.dateBasedOn ?? 'purchaseDate';
  const dateColumn = basis === 'purchaseDate' ? 'a.purchase_date' : 'a.available_for_use_date';
  const costCenters = filters.costCenters?.length
    ? await costCentersWithChildren(ctx, filters.costCenters)
    : [];
  const company = await companyOf(ctx);
  const includeDefault = filters.includeDefaultBookAssets !== false;
  // get_assets_linked_to_fb, with the refusal of a book that is not the company's while the default books are included.
  const condition = await financeBookCondition(
    ctx,
    { financeBook: filters.financeBook, includeDefaultBookEntries: includeDefault },
    'statement',
  );
  const linked = await linkedToBook(ctx, condition);
  const book =
    includeDefault && company.book ? company.book : filters.financeBook?.trim() || null;

  const depreciation = await ledgerMap(ctx, 'depreciation', filters, costCenters, book, period, company.expense);
  const revaluation = await ledgerMap(ctx, 'adjustment', filters, costCenters, book, period, company.expense);
  if (!book) {
    // value_assets_on_first_finance_book
    const first = await firstBooks(ctx, linked);
    for (const named of new Set(first.values())) {
      const byBook = await ledgerMap(ctx, 'depreciation', filters, costCenters, named, period, company.expense);
      const adjusted = await ledgerMap(ctx, 'adjustment', filters, costCenters, named, period, company.expense);
      for (const [asset, owner] of first)
        if (owner === named) {
          depreciation.set(asset, byBook.get(asset) ?? 0);
          revaluation.set(asset, adjusted.get(asset) ?? 0);
        }
    }
    for (const asset of first.keys()) linked.add(asset);
  }

  const cards = ctx
    .knex(`${ASSET_TABLE} as a`)
    .leftJoin('purchase_invoices as pi', 'pi.id', 'a.purchase_invoice')
    .leftJoin('suppliers as s', 's.id', 'pi.supplier')
    .select(
      'a.id',
      'a.number',
      'a.asset_name',
      'a.asset_status',
      'a.department',
      'a.cost_center',
      'a.calculate_depreciation',
      'a.asset_category',
      'a.net_purchase_amount',
      'a.location',
      'a.opening_accumulated_depreciation',
      ctx.knex.raw(`${dateOf(ctx, 'a.purchase_date')} as purchase_date`),
      ctx.knex.raw(`${dateOf(ctx, 'a.available_for_use_date')} as available_for_use_date`),
      ctx.knex.raw(`${dateOf(ctx, 'a.disposal_date')} as disposal_date`),
      's.name as vendor_name',
    )
    .orderBy('a.number')
    .orderBy('a.id');
  cardConditions(cards, filters, costCenters);
  if (period.start && period.end)
    cards.where(dateColumn, '>=', period.start).where(dateColumn, '<=', period.end);
  const found = (await rowsOf(cards)).filter(
    (card) => !(isTrue(card.calculate_depreciation) && !linked.has(str(card.id))),
  );
  guard(found.length, input);

  const values = new Map(
    found.map((card) => {
      const id = str(card.id);
      const spent = depreciation.get(id) ?? 0;
      return [id, { spent, value: valueOf(card, spent, revaluation.get(id) ?? 0, period.end) }] as const;
    }),
  );
  const [categories, locations, centers, units] = await Promise.all([
    namesOf(ctx, 'asset_categories', found.map((card) => text(card.asset_category))),
    namesOf(ctx, 'locations', found.map((card) => text(card.location))),
    namesOf(ctx, 'cost_centers', found.map((card) => text(card.cost_center))),
    unitTitles(ctx, found.map((card) => text(card.department))),
  ]);
  const nameOf = (names: Map<string, Row>, id: string | null): Named | null =>
    id ? { id, name: text(names.get(id)?.name) } : null;

  let rows: AssetRegisterRow[];
  if (groupBy) {
    const key = groupBy === 'assetCategory' ? 'asset_category' : 'location';
    const grouped = new Map<string, AssetRegisterRow & { assets: number }>();
    for (const card of found) {
      const id = text(card[key]) ?? '';
      const figures = values.get(str(card.id))!;
      const was = grouped.get(id);
      const add = {
        netPurchaseAmount: numberOf(card.net_purchase_amount),
        openingAccumulatedDepreciation: numberOf(card.opening_accumulated_depreciation),
        depreciatedAmount: figures.spent,
        assetValue: figures.value,
      };
      if (!was)
        grouped.set(id, {
          asset: null,
          number: null,
          assetName: null,
          assetCategory: groupBy === 'assetCategory' ? nameOf(categories, id || null) : null,
          location: groupBy === 'location' ? nameOf(locations, id || null) : null,
          status: null,
          purchaseDate: null,
          availableForUseDate: null,
          costCenter: null,
          department: null,
          vendorName: null,
          assets: 1,
          ...add,
        });
      else
        grouped.set(id, {
          ...was,
          assets: was.assets + 1,
          netPurchaseAmount: money(was.netPurchaseAmount + add.netPurchaseAmount),
          openingAccumulatedDepreciation: money(
            was.openingAccumulatedDepreciation + add.openingAccumulatedDepreciation,
          ),
          depreciatedAmount: money(was.depreciatedAmount + add.depreciatedAmount),
          assetValue: money(was.assetValue + add.assetValue),
        });
    }
    rows = [...grouped.values()];
  } else
    rows = found.map((card) => {
      const figures = values.get(str(card.id))!;
      return {
        asset: str(card.id),
        number: text(card.number),
        assetName: text(card.asset_name),
        assetCategory: nameOf(categories, text(card.asset_category)),
        status: text(card.asset_status),
        purchaseDate: day(card.purchase_date),
        availableForUseDate: day(card.available_for_use_date),
        netPurchaseAmount: money(numberOf(card.net_purchase_amount)),
        assetValue: figures.value,
        openingAccumulatedDepreciation: money(numberOf(card.opening_accumulated_depreciation)),
        depreciatedAmount: figures.spent,
        costCenter: nameOf(centers, text(card.cost_center)),
        department: text(units.get(text(card.department) ?? '')) ?? null,
        vendorName: text(card.vendor_name),
        location: nameOf(locations, text(card.location)),
      };
    });

  const total: Totals = {
    netPurchaseAmount: sumOf(rows as never, 'netPurchaseAmount'),
    openingAccumulatedDepreciation: sumOf(rows as never, 'openingAccumulatedDepreciation'),
    depreciatedAmount: sumOf(rows as never, 'depreciatedAmount'),
    assetValue: sumOf(rows as never, 'assetValue'),
  };
  const cut = page(rows, input);
  return {
    groupBy,
    rows: cut.rows,
    total,
    count: cut.count,
    page: cut.page,
    pageCount: cut.pageCount,
    chart: groupBy ? null : monthlyChart(found, values, basis, period),
    from: period.start,
    to: period.end,
  };
}

const isTrue = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't' || value === 'true';

async function unitTitles(
  ctx: ReportContext,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.flatMap((id) => (id ? [id] : [])))];
  const found = new Map<string, string>();
  if (!unique.length) return found;
  for (const row of await rowsOf(
    ctx.knex('org_units').select('id', 'title').whereIn('id', unique),
  ))
    found.set(str(row.id), str(row.title));
  return found;
}

/** `prepare_chart_data`: the asset value and the depreciated amount of the cards by the month of the date they are read by. */
function monthlyChart(
  cards: readonly Row[],
  values: ReadonlyMap<string, { spent: number; value: number }>,
  basis: Basis,
  period: Period2,
): AssetRegisterResult['chart'] {
  if (!cards.length) return null;
  const field = period.start ? (basis === 'purchaseDate' ? 'purchase_date' : 'available_for_use_date') : 'purchase_date';
  const dated = cards.filter((card) => day(card[field]));
  if (!dated.length) return null;
  const dates = dated.map((card) => day(card[field])!).sort();
  const from = (period.start ?? dates[0]).slice(0, 7);
  const to = (period.end ?? dates[dates.length - 1]).slice(0, 7);
  const months: string[] = [];
  for (let at = from; at <= to && months.length < 600; ) {
    months.push(at);
    const [year, month] = at.split('-').map(Number);
    at = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
  }
  const sums = new Map(months.map((month) => [month, { value: 0, spent: 0 }]));
  for (const card of dated) {
    const bucket = sums.get(day(card[field])!.slice(0, 7));
    const figures = values.get(str(card.id));
    if (!bucket || !figures) continue;
    bucket.value += figures.value;
    bucket.spent += figures.spent;
  }
  return {
    labels: months,
    assetValue: months.map((month) => money(sums.get(month)!.value)),
    depreciatedAmount: months.map((month) => money(sums.get(month)!.spent)),
  };
}

// ------------------------------------------------------------------------------------------------ Asset Depreciation Ledger

export interface DepreciationLedgerFilters {
  readonly from: string;
  readonly to: string;
  readonly asset?: string | undefined;
  readonly assetCategory?: string | undefined;
  readonly costCenters?: readonly string[] | undefined;
  readonly financeBook?: string | undefined;
  readonly includeDefaultBookAssets?: boolean | undefined;
}

export interface DepreciationLedgerRow {
  readonly asset: string;
  readonly number: string | null;
  readonly assetName: string | null;
  readonly depreciationDate: string;
  readonly netPurchaseAmount: number;
  readonly openingAccumulatedDepreciation: number;
  readonly depreciationAmount: number;
  readonly accumulatedDepreciationAmount: number;
  readonly valueAfterDepreciation: number;
  readonly depreciationEntry: { readonly id: string; readonly number: string | null } | null;
  readonly assetCategory: Named | null;
  readonly costCenter: Named | null;
  readonly status: string | null;
  readonly purchaseDate: string | null;
}

export interface DepreciationLedgerResult {
  readonly rows: readonly DepreciationLedgerRow[];
  readonly total: { readonly depreciationAmount: number };
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
}

export async function assetDepreciationLedger(
  ctx: ReportContext,
  filters: DepreciationLedgerFilters,
  input: AssetPage = {},
): Promise<DepreciationLedgerResult> {
  const empty = (): DepreciationLedgerResult => ({
    rows: [],
    total: { depreciationAmount: 0 },
    count: 0,
    page: 1,
    pageCount: 1,
  });
  // get_finance_book_filters: a book picked that is not the company's one is refused while the company's default is included.
  const condition = await financeBookCondition(
    ctx,
    {
      financeBook: filters.financeBook,
      includeDefaultBookEntries: filters.includeDefaultBookAssets !== false,
    },
    'ledger',
  );
  const accounts = (
    await rowsOf(ctx.knex('accounts').select('id').where('account_type', 'depreciation'))
  ).map((row) => str(row.id));
  if (!accounts.length) return empty();

  const entries = (): Knex.QueryBuilder => {
    const query = ctx
      .knex(`${GL} as gle`)
      .where('gle.against_voucher_type', 'asset')
      .whereIn('gle.account', accounts)
      .where('gle.is_cancelled', false);
    if (filters.asset) query.where('gle.against_voucher', filters.asset);
    if (filters.assetCategory || filters.costCenters?.length)
      query.whereIn(
        'gle.against_voucher',
        ctx
          .knex(`${ASSET_TABLE} as a`)
          .select('a.id')
          .where('a.status', 'approved')
          .modify((sub) => {
            if (filters.assetCategory) sub.where('a.asset_category', filters.assetCategory);
            // The ledger takes the cost centres as they are, with no branch below them (`asset_filters`).
            if (filters.costCenters?.length) sub.whereIn('a.cost_center', [...filters.costCenters]);
          }),
      );
    applyFinanceBook(query, condition, 'gle');
    return query;
  };

  const lines = await rowsOf(
    entries()
      .select(
        'gle.id',
        'gle.against_voucher',
        'gle.voucher_no',
        'gle.voucher_number',
        'gle.voucher_type',
        ctx.knex.raw(`${dateOf(ctx, 'gle.posting_date')} as posting_date`),
        ctx.knex.raw('gle.debit_in_account_currency - gle.credit_in_account_currency as amount'),
      )
      .where('gle.posting_date', '>=', filters.from)
      .where('gle.posting_date', '<=', filters.to)
      .orderBy('gle.against_voucher')
      .orderBy('gle.posting_date')
      .orderBy('gle.sort')
      .orderBy('gle.id'),
  );
  guard(lines.length, input);
  if (!lines.length) return empty();

  const ids = [...new Set(lines.map((line) => str(line.against_voucher)))];
  const cards = new Map<string, Row>();
  for (let at = 0; at < ids.length; at += 500)
    for (const card of await rowsOf(
      ctx
        .knex(`${ASSET_TABLE} as a`)
        .select(
          'a.id',
          'a.number',
          'a.asset_name',
          'a.net_purchase_amount',
          'a.opening_accumulated_depreciation',
          'a.asset_category',
          'a.asset_status',
          'a.cost_center',
          'a.journal_entry_for_scrap',
          ctx.knex.raw(`${dateOf(ctx, 'a.purchase_date')} as purchase_date`),
        )
        .whereIn('a.id', ids.slice(at, at + 500)),
    ))
      cards.set(str(card.id), card);

  // get_depreciation_before_from_date: what each card had by the day before the period, in the same book.
  const before = new Map<string, number>();
  for (const row of await rowsOf(
    entries()
      .select('gle.against_voucher')
      .sum({ amount: ctx.knex.raw('gle.debit_in_account_currency - gle.credit_in_account_currency') })
      .where('gle.posting_date', '<', filters.from)
      .groupBy('gle.against_voucher'),
  ))
    before.set(str(row.against_voucher), money(numberOf(row.amount)));

  const adjustments = await costAdjustments(ctx, ids, cards, filters.to, condition);
  const [categories, centers] = await Promise.all([
    namesOf(ctx, 'asset_categories', [...cards.values()].map((card) => text(card.asset_category))),
    namesOf(ctx, 'cost_centers', [...cards.values()].map((card) => text(card.cost_center))),
  ]);

  const running = new Map<string, number>();
  const out: DepreciationLedgerRow[] = [];
  for (const line of lines) {
    const id = str(line.against_voucher);
    const card = cards.get(id);
    if (!card) continue;
    const amount = money(numberOf(line.amount));
    const was =
      running.get(id) ?? money(numberOf(card.opening_accumulated_depreciation) + (before.get(id) ?? 0));
    const accumulated = money(was + amount);
    running.set(id, accumulated);
    const date = day(line.posting_date)!;
    out.push({
      asset: id,
      number: text(card.number),
      assetName: text(card.asset_name),
      depreciationDate: date,
      netPurchaseAmount: money(numberOf(card.net_purchase_amount)),
      // `opening_accumulated_depreciation` of a row is what the card had before this entry.
      openingAccumulatedDepreciation: was,
      depreciationAmount: amount,
      accumulatedDepreciationAmount: accumulated,
      valueAfterDepreciation: money(
        numberOf(card.net_purchase_amount) + adjustmentTill(adjustments.get(id) ?? [], date) - accumulated,
      ),
      depreciationEntry: text(line.voucher_no)
        ? { id: str(line.voucher_no), number: text(line.voucher_number) }
        : null,
      assetCategory: text(card.asset_category)
        ? { id: str(card.asset_category), name: text(categories.get(str(card.asset_category))?.name) }
        : null,
      costCenter: text(card.cost_center)
        ? { id: str(card.cost_center), name: text(centers.get(str(card.cost_center))?.name) }
        : null,
      status: text(card.asset_status),
      purchaseDate: day(card.purchase_date),
    });
  }
  const cut = page(out, input);
  return {
    rows: cut.rows,
    total: { depreciationAmount: sumOf(out as never, 'depreciationAmount') },
    count: cut.count,
    page: cut.page,
    pageCount: cut.pageCount,
  };
}

interface Adjustment {
  readonly date: string;
  readonly amount: number;
}

const adjustmentTill = (list: readonly Adjustment[], date: string): number =>
  money(list.filter((entry) => entry.date <= date).reduce((total, entry) => total + entry.amount, 0));

/**
 * `get_cost_adjustments`: the revaluations and capitalised repairs posted to the fixed-asset accounts against each card up to the end of
 * the period, without the entry that scrapped it. The stock entries of a repair are not read (no stock yet).
 */
async function costAdjustments(
  ctx: ReportContext,
  ids: readonly string[],
  cards: ReadonlyMap<string, Row>,
  to: string,
  condition: BookCondition | null,
): Promise<Map<string, Adjustment[]>> {
  const fixed = (
    await rowsOf(ctx.knex('accounts').select('id').where('account_type', 'fixedAsset'))
  ).map((row) => str(row.id));
  const found = new Map<string, Adjustment[]>();
  if (!fixed.length) return found;
  for (let at = 0; at < ids.length; at += 500) {
    const query = ctx
      .knex(`${GL} as gle`)
      .select(
        'gle.against_voucher',
        'gle.voucher_no',
        ctx.knex.raw(`${dateOf(ctx, 'gle.posting_date')} as posting_date`),
        ctx.knex.raw('gle.debit_in_account_currency - gle.credit_in_account_currency as amount'),
      )
      .where('gle.against_voucher_type', 'asset')
      .whereIn('gle.against_voucher', ids.slice(at, at + 500))
      .whereIn('gle.account', fixed)
      .where('gle.posting_date', '<=', to)
      .where('gle.is_cancelled', false);
    applyFinanceBook(query, condition, 'gle');
    for (const row of await rowsOf(query)) {
      const id = str(row.against_voucher);
      if (str(row.voucher_no) === text(cards.get(id)?.journal_entry_for_scrap)) continue;
      const list = found.get(id) ?? [];
      list.push({ date: day(row.posting_date)!, amount: money(numberOf(row.amount)) });
      found.set(id, list);
    }
  }
  return found;
}

// ------------------------------------------------------------------------------------- Asset Depreciations and Balances

export interface AssetBalancesFilters {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly groupBy?: 'assetCategory' | 'asset' | undefined;
  readonly assetCategory?: string | undefined;
  readonly asset?: string | undefined;
  readonly financeBook?: string | undefined;
}

const BALANCE_KEYS = [
  'valueAsOnFromDate',
  'valueOfNewPurchase',
  'valueOfSoldAsset',
  'valueOfScrappedAsset',
  'valueOfCapitalizedAsset',
  'adjustmentDuringPeriod',
  'valueAsOnToDate',
  'accumulatedDepreciationAsOnFromDate',
  'depreciationAmountDuringThePeriod',
  'depreciationEliminatedDuringThePeriod',
  'accumulatedDepreciationAsOnToDate',
  'depreciationEliminatedViaReversal',
  'netAssetValueAsOnFromDate',
  'netAssetValueAsOnToDate',
] as const;
export type BalanceKey = (typeof BALANCE_KEYS)[number];
export { BALANCE_KEYS };

export type BalanceFigures = Readonly<Record<BalanceKey, number>>;

export interface AssetBalanceRow extends BalanceFigures {
  /** The group: the category, or the card. */
  readonly key: string;
  readonly assetCategory: Named | null;
  readonly asset: string | null;
  readonly number: string | null;
  readonly assetName: string | null;
}

export interface AssetBalancesResult {
  readonly groupBy: 'assetCategory' | 'asset';
  readonly from: string;
  readonly to: string;
  /** The day before `from`, which the opening columns are headed by. */
  readonly dayBeforeFrom: string;
  readonly rows: readonly AssetBalanceRow[];
  readonly total: BalanceFigures;
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
}

const raw = (ctx: ReportContext, sql: string, ...bindings: unknown[]): Knex.Raw =>
  ctx.knex.raw(sql, bindings as Knex.RawBinding[]);

/** The default period of the screen: the fiscal year that holds today. */
export async function balancesDefaults(
  ctx: ReportContext,
): Promise<{ from: string; to: string }> {
  const today = companyToday();
  const year = await fiscalYearAt(ctx, today);
  return year
    ? { from: year.start, to: year.end }
    : { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
}

export async function assetBalances(
  ctx: ReportContext,
  filters: AssetBalancesFilters,
  input: AssetPage = {},
): Promise<AssetBalancesResult> {
  const defaults = await balancesDefaults(ctx);
  const from = isDay(filters.from) ? filters.from : defaults.from;
  const to = isDay(filters.to) ? filters.to : defaults.to;
  const groupBy = filters.groupBy ?? 'assetCategory';
  const company = await companyOf(ctx);
  const bookPicked = filters.financeBook?.trim() || null;
  // get_finance_book_condition: the lines of no book, with the book picked or else the company's default.
  const bookValues = ['', bookPicked ?? company.book ?? ''];
  const groupColumn = groupBy === 'asset' ? 'a.id' : 'a.asset_category';

  const scoped = (query: Knex.QueryBuilder, capitalized: boolean): Knex.QueryBuilder => {
    query.where('a.status', 'approved').where('a.purchase_date', '<=', to);
    if (capitalized)
      query.whereNotIn(
        'a.id',
        ctx
          .knex('asset_capitalization_asset_items as i')
          .join('asset_capitalizations as c', 'i.document_id', 'c.id')
          .select('i.asset')
          .where('c.posting_date', '<', from)
          .where('c.status', 'approved'),
      );
    if (groupBy === 'assetCategory' && filters.assetCategory)
      query.where('a.asset_category', filters.assetCategory);
    if (groupBy === 'asset' && filters.asset) query.where('a.id', filters.asset);
    if (bookPicked)
      query.whereIn(
        'a.id',
        ctx
          .knex('asset_depreciation_schedules')
          .select('asset')
          .where('finance_book', bookPicked)
          .where('status', '<>', 'cancelled'),
      );
    return query;
  };

  const heldAtFrom = 'a.purchase_date < ? and (a.disposal_date is null or a.disposal_date >= ?)';
  const disposedIn = 'a.disposal_date is not null and a.disposal_date >= ? and a.disposal_date <= ?';
  const sumCase = (condition: string, then: string, alias: string, ...bindings: unknown[]): Knex.Raw =>
    raw(ctx, `coalesce(sum(case when ${condition} then ${then} else 0 end), 0) as ${alias}`, ...bindings);

  const assetsQuery = scoped(
    ctx
      .knex(`${ASSET_TABLE} as a`)
      .select(
        raw(ctx, `${groupColumn} as grp`),
        sumCase(heldAtFrom, 'a.net_purchase_amount', 'value_from', from, from),
        sumCase('a.purchase_date >= ?', 'a.net_purchase_amount', 'new_purchase', from),
        sumCase(`${disposedIn} and a.asset_status = 'sold'`, 'a.net_purchase_amount', 'sold', from, to),
        sumCase(`${disposedIn} and a.asset_status = 'scrapped'`, 'a.net_purchase_amount', 'scrapped', from, to),
        sumCase(`${disposedIn} and a.asset_status = 'capitalized'`, 'a.net_purchase_amount', 'capitalized', from, to),
      )
      .groupBy(raw(ctx, groupColumn)),
    true,
  );
  if (groupBy === 'asset') assetsQuery.select('a.asset_name', 'a.number').groupBy('a.asset_name', 'a.number');
  const groups = await rowsOf(assetsQuery);
  guard(groups.length, input);

  type Acc = Record<'accFrom' | 'reversal' | 'eliminated' | 'during', number>;
  const accs = new Map<string, Acc>();
  const slot = (key: string): Acc => {
    let found = accs.get(key);
    if (!found) accs.set(key, (found = { accFrom: 0, reversal: 0, eliminated: 0, during: 0 }));
    return found;
  };
  const glQuery = scoped(
    ctx
      .knex(`${GL} as gle`)
      .join(`${ASSET_TABLE} as a`, 'gle.against_voucher', 'a.id')
      .join('asset_category_accounts as aca', 'aca.document_id', 'a.asset_category')
      .select(
        raw(ctx, `${groupColumn} as grp`),
        sumCase(`gle.posting_date < ? and (a.disposal_date is null or a.disposal_date >= ?)`, 'gle.debit - gle.credit', 'acc_from', from, from),
        sumCase(
          `gle.posting_date >= ? and gle.posting_date <= ? and (a.disposal_date is null or gle.posting_date <= a.disposal_date)`,
          'gle.credit',
          'reversal',
          from,
          to,
        ),
        sumCase(
          `${disposedIn} and gle.posting_date <= a.disposal_date`,
          'gle.debit - gle.credit',
          'eliminated',
          from,
          to,
        ),
        sumCase(
          `gle.posting_date >= ? and gle.posting_date <= ? and (a.disposal_date is null or gle.posting_date <= a.disposal_date)`,
          'gle.debit',
          'during',
          from,
          to,
        ),
      )
      .where('gle.against_voucher_type', 'asset')
      .where('gle.is_cancelled', false)
      .whereRaw('gle.account = coalesce(aca.depreciation_expense_account, ?)', [company.expense ?? ''])
      .whereRaw("coalesce(gle.finance_book, '') in (?, ?)", bookValues)
      .groupBy(raw(ctx, groupColumn)),
    false,
  );
  for (const row of await rowsOf(glQuery)) {
    const found = slot(str(row.grp));
    found.accFrom += numberOf(row.acc_from);
    found.reversal += numberOf(row.reversal);
    found.eliminated += numberOf(row.eliminated);
    found.during += numberOf(row.during);
  }
  // from_opening_depreciation_query: what the cards had when they were made, which no ledger line holds.
  const openingRows = await rowsOf(
    scoped(
      ctx
        .knex(`${ASSET_TABLE} as a`)
        .select(
          raw(ctx, `${groupColumn} as grp`),
          raw(
            ctx,
            'coalesce(sum(case when a.disposal_date is not null and a.disposal_date < ? then 0 else a.opening_accumulated_depreciation end), 0) as acc_from',
            from,
          ),
          raw(
            ctx,
            'coalesce(sum(case when a.disposal_date >= ? and a.disposal_date <= ? then a.opening_accumulated_depreciation else 0 end), 0) as eliminated',
            from,
            to,
          ),
        )
        .groupBy(raw(ctx, groupColumn)),
      false,
    ),
  );
  for (const row of openingRows) {
    const found = slot(str(row.grp));
    found.accFrom += numberOf(row.acc_from);
    found.eliminated += numberOf(row.eliminated);
  }

  // get_asset_value_adjustment_map*: the fixed-asset account lines other than the disposal entries.
  const adjustments = new Map<string, Record<string, number>>();
  const adjustmentQuery = ctx
    .knex(`${GL} as gle`)
    .join(`${ASSET_TABLE} as a`, 'gle.against_voucher', 'a.id')
    .join('asset_category_accounts as aca', 'aca.document_id', 'a.asset_category')
    .select(raw(ctx, `${groupColumn} as grp`))
    .where('a.status', 'approved')
    .where('a.purchase_date', '<=', to)
    .where('gle.against_voucher_type', 'asset')
    .where('gle.is_cancelled', false)
    .where('gle.is_opening', false)
    .whereRaw('gle.account = aca.fixed_asset_account')
    .whereRaw("coalesce(gle.finance_book, '') in (?, ?)", bookValues)
    .groupBy(raw(ctx, groupColumn));
  if (groupBy === 'assetCategory' && filters.assetCategory)
    adjustmentQuery.where('a.asset_category', filters.assetCategory);
  if (groupBy === 'asset' && filters.asset) adjustmentQuery.where('a.id', filters.asset);
  const isAdjustment =
    "gle.voucher_type not in ('salesInvoice', 'assetCapitalization') and gle.voucher_no <> coalesce(a.journal_entry_for_scrap, '')";
  const held = 'a.disposal_date is null or a.disposal_date >= ?';
  const inSum = (condition: string, alias: string, ...bindings: unknown[]): Knex.Raw =>
    sumCase(condition, 'gle.debit - gle.credit', alias, ...bindings);
  adjustmentQuery.select(
    inSum(`(${held}) and gle.posting_date < ?`, 'before_from', from, from),
    inSum(`${isAdjustment} and (${held}) and gle.posting_date <= ?`, 'till_to', from, to),
    ...(['sold', 'scrapped', 'capitalized'] as const).map((status) =>
      inSum(
        `${isAdjustment} and (${held}) and gle.posting_date <= ? and a.disposal_date is not null and a.disposal_date <= ? and a.asset_status = '${status}'`,
        `of_${status}`,
        from,
        to,
        to,
      ),
    ),
  );
  for (const row of await rowsOf(adjustmentQuery))
    adjustments.set(str(row.grp), {
      before: numberOf(row.before_from),
      till: numberOf(row.till_to),
      sold: numberOf(row.of_sold),
      scrapped: numberOf(row.of_scrapped),
      capitalized: numberOf(row.of_capitalized),
    });

  const categoryNames =
    groupBy === 'assetCategory'
      ? await namesOf(ctx, 'asset_categories', groups.map((group) => text(group.grp)))
      : new Map<string, Row>();

  const rows: AssetBalanceRow[] = groups.map((group) => {
    const key = str(group.grp);
    const acc = accs.get(key) ?? { accFrom: 0, reversal: 0, eliminated: 0, during: 0 };
    const adjust = adjustments.get(key) ?? { before: 0, till: 0, sold: 0, scrapped: 0, capitalized: 0 };
    const valueFrom = numberOf(group.value_from) + adjust.before;
    const sold = numberOf(group.sold) + adjust.sold;
    const scrapped = numberOf(group.scrapped) + adjust.scrapped;
    const capitalized = numberOf(group.capitalized) + adjust.capitalized;
    const during = adjust.till - adjust.before;
    const valueTo = valueFrom + numberOf(group.new_purchase) - sold - scrapped - capitalized + during;
    const accTo = acc.accFrom + acc.during - acc.eliminated - acc.reversal;
    return {
      key,
      assetCategory:
        groupBy === 'assetCategory'
          ? { id: key, name: text(categoryNames.get(key)?.name) }
          : null,
      asset: groupBy === 'asset' ? key : null,
      number: groupBy === 'asset' ? text(group.number) : null,
      assetName: groupBy === 'asset' ? text(group.asset_name) : null,
      valueAsOnFromDate: money(valueFrom),
      valueOfNewPurchase: money(numberOf(group.new_purchase)),
      valueOfSoldAsset: money(sold),
      valueOfScrappedAsset: money(scrapped),
      valueOfCapitalizedAsset: money(capitalized),
      adjustmentDuringPeriod: money(during),
      valueAsOnToDate: money(valueTo),
      accumulatedDepreciationAsOnFromDate: money(acc.accFrom),
      depreciationAmountDuringThePeriod: money(acc.during),
      depreciationEliminatedDuringThePeriod: money(acc.eliminated),
      accumulatedDepreciationAsOnToDate: money(accTo),
      depreciationEliminatedViaReversal: money(acc.reversal),
      netAssetValueAsOnFromDate: money(valueFrom - acc.accFrom),
      netAssetValueAsOnToDate: money(valueTo - accTo),
    };
  });
  rows.sort((a, b) =>
    str(a.assetCategory?.name ?? a.number ?? a.key).localeCompare(
      str(b.assetCategory?.name ?? b.number ?? b.key),
      'vi',
    ),
  );
  const total = Object.fromEntries(
    BALANCE_KEYS.map((key) => [key, money(rows.reduce((sum, row) => sum + row[key], 0))]),
  ) as Record<BalanceKey, number>;
  const cut = page(rows, input);
  return {
    groupBy,
    from,
    to,
    dayBeforeFrom: addDays(from, -1),
    rows: cut.rows,
    total,
    count: cut.count,
    page: cut.page,
    pageCount: cut.pageCount,
  };
}
