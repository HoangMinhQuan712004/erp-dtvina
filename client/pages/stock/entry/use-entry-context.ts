import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { LineDraft } from '../../catalogs/form-model.js';

/** One row's figures from `POST /api/stock/entries/context` (server/stock/voucher-figures.ts `ContextView`). */
export interface RowContext {
  readonly itemCode: string;
  readonly warehouse: string | null;
  readonly onHand: number;
  readonly otherWarehouses: readonly {
    readonly warehouse: string;
    readonly qty: number;
  }[];
  readonly estimatedRate: number;
  readonly provisional: boolean;
  /** Set by the screen when the row names a lot: the stock and the rate are the lot's. */
  readonly byBatch?: boolean;
  readonly shortBy: number;
  readonly drafts: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly type: string;
    readonly qty: number;
  }[];
}

const SETTLE_MS = 350;

const numberOf = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * What the warehouse holds, the cost an issue is estimated at and the quantity short, for every row of a draft, in ONE request per
 * change of the item, the warehouse or the quantity (performance.md: one call per voucher; docs/design/kho-ui.md, mục 1, bước 4).
 * The request waits for the typing to pause. A row with no item asks nothing. Returns the figures by the row's key; `loading`
 * is true while an answer for the rows now on screen is still on its way.
 */
export function useEntryContext(options: {
  readonly rows: readonly LineDraft[];
  readonly warehouse: string;
  readonly excludeId?: string;
  readonly active: boolean;
}): {
  readonly byRow: ReadonlyMap<string, RowContext>;
  readonly loading: boolean;
} {
  const api = useApiClient();
  const { rows, warehouse, excludeId, active } = options;
  const lines = useMemo(
    () =>
      rows
        .filter((row) => row.values.itemCode)
        .map((row) => ({
          key: row.key,
          itemCode: row.values.itemCode ?? '',
          warehouse: row.values.sWarehouse || warehouse || null,
          // The server's figures are in the stock unit.
          qty: row.values.qty
            ? numberOf(row.values.qty) *
              (numberOf(row.values.conversionFactor) || 1)
            : null,
        })),
    [rows, warehouse],
  );
  const signature = JSON.stringify(lines);
  const [answer, setAnswer] = useState<{
    readonly signature: string;
    readonly byRow: ReadonlyMap<string, RowContext>;
  }>();
  const latestRef = useRef(signature);
  useEffect(() => {
    latestRef.current = signature;
  }, [signature]);
  useEffect(() => {
    const sent = JSON.parse(signature) as typeof lines;
    if (!active || !sent.length) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api
        .request<{ data: { lines: RowContext[] } }>({
          path: 'stock/entries/context',
          method: 'POST',
          json: {
            lines: sent.map(({ itemCode, warehouse: where, qty }) => ({
              itemCode,
              warehouse: where,
              qty,
            })),
            excludeId: excludeId ?? null,
          },
          signal: controller.signal,
        })
        .then(({ data }) => {
          if (latestRef.current !== signature) return;
          setAnswer({
            signature,
            byRow: new Map(
              data.lines.map((view, index) => [sent[index].key, view] as const),
            ),
          });
        })
        .catch(() => undefined);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, api, excludeId, signature]);
  const empty = useMemo(() => new Map<string, RowContext>(), []);
  return {
    byRow: active && lines.length ? (answer?.byRow ?? empty) : empty,
    loading: active && lines.length > 0 && answer?.signature !== signature,
  };
}
