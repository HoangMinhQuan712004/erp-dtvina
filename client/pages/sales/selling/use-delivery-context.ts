import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { LineDraft } from '../../catalogs/form-model.js';
import type { RowContext } from '../../stock/entry/use-entry-context.js';

/** One row's figures from `POST /api/sales/deliveryContext` (server/sales/delivery-context.ts). */
export interface DeliveryRowContext extends RowContext {
  /** What the order line still owes, in the unit of the order line. */
  readonly remaining: number | null;
  readonly remainingUom: string | null;
  /** The most the line may still take (allowance counted); null when this person has no limit. */
  readonly deliverable?: number | null;
  readonly hasSerialNo: boolean;
  readonly hasBatchNo: boolean;
  readonly batchExpiry: string | null;
}

const SETTLE_MS = 350;

const numberOf = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * What the warehouse holds, what the order line still owes, the cost an issue is estimated at and the serial and lot facts of every
 * row of a delivery note draft: ONE request per change of the item, the warehouse, the lot or the quantity (performance.md). Waits for
 * the typing to pause; a row with no item asks nothing. Nothing when `active` is false (a note already confirmed, Kho off).
 */
export function useDeliveryContext(options: {
  readonly rows: readonly LineDraft[];
  readonly warehouse: string;
  readonly active: boolean;
}): ReadonlyMap<string, DeliveryRowContext> {
  const api = useApiClient();
  const { rows, warehouse, active } = options;
  const lines = useMemo(
    () =>
      rows
        .filter((row) => row.values.itemCode)
        .map((row) => ({
          key: row.key,
          itemCode: row.values.itemCode ?? '',
          warehouse: row.values.warehouse || warehouse || null,
          qty: row.values.qty
            ? numberOf(row.values.qty) * (numberOf(row.values.conversionFactor) || 1)
            : null,
          soDetail: row.values.soDetail || null,
          batchNo: row.values.batchNo || null,
        })),
    [rows, warehouse],
  );
  const signature = JSON.stringify(lines);
  const [answer, setAnswer] = useState<{
    readonly signature: string;
    readonly byRow: ReadonlyMap<string, DeliveryRowContext>;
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
        .request<{ data: { lines: DeliveryRowContext[] } }>({
          path: 'sales/deliveryContext',
          method: 'POST',
          json: {
            lines: sent.map(({ itemCode, warehouse: where, qty, soDetail, batchNo }) => ({
              itemCode,
              warehouse: where,
              qty,
              soDetail,
              batchNo,
            })),
          },
          signal: controller.signal,
        })
        .then(({ data }) => {
          if (latestRef.current !== signature) return;
          setAnswer({
            signature,
            byRow: new Map(data.lines.map((view, index) => [sent[index].key, view] as const)),
          });
        })
        .catch(() => undefined);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, api, signature]);
  const empty = useMemo(() => new Map<string, DeliveryRowContext>(), []);
  return active && lines.length ? (answer?.byRow ?? empty) : empty;
}
