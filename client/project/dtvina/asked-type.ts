import { useFeatures } from '#lib/features';

import { closedBy } from '../../../server/features/closed.js';

/**
 * Which type's right answers when a screen of the core asks "may this person …?" (`useDocumentCan`). An administrator holds
 * every right without a list, so a closed paper has to be refused here and not by the answer of the server.
 * Taking money in and paying it out have no page yet either. The rights and the API stay.
 */
const NO_PAGE: Readonly<Record<string, readonly string[]>> = {
  paymentEntry: ['create', 'collect', 'pay', 'collect_create', 'pay_create'],
};

export function askedType(
  disabled: readonly string[],
  type: string,
  action: string,
): string {
  if (!type || !disabled.includes('dtvPapers')) return type;
  if (NO_PAGE[type]?.includes(action)) return '';
  return closedBy(disabled as Parameters<typeof closedBy>[0]).types.has(type)
    ? ''
    : type;
}

/** The type to ask about, or an empty key, which asks nothing and answers no. */
export const useAskedType = (type: string, action: string): string =>
  askedType(useFeatures().answer.disabled, type, action);
