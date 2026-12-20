import { useLocation } from 'react-router';

/**
 * Where the payment pages live. Kế toán's route (`/accounting/payment-entries`) sits under the Kế toán module, which a switched
 * off Kế toán closes; Bán hàng lists the same pages at `/sales/receipts` (`client/pages/sales/receipts-routes.ts`) so a customer
 * can pay with it off. The pages stay one set of components: they take their own list path from the address they were opened at.
 */
export const ACCOUNTING_PAYMENTS = '/accounting/payment-entries';
export const SALES_RECEIPTS = '/sales/receipts';

export function usePaymentsBase(): string {
  const { pathname } = useLocation();
  return pathname.startsWith(`${SALES_RECEIPTS}`)
    ? SALES_RECEIPTS
    : ACCOUNTING_PAYMENTS;
}
