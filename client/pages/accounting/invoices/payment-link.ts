import { PAYMENT_PATH } from '../payments/kinds.js';

/**
 * Where "Thu tiền" / "Trả tiền" of an invoice opens its payment form, without the `back` part.
 *
 * With the books the full payment entry takes `?fromInvoice=<type>:<id>`. Without Kế toán the sales side opens Bán hàng's own
 * receipt screen (`/sales/receipts`), which does not read `fromInvoice`: it reads `?invoice=<id>` (the customer, the open invoices and
 * the amount follow from it) and, for money paid back to the customer, `?refund=1&customer=<id>`. Sending `fromInvoice` there opened a
 * blank form (chạy thử qt-mold, mục 11).
 */
export function paymentNewPath(input: {
  readonly booksOff: boolean;
  readonly refund: boolean;
  readonly type: string;
  readonly id: string;
  readonly customer: string;
}): string {
  if (!input.booksOff)
    return `/accounting${PAYMENT_PATH}/new?fromInvoice=${input.type}:${encodeURIComponent(input.id)}`;
  const base = '/sales/receipts/new';
  return input.refund && input.customer
    ? `${base}?refund=1&customer=${encodeURIComponent(input.customer)}`
    : `${base}?invoice=${encodeURIComponent(input.id)}`;
}
