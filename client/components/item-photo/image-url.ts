import { useHref } from 'react-router';

/** The authorized address of an item's picture; the file id names it, so a new picture is a new address. */
export function useItemImageUrl(
  itemId: string,
  fileId: string | null | undefined,
): string | undefined {
  const href = useHref(
    `/api/documents/item/records/${encodeURIComponent(itemId)}/image/${encodeURIComponent(fileId ?? '')}`,
  );
  return fileId ? href : undefined;
}
