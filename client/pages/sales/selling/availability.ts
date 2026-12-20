import { useListData } from '#hooks/use-list-data';

/**
 * "Tồn có thể bán" of the items on an order (`GET /api/sales/availability`): what the delivery warehouse holds, less what the other
 * confirmed orders still owe, in stock units. Read once for all the items of the order, again when they or the warehouse change.
 * Nothing while the answer is not here or the stock is switched off (`active` false).
 */
export function useAvailability(
  items: readonly string[],
  warehouse: string,
  exclude: string | undefined,
  active: boolean,
): Readonly<Record<string, number>> | undefined {
  const codes = [...new Set(items.filter(Boolean))].sort();
  const query = new URLSearchParams({ items: codes.join(',') });
  if (warehouse) query.set('warehouse', warehouse);
  if (exclude) query.set('exclude', exclude);
  const read = useListData<{ data: Record<string, number> }>(
    `sales/availability?${query.toString()}`,
    { active: active && codes.length > 0, keepPreviousData: true },
  );
  return codes.length > 0 ? read.data?.data : undefined;
}
