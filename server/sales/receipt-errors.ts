import { DocumentError } from '../documents/values.js';

/**
 * The refusals of collecting from a customer and of paying a return back (docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md, mục 6).
 * The client translates `docs.errors.<reason>` with the metadata (`number`, `customer`: names, never ids). None names an account: they
 * read the same with Kế toán off. A rule of the data (400) is `INVALID_ARGUMENT`; a state another document is in (409) is `ABORTED`.
 */
export const SALES_RECEIPT_ERRORS = {
  /** An invoice is collected for more than it still owes (money beyond the invoices is only collected ahead). */
  SALES_RECEIPT_EXCEEDS_OUTSTANDING: 'INVALID_ARGUMENT',
  /** An invoice, order or return named is not the customer's of the receipt. */
  SALES_RECEIPT_CUSTOMER_MISMATCH: 'INVALID_ARGUMENT',
  /** Collecting ahead for an order that is closed, cancelled or fully invoiced. */
  SALES_RECEIPT_ORDER_CLOSED: 'ABORTED',
  /** The invoice is in a currency the money is not, and no rate says how to turn one into the other. */
  SALES_RECEIPT_CURRENCY_MISMATCH: 'INVALID_ARGUMENT',
  /** The money is less than what the invoices settle after the returns taken off. */
  SALES_RECEIPT_AMOUNT_SHORT: 'INVALID_ARGUMENT',
  /** Nothing is named to collect and nothing is collected ahead. */
  SALES_RECEIPT_NOTHING: 'INVALID_ARGUMENT',
  /** Cash or a bank account of the company is not chosen, or is not one. */
  SALES_RECEIPT_SOURCE: 'INVALID_ARGUMENT',
  /** More is taken off for a return, or paid back, than the customer is owed for it. */
  SALES_RECEIPT_RETURN_EXCEEDS: 'INVALID_ARGUMENT',
  /** The draft to write again is not a receipt (or refund) of this customer. */
  SALES_RECEIPT_NOT_OF_CUSTOMER: 'INVALID_ARGUMENT',
} as const;

export type SalesReceiptReason = keyof typeof SALES_RECEIPT_ERRORS;

export function refuseReceipt(
  reason: SalesReceiptReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never {
  throw new DocumentError(reason, message, field, undefined, metadata);
}
