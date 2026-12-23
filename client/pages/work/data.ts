/** The lists of the "Công việc" page, read a page at a time. */
import { useApiClient } from '@nocobase/app-client';
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import {
  WORK_QUERY,
  type WorkCandidates,
  type WorkItem,
  type WorkPage,
} from '#components/assignment/model';
import type { PersonRef } from '#components/assignment/model';

import type { WorkTab } from './model.js';

export function useWorkTabs(): readonly WorkTab[] | undefined {
  const api = useApiClient();
  return useQuery({
    queryKey: [...WORK_QUERY, 'tabs'],
    queryFn: ({ signal }) =>
      api.request<{ data: readonly WorkTab[] }>({ path: 'work/tabs', signal }),
    staleTime: 30_000,
    retry: 1,
  }).data?.data;
}

export interface Listing<T> {
  readonly rows: readonly T[] | undefined;
  readonly failed: boolean;
  readonly more: boolean;
  readonly loadingMore: boolean;
  readonly loadMore: () => void;
  readonly retry: () => void;
}

/** `GET /work/items` of one view, "Tải tiếp" taking the next page. */
export function useWorkItems(
  view: 'mine' | 'done' | 'unit' | 'unitDone',
  unitId?: string,
): Listing<WorkItem> {
  const api = useApiClient();
  const query = useInfiniteQuery({
    queryKey: [...WORK_QUERY, 'items', view, unitId ?? null],
    queryFn: ({ pageParam, signal }) => {
      const search = new URLSearchParams({ view, limit: '100' });
      if (unitId) search.set('unitId', unitId);
      if (pageParam) search.set('cursor', pageParam);
      return api.request<{ data: WorkPage }>({
        path: `work/items?${search}`,
        signal,
      });
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
    refetchInterval: 60_000,
    retry: 1,
  });
  const rows = useMemo(
    () => query.data?.pages.flatMap((page) => page.data.items),
    [query.data],
  );
  return {
    rows,
    failed: query.isError && !rows,
    more: query.hasNextPage,
    loadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
    retry: () => void query.refetch(),
  };
}

export interface ItemLine {
  readonly lineId: string;
  readonly name: string;
  readonly qty: number;
  readonly uom: string | null;
  readonly itemId: string | null;
  readonly imageFileId: string | null;
  readonly pieceId: string;
  /** The piece holds only this line. */
  readonly alone: boolean;
  readonly status: 'queued' | 'assigned';
  readonly assignee: PersonRef | null;
}

/** The lines of the items shown "theo từng món", by the item asked for. */
export function useItemLines(
  itemIds: readonly string[],
): ReadonlyMap<string, readonly ItemLine[]> {
  const api = useApiClient();
  const results = useQueries({
    queries: itemIds.map((id) => ({
      queryKey: [...WORK_QUERY, 'lines', id],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.request<{ data: readonly ItemLine[] }>({
          path: `work/items/${encodeURIComponent(id)}/lines`,
          signal,
        }),
      retry: 1,
    })),
  });
  const stamp = results.map((result) => result.dataUpdatedAt).join(',');
  const key = itemIds.join(',');
  return useMemo(
    () =>
      new Map(
        itemIds.flatMap((id, at) => {
          const data = results[at]?.data?.data;
          return data ? [[id, data] as const] : [];
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- `results` is a new array each render; the two strings say when its content changed.
    [stamp, key],
  );
}

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly open: number;
  readonly role: 'head' | 'deputy' | 'dispatcher' | 'member';
}

/** The people of a unit, least loaded first; read once per unit while the page shows. */
export function useUnitPeople(
  unitId: string | null,
  enabled = true,
): readonly Person[] | undefined {
  const api = useApiClient();
  const query = useQuery({
    queryKey: [...WORK_QUERY, 'candidates', unitId],
    queryFn: ({ signal }) =>
      api.request<{ data: WorkCandidates }>({
        path: `work/units/${encodeURIComponent(unitId ?? '')}/candidates`,
        signal,
      }),
    enabled: Boolean(unitId) && enabled,
    staleTime: 30_000,
    retry: false,
  });
  return useMemo(() => {
    const people = query.data?.data.people as readonly Person[] | undefined;
    return people
      ? [...people].sort(
          (a, b) => a.open - b.open || a.name.localeCompare(b.name, 'vi'),
        )
      : undefined;
  }, [query.data]);
}
