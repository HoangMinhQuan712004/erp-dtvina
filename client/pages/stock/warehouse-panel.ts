import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import type { WarehousePanel } from './data.js';

/** The stock figures of a warehouse (`GET stock/warehouses/:id/panel`): what it holds, the account that applies, the default transit warehouse. */
export function useWarehousePanel(
  id: string,
): ReturnType<typeof useListData<{ data: WarehousePanel }>> {
  // The short view reads the holdings a page at a time, so this answer carries the facts alone there.
  const short = useFeatureOff('fullEntry');
  return useListData<{ data: WarehousePanel }>(
    `stock/warehouses/${encodeURIComponent(id)}/panel${short ? '?rows=0' : ''}`,
    {
      active: id !== '',
      scopes: ['stock/panel', 'documents/warehouse'],
    },
  );
}
