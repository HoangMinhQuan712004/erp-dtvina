import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { WORK_ORDER_KEY } from '../work-order/model.js';

export type BomOrderRow = Record<string, unknown> & { readonly id: string };
type Row = BomOrderRow;

/**
 * The work orders made from a BOM, newest first (`filter` on `bomId`). Nothing is read when Sản xuất is off or the person may not view
 * work orders: the tab is then not drawn either.
 */
export function useBomWorkOrders(bomId: string): {
  readonly allowed: boolean;
  readonly rows: readonly Row[];
  /** The first read has answered: the tab says no count before it, so the strip does not widen under the open tab. */
  readonly loaded: boolean;
} {
  const off = useFeatureOff('manufacturing');
  const can = useDocumentCan(WORK_ORDER_KEY, 'view').can;
  const allowed = can && !off;
  const filter = JSON.stringify([{ field: 'bomId', op: 'eq', value: bomId }]);
  const read = useListData<{ data: { items: readonly Row[] } }>(
    `documents/${WORK_ORDER_KEY}/records?filter=${encodeURIComponent(filter)}&limit=50&sort=-createdAt`,
    {
      active: allowed && bomId !== '',
      scopes: [`documents/${WORK_ORDER_KEY}`],
    },
  );
  // An order of several items names no BOM on its head: those making one of its items by this one.
  const usage = useListData<{ data: { shared?: readonly Row[] } }>(
    `manufacturing/boms/${encodeURIComponent(bomId)}/usage`,
    {
      active: allowed && bomId !== '',
      scopes: [`documents/${WORK_ORDER_KEY}`],
    },
  );
  const rows = [
    ...(read.data?.data.items ?? []),
    ...(usage.data?.data.shared ?? []),
  ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return {
    allowed,
    rows: allowed ? rows : [],
    loaded: read.data !== undefined,
  };
}
