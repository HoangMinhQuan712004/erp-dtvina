import { useEffect, useState } from 'react';

import { textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../model.js';
import { useRecordReader } from '../shared-hooks.js';

interface OrderLineFacts {
  readonly qty: number;
  readonly received: number;
  readonly factor: number;
}

/** The order lines the receipt takes from, read once per order: what each still waits for. */
export function useOrderLines(
  orderIds: readonly string[],
  active: boolean,
): ReadonlyMap<string, OrderLineFacts> {
  const record = useRecordReader();
  const wanted = [...new Set(orderIds.filter(Boolean))].sort().join(',');
  const [held, setHeld] = useState<ReadonlyMap<string, OrderLineFacts>>(
    () => new Map(),
  );
  useEffect(() => {
    let live = true;
    if (!active) return;
    for (const id of wanted ? wanted.split(',') : [])
      void record('purchaseOrder', id).then((found) => {
        if (!live || !found) return;
        const lines =
          (found.lines as Record<string, Record<string, unknown>[]> | undefined)
            ?.items ?? [];
        setHeld((before) => {
          const next = new Map(before);
          for (const line of lines)
            next.set(textOf(line.id), {
              qty: numberOf(line.qty),
              received: numberOf(line.receivedQty),
              factor: numberOf(line.conversionFactor) || 1,
            });
          return next;
        });
      });
    return () => {
      live = false;
    };
  }, [active, wanted, record]);
  return held;
}
