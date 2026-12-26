import { createContext, useContext, useMemo, useState } from 'react';

import { useListData } from '#hooks/use-list-data';
import { useTypeClosed } from '#lib/features';

interface Named {
  readonly id: string;
  readonly name?: unknown;
  readonly code?: unknown;
  readonly [field: string]: unknown;
}

/**
 * The catalog rows that came with the record on screen: exactly the items on the paper (`server/record-page/open-reads.ts`,
 * `paperRows`). A screen that only names and pictures its lines needs no other; asking for one that is not there reads the
 * catalog as before.
 */
export const PaperRowsContext = createContext<
  Readonly<Record<string, readonly Named[]>> | undefined
>(undefined);

/**
 * One yes/no of the items that came with the record (kept by lot, by serial number) put into a hook's memory, so
 * those items are not read one by one.
 */
export function usePaperFlags(field: string, into: Map<string, boolean>): void {
  for (const row of useContext(PaperRowsContext)?.item ?? [])
    if (typeof row[field] === 'boolean') into.set(row.id, row[field]);
}

/** A map that says when somebody asks for a row it does not hold. */
class PaperMap extends Map<string, Named> {
  private readonly missed: () => void;

  constructor(rows: readonly Named[], missed: () => void) {
    super(rows.map((row) => [row.id, row] as const));
    this.missed = missed;
  }

  override get(id: string): Named | undefined {
    const found = super.get(id);
    // After the draw, not inside it.
    if (!found && id) queueMicrotask(this.missed);
    return found;
  }
}

/**
 * The records of a small catalog (the five warehouses, the types of entry) read once for a screen that needs a name by id and a few
 * of their fields (a type's purpose). The list is one request, shared with every screen that asks for the same catalog.
 */
export function useCatalogRows(
  type: string,
  /** `false` while the screen needs no name from them. */
  wanted = true,
): {
  readonly rows: readonly Named[];
  readonly byId: ReadonlyMap<string, Named>;
  readonly name: (id: unknown) => string;
  /** The names are not here yet: a cell shows a waiting mark, not an empty box. */
  readonly loading: boolean;
} {
  const closed = useTypeClosed(type);
  const paper = useContext(PaperRowsContext)?.[type];
  const [whole, setWhole] = useState(false);
  const read = useListData<{ data: { items: readonly Named[] } }>(
    `documents/${encodeURIComponent(type)}/records?limit=200`,
    { remember: true, active: wanted && !closed && (!paper || whole) },
  );
  const items = read.data?.data.items;
  const rows = useMemo(() => items ?? paper ?? [], [items, paper]);
  const byId = useMemo(
    () =>
      paper && !items
        ? new PaperMap(paper, () => setWhole(true))
        : new Map(rows.map((row) => [row.id, row] as const)),
    [rows, items, paper],
  );
  const loading = wanted && !closed && !paper && !read.data && !read.error;
  return useMemo(
    () => ({
      rows,
      byId,
      loading,
      name: (id: unknown) => {
        const found = byId.get(typeof id === 'string' ? id : '');
        return found
          ? typeof found.name === 'string'
            ? found.name
            : typeof found.code === 'string'
              ? found.code
              : ''
          : '';
      },
    }),
    [rows, byId, loading],
  );
}
