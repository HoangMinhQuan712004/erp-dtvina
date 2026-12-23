import { useMemo } from 'react';

import { useListData } from '#hooks/use-list-data';
import { useTypeClosed } from '#lib/features';

interface Named {
  readonly id: string;
  readonly name?: unknown;
  readonly code?: unknown;
  readonly [field: string]: unknown;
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
} {
  const closed = useTypeClosed(type);
  const read = useListData<{ data: { items: readonly Named[] } }>(
    `documents/${encodeURIComponent(type)}/records?limit=200`,
    { remember: true, active: wanted && !closed },
  );
  const rows = useMemo(() => read.data?.data.items ?? [], [read.data]);
  const byId = useMemo(
    () => new Map(rows.map((row) => [row.id, row] as const)),
    [rows],
  );
  return useMemo(
    () => ({
      rows,
      byId,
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
    [rows, byId],
  );
}
