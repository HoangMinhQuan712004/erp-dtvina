import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../../pages/catalogs/form-model.js';
import {
  PAPER_PATH,
  type ENTRY_KEY,
  type TRANSFER_KEY,
} from '../../../pages/manufacturing/paper/model.js';

type Row = Readonly<Record<string, unknown>>;

const draftsOf = (orderId: string): string =>
  encodeURIComponent(
    JSON.stringify([
      { field: 'workOrderId', op: 'eq', value: orderId },
      { field: 'status', op: 'in', value: ['draft', 'returned'] },
    ]),
  );

export interface PaperDrafts {
  /** The newest first; a return or an extra issue is another paper and not among them. */
  readonly drafts: readonly {
    readonly number: string;
    readonly path: string;
  }[];
  readonly pending: boolean;
}

/** The papers of this kind somebody wrote for the order and could not confirm, or put aside. */
export function usePaperDrafts(
  type: typeof ENTRY_KEY | typeof TRANSFER_KEY,
  /** Empty: nothing is asked. */
  orderId: string,
): PaperDrafts {
  const read = useListData<{ data: { items: readonly Row[] } }>(
    `documents/${type}/records?limit=20&count=false&sort=-createdAt&filter=${draftsOf(orderId)}`,
    { active: orderId !== '', scopes: [`documents/${type}`] },
  );
  return {
    drafts: (read.data?.data.items ?? [])
      .filter(
        (row) => row.isReturn !== true && row.isAdditionalTransfer !== true,
      )
      .map((row) => ({
        number: textOf(row.number),
        path: `${PAPER_PATH[type]}/${encodeURIComponent(textOf(row.id))}`,
      })),
    pending: orderId !== '' && !read.data && !read.error,
  };
}
