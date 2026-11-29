import { applyFinanceBook, type BookCondition } from './finance-book.js';
import { applyDimensionFilters, type DimensionFilters } from './dimension-filter.js';
import type { Sums } from './general-ledger.js';
import { GL, rowsOf, str, sumOf, type ReportContext } from './shared.js';
import { dateText } from '../records.js';

/**
 * The opening of a report from the closing balances of the last period closing voucher (accounts/report/trial_balance/
 * trial_balance.py `get_rootwise_opening_balances`, :168-219; docs/design/accounting-fields/gd2-so-ky-chieu.md 1.6 "Đọc"): the
 * rows of the last approved voucher that ended before the report starts (`account_closing_balances`, cumulative), plus what the ledger
 * holds from the day after that voucher up to the day before the report, when the report starts later than the next day.
 *
 * Used unless Accounts Settings `ignoreAccountClosingBalance` is on (the reports then read the whole ledger), and only when there is
 * such a voucher; the caller keeps its own ledger sum otherwise. Differences from ERPNext: a voucher that has not finished writing
 * its balances (`gleProcessingStatus` is not `completed`) is not read, because its rows are not there yet and the opening would lose
 * everything before the report; the reports of erp2 have no finance book, so that filter is absent.
 */
export interface ClosingOpening {
  /** The voucher the opening reads, and the last day it closed. */
  readonly voucher: string;
  readonly closedUntil: string;
  /** The opening of each account: gross debit and credit. */
  readonly accounts: ReadonlyMap<string, { debit: number; credit: number }>;
}

export async function closingOpening(
  ctx: ReportContext,
  input: {
    readonly from: string;
    readonly yearStart: string;
    readonly costCenters: readonly string[] | null;
    /** The project and dimension filters: the closing balances keep these columns. */
    readonly dimensions?: DimensionFilters;
    /** B17: the finance book condition of the report (trial_balance.py:341). */
    readonly book?: BookCondition | null;
    /** `with_period_closing_entry_for_opening`. */
    readonly withClosingEntries: boolean;
    /** `show_unclosed_fy_pl_balances`. */
    readonly keepEarlierProfitLoss: boolean;
  },
): Promise<ClosingOpening | null> {
  const settings = (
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
  const yes = (value: unknown): boolean =>
    value === true || value === 1 || value === '1';
  if (yes(settings?.ignore_account_closing_balance)) return null;
  const last = (
    await rowsOf(
      ctx
        .knex('period_closing_vouchers')
        .select('id', 'period_end_date')
        .where({ status: 'approved', gle_processing_status: 'completed' })
        .where('period_end_date', '<', input.from)
        .orderBy('period_end_date', 'desc')
        .limit(1),
    )
  )[0];
  if (!last) return null;
  const closedUntil = dateText(last.period_end_date) ?? '';
  const accounts = new Map<string, { debit: number; credit: number }>();
  const add = (rows: readonly Record<string, unknown>[]): void => {
    for (const row of rows) {
      const key = str(row.account);
      const held = accounts.get(key) ?? { debit: 0, credit: 0 };
      held.debit += sumOf(row.d);
      held.credit += sumOf(row.c);
      accounts.set(key, held);
    }
  };
  const closing = ctx
    .knex('account_closing_balances')
    .select('account')
    .sum({ d: 'debit', c: 'credit' })
    .where('period_closing_voucher', str(last.id))
    .groupBy('account');
  // `is_period_closing_voucher_entry = 0` unless the report keeps the closing entries in the opening.
  if (!input.withClosingEntries)
    closing.where('is_period_closing_voucher_entry', false);
  if (input.costCenters) closing.whereIn('cost_center', [...input.costCenters]);
  if (input.dimensions) applyDimensionFilters(closing, input.dimensions);
  applyFinanceBook(closing, input.book ?? null);
  add(await rowsOf(closing));
  // A report that starts mid-year also reads the ledger from the day after the voucher.
  const next = new Date(Date.parse(`${closedUntil}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  if (next < input.from) {
    const gap = ctx
      .knex(GL)
      .select('account')
      .sum({ d: 'debit', c: 'credit' })
      .where('is_cancelled', false)
      .where('posting_date', '>=', next)
      .where('posting_date', '<', input.from)
      .groupBy('account');
    if (!yes(settings?.ignore_is_opening_check_for_reporting))
      gap.where('is_opening', false);
    if (!input.withClosingEntries)
      gap.whereNot('voucher_type', 'periodClosingVoucher');
    if (input.costCenters) gap.whereIn('cost_center', [...input.costCenters]);
    if (input.dimensions) applyDimensionFilters(gap, input.dimensions);
    applyFinanceBook(gap, input.book ?? null);
    if (!input.keepEarlierProfitLoss)
      gap.whereNot(function () {
        this.where('posting_date', '<', input.yearStart).whereIn(
          'account',
          ctx
            .knex('accounts')
            .select('id')
            .where('report_type', 'profitAndLoss'),
        );
      });
    add(await rowsOf(gap));
  }
  return { voucher: str(last.id), closedUntil, accounts };
}

/** Replaces the opening sums of a report (`preD`, `preC`) with the closing opening's. */
export function applyClosingOpening(
  sums: Map<string, Sums>,
  opening: ClosingOpening,
  blank: () => Sums,
): void {
  for (const sum of sums.values()) {
    sum.preD = 0;
    sum.preC = 0;
  }
  for (const [account, held] of opening.accounts) {
    let sum = sums.get(account);
    if (!sum) sums.set(account, (sum = blank()));
    sum.preD = held.debit;
    sum.preC = held.credit;
  }
}
