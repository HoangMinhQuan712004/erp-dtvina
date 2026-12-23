/** The numbers and days of the orders or notes the rows of a sales invoice come from. */
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

export interface Head {
  readonly id: string;
  readonly number: string;
  readonly date: string;
}

/** The numbers and days of the orders or notes the rows come from. */
export function useHeads(type: string, ids: readonly string[]): readonly Head[] {
  const api = useApiClient();
  const signature = ids.join(',');
  const [heads, setHeads] = useState<readonly Head[]>([]);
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
          .then(({ data }) => ({
            id,
            number: data.number ?? '',
            date: (data.postingDate ?? '').slice(0, 10),
          }))
          .catch(() => ({ id, number: '', date: '' })),
      ),
    ).then((found) => {
      if (live) setHeads(found);
    });
    return () => {
      live = false;
    };
  }, [api, type, signature]);
  return heads.filter((head) => ids.includes(head.id));
}
