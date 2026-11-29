import type { Knex } from 'knex';

import { ReportError, type ReportContext } from './shared.js';

/**
 * The finance book filter of the reports (B17, gd3-ngoai-te.md 6; decision 8 of the coordinator: every condition of ERPNext's reports).
 * A line with no book (null or '') is in every book; a line with a book is in a report of that book, or of the company's default book
 * when `includeDefaultBookEntries` is on (it is by default, as the checkbox of the ERPNext screens is). Where ERPNext differs from report to
 * report the `flavour` says which one is followed:
 * - `ledger` (general_ledger.py:322, `get_conditions`): with the default entries included and a book picked that is not the
 *   company's default one, the report is refused ("To use a different finance book, please uncheck 'Include Default FB Entries'"); a
 *   book picked reads `(book, none)`; none picked reads the company's default book and none; with the default entries left out and
 *   none picked only the lines with no book are read.
 * - `statement` (financial_statements.py:826 and trial_balance.py:341, 689): the same refusal; the books read are `(book, default, none)`
 *   with the default entries, `(book, none)` without them; no book picked is an empty book name, so the lines of no book.
 * - `partyLedger` (accounts_receivable.py:1019, customer_ledger_summary.py:387): a book picked reads that book only (no `none`), none
 *   picked reads every line.
 * - `dayBook` (day_book.py:86): the lines of no book and of the company's default book.
 */
export interface FinanceBookFilters {
  readonly financeBook?: string | undefined;
  readonly includeDefaultBookEntries?: boolean | undefined;
}

export type BookFlavour = 'ledger' | 'statement' | 'partyLedger' | 'dayBook';

export interface BookCondition {
  /** The book names the column may hold; '' stands for no book (which also matches a null). */
  readonly values: readonly string[];
  /** The null counts as no book. False for `partyLedger`, which compares the book itself. */
  readonly orNull: boolean;
}

export const FINANCE_BOOK_ERRORS = {
  ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT:
    "To use a different finance book, please uncheck 'Include Default FB Entries'",
} as const;

async function defaultBook(ctx: ReportContext): Promise<string> {
  const row = await ctx
    .knex('companies')
    .first<Record<string, unknown> | undefined>('default_finance_book');
  const value = row?.default_finance_book;
  return typeof value === 'string' ? value : '';
}

/** What the report reads of the book column, or null when it reads every line. */
export async function financeBookCondition(
  ctx: ReportContext,
  filters: FinanceBookFilters,
  flavour: BookFlavour,
): Promise<BookCondition | null> {
  const picked = filters.financeBook?.trim() ?? '';
  const include = filters.includeDefaultBookEntries !== false;
  if (flavour === 'partyLedger')
    return picked ? { values: [picked], orNull: false } : null;
  const company = await defaultBook(ctx);
  if (flavour === 'dayBook') return { values: ['', company], orNull: true };
  if (include && picked && company && picked !== company)
    throw new ReportError(
      'ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT',
      FINANCE_BOOK_ERRORS.ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT,
      400,
      'financeBook',
    );
  if (flavour === 'ledger') {
    if (include) return { values: [picked || company, ''], orNull: true };
    return { values: picked ? [picked, ''] : [''], orNull: true };
  }
  return { values: include ? [picked, company, ''] : [picked, ''], orNull: true };
}

/** `(column IN (values) OR column IS NULL)`; `table` qualifies the column when the query joins. */
export function applyFinanceBook<T extends Knex.QueryBuilder>(
  query: T,
  condition: BookCondition | null,
  table?: string,
): T {
  if (!condition) return query;
  const column = table ? `${table}.finance_book` : 'finance_book';
  query.where(function () {
    this.whereIn(column, [...new Set(condition.values)]);
    if (condition.orNull) this.orWhereNull(column);
  });
  return query;
}
