import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { usePaperFlags } from './catalog-rows.js';

const tracked = new Map<string, boolean>();

/**
 * Which of these items are kept by batch (`items.hasBatchNo`): read once per item from its record and remembered, so a voucher
 * of many lines asks the server only for the items it has not seen. Returns the set of codes known to be tracked.
 */
export function useBatchTracked(codes: readonly string[]): ReadonlySet<string> {
  const api = useApiClient();
  const [, bump] = useState(0);
  usePaperFlags('hasBatchNo', tracked);
  const key = [...new Set(codes.filter(Boolean))].sort().join('|');
  useEffect(() => {
    const missing = key.split('|').filter((code) => code && !tracked.has(code));
    if (!missing.length) return;
    let live = true;
    void Promise.all(
      missing.map((code) =>
        api
          .request<{ data: Record<string, unknown> }>({
            path: `documents/item/records/${encodeURIComponent(code)}`,
          })
          .then(({ data }) =>
            tracked.set(
              code,
              data.hasBatchNo === true || data.hasBatchNo === 'true',
            ),
          )
          .catch(() => tracked.set(code, false)),
      ),
    ).then(() => {
      if (live) bump((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [api, key]);
  return new Set(key.split('|').filter((code) => tracked.get(code)));
}
