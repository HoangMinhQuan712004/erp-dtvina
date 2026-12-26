import { DocumentError } from '../documents/values.js';
import type { SalesErrorReason } from './errors.js';

/**
 * The refusals the sales invoice adds to those of the order and the note (docs/design/ban-hang-fields/dot-3-hoa-don.md 6). Kept apart from
 * `errors.ts` while that file is in the common commit; to be merged into `SALES_ERRORS` (same names, same codes) when the invoice is
 * wired in. The client translates `docs.errors.<reason>` with the metadata (`item`, `number`, `list`: names, never ids). None names an
 * account: they read the same with Kế toán off.
 *
 * The codes follow the ones the order uses: a rule of the data (400) is `INVALID_ARGUMENT`, a state another document is in (409) is
 * `ABORTED` or `FAILED_PRECONDITION`.
 *
 * Reasons the invoice shares with the order and the note and does not repeat: `SALES_ORDER_REQUIRED`, `SALES_ORDER_ON_HOLD`,
 * `SALES_ORDER_NOT_APPROVED`, `SALES_ORDER_MISMATCH`, `SALES_RATE_CHANGED`, `SALES_WAREHOUSE_REQUIRED`, `SALES_HAS_NEXT_DOC`,
 * `SALES_NO_ITEMS` and `SALES_CREDIT_LIMIT_EXCEEDED`.
 */
export const SALES_INVOICE_ERRORS = {
  /** `dnRequired` is on and a stock line has no delivery note (sales_invoice.py `so_dn_required`:965-987). */
  SALES_DELIVERY_REQUIRED: 'INVALID_ARGUMENT',
  /** The invoice takes the goods out itself, and a line names a delivery note that did (sales_invoice.py `validate_delivery_note`:1033-1044). */
  SALES_UPDATE_STOCK_WITH_DN: 'INVALID_ARGUMENT',
  /** The delivery note a line names is a draft or was cancelled (sales_invoice.py `check_prev_docstatus`). */
  SALES_DELIVERY_NOT_APPROVED: 'FAILED_PRECONDITION',
  /** The order is closed or on hold and the line bills goods it has not delivered (#290). */
  SALES_ORDER_CLOSED_UNDELIVERED: 'ABORTED',
  SALES_ORDER_PAUSED_UNDELIVERED: 'ABORTED',
  /** The delivery note is closed (sales_invoice.py `validate_closed_delivery_notes`:904-916). */
  SALES_DELIVERY_CLOSED: 'ABORTED',
  /** The line of the note was made from another invoice, which already bills it (sales_invoice.py `validate_delivery_note_rows_billed_by_invoice`:918-938). */
  SALES_DELIVERY_BILLED: 'ABORTED',
  /** The invoice goes past what the order or the note still has to bill, beyond `overBillingAllowance` (status_updater.py `validate_qty`). */
  SALES_OVER_INVOICED: 'INVALID_ARGUMENT',
  /** An invoice that does not split tax (`taxMode = plain`) has a VAT line (NĐ254/2026 Điều 8 khoản 2). */
  SALES_TAX_NOT_ALLOWED: 'INVALID_ARGUMENT',
  /** The line names an item, order or note that is not what its source line says. */
  SALES_INVOICE_LINE_MISMATCH: 'INVALID_ARGUMENT',
} as const;

export type SalesInvoiceErrorReason = keyof typeof SALES_INVOICE_ERRORS;

/** What the invoice may refuse with: its own reasons and the ones it shares. */
export type InvoiceRefusal = SalesInvoiceErrorReason | SalesErrorReason;

/** The warnings the invoice gives and never refuses with (they go to the person and to "Cần chú ý"). */
export const SALES_INVOICE_WARNINGS = [
  'SALES_STOCK_NOT_MOVED',
  'SALES_LATE_INVOICE',
  /** `maintainSameRateAction` is `warn` and the price is not the order's. */
  'SALES_RATE_CHANGED',
] as const;
export type SalesInvoiceWarningCode = (typeof SALES_INVOICE_WARNINGS)[number];

export interface SalesInvoiceWarning {
  readonly code: SalesInvoiceWarningCode;
  /** The line the warning is about (0-based), when it is about one. */
  readonly row?: number;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export function refuseInvoice(
  reason: InvoiceRefusal,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never {
  throw new DocumentError(reason, message, field, undefined, metadata);
}
