import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState } from 'react';

import { useListData } from '#hooks/use-list-data';

import type { Schedule } from './model.js';

/**
 * The deferral schedule of an invoice (`GET /api/accounting/deferredSchedule`). Read only while `enabled` (an approved or cancelled
 * invoice); it reads again whenever the invoice's data changes (a run books a period, an approval, a cancellation) through the
 * scope of the invoice type, and when `version` moves (the record page's own refresh).
 */
export function useDeferredSchedule(
  type: 'salesInvoice' | 'purchaseInvoice',
  recordId: string,
  enabled: boolean,
  version = 0,
): {
  readonly schedule: Schedule | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly reload: () => void;
} {
  const query = new URLSearchParams({ voucherType: type, voucherId: recordId });
  const read = useListData<{ data: Schedule }>(
    `accounting/deferredSchedule?${query.toString()}${version ? `&v=${version}` : ''}`,
    {
      active: enabled && Boolean(recordId),
      scopes: [`documents/${type}`, 'documents/processDeferredAccounting'],
    },
  );
  return {
    schedule: read.data?.data,
    loading: read.loading,
    failed: Boolean(read.error),
    reload: read.reload,
  };
}

/**
 * The short words of records the schedule links to: an account as "3387 Doanh thu chờ phân bổ", a run or a journal entry by its
 * number. Read once for each id (a page never shows an id); an id that cannot be read has an empty text, so its link shows nothing.
 */
export function useRecordTexts(
  wanted: readonly { readonly type: string; readonly id: string }[],
): ReadonlyMap<string, string> {
  const api = useApiClient();
  const [found, setFound] = useState<ReadonlyMap<string, string>>(() => new Map());
  const signature = useMemo(
    () =>
      wanted
        .map((item) => `${item.type}:${item.id}`)
        .sort()
        .join(','),
    [wanted],
  );
  useEffect(() => {
    let live = true;
    const missing = signature
      .split(',')
      .filter(Boolean)
      .filter((entry) => !found.has(entry));
    if (!missing.length) return undefined;
    void Promise.all(
      missing.map(async (entry) => {
        const at = entry.indexOf(':');
        const type = entry.slice(0, at);
        const id = entry.slice(at + 1);
        try {
          const { data } = await api.request<{
            data: Record<string, unknown>;
          }>({
            path: `documents/${type}/records/${encodeURIComponent(id)}`,
          });
          const number = typeof data.number === 'string' ? data.number : '';
          const name = typeof data.name === 'string' ? data.name : '';
          return [entry, number ? `${number} ${name}`.trim() : name] as const;
        } catch {
          return [entry, ''] as const;
        }
      }),
    ).then((pairs) => {
      if (live) setFound((held) => new Map([...held, ...pairs]));
    });
    return () => {
      live = false;
    };
  }, [api, signature, found]);
  return found;
}
