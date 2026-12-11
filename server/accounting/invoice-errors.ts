/**
 * The refusals of the two invoices (docs/design/accounting-fields/hoa-don.md, 2.1 to 2.8). Each rule has one name; the sales
 * invoice answers `ACCOUNTING_SI_<name>`, the purchase invoice `ACCOUNTING_PI_<name>`, so a form shows the reason of the document
 * it belongs to. The value is the category the API answers with, as in `errors.ts`.
 *
 * A reason is added here, to `accounting.errors.*` of the three locale files (both prefixes), and to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

/** Both invoices. */
const COMMON = {
  // Header.
  PARTY_REQUIRED: 'INVALID_ARGUMENT',
  PARTY_DISABLED: 'FAILED_PRECONDITION',
  PARTY_BLOCKED: 'FAILED_PRECONDITION',
  NO_FISCAL_YEAR: 'INVALID_ARGUMENT',
  DEBIT_NOTE_AND_RETURN: 'INVALID_ARGUMENT',
  DUE_DATE_BEFORE_POSTING: 'INVALID_ARGUMENT',
  NEGATIVE_TOTAL: 'FAILED_PRECONDITION',
  ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNT_INVALID: 'INVALID_ARGUMENT',
  ACCOUNT_SAME_AS_ITEM: 'INVALID_ARGUMENT',
  COST_CENTER_REQUIRED: 'INVALID_ARGUMENT',
  TAX_TEMPLATE_DISABLED: 'FAILED_PRECONDITION',
  TAX_ACCOUNT_INVALID: 'INVALID_ARGUMENT',
  // Items.
  ITEMS_REQUIRED: 'INVALID_ARGUMENT',
  ITEM_REQUIRED: 'INVALID_ARGUMENT',
  ITEM_ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  ITEM_ACCOUNT_INVALID: 'INVALID_ARGUMENT',
  QTY_ZERO: 'INVALID_ARGUMENT',
  QTY_NOT_WHOLE: 'INVALID_ARGUMENT',
  // Payment schedule and dates.
  PAYMENT_SCHEDULE_TOTAL: 'FAILED_PRECONDITION',
  PAYMENT_SCHEDULE_DUPLICATE_DUE_DATE: 'INVALID_ARGUMENT',
  PAYMENT_SCHEDULE_DISCOUNT_DATE: 'INVALID_ARGUMENT',
  PAYMENT_SCHEDULE_DUE_BEFORE_DATE: 'INVALID_ARGUMENT',
  DUE_DATE_BEYOND_TERMS: 'INVALID_ARGUMENT',
  PAYMENT_TERMS_PORTION_TOTAL: 'INVALID_ARGUMENT',
  // Advances.
  ADVANCE_REFERENCE_REQUIRED: 'INVALID_ARGUMENT',
  ADVANCE_EXCEEDS_TOTAL: 'FAILED_PRECONDITION',
  ADVANCE_NOT_AVAILABLE: 'FAILED_PRECONDITION',
  ADVANCE_EXCEEDS_UNALLOCATED: 'FAILED_PRECONDITION',
  ADVANCE_PARTY_MISMATCH: 'INVALID_ARGUMENT',
  // Returns (sales_and_purchase_return.py, accounts_controller.py 617).
  RETURN_AGAINST_NOT_FOUND: 'INVALID_ARGUMENT',
  RETURN_AGAINST_NOT_APPROVED: 'FAILED_PRECONDITION',
  RETURN_AGAINST_IS_RETURN: 'INVALID_ARGUMENT',
  RETURN_PARTY_MISMATCH: 'INVALID_ARGUMENT',
  RETURN_DATE_BEFORE_ORIGINAL: 'INVALID_ARGUMENT',
  RETURN_ACCOUNT_MISMATCH: 'INVALID_ARGUMENT',
  RETURN_QTY_POSITIVE: 'INVALID_ARGUMENT',
  RETURN_ITEM_NOT_FOUND: 'INVALID_ARGUMENT',
  RETURN_QTY_EXCEEDED: 'INVALID_ARGUMENT',
  RETURN_RATE_EXCEEDED: 'INVALID_ARGUMENT',
  // What @erp2/accounting-calc refuses (the code is the reason's name).
  TAX_ROW_REFERENCE_FIRST_ROW: 'INVALID_ARGUMENT',
  TAX_ROW_REFERENCE_FORWARD: 'INVALID_ARGUMENT',
  TAX_ROW_REFERENCE_MISSING: 'INVALID_ARGUMENT',
  TAX_ROW_REFERENCE_NOT_ALLOWED: 'INVALID_ARGUMENT',
  INCLUSIVE_TAX_ACTUAL: 'INVALID_ARGUMENT',
  INCLUSIVE_TAX_PREVIOUS_ROW: 'INVALID_ARGUMENT',
  INCLUSIVE_TAX_VALUATION: 'INVALID_ARGUMENT',
  DISCOUNT_EXCEEDS_TOTAL: 'INVALID_ARGUMENT',
  CONVERSION_RATE_REQUIRED: 'INVALID_ARGUMENT',
  ITEM_WISE_TAX_MISMATCH: 'FAILED_PRECONDITION',
  CALCULATION: 'INVALID_ARGUMENT',
  // Posting (the composers).
  ROUND_OFF_ACCOUNT_REQUIRED: 'FAILED_PRECONDITION',
  ROUND_OFF_OPENING_REQUIRED: 'FAILED_PRECONDITION',
} as const satisfies Record<string, Category>;

/** The sales invoice only. */
const SALES_ONLY = {
  DISCOUNT_ABOVE_MAX: 'INVALID_ARGUMENT',
  DISCOUNT_ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
} as const satisfies Record<string, Category>;

/** The purchase invoice only. */
const PURCHASE_ONLY = {
  BILL_NO_DUPLICATE: 'INVALID_ARGUMENT',
  PAID_ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  PAID_AMOUNT_EXCEEDS: 'INVALID_ARGUMENT',
  WRITE_OFF_ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  HOLD_RELEASE_DATE: 'INVALID_ARGUMENT',
  HOLD_RETURN: 'FAILED_PRECONDITION',
  HOLD_NOT_APPROVED: 'FAILED_PRECONDITION',
  HOLD_NO_OUTSTANDING: 'FAILED_PRECONDITION',
  HOLD_NOT_HELD: 'FAILED_PRECONDITION',
} as const satisfies Record<string, Category>;

export type SalesInvoiceReason =
  `ACCOUNTING_SI_${keyof typeof COMMON | keyof typeof SALES_ONLY}`;
export type PurchaseInvoiceReason =
  `ACCOUNTING_PI_${keyof typeof COMMON | keyof typeof PURCHASE_ONLY}`;
export type InvoiceReason = SalesInvoiceReason | PurchaseInvoiceReason;

const prefixed = (
  prefix: 'SI' | 'PI',
  names: Readonly<Record<string, Category>>,
): [string, Category][] =>
  Object.entries(names).map(([name, category]) => [
    `ACCOUNTING_${prefix}_${name}`,
    category,
  ]);

/** Every reason of the two invoices with its category; spread into `ACCOUNTING_ERRORS`. */
export const INVOICE_ERRORS = Object.fromEntries([
  ...prefixed('SI', { ...COMMON, ...SALES_ONLY }),
  ...prefixed('PI', { ...COMMON, ...PURCHASE_ONLY }),
]) as Record<InvoiceReason, Category>;

/** The reason names a calculation or schedule error of the package can carry (`AccountingCalcError.code`). */
const CALC_CODES = new Set<string>(Object.keys(COMMON));

/** The reason `ACCOUNTING_<prefix>_<code>` of a package error; `CALCULATION` for a code the list does not know. */
export function calcReason(prefix: 'SI' | 'PI', code: string): InvoiceReason {
  return `ACCOUNTING_${prefix}_${CALC_CODES.has(code) ? code : 'CALCULATION'}` as InvoiceReason;
}
