import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../../pages/catalogs/form-model.js';
import {
  ENTRY_KEY,
  PAPER_PATH,
} from '../../../pages/manufacturing/paper/model.js';

const draftsOf = (orderId: string): string =>
  encodeURIComponent(
    JSON.stringify([
      { field: 'workOrderId', op: 'eq', value: orderId },
      { field: 'status', op: 'in', value: ['draft', 'returned'] },
    ]),
  );

/** The entry of the order somebody wrote and could not confirm, or put aside. */
export function useEntryDraft(orderId: string): {
  readonly path: string | undefined;
  readonly pending: boolean;
} {
  const read = useListData<{
    data: { items: readonly Readonly<Record<string, unknown>>[] };
  }>(
    `documents/${ENTRY_KEY}/records?limit=1&count=false&sort=-createdAt&filter=${draftsOf(orderId)}`,
    { active: orderId !== '', scopes: [`documents/${ENTRY_KEY}`] },
  );
  const id = textOf(read.data?.data.items[0]?.id);
  return {
    path: id ? `${PAPER_PATH[ENTRY_KEY]}/${encodeURIComponent(id)}` : undefined,
    pending: orderId !== '' && !read.data && !read.error,
  };
}
