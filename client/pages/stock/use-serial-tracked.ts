import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { usePaperFlags } from './catalog-rows.js';

import { useFeatureOff } from '#lib/features';

const tracked = new Map<string, boolean>();

/**
 * Which of these items are kept by serial number (`items.hasSerialNo`): read once per item from its record and remembered, as
 * `useBatchTracked` does for lots. Empty while Số sê-ri is switched off.
 */
export function useSerialTracked(
  codes: readonly string[],
): ReadonlySet<string> {
  const api = useApiClient();
  const off = useFeatureOff('serialNumbers');
  const [, bump] = useState(0);
  usePaperFlags('hasSerialNo', tracked);
  const key = off ? '' : [...new Set(codes.filter(Boolean))].sort().join('|');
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
              data.hasSerialNo === true || data.hasSerialNo === 'true',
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
