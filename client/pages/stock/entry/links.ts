import { buildListPath, useListData } from '#hooks/use-list-data';

import { ENTRY_KEY } from '../voucher-config.js';

export interface LinkRow {
  readonly id: string;
  readonly number?: string | null;
  readonly status?: string;
  readonly postingDate?: string;
  readonly totalAmount?: string;
  readonly remarks?: string | null;
}

/** The records a stock entry is tied to: the transfer it receives (the source) and the receipts made against it (docs/design/kho-ui.md, mục 1). */
export function useEntryLinks(options: {
  readonly recordId: string;
  readonly outgoing: string;
  readonly version: number;
}): {
  readonly source: LinkRow | undefined;
  readonly receipts: readonly LinkRow[];
  readonly ready: boolean;
} {
  const receipts = useListData<{ data: { items: readonly LinkRow[] } }>(
    buildListPath(`documents/${ENTRY_KEY}/records`, {
      filter: JSON.stringify([
        { field: 'outgoingStockEntry', op: 'eq', value: options.recordId },
      ]),
      limit: 50,
    }),
    { scopes: [`documents/${ENTRY_KEY}`] },
  );
  const source = useListData<{ data: LinkRow }>(
    `documents/${ENTRY_KEY}/records/${encodeURIComponent(options.outgoing || 'none')}`,
    { active: Boolean(options.outgoing) },
  );
  return {
    source: options.outgoing ? source.data?.data : undefined,
    receipts: receipts.data?.data.items ?? [],
    ready:
      receipts.data !== undefined &&
      (!options.outgoing || source.data !== undefined),
  };
}
