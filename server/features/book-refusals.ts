/**
 * With Kế toán off nobody who buys may read about an account or a cost centre (docs/design/mua-hang-fields/dot-0-nen.md 2.6):
 * the machine fills them, so a refusal about one means the company is not set up. Such a refusal of a Mua hàng write answers
 * `PURCHASING_SETUP_INCOMPLETE`; what it really said goes to the server's log.
 */
import { DocumentError } from '../documents/values.js';
import { hiddenColumn, hiddenHeader, hiddenTable } from './hidden.js';
import type { HiddenFields } from './manifest.js';

/** The types Mua hàng writes whose rules read the books. */
const BUYING_TYPES: ReadonlySet<string> = new Set([
  'supplier',
  'supplierGroup',
  'purchaseInvoice',
  'paymentEntry',
  'paymentRequest',
  'purchaseTaxesAndChargesTemplate',
  'itemTaxTemplate',
  'bankAccount',
  'modeOfPayment',
  'unreconcilePayment',
]);

/**
 * The types Bán hàng writes whose rules read the books (docs/design/ban-hang-fields/dot-0-nen.md 1). A refusal of one of them
 * answers `SALES_SETUP_INCOMPLETE`. The payment entry and the shared catalogs stay with `BUYING_TYPES`: the refusal does not say
 * whose side the entry is on.
 */
const SELLING_TYPES: ReadonlySet<string> = new Set([
  'customer',
  'customerGroup',
  'salesInvoice',
  'salesTaxesAndChargesTemplate',
  'quotation',
  'salesOrder',
  'deliveryNote',
]);

/** Reasons about the books. A bank account is a thing buyers know: `ACCOUNTING_BANK_ACCOUNT_*` is not one. */
const BOOK_REASON =
  /^ACCOUNTING_(?:(?:SI|PI|PE|PAYREQ|RECON)_)?(?:(?:ITEM|TAX|WRITE_OFF|PAID|ADVANCE|EXCHANGE|DEDUCTION|REFERENCE_PARTY|DEFAULT|COMPANY)_)?(?:ACCOUNT|COST_CENTER|ROUND_OFF|NO_FISCAL_YEAR|FISCAL_YEAR)(?:_|$)/u;

function namesHidden(
  hidden: HiddenFields | undefined,
  field: string | undefined,
): boolean {
  if (!hidden || !field) return false;
  const [first = '', line = '', , name = ''] = field.split('.');
  return first === 'lines'
    ? hiddenTable(hidden, line) || hiddenColumn(hidden, line, name)
    : hiddenHeader(hidden, first);
}

/** The reason a refusal of this type's write answers with when it is about the books: Mua hàng's or Bán hàng's. */
export const setupIncompleteReason = (
  type: string,
): 'PURCHASING_SETUP_INCOMPLETE' | 'SALES_SETUP_INCOMPLETE' =>
  SELLING_TYPES.has(type)
    ? 'SALES_SETUP_INCOMPLETE'
    : 'PURCHASING_SETUP_INCOMPLETE';

export function isBookRefusal(
  type: string,
  error: unknown,
  hidden: HiddenFields | undefined,
): error is DocumentError {
  if (
    !(BUYING_TYPES.has(type) || SELLING_TYPES.has(type)) ||
    !(error instanceof DocumentError)
  )
    return false;
  if (error.reason === 'ACTION_DENIED') return false;
  // A person who writes a box Kế toán hides is told so (the accepted Bán hàng round 0 answer); only what the machine itself could
  // not fill says the company is not set up.
  if (error.reason === 'FIELD_NOT_ALLOWED' && SELLING_TYPES.has(type)) return false;
  return BOOK_REASON.test(error.reason) || namesHidden(hidden, error.field);
}
