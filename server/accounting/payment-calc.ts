/**
 * The amounts of a payment entry, pure. The code lives in `@erp2/accounting-calc` (`payment-calc.ts` there) so the payment form
 * in the browser works the same figures out as this server does; this file only re-exports it for the server's own imports.
 */
export {
  calculatePayment,
  PaymentCalcError,
  type CalcDeduction,
  type CalcedTax,
  type CalcTax,
  type PaymentCalcInput,
  type PaymentCalcOutput,
} from '@erp2/accounting-calc';
