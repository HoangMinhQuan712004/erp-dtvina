/**
 * The refusals of B10: the accounting period, the period closing voucher and the closed books
 * (docs/design/accounting-fields/gd2-so-ky-chieu.md 1.1 to 1.6 and 8). The value is the category the API answers with, as in
 * `errors.ts`. A reason is added here, to `docs.errors.*` of the three locale files, and to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

export const PERIOD_ERRORS = {
  // accounting_period.py: validate_dates, validate_overlap.
  ACCOUNTING_PERIOD_DATES: 'INVALID_ARGUMENT',
  ACCOUNTING_PERIOD_FUTURE: 'INVALID_ARGUMENT',
  ACCOUNTING_PERIOD_OVERLAP: 'FAILED_PRECONDITION',
  ACCOUNTING_PERIOD_DOCUMENT_TYPE: 'INVALID_ARGUMENT',
  // validate_accounting_period_on_doc_save and gl_validator.validate_accounting_period.
  ACCOUNTING_PERIOD_CLOSED_DOCUMENT: 'FAILED_PRECONDITION',
  ACCOUNTING_PERIOD_CLOSED: 'FAILED_PRECONDITION',
  // period_closing_voucher.py: validate, on_submit, on_cancel.
  ACCOUNTING_PCV_DATES: 'INVALID_ARGUMENT',
  ACCOUNTING_PCV_START_DATE: 'FAILED_PRECONDITION',
  ACCOUNTING_PCV_PREVIOUS_NOT_COMPLETED: 'FAILED_PRECONDITION',
  ACCOUNTING_PCV_PREVIOUS_NOT_CLOSED: 'FAILED_PRECONDITION',
  ACCOUNTING_PCV_LATER_EXISTS: 'FAILED_PRECONDITION',
  ACCOUNTING_PCV_CLOSING_ACCOUNT: 'INVALID_ARGUMENT',
  ACCOUNTING_PCV_CLOSING_ACCOUNT_CURRENCY: 'INVALID_ARGUMENT',
  ACCOUNTING_PCV_NOT_PROCESSABLE: 'FAILED_PRECONDITION',
  // gl_validator.validate_against_pcv.
  ACCOUNTING_PERIOD_CLOSING_BOOKS: 'FAILED_PRECONDITION',
  ACCOUNTING_PERIOD_CLOSING_OPENING: 'FAILED_PRECONDITION',
  // 8.2: the immutable ledger.
  ACCOUNTING_IMMUTABLE_DELETE: 'FAILED_PRECONDITION',
  // Frappe's LinkExistsError when a cancelled voucher is deleted (delete_doc.py `check_if_doc_is_linked`), and the cancelled repost
  // document that still names it (accounts_controller.py `_remove_references_in_repost_doctypes`).
  ACCOUNTING_VOUCHER_LINKED: 'FAILED_PRECONDITION',
} as const satisfies Record<string, Category>;
