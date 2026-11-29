/** The payment request (payment_request.json): made from an invoice, approved, then paid by a payment entry. */
export const REQUEST_KEY = 'paymentRequest';
export const REQUEST_LINES = 'paymentReference';
/** The subscription plans the server copies from the invoice's subscription (`subscription_plans`); read only here. */
export const REQUEST_PLAN_LINES = 'subscriptionPlans';
export const REQUEST_PATH = '/payment-requests';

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
 * Whether "Tạo phiếu thu" / "Tạo phiếu chi" is offered: an approved request that still has something to pay (`make_payment_entry`
 * refuses `ACCOUNTING_PAYREQ_NOTHING_TO_PAY`). ERPNext shows its Create Payment Entry button only for an Outward request that is
 * Initiated or Partially Paid; erp2 has no gateway to initiate the money, so an Inward request is paid from here as well (see the
 * accounting rules: "Khác ERPNext").
 */
export function canMakePayment(
  documentStatus: string,
  requestStatus: string,
  outstanding: number,
): boolean {
  return (
    documentStatus === 'approved' &&
    outstanding > 0 &&
    requestStatus !== 'paid' &&
    requestStatus !== 'cancelled' &&
    requestStatus !== 'failed'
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
