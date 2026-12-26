/** The numbers and days of the orders or notes the rows of a sales invoice come from. */
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { peekRead } from '#lib/read-ahead';

export interface Head {
  readonly id: string;
  readonly number: string;
  readonly date: string;
}

const headOf = (
  id: string,
  data: { number?: string | null; postingDate?: string | null },
): Head => ({
  id,
  number: data.number ?? '',
  date: (data.postingDate ?? '').slice(0, 10),
});

/** The numbers and days of the orders or notes the rows come from. */
export function useHeads(
  type: string,
  ids: readonly string[],
): readonly Head[] {
  const api = useApiClient();
  const signature = ids.join(',');
  // Already here when they came with the record's page (`#lib/read-ahead`).
  const [heads, setHeads] = useState<readonly Head[]>(() =>
    ids.flatMap((id) => {
      const early = peekRead<{
        data: { number?: string | null; postingDate?: string | null };
      }>(`documents/${type}/records/${encodeURIComponent(id)}`);
      return early ? [headOf(id, early.data.data)] : [];
    }),
  );
  useEffect(() => {
    if (!signature) return;
    let live = true;
    void Promise.all(
      signature.split(',').map((id) =>
        api
          .request<{
            data: { number?: string | null; postingDate?: string | null };
          }>({
            path: `documents/${type}/records/${encodeURIComponent(id)}`,
          })
          .then(({ data }) => headOf(id, data))
          .catch(() => ({ id, number: '', date: '' })),
      ),
    ).then((found) => {
      if (live)
        setHeads((old) =>
          JSON.stringify(old) === JSON.stringify(found) ? old : found,
        );
    });
    return () => {
      live = false;
    };
  }, [api, type, signature]);
  return heads.filter((head) => ids.includes(head.id));
}
