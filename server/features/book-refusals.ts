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

/** Reasons about the books. A bank account is a thing buyers know: `ACCOUNTING_BANK_ACCOUNT_*` is not one. */
const BOOK_REASON =
  /^ACCOUNTING_(?:(?:PI|PE|PAYREQ|RECON)_)?(?:(?:ITEM|TAX|WRITE_OFF|PAID|ADVANCE|EXCHANGE|DEDUCTION|REFERENCE_PARTY|DEFAULT|COMPANY)_)?(?:ACCOUNT|COST_CENTER|ROUND_OFF|NO_FISCAL_YEAR|FISCAL_YEAR)(?:_|$)/u;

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

export function isBookRefusal(
  type: string,
  error: unknown,
  hidden: HiddenFields | undefined,
): error is DocumentError {
  if (!BUYING_TYPES.has(type) || !(error instanceof DocumentError))
    return false;
  if (error.reason === 'ACTION_DENIED') return false;
  return BOOK_REASON.test(error.reason) || namesHidden(hidden, error.field);
}
