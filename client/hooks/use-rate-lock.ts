import { useListData } from '#hooks/use-list-data';

/**
 * B17 (`erpnext.stale_rate_allowed`, Accounts Settings "Allow stale exchange rates"): while it is on, a rate that was filled in may be
 * typed over; off, the rate cells are locked and only a rate in the books can be used. Unknown until read: the cells stay open.
 */
export function useRateLocked(): boolean {
  const read = useListData<{ data: { allowStale?: boolean } }>(
    'accounting/settings',
  );
  return read.data?.data?.allowStale === false;
}
