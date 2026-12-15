import { useListData } from '#hooks/use-list-data';

import type { WarehousePanel } from './data.js';

/** The stock figures of a warehouse (`GET stock/warehouses/:id/panel`): what it holds, the account that applies, the default transit warehouse. */
export function useWarehousePanel(
  id: string,
): ReturnType<typeof useListData<{ data: WarehousePanel }>> {
  return useListData<{ data: WarehousePanel }>(
    `stock/warehouses/${encodeURIComponent(id)}/panel`,
    {
      active: id !== '',
      scopes: ['stock/panel', 'documents/warehouse'],
    },
  );
}
