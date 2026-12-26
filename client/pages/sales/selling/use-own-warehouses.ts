/**
 * A line of goods kept somewhere else than the order's warehouse gets its item's default warehouse as its own (#293),
 * so its stock is read where it really lies. Done once for each item put on a line: a warehouse the person or the source
 * document gave stays, and another head warehouse moves only the lines without their own.
 */
import { useEffect, useRef } from 'react';

interface Line {
  readonly key: string;
  readonly item: string;
  readonly warehouse: string;
}

export function useOwnWarehouses({
  active,
  saved,
  rows,
  head,
  warehouses,
  readItem,
  place,
}: {
  readonly active: boolean;
  /** An existing paper: the lines it opened with are left as they were saved. */
  readonly saved: boolean;
  readonly rows: readonly Line[];
  readonly head: string;
  readonly warehouses: readonly Readonly<Record<string, unknown>>[];
  readonly readItem: (
    id: string,
  ) => Promise<Readonly<Record<string, unknown>> | undefined>;
  readonly place: (key: string, warehouse: string) => void;
}): void {
  const seen = useRef(new Map<string, { item: string; given: string }>());
  const opened = useRef({ saved, rows });
  useEffect(() => {
    if (!opened.current.saved) return;
    for (const row of opened.current.rows)
      seen.current.set(row.key, { item: row.item, given: '' });
  }, []);
  const open = warehouses
    .filter((row) => row.isGroup !== true && row.active !== false)
    .map((row) => row.id)
    .filter((id): id is string => typeof id === 'string')
    .join(' ');
  const latest = useRef({ rows, readItem, place });
  useEffect(() => {
    latest.current = { rows, readItem, place };
  });
  const signature = rows.map((row) => `${row.key}:${row.item}`).join(' ');
  useEffect(() => {
    if (!active || !head || !open) return;
    let live = true;
    for (const row of latest.current.rows) {
      const done = seen.current.get(row.key);
      if (!row.item || done?.item === row.item) continue;
      void latest.current.readItem(row.item).then((item) => {
        const now = latest.current.rows.find((one) => one.key === row.key);
        if (!live || now?.item !== row.item) return;
        if (seen.current.get(row.key)?.item === row.item) return;
        const kept = item?.defaultWarehouse;
        const own = typeof kept === 'string' ? kept : '';
        const next =
          own && own !== head && open.split(' ').includes(own) ? own : '';
        // What the last item of this line was given goes with it; anything else is someone's choice.
        const free = !now.warehouse || now.warehouse === done?.given;
        seen.current.set(row.key, { item: row.item, given: free ? next : '' });
        if (free && next !== now.warehouse) latest.current.place(row.key, next);
      });
    }
    return () => {
      live = false;
    };
  }, [active, head, open, signature]);
}
