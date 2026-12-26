import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useRef, useState } from 'react';

import { peekRead } from '#lib/read-ahead';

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

interface AskedLine {
  readonly key: string;
  readonly itemCode: string;
  readonly warehouse: string | null;
  readonly qty: number | null;
  readonly soDetail: string | null;
  readonly batchNo: string | null;
}

/** The body asked, the same text the server writes when it sends the answer with a record's page (`open-reads.ts`). */
const bodyOf = (lines: readonly AskedLine[]) => ({
  lines: lines.map(({ itemCode, warehouse, qty, soDetail, batchNo }) => ({
    itemCode,
    warehouse,
    qty,
    soDetail,
    batchNo,
  })),
});

const byRowOf = (
  sent: readonly AskedLine[],
  answered: readonly DeliveryRowContext[],
): ReadonlyMap<string, DeliveryRowContext> =>
  new Map(answered.map((view, index) => [sent[index].key, view] as const));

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
            ? numberOf(row.values.qty) *
              (numberOf(row.values.conversionFactor) || 1)
            : null,
          soDetail: row.values.soDetail || null,
          batchNo: row.values.batchNo || null,
        })),
    [rows, warehouse],
  );
  const signature = JSON.stringify(lines);
  // What came with the record's page is drawn with the form, not one draw later (`#lib/read-ahead`).
  // What came with the record's page is drawn with the form, not one draw later (`#lib/read-ahead`).
  const [answer, setAnswer] = useState<
    | {
        readonly signature: string;
        readonly byRow: ReadonlyMap<string, DeliveryRowContext>;
      }
    | undefined
  >(() => {
    if (!active || !lines.length) return undefined;
    const found = peekRead<{ data: { lines: DeliveryRowContext[] } }>(
      'sales/deliveryContext',
      bodyOf(lines),
    );
    return found?.current
      ? { signature, byRow: byRowOf(lines, found.data.data.lines) }
      : undefined;
  });
  const latestRef = useRef(signature);
  useEffect(() => {
    latestRef.current = signature;
  }, [signature]);
  // Settling is for typing: the lines a paper opens with are asked about at once.
  const asked = useRef(false);
  const answeredRef = useRef(answer?.signature);
  useEffect(() => {
    const sent = JSON.parse(signature) as typeof lines;
    // Already answered by the page: nothing to ask until the lines change.
    const answered = answeredRef.current;
    answeredRef.current = undefined;
    if (!active || !sent.length) return;
    if (answered === signature) {
      asked.current = true;
      return;
    }
    const controller = new AbortController();
    const settle = asked.current ? SETTLE_MS : 0;
    const timer = window.setTimeout(() => {
      asked.current = true;
      void api
        .request<{ data: { lines: DeliveryRowContext[] } }>({
          path: 'sales/deliveryContext',
          method: 'POST',
          json: bodyOf(sent),
          signal: controller.signal,
        })
        .then(({ data }) => {
          if (latestRef.current !== signature) return;
          setAnswer({
            signature,
            byRow: byRowOf(sent, data.lines),
          });
        })
        .catch(() => undefined);
    }, settle);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, api, signature]);
  const empty = useMemo(() => new Map<string, DeliveryRowContext>(), []);
  return active && lines.length ? (answer?.byRow ?? empty) : empty;
}
