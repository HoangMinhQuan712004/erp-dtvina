import { recordPath } from '#components/record-page/model';
import { useListData } from '#hooks/use-list-data';

/** Told once the files of a record changed. */
export const filesScope = (type: string, recordId: string): string =>
  `${recordPath(type, recordId)}/dtvFiles`;

/** How many files a record has, in all its comments; asks nothing without a record. */
export function useFileCount(
  type: string,
  recordId: string,
): number | undefined {
  const counts = useListData<{
    data: {
      readonly counts?: { readonly media: number; readonly files: number };
    };
  }>(`${recordPath(type, recordId)}/comments?limit=1`, {
    active: recordId !== '',
    scopes: [filesScope(type, recordId)],
  }).data?.data.counts;
  return counts && counts.media + counts.files;
}
