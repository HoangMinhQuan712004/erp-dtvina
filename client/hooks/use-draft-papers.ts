import { useListData } from '#hooks/use-list-data';

export const DRAFT_PAGES: Readonly<Record<string, string>> = {
  salesInvoice: '/sales/sales-invoices',
  deliveryNote: '/sales/delivery-notes',
  purchaseInvoice: '/purchasing/purchase-invoices',
  purchaseReceipt: '/purchasing/purchase-receipts',
};

export interface DraftPapers {
  /** Nothing of the source is left to put on a new paper. */
  readonly covered: boolean;
  /** The number of the paper they were made from. */
  readonly source?: string;
  /** Without a number: the reader may not view it, only who made it is said. */
  readonly papers: readonly {
    readonly id?: string;
    readonly number?: string;
    readonly maker?: string;
  }[];
}

/** Where a draft is opened; "" when the reader may open none of them. */
export const draftPath = (
  target: string,
  found: DraftPapers | undefined,
): string => {
  const id = found?.papers.find((paper) => paper.id)?.id;
  return id ? `${DRAFT_PAGES[target]}/${encodeURIComponent(id)}` : '';
};

export function useDraftPapers(
  source: string,
  id: string,
  target: string,
  active = true,
): DraftPapers | undefined {
  const read = useListData<{ data: DraftPapers }>(
    `documents/${source}/records/${encodeURIComponent(id)}/draftPapers?target=${target}`,
    { active: active && Boolean(id), scopes: [`documents/${target}`] },
  );
  return active && id ? read.data?.data : undefined;
}
