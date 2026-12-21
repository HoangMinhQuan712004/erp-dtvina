import type { RecordPageContextValue } from '#components/record-page/context';
import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../catalogs/form-model.js';
import type { CostBooks } from './model.js';

/** The two books of the costing on screen (mock gia-thanh-the, gia-thanh-so): the cost card of each product and the ledger of each account. */
export const FORM_CODES = {
  tt99: { card: 'S37-DN', ledger: 'S36-DN' },
  tt133: { card: 'S18-DNN', ledger: 'S17-DNN' },
} as const;

export const booksPath = (page: RecordPageContextValue): string =>
  `manufacturing/costings/${encodeURIComponent(textOf(page.bundle.record.id))}/books?v=${encodeURIComponent(
    textOf(page.bundle.record.updatedAt) + textOf(page.bundle.record.status),
  )}`;

/** The books of a costing; the stamp of the record is in the path so a run or an approval reads them again. */
export function useCostBooks(
  page: RecordPageContextValue,
  active = true,
): { readonly books: CostBooks | undefined; readonly loading: boolean } {
  const answer = useListData<{ data: CostBooks }>(booksPath(page), { active });
  return { books: answer.data?.data, loading: answer.loading };
}
