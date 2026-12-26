import { useApiClient } from '@nocobase/app-client';
import { useCallback, useContext, useEffect, useState } from 'react';

import { PaperRowsContext } from '../pages/stock/catalog-rows.js';

/**
 * Whether an item is known to be a service (not kept in stock): it needs no warehouse and has no stock to show (#288).
 * Unknown (still loading, or not readable) is not a service.
 */
export function useServiceItems(
  ids: readonly (string | undefined)[],
): (id: string | undefined) => boolean {
  const api = useApiClient();
  // The rows that came with the record already say it (`paperRows`): only the others are asked, one by one.
  const paper = useContext(PaperRowsContext)?.item;
  const known = new Map(
    paper?.flatMap((row) =>
      typeof row.isStockItem === 'boolean'
        ? [[row.id, !row.isStockItem] as const]
        : [],
    ),
  );
  const key = [
    ...new Set(
      ids.filter((id): id is string => Boolean(id) && !known.has(id!)),
    ),
  ]
    .sort()
    .join(',');
  const [kept, setKept] = useState<Readonly<Record<string, boolean>>>({});
  useEffect(() => {
    let gone = false;
    for (const id of key ? key.split(',') : [])
      void api
        .request<{ data: { isStockItem?: unknown } }>({
          path: `documents/item/records/${encodeURIComponent(id)}`,
        })
        .then((answer) => {
          if (!gone)
            setKept((held) => ({
              ...held,
              // An answer that does not say leaves it unknown, which is not a service.
              [id]: answer.data.isStockItem === false,
            }));
        })
        .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [api, key]);
  return useCallback(
    (id: string | undefined) =>
      Boolean(id) && (known.get(id!) ?? kept[id!]) === true,
    // `known` is made anew from `paper` on every render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [kept, paper],
  );
}

/**
 * Whether the head's warehouse must still be chosen: not when every line with an item is a service or names its own.
 * A paper with no line yet asks for it.
 */
export function needsHeadWarehouse(
  lines: readonly { readonly values: Readonly<Record<string, string>> }[],
  isService: (id: string | undefined) => boolean,
): boolean {
  const named = lines.filter((line) => line.values.itemCode);
  return (
    !named.length ||
    named.some(
      (line) => !line.values.warehouse && !isService(line.values.itemCode),
    )
  );
}
