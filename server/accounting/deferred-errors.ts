/**
 * The refusals of B19, deferred revenue and expense (docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 3; ERPNext
 * accounts/services/deferred_accounting.py, accounts/deferred_revenue.py, process_deferred_accounting.py). The value is the category the
 * API answers with, as in `errors.ts`. A reason is added here, to `accounting.errors.*` of the three locale files
 * (`client/locales/accounting-b19/`), and to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

export const DEFERRED_ERRORS = {
  // DeferredAccountingService.validate_income_expense_account / validate_start_and_end_date (deferred_accounting.py:20-57)
  ACCOUNTING_DEFERRED_ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_DEFERRED_ACCOUNT_INVALID: 'INVALID_ARGUMENT',
  ACCOUNTING_DEFERRED_DATES_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_DEFERRED_START_AFTER_END: 'INVALID_ARGUMENT',
  ACCOUNTING_DEFERRED_END_BEFORE_POSTING: 'INVALID_ARGUMENT',
  // validate_service_stop_date (deferred_revenue.py:25-49)
  ACCOUNTING_DEFERRED_STOP_BEFORE_START: 'INVALID_ARGUMENT',
  ACCOUNTING_DEFERRED_STOP_AFTER_END: 'INVALID_ARGUMENT',
  ACCOUNTING_DEFERRED_STOP_CHANGED: 'FAILED_PRECONDITION',
  // repost_accounting_ledger.py validate_docs_for_deferred_accounting
  ACCOUNTING_DEFERRED_REPOST_BLOCKED: 'FAILED_PRECONDITION',
  // process_deferred_accounting.py:35
  ACCOUNTING_DEFERRED_PROCESS_DATES: 'INVALID_ARGUMENT',
  // process_deferred_accounting.js `validate`: no hand-made run while the automatic booking is on.
  ACCOUNTING_DEFERRED_PROCESS_MANUAL: 'FAILED_PRECONDITION',
  // The run itself (the booking of the rows, the approved run, the reversal).
  ACCOUNTING_DEFERRED_PROCESS_FAILED: 'FAILED_PRECONDITION',
  // The routes.
  ACCOUNTING_DEFERRED_CALLER: 'FAILED_PRECONDITION',
  ACCOUNTING_DEFERRED_SCHEDULE_TYPE: 'INVALID_ARGUMENT',
} as const satisfies Record<string, Category>;
