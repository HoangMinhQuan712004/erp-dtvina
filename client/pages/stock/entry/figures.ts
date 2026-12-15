import { buildListPath, useListData } from '#hooks/use-list-data';

import { ENTRY_KEY } from '../voucher-config.js';

export interface EntryListFigures {
  readonly fromWarehouses: readonly string[];
  readonly toWarehouses: readonly string[];
  readonly shortLines: number;
}

/**
 * The warehouses of the lines and the shortage of the drafts for the entries on the list page now: ONE request for the page, shared by
 * every cell that asks with the same ids (`GET /api/stock/entries/listFigures`, performance.md: no query per row).
 */
export function useEntryListFigures(ids: readonly string[]): Readonly<Record<string, EntryListFigures>> {
  const read = useListData<{ data: Record<string, EntryListFigures> }>(
    buildListPath('stock/entries/listFigures', { ids: ids.slice(0, 100).join(',') }),
    { active: ids.length > 0, scopes: [`documents/${ENTRY_KEY}`] },
  );
  return read.data?.data ?? {};
}
