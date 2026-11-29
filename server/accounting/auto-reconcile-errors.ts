/**
 * The refusals of the automatic reconciliation (B13; docs/design/accounting-fields/gd2-so-ky-chieu.md 7). The value is the category
 * the API answers with, as in `errors.ts`. A reason is added here, to `accounting.errors.*` of the three locale files
 * (`client/locales/accounting-b13/`), and to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

export const AUTO_RECONCILE_ERRORS = {
  // process_payment_reconciliation.py validate
  ACCOUNTING_AUTORECON_PARTY: 'INVALID_ARGUMENT',
  ACCOUNTING_AUTORECON_ACCOUNT: 'INVALID_ARGUMENT',
  ACCOUNTING_AUTORECON_BANK_ACCOUNT: 'INVALID_ARGUMENT',
  ACCOUNTING_AUTORECON_DATES: 'INVALID_ARGUMENT',
  // trigger_job_for_doc, pause_job_for_doc, on_cancel
  ACCOUNTING_AUTORECON_DISABLED: 'FAILED_PRECONDITION',
  ACCOUNTING_AUTORECON_NOT_APPROVED: 'FAILED_PRECONDITION',
  ACCOUNTING_AUTORECON_NOT_STARTABLE: 'FAILED_PRECONDITION',
  ACCOUNTING_AUTORECON_NOT_PAUSABLE: 'FAILED_PRECONDITION',
  ACCOUNTING_AUTORECON_RUNNING: 'FAILED_PRECONDITION',
  // payment_reconciliation.py:603, the manual button while a job runs for the same filters
  ACCOUNTING_AUTORECON_FILTER_RUNNING: 'FAILED_PRECONDITION',
} as const satisfies Record<string, Category>;
