import { attachmentsScope } from '#components/record-attachments-scope';
import { useListData } from '#hooks/use-list-data';

/** The endpoint of a record's files (`GET` the list, `POST` an upload). */
export const pathOf = (type: string, recordId: string): string =>
  `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/attachments`;

/**
 * The number of a record's files, for the "Tệp đính kèm N" tab. It reads the list `RecordAttachments` reads (same path, so
 * the two share one request), and is undefined until it arrives.
 */
export function useAttachmentCount(
  type: string,
  recordId: string,
  active = true,
): number | undefined {
  const list = useListData<{ data: { items: readonly unknown[] } }>(
    pathOf(type, recordId),
    {
      keepPreviousData: true,
      active,
      // Another block on the page (the files tab) announces an upload or a removal on this scope: the tab's number follows.
      scopes: [attachmentsScope(type, recordId)],
    },
  );
  return list.data?.data.items.length;
}
