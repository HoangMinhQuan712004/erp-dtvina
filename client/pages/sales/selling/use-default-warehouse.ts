/**
 * The head warehouse of a new order or delivery note, filled so the person does not have to. Lines that all name a
 * warehouse (taken from an order) give it when they agree, and leave it empty when they differ. Otherwise it is the
 * default warehouse of the items, else the company's delivery warehouse, else the only warehouse goods can leave
 * from; with items of different default warehouses it is the company's. A choice of the person is never replaced, and
 * nothing is filled before the first item, so a blank form closes without asking.
 */
import { useEffect, useRef } from 'react';

export function useDefaultWarehouse({
  active,
  rows,
  value,
  company,
  warehouses,
  readItem,
  pick,
}: {
  readonly active: boolean;
  readonly rows: readonly {
    readonly item: string;
    readonly warehouse: string;
  }[];
  readonly value: string;
  readonly company: string | null;
  readonly warehouses: readonly Readonly<Record<string, unknown>>[];
  readonly readItem: (
    id: string,
  ) => Promise<Readonly<Record<string, unknown>> | undefined>;
  readonly pick: (warehouse: string) => void;
}): void {
  const filled = useRef('');
  const named = rows.filter((row) => row.item);
  const places =
    named.length > 0 && named.every((row) => row.warehouse)
      ? [...new Set(named.map((row) => row.warehouse))]
      : undefined;
  // What the lines agree on; `''` when they differ, `undefined` when some line names none.
  const ofLines = places ? (places.length === 1 ? places[0] : '') : undefined;
  const key = [...new Set(named.map((row) => row.item))].join(' ');
  const open = warehouses.filter(
    (row) => row.isGroup !== true && row.active !== false,
  );
  // Only a warehouse the box can name is put in it: a removed or a group warehouse would show as "…".
  const ids = open
    .map((row) => row.id)
    .filter((id): id is string => typeof id === 'string');
  const openKey = ids.join(' ');
  const only = ids.length === 1 ? (ids[0] ?? '') : '';
  const fallback = company && ids.includes(company) ? company : only;
  const latest = useRef({ value, pick, readItem });
  useEffect(() => {
    latest.current = { value, pick, readItem };
  });
  useEffect(() => {
    if (!active || !key) return;
    let live = true;
    const fill = (next: string) => {
      const now = latest.current.value;
      if (!live || next === now || (now && now !== filled.current)) return;
      filled.current = next;
      latest.current.pick(next);
    };
    if (ofLines !== undefined) fill(ofLines);
    else
      void Promise.all(
        key.split(' ').map((id) => latest.current.readItem(id)),
      ).then((items) => {
        const defaults = new Set(
          items
            .map((item) => item?.defaultWarehouse)
            .filter(
              (id): id is string =>
                typeof id === 'string' && openKey.split(' ').includes(id),
            ),
        );
        // Items of different places: the company's warehouse at the head, the others on their own lines (#293).
        const next =
          defaults.size > 1 ? fallback : ([...defaults][0] ?? fallback);
        if (next) fill(next);
      });
    return () => {
      live = false;
    };
  }, [active, key, ofLines, fallback, openKey]);
}
