/**
 * The refusals of the repost tools and the account merge (B12; docs/design/accounting-fields/gd2-so-ky-chieu.md 5 and 6). The value
 * is the category the API answers with, as in `errors.ts`. A reason is added here, to `accounting.errors.*` of the three locale files
 * (`client/locales/accounting-repost/`), and to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

export const REPOST_ERRORS = {
  // repost_accounting_ledger.py validate_vouchers and validate_for_deferred_accounting's neighbours.
  ACCOUNTING_REPOST_NO_VOUCHERS: 'INVALID_ARGUMENT',
  ACCOUNTING_REPOST_TOO_MANY: 'INVALID_ARGUMENT',
  ACCOUNTING_REPOST_TYPE_NOT_ALLOWED: 'INVALID_ARGUMENT',
  ACCOUNTING_REPOST_DUPLICATE: 'INVALID_ARGUMENT',
  ACCOUNTING_REPOST_VOUCHER_NOT_FOUND: 'INVALID_ARGUMENT',
  ACCOUNTING_REPOST_VOUCHER_NOT_APPROVED: 'FAILED_PRECONDITION',
  ACCOUNTING_REPOST_PERIOD_CLOSED: 'FAILED_PRECONDITION',
  // start_repost: a finished or running repost cannot be started again.
  ACCOUNTING_REPOST_IN_PROGRESS: 'FAILED_PRECONDITION',
  ACCOUNTING_REPOST_FINISHED: 'FAILED_PRECONDITION',
  ACCOUNTING_REPOST_NOT_APPROVED: 'FAILED_PRECONDITION',
  // Repost Payment Ledger: only the four vouchers of the payment ledger.
  ACCOUNTING_REPOST_PAYMENT_TYPE: 'INVALID_ARGUMENT',
  // ledger_merge.py and account.py merge_account.
  ACCOUNTING_MERGE_BALANCE: 'FAILED_PRECONDITION',
  ACCOUNTING_MERGE_NOT_IDLE: 'FAILED_PRECONDITION',
  ACCOUNTING_MERGE_CLOSING_RUNNING: 'FAILED_PRECONDITION',
  ACCOUNTING_MERGE_SAME_ACCOUNT: 'INVALID_ARGUMENT',
  ACCOUNTING_MERGE_ACCOUNT_LOCKED: 'FAILED_PRECONDITION',
  ACCOUNTING_MERGE_ROW_DUPLICATE: 'INVALID_ARGUMENT',
  ACCOUNTING_MERGE_ROW_TARGET: 'INVALID_ARGUMENT',
  ACCOUNTING_MERGE_IN_PROGRESS: 'FAILED_PRECONDITION',
} as const satisfies Record<string, Category>;
