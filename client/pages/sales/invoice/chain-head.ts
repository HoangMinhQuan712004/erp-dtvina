import { useListData } from '#hooks/use-list-data';

import { DELIVERY_PATH, ORDER_PATH } from '../selling/config.js';

export const CHAIN_PATHS = { order: ORDER_PATH, note: DELIVERY_PATH } as const;

/** The number (and the day) of an order or a note: its id is no word a person knows. */
export function useChainHead(
  type: 'salesOrder' | 'deliveryNote',
  id: string,
): { readonly number: string; readonly date: string } {
  const found = useListData<{
    data: { number?: string | null; postingDate?: string | null };
  }>(`documents/${type}/records/${encodeURIComponent(id)}`, {
    active: Boolean(id),
  });
  return {
    number: found.data?.data.number ?? '',
    date: found.data?.data.postingDate ?? '',
  };
}

/** A number that changes when the saved record does (its `updatedAt`), so what is read of the saved document reads again after a save. */
export const versionOf = (stamp: unknown): number => {
  const time = typeof stamp === 'string' ? Date.parse(stamp) : Number.NaN;
  return Number.isFinite(time) ? time : 0;
};
