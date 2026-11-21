import { useApiClient } from '@nocobase/app-client';
import { useMemo } from 'react';

import type { FilterOptionSource } from '#components/data-table';

/** Where a list looks up the people and the units its filters offer. */
export interface DocumentListSources {
  readonly user?: FilterOptionSource;
  readonly unit?: FilterOptionSource;
}

/**
 * People and units for a document type's pickers from `GET /api/documents/:type/options/:field`, which answers anyone
 * whose role views the type, without the Users or Organisation permission: twenty enabled people by name (the Users
 * service's search), or active units by title without accents. People come from the type's `ownerId`, units from
 * `unitField` (a document's `unitId`; a catalog passes its own unit field, or has no unit picker).
 */
export function useDocumentSources(
  type: string,
  unitField: string | undefined,
): Required<DocumentListSources> {
  const api = useApiClient();
  return useMemo(() => {
    const options = (field: string) => ({
      search: async (text: string, signal: AbortSignal) => {
        const { data } = await api.request<{
          data: { id: string; name: string }[];
        }>({
          path: `documents/${encodeURIComponent(type)}/options/${encodeURIComponent(field)}`,
          query: text ? { search: text } : {},
          signal,
        });
        return data.map((entry) => ({ value: entry.id, label: entry.name }));
      },
    });
    return {
      user: options('ownerId'),
      unit: unitField
        ? options(unitField)
        : { search: () => Promise.resolve([]) },
    };
  }, [api, type, unitField]);
}
