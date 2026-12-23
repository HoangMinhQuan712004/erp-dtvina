import { useItemSearch } from '#components/scan-attach';
import { useListData } from '#hooks/use-list-data';

export interface Suggestion {
  readonly key: string;
  readonly itemCode: string;
  readonly name: string;
  readonly code?: string | null;
  /** Set for a lot: picking it reads the lot number as a code. */
  readonly batchNo?: string;
}

/** What the scan box offers while a person types: items by name or code, and lots by their number. */
export function useSuggestions(
  source: string,
  text: string,
): readonly Suggestion[] {
  const wanted = text.trim();
  const items = useItemSearch(source, wanted);
  const lots = useListData<{
    data: readonly { batchNo: string; itemCode: string; itemName: string }[];
  }>(`stock/scan/batches?text=${encodeURIComponent(wanted)}`, {
    active: wanted.length >= 2,
  }).data?.data;
  if (wanted.length < 2) return [];
  return [
    ...items.map((item) => ({
      key: item.id,
      itemCode: item.id,
      name: item.name,
      code: item.code,
    })),
    ...(lots ?? []).map((lot) => ({
      key: `${lot.itemCode}|${lot.batchNo}`,
      itemCode: lot.itemCode,
      name: lot.itemName,
      batchNo: lot.batchNo,
    })),
  ];
}
