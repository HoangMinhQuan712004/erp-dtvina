import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState } from 'react';

import type { LineDraft } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';

export interface LineStock {
  /** What may still be sold, in the line's unit. */
  readonly available: number;
  /** What this line and the ones above it take beyond that, in the line's unit; 0 when there is enough. */
  readonly short: number;
}

/**
 * Stock by line (`GET /api/sales/availability`, one read per warehouse on the order). A line whose item keeps no stock has
 * none. Lines of the same item from the same warehouse add up, so two of them are not both said to have enough.
 */
export function useLineStock(
  rows: readonly LineDraft[],
  headWarehouse: string,
  exclude: string | undefined,
  active: boolean,
): ReadonlyMap<string, LineStock> {
  const api = useApiClient();
  const wanted = useMemo(() => {
    const places = new Map<string, Set<string>>();
    for (const row of rows) {
      const item = row.values.itemCode ?? '';
      if (!item) continue;
      const place = row.values.warehouse || headWarehouse;
      places.set(place, (places.get(place) ?? new Set()).add(item));
    }
    return [...places]
      .map(([place, items]) => `${place}:${[...items].sort().join(',')}`)
      .sort()
      .join(';');
  }, [rows, headWarehouse]);
  const [read, setRead] = useState<ReadonlyMap<string, number | null>>(
    new Map(),
  );
  useEffect(() => {
    if (!active || !wanted) return;
    let live = true;
    for (const part of wanted.split(';')) {
      const [place = '', items = ''] = part.split(':');
      void api
        .request<{ data: Record<string, number> }>({
          path: 'sales/availability',
          query: {
            items,
            ...(place ? { warehouse: place } : {}),
            ...(exclude ? { exclude } : {}),
          },
        })
        .then(({ data }) => {
          if (!live) return;
          setRead(
            (held) =>
              new Map([
                ...held,
                // An item that keeps no stock is left out of the answer.
                ...items
                  .split(',')
                  .map((item): [string, number | null] => [
                    `${place}:${item}`,
                    data[item] ?? null,
                  ]),
              ]),
          );
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [api, active, exclude, wanted]);
  return useMemo(() => {
    const found = new Map<string, LineStock>();
    if (!active) return found;
    const taken = new Map<string, number>();
    for (const row of rows) {
      const place = `${row.values.warehouse || headWarehouse}:${row.values.itemCode ?? ''}`;
      const stock = read.get(place);
      if (stock === undefined || stock === null) continue;
      const factor = numberOf(row.values.conversionFactor) || 1;
      const own = numberOf(row.values.qty) * factor;
      const total = (taken.get(place) ?? 0) + own;
      taken.set(place, total);
      const short = Math.min(own, total - stock);
      found.set(row.key, {
        available: Math.floor((stock / factor) * 1e6) / 1e6,
        short: short > 1e-9 ? Math.ceil((short / factor) * 1e6) / 1e6 : 0,
      });
    }
    return found;
  }, [active, rows, headWarehouse, read]);
}
