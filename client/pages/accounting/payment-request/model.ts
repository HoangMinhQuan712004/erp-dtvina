/** The payment request (payment_request.json): made from an invoice, approved, then paid by a payment entry. */
export const REQUEST_KEY = 'paymentRequest';
export const REQUEST_LINES = 'paymentReference';
/** The subscription plans the server copies from the invoice's subscription (`subscription_plans`); read only here. */
export const REQUEST_PLAN_LINES = 'subscriptionPlans';
export const REQUEST_PATH = '/payment-requests';
/** The same screens are mounted under Mua hàng, on its API, so a request can be made with Kế toán off. */
export const referenceOf = (
  module: 'purchasing' | 'accounting',
  type: string,
): Record<string, string> =>
  // Mua hàng's API is for purchase invoices only and takes no type.
  module === 'purchasing' ? {} : { referenceDoctype: type };

export const requestModule = (pathname: string): 'purchasing' | 'accounting' =>
  pathname.startsWith('/purchasing') ? 'purchasing' : 'accounting';

/** The status chip tones of `paymentRequestStatus`. */
export const REQUEST_TONES: Readonly<
  Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'>
> = {
  draft: 'neutral',
  requested: 'info',
  initiated: 'info',
  partiallyPaid: 'warning',
  paymentOrdered: 'info',
  paid: 'success',
  failed: 'danger',
  cancelled: 'danger',
};

/** The cells the server takes (the status, the outstanding amount and the party's account are its own). */
export const REQUEST_WRITTEN = [
  'paymentRequestType',
  'transactionDate',
  'modeOfPayment',
  'partyType',
  'party',
  'referenceDoctype',
  'referenceName',
  'grandTotal',
  'bankAccount',
  'costCenter',
  'project',
  'emailTo',
  'subject',
  'message',
  'phoneNumber',
  'muteEmail',
] as const;

/**
 * Whether "Tạo phiếu chi" is offered: payment_request.js shows "Create Payment Entry" only for an Outward request that is
 * Initiated or Partially Paid (`payment_request.js:74-77`). An Inward request is paid by the gateway, or by a payment entry made
 * from the invoice; the request itself offers no button.
 */
export function canMakePayment(
  documentStatus: string,
  type: string,
  requestStatus: string,
): boolean {
  return (
    documentStatus === 'approved' &&
    type === 'outward' &&
    (requestStatus === 'initiated' || requestStatus === 'partiallyPaid')
  );
}

/**
 * "Resend Payment Email" shows for an Inward request that is approved and neither Initiated nor Paid
 * (payment_request.js: `payment_request_type == "Inward"`, status not in Initiated/Paid, docstatus 1).
 */
export function canMailRequest(
  documentStatus: string,
  type: string,
  requestStatus: string,
): boolean {
  return (
    documentStatus === 'approved' &&
    type === 'inward' &&
    requestStatus !== 'initiated' &&
    requestStatus !== 'paid' &&
    requestStatus !== 'cancelled'
  );
}
