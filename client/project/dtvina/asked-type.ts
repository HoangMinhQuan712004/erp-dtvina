import { useFeatures } from '#lib/features';

import { closedBy } from '../../../server/features/closed.js';
import { ISSUE_KEY, RECEIPT_KEY } from './slip-paths.js';

/**
 * Which type's right answers when a screen of the core asks "may this person …?" (`useDocumentCan`). An administrator holds
 * every right without a list, so a closed paper has to be refused here and not by the answer of the server.
 *
 * - Making a purchase receipt or a delivery note is making a slip: the core's button stays, under the core's own condition on
 *   the order, and its address forwards to the slip (`routes.ts`).
 * - Taking money in and paying it out have no page yet. The rights and the API stay.
 */
const STANDS_FOR: Readonly<Record<string, string>> = {
  purchaseReceipt: RECEIPT_KEY,
  deliveryNote: ISSUE_KEY,
};
const NO_PAGE: Readonly<Record<string, readonly string[]>> = {
  paymentEntry: ['create', 'collect', 'pay', 'collect_create', 'pay_create'],
};

export function askedType(
  disabled: readonly string[],
  type: string,
  action: string,
): string {
  if (!type || !disabled.includes('dtvPapers')) return type;
  if (action === 'create' && STANDS_FOR[type]) return STANDS_FOR[type];
  if (NO_PAGE[type]?.includes(action)) return '';
  return closedBy(disabled as Parameters<typeof closedBy>[0]).types.has(type)
    ? ''
    : type;
}

/** The type to ask about, or an empty key, which asks nothing and answers no. */
export const useAskedType = (type: string, action: string): string =>
  askedType(useFeatures().answer.disabled, type, action);
