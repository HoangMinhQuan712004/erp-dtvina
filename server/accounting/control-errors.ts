/**
 * The refusals of B8: the frozen date of the books, the credit and overdue limits of a customer, and the opening invoice tool
 * (docs/design/accounting-fields/so-va-thanh-toan.md 7 and 8.1, hoa-don.md 2.7 and 2.8). The value is the category the API
 * answers with, as in `errors.ts`. A reason is added here, to `accounting.errors.*` of the three locale files, and to a test.
 *
 * `ACCOUNTING_FROZEN_*` name the cell `postingDate`; the messages of the limits and the frozen date carry what the person must
 * know (the date, the amounts) in `metadata`, so the client says it in the person's language.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

export const CONTROL_ERRORS = {
  // The frozen date (`check_freezing_date`): `accounts_frozen_till_date` and the role allowed to write on or before it.
  ACCOUNTING_FROZEN_POSTING: 'FAILED_PRECONDITION',
  ACCOUNTING_FROZEN_CANCEL: 'FAILED_PRECONDITION',
  ACCOUNTING_FROZEN_UNRECONCILE: 'FAILED_PRECONDITION',
  // The credit limit and the overdue limit of a customer (`check_credit_limit`, `check_overdue_billing_threshold`).
  ACCOUNTING_CREDIT_LIMIT_EXCEEDED: 'FAILED_PRECONDITION',
  ACCOUNTING_CREDIT_LIMIT_BELOW_OUTSTANDING: 'INVALID_ARGUMENT',
  ACCOUNTING_OVERDUE_LIMIT_EXCEEDED: 'FAILED_PRECONDITION',
  // The opening invoice tool (`opening_invoice_creation_tool.py`): a row names its number in `metadata.row`.
  ACCOUNTING_OPENING_NO_ROWS: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_TOO_MANY_ROWS: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_KEY_SCOPE: 'FAILED_PRECONDITION',
  ACCOUNTING_OPENING_TYPE_INVALID: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_QTY: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_PARTY_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_PARTY_NOT_FOUND: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_PARTY_AMBIGUOUS: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_AMOUNT_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_ACCOUNT_NOT_TEMPORARY: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_ROW_COST_CENTER_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_OPENING_SUPPLIER_GROUP_REQUIRED: 'FAILED_PRECONDITION',
  ACCOUNTING_OPENING_RUN_NOT_FOUND: 'INVALID_ARGUMENT',
  // A row failed in a way the tool cannot name (the invoice rules name their own reasons).
  ACCOUNTING_OPENING_ROW_FAILED: 'FAILED_PRECONDITION',
} as const satisfies Record<string, Category>;

export type ControlErrorReason = keyof typeof CONTROL_ERRORS;
