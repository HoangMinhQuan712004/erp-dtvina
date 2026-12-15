import { useListData } from '#hooks/use-list-data';

import type { ItemPanel } from './data.js';

/** What the stock part of an item's drawer reads: the balances, the method that applies and the stock account (`GET stock/items/:id/panel`). */
export function useItemPanel(
  id: string,
): ReturnType<typeof useListData<{ data: ItemPanel }>> {
  return useListData<{ data: ItemPanel }>(
    `stock/items/${encodeURIComponent(id)}/panel`,
    {
      active: id !== '',
      scopes: [
        'stock/panel',
        'stock/valuation',
        'stock/method-changes',
        'documents/item',
      ],
    },
  );
}
