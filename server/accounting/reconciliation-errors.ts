/**
 * The refusals of the reconciliation tool and of Unreconcile Payment (docs/design/accounting-fields/so-va-thanh-toan.md, 5 and 6).
 * Each is `ACCOUNTING_RECON_<name>` and names the cell it is about (`lines.allocations.0.allocatedAmount`). The value is the
 * category the API answers with, as in `errors.ts`. A reason is added here, to `accounting.errors.*` of the three locale files, and
 * to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

const NAMES = {
  // What the tool is asked to work on (`check_mandatory_to_fetch`).
  PARTY_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNT_INVALID: 'INVALID_ARGUMENT',
  // `default_advance_account`: a leaf account of the advance kind.
  ADVANCE_ACCOUNT_INVALID: 'INVALID_ARGUMENT',
  // The allocation rows (`validate_allocation`).
  NO_ALLOCATIONS: 'INVALID_ARGUMENT',
  ALLOCATED_REQUIRED: 'INVALID_ARGUMENT',
  PAYMENT_TYPE_INVALID: 'INVALID_ARGUMENT',
  INVOICE_TYPE_INVALID: 'INVALID_ARGUMENT',
  ROW_REQUIRED: 'INVALID_ARGUMENT',
  SAME_VOUCHER: 'INVALID_ARGUMENT',
  // The side that pays.
  SOURCE_NOT_FOUND: 'INVALID_ARGUMENT',
  SOURCE_NOT_APPROVED: 'FAILED_PRECONDITION',
  SOURCE_PARTY_MISMATCH: 'INVALID_ARGUMENT',
  SOURCE_DIRECTION: 'INVALID_ARGUMENT',
  RETURN_REQUIRED: 'INVALID_ARGUMENT',
  ENTRY_MODIFIED: 'FAILED_PRECONDITION',
  PAYMENT_EXCEEDS: 'FAILED_PRECONDITION',
  // The side that is paid.
  INVOICE_NOT_FOUND: 'INVALID_ARGUMENT',
  INVOICE_NOT_APPROVED: 'FAILED_PRECONDITION',
  INVOICE_PARTY_MISMATCH: 'INVALID_ARGUMENT',
  INVOICE_IS_RETURN: 'INVALID_ARGUMENT',
  INVOICE_EXCEEDS: 'FAILED_PRECONDITION',
  // A credit or debit note that came out larger than what the invoice owed (two reconciliations at once).
  NOTE_OUTSTANDING: 'FAILED_PRECONDITION',
  // The person cannot make and approve the journal entry a return invoice becomes: checked before anything is applied (B8).
  NOTE_FORBIDDEN: 'FAILED_PRECONDITION',
  // Unreconcile Payment.
  UNRECONCILE_VOUCHER_TYPE: 'INVALID_ARGUMENT',
  UNRECONCILE_VOUCHER_NOT_FOUND: 'INVALID_ARGUMENT',
  UNRECONCILE_NOT_APPROVED: 'FAILED_PRECONDITION',
  UNRECONCILE_NO_ALLOCATIONS: 'INVALID_ARGUMENT',
  UNRECONCILE_NOT_LINKED: 'FAILED_PRECONDITION',
  UNRECONCILE_FORBIDDEN: 'FAILED_PRECONDITION',
  UNRECONCILE_NO_CANCEL: 'FAILED_PRECONDITION',
} as const satisfies Record<string, Category>;

export type ReconciliationReason = `ACCOUNTING_RECON_${keyof typeof NAMES}`;

/** Every reason of the tool with its category; spread into `ACCOUNTING_ERRORS`. */
export const RECONCILIATION_ERRORS = Object.fromEntries(
  Object.entries(NAMES).map(([name, category]) => [
    `ACCOUNTING_RECON_${name}`,
    category,
  ]),
) as Record<ReconciliationReason, Category>;
