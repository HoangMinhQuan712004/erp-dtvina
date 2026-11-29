import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/** A catalog a dimension can be made of, as `GET /api/accounting/dimensions/sources` lists it. */
export interface DimensionSource {
  /** The catalog's key (`warehouse`, `costCenter`, `project`). */
  readonly type: string;
  /** The translation key of its name. */
  readonly title: string;
}

/** The two catalogs besides the sources that a dimension filter can name (`Cost Center` and `Project` of ERPNext). */
const FILTER_EXTRA: readonly DimensionSource[] = [
  { type: 'costCenter', title: 'catalogs.types.costCenter' },
  { type: 'project', title: 'catalogs.types.project' },
];

let cached: Promise<readonly DimensionSource[]> | undefined;

/** The sources, read once for the page; a failed read is tried again next time. */
function readSources(
  api: ReturnType<typeof useApiClient>,
): Promise<readonly DimensionSource[]> {
  cached ??= api
    .request<{ data: DimensionSource[] }>({
      path: 'accounting/dimensions/sources',
    })
    .then((response) => response.data)
    .catch(() => {
      cached = undefined;
      return [] as readonly DimensionSource[];
    });
  return cached;
}

/** What `source-field` offers: the sources, and for a filter the cost centre and the project as well. */
export function useSources(
  mode: 'dimension' | 'filter',
): readonly DimensionSource[] | undefined {
  const api = useApiClient();
  const [sources, setSources] = useState<readonly DimensionSource[]>();
  useEffect(() => {
    let live = true;
    void readSources(api).then((found) => {
      if (live)
        setSources(
          mode === 'filter'
            ? [
                ...FILTER_EXTRA,
                ...found.filter(
                  (item) => !FILTER_EXTRA.some((x) => x.type === item.type),
                ),
              ]
            : found,
        );
    });
    return () => {
      live = false;
    };
  }, [api, mode]);
  return sources;
}

