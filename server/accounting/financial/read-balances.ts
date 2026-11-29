import { applyFinanceBook, type BookCondition } from '../reports/finance-book.js';
import type { Knex } from 'knex';

import {
  applyDimensionFilters,
  type DimensionFilters,
} from '../reports/dimension-filter.js';
import {
  GL,
  ReportError,
  money,
  rowsOf,
  str,
  sumOf,
  type ReportContext,
} from '../reports/shared.js';
import { dateText } from '../records.js';

/**
 * The one place the financial statements read a balance (docs/design/accounting-fields/gd2-bao-cao.md 1.3 and 10 step 2; ERPNext
 * `financial_statements.py` `set_gl_entries_by_account`, :621-692, and the engine's `_get_opening_balances`, :540-640). The caller
 * names the columns it wants as buckets, each "the net of debit minus credit from `from` to `to`" (`from` null: from the beginning of
 * the books, a balance). A bucket that starts at the beginning reads the closing balances of the last approved period closing voucher
 * that ended before `closingBefore`, plus the ledger from the day after that voucher; unless Accounts Settings
 * `ignoreAccountClosingBalance` is on, or there is no such voucher, then it reads the ledger from the beginning. One statement
 * for the ledger whatever the number of buckets (a `CASE` column for each), and one for the closing balances.
 *
 * Which lines count:
 * - `pcvEntries`: `keep` counts the lines of a period closing voucher (a balance sheet keeps them: that is how last year's profit
 *   reaches the retained earnings); `drop` leaves every one of them out (a profit and loss statement); `dropExceptHeads` leaves out all but
 *   the ones on a closing account (the report engine: the profit and loss accounts are reversed by the voucher, the retained earnings
 *   survive).
 * - Opening-flag lines are left out of what is read after a closing voucher (ERPNext `ignore_opening_entries`: the voucher's balances
 *   already hold them) unless Accounts Settings `ignoreIsOpeningCheckForReporting` is on.
 *
 * Differences from ERPNext, each on purpose: a voucher still writing its balances (`gleProcessingStatus` not `completed`) is not
 * read (B10 lệch a); there is no per-user restriction on ledger lines in this application, so `has_gl_entry_restrictions` is never
 * true; there is no finance book and no presentation currency.
 */
export type PcvEntries = 'keep' | 'drop' | 'dropExceptHeads';

export interface Bucket {
  readonly key: string;
  readonly from: string | null;
  readonly to: string;
}

export interface BalanceSpec {
  readonly buckets: readonly Bucket[];
  /** Only the ledger accounts (not groups) of these root types (`asset`, `liability`, ...). Absent: every account. */
  readonly rootTypes?: readonly string[] | undefined;
  /** The day a closing voucher must have ended before to be read for the buckets that start at the beginning. Null: never. */
  readonly closingBefore?: string | null | undefined;
  readonly pcvEntries: PcvEntries;
  /** Already expanded to the cost centres below the ones chosen. */
  readonly costCenters?: readonly string[] | undefined;
  readonly dimensions?: DimensionFilters | undefined;
  /** B17: the finance book condition of the statement. */
  readonly book?: BookCondition | null | undefined;
}

export interface BalanceResult {
  /** For each account that holds a line, the net (debit minus credit) of each bucket by key. */
  readonly sums: ReadonlyMap<string, Readonly<Record<string, number>>>;
  /** The closing voucher read, and the last day it covers; null when the ledger was read from the beginning. */
  readonly closing: { readonly voucher: string; readonly until: string } | null;
}

const yes = (value: unknown): boolean =>
  value === true || value === 1 || value === '1';

export async function reportSettings(
  ctx: ReportContext,
): Promise<{ ignoreClosing: boolean; ignoreIsOpening: boolean }> {
  const row = (
    await rowsOf(
      ctx
        .knex('account_settings')
        .select(
          'ignore_account_closing_balance',
          'ignore_is_opening_check_for_reporting',
        )
        .limit(1),
    )
  )[0];
  return {
    ignoreClosing: yes(row?.ignore_account_closing_balance),
    ignoreIsOpening: yes(row?.ignore_is_opening_check_for_reporting),
  };
}

/** The last approved voucher that ended before `before` and has written its balances. */
export async function lastClosing(
  ctx: ReportContext,
  before: string,
): Promise<{ voucher: string; until: string } | null> {
  const row = (
    await rowsOf(
      ctx
        .knex('period_closing_vouchers')
        .select('id', 'period_end_date')
        .where({ status: 'approved', gle_processing_status: 'completed' })
        .where('period_end_date', '<', before)
        .orderBy('period_end_date', 'desc')
        .limit(1),
    )
  )[0];
  if (!row) return null;
  return { voucher: str(row.id), until: dateText(row.period_end_date) ?? '' };
}

const HEADS = (ctx: ReportContext): Knex.QueryBuilder =>
  ctx
    .knex('period_closing_vouchers')
    .select('closing_account_head')
    .where('status', 'approved')
    .whereNotNull('closing_account_head');

/** The id of the accounts of a root type that are not groups, as a sub-select. */
const rootAccounts = (
  ctx: ReportContext,
  rootTypes: readonly string[],
): Knex.QueryBuilder =>
  ctx
    .knex('accounts')
    .select('id')
    .where('is_group', false)
    .whereIn('root_type', [...rootTypes]);

export async function readBalances(
  ctx: ReportContext,
  spec: BalanceSpec,
): Promise<BalanceResult> {
  const settings = await reportSettings(ctx);
  const startsAtBeginning = spec.buckets.some((bucket) => bucket.from === null);
  const closing =
    startsAtBeginning && spec.closingBefore && !settings.ignoreClosing
      ? await lastClosing(ctx, spec.closingBefore)
      : null;
  const sums = new Map<string, Record<string, number>>();
  const add = (account: string, key: string, value: number): void => {
    let row = sums.get(account);
    if (!row) sums.set(account, (row = {}));
    row[key] = money((row[key] ?? 0) + value);
  };
  // A bucket reads the closing balances when it starts at the beginning and reaches past the voucher.
  const viaClosing = (bucket: Bucket): boolean =>
    closing !== null && bucket.from === null && bucket.to >= closing.until;

  if (closing) {
    const query = ctx
      .knex('account_closing_balances as acb')
      .select('acb.account')
      .sum({ d: 'acb.debit', c: 'acb.credit' })
      .where('acb.period_closing_voucher', closing.voucher)
      .groupBy('acb.account');
    if (spec.rootTypes?.length)
      query.whereIn('acb.account', rootAccounts(ctx, spec.rootTypes));
    if (spec.pcvEntries === 'drop')
      query.where('acb.is_period_closing_voucher_entry', false);
    else if (spec.pcvEntries === 'dropExceptHeads')
      query.where(function () {
        this.where('acb.is_period_closing_voucher_entry', false).orWhereIn(
          'acb.account',
          HEADS(ctx),
        );
      });
    if (spec.costCenters?.length)
      query.whereIn('acb.cost_center', [...spec.costCenters]);
    if (spec.dimensions) applyDimensionFilters(query, spec.dimensions, 'acb');
    applyFinanceBook(query, spec.book ?? null, 'acb');
    for (const row of await rowsOf(query)) {
      const net = money(sumOf(row.d) - sumOf(row.c));
      for (const bucket of spec.buckets)
        if (viaClosing(bucket)) add(str(row.account), bucket.key, net);
    }
  }

  // The ledger: one statement, a column for each bucket.
  const columns: { sql: string; bindings: string[] }[] = [];
  let lower: string | null = null;
  let unbounded = false;
  let upper = '';
  const after = closing
    ? new Date(Date.parse(`${closing.until}T00:00:00Z`) + 86_400_000)
        .toISOString()
        .slice(0, 10)
    : null;
  for (const bucket of spec.buckets) {
    const bindings: string[] = [];
    let condition: string;
    let low: string | null;
    if (viaClosing(bucket) && after) {
      // The day after the voucher on; opening-flag lines are in its balances already.
      condition = 'posting_date >= ? AND posting_date <= ?';
      bindings.push(after, bucket.to);
      if (!settings.ignoreIsOpening) condition += ' AND is_opening = false';
      low = after;
    } else if (bucket.from === null) {
      condition = 'posting_date <= ?';
      bindings.push(bucket.to);
      low = null;
    } else {
      condition = 'posting_date >= ? AND posting_date <= ?';
      bindings.push(bucket.from, bucket.to);
      low = bucket.from;
    }
    if (low === null) unbounded = true;
    else if (lower === null || low < lower) lower = low;
    if (bucket.to > upper) upper = bucket.to;
    columns.push({
      sql: `COALESCE(SUM(CASE WHEN ${condition} THEN debit - credit ELSE 0 END), 0) AS "${bucket.key}"`,
      bindings,
    });
  }
  if (!spec.buckets.length) return { sums, closing };
  const query = ctx
    .knex(GL)
    .select('account')
    .where('is_cancelled', false)
    .where('posting_date', '<=', upper)
    .groupBy('account');
  for (const column of columns)
    query.select(ctx.knex.raw(column.sql, column.bindings));
  if (!unbounded && lower) query.where('posting_date', '>=', lower);
  if (spec.rootTypes?.length)
    query.whereIn('account', rootAccounts(ctx, spec.rootTypes));
  if (spec.pcvEntries === 'drop')
    query.whereNot('voucher_type', 'periodClosingVoucher');
  else if (spec.pcvEntries === 'dropExceptHeads')
    query.where(function () {
      this.whereNot('voucher_type', 'periodClosingVoucher').orWhereIn(
        'account',
        HEADS(ctx),
      );
    });
  if (spec.costCenters?.length)
    query.whereIn('cost_center', [...spec.costCenters]);
  if (spec.dimensions) applyDimensionFilters(query, spec.dimensions);
  applyFinanceBook(query, spec.book ?? null);
  for (const row of await rowsOf(query))
    for (const bucket of spec.buckets) {
      const value = sumOf(row[bucket.key]);
      if (value !== 0) add(str(row.account), bucket.key, value);
    }
  return { sums, closing };
}

/**
 * The cap on the ledger lines one run reads (`FINANCIAL_STATEMENT_GL_ROWS_MAX`, gd2-bao-cao.md 1.6 and 1.7). The environment sets it for
 * the tests that exercise the 413 path.
 */
export const GL_ROWS_MAX_DEFAULT = 2_000_000;
export function glRowsMax(): number {
  const given = Number(process.env.FINANCIAL_STATEMENT_GL_ROWS_MAX);
  return Number.isFinite(given) && given > 0 ? given : GL_ROWS_MAX_DEFAULT;
}

/**
 * Counts the ledger lines up to the day, stopping at `max + 1` (an index read, never the whole book): over the cap the answer is a
 * 413 that says how to narrow the run or to run it in the background. `from` null counts from the beginning (a balance sheet with no
 * closing voucher).
 */
export async function guardRows(
  ctx: ReportContext,
  range: { from: string | null; to: string },
  background: boolean,
): Promise<number> {
  const max = glRowsMax();
  const inner = ctx
    .knex(GL)
    .select(ctx.knex.raw('1 as one'))
    .where('is_cancelled', false)
    .where('posting_date', '<=', range.to)
    .limit(max + 1);
  if (range.from) inner.where('posting_date', '>=', range.from);
  const row = (
    await rowsOf(ctx.knex.from(inner.as('lines')).count({ n: '*' }))
  )[0];
  const rows = Number(row?.n ?? 0);
  if (rows > max && !background)
    throw new ReportError(
      'ACCOUNTING_REPORT_TOO_LARGE',
      'The period holds too many ledger lines for one answer. Narrow the period or run it in the background.',
      413,
      undefined,
      { rows, max, background: true },
    );
  return rows;
}
