import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState } from 'react';

import type { LineDraft } from '../../../pages/catalogs/form-model.js';
import type { SlipKind } from './kinds.js';

/** Beside a line (server/project/dtvina/goods/line-facts.ts). */
export interface LineFacts {
  readonly uom: string;
  readonly left: number | null;
  readonly onHand: number | null;
}

/**
 * The unit, the stock and what the order still waits for, by the key of the line. Asked once for all the lines, and again only
 * when an item, an order line or a warehouse changes: a quantity being typed asks nothing.
 */
export function useLineFacts(
  kind: SlipKind,
  rows: readonly LineDraft[],
  warehouse: string,
): ReadonlyMap<string, LineFacts> {
  const api = useApiClient();
  const asked = useMemo(
    () =>
      JSON.stringify(
        rows
          .filter((row) => row.values.itemId)
          .map((row) => ({
            key: row.key,
            itemId: row.values.itemId,
            orderItemId: row.values[kind.orderLineId] || null,
            warehouseId: row.values.warehouseId || warehouse || null,
          })),
      ),
    [rows, warehouse, kind.orderLineId],
  );
  const [facts, setFacts] = useState<ReadonlyMap<string, LineFacts>>(
    () => new Map(),
  );
  useEffect(() => {
    const lines = JSON.parse(asked) as ({ key: string } & object)[];
    if (!lines.length) return;
    const controller = new AbortController();
    void api
      .request<{ data: readonly LineFacts[] }>({
        path: 'dtv/goods/lineFacts',
        method: 'POST',
        json: {
          type: kind.key,
          lines: lines.map(({ key: _key, ...line }) => line),
        },
        signal: controller.signal,
      })
      .then(({ data }) =>
        setFacts(new Map(lines.map((line, at) => [line.key, data[at]]))),
      )
      .catch(() => undefined);
    return () => controller.abort();
  }, [api, asked, kind.key]);
  return facts;
}
