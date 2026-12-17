import { useBuyingReads } from '#hooks/use-buying-reads';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

/**
 * B17 (`erpnext.stale_rate_allowed`, Accounts Settings "Allow stale exchange rates"): while it is on, a rate that was filled in may be
 * typed over; off, the rate cells are locked and only a rate in the books can be used. Unknown until read: the cells stay open.
 */
export function useRateLocked(purchase = false): boolean {
  // With Kế toán off there are no accounting settings to read, and the cells stay open. A purchase form of a person who may
  // not read them takes the switch from Mua hàng's own answer (`useBuyingReads`).
  const booksOff = useFeatureOff('accounting');
  const reads = useBuyingReads();
  const viaBuying = purchase && !booksOff && reads === 'purchasing';
  const books = useListData<{ data: { allowStale?: boolean } }>(
    'accounting/settings',
    { active: !booksOff && (!purchase || reads === 'accounting') },
  );
  const buying = useListData<{ data: { settings: { allowStale?: boolean } } }>(
    'purchasing/formSettings',
    { active: viaBuying },
  );
  const allowStale = viaBuying
    ? buying.data?.data?.settings.allowStale
    : books.data?.data?.allowStale;
  return allowStale === false;
}
