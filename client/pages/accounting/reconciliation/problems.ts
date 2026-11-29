import {
  isFrozenDay,
  type AccountingControls,
} from '#components/accounting-document/frozen-controls';

import {
  capOf,
  invoiceKey,
  isReturnSource,
  paymentKey,
  type InvoiceRow,
  type Pair,
  type PaymentRow,
} from './model.js';

/** What the dock says about the pairs before it sends them: which pair is wrong, and why. */
export type PairProblem =
  | { readonly kind: 'over'; readonly index: number }
  | { readonly kind: 'frozen'; readonly index: number }
  | { readonly kind: 'zero' };

/**
 * Whether the pairs may be sent: each carries something, no more than what is left of its payment and what its invoice
 * still owes, and a credit or debit note is not posted into a closed period. Same rules the server checks; saying them here
 * puts the reason beside the pair instead of after a round trip.
 */
export function problemOf(
  pairs: readonly Pair[],
  payments: ReadonlyMap<string, PaymentRow>,
  invoices: ReadonlyMap<string, InvoiceRow>,
  controls: AccountingControls,
): PairProblem | undefined {
  const usable = pairs.filter((row) => row.allocatedAmount > 0);
  if (!usable.length) return { kind: 'zero' };
  for (const [index, row] of pairs.entries()) {
    if (
      row.allocatedAmount >
      capOf(payments.get(paymentKey(row)), invoices.get(invoiceKey(row)))
    )
      return { kind: 'over', index };
  }
  if (!controls.mayWriteFrozen)
    for (const [index, row] of pairs.entries())
      if (
        row.allocatedAmount > 0 &&
        isReturnSource(row.referenceType) &&
        isFrozenDay(
          row.debitOrCreditNotePostingDate ?? '',
          controls.frozenTillDate,
        )
      )
        return { kind: 'frozen', index };
  return undefined;
}
