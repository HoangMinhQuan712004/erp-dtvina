import { useFeatureOff } from '#lib/features';

import { textOf } from '../../../pages/catalogs/form-model.js';
import {
  JOB_CARD_KEY,
  JOB_CARD_PATH,
} from '../../../pages/manufacturing/job-card/model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';

type Row = Readonly<Record<string, unknown>>;

/** Whether the pages of job cards are closed: the server writes the cards, and nobody opens one. */
export const useNoCards = (): boolean => useFeatureOff('dtvPapers');

/** Where a card in a list leads: to its page, or to its work order while those pages are closed. */
export function useCardPath(): (card: Row) => string {
  const closed = useNoCards();
  return (card) =>
    closed
      ? `${WORK_ORDER_PATH}/${encodeURIComponent(textOf(card.workOrderId))}`
      : `${JOB_CARD_PATH}/${encodeURIComponent(textOf(card.id))}`;
}

/** The lists the papers of a record lead to, without that of the job cards while it is closed: the number then stands alone. */
export function usePapersWithPage(
  paths: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const closed = useNoCards();
  return closed
    ? Object.fromEntries(
        Object.entries(paths).filter(([type]) => type !== JOB_CARD_KEY),
      )
    : paths;
}
