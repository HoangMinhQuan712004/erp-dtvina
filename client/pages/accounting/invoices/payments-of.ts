import type { RelatedItem } from '#components/record-page/model';

/** The type key of a payment entry in the record page's chain. */
export const PAYMENT_TYPE = 'paymentEntry';

/** The payment entries below an invoice (the chain's direct descendants of that type). */
export function paymentsOf(
  descendants: readonly RelatedItem[],
): readonly RelatedItem[] {
  return descendants.filter(
    (item) => item.type === PAYMENT_TYPE && !item.forbidden && item.id,
  );
}
