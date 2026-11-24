import { useApiClient } from '@nocobase/app-client';
import { useEffect, useRef, useState } from 'react';

import { buildListPath, useListData } from '#hooks/use-list-data';

import type { Paged } from './model.js';

const PAGE_SIZE = 20;

interface Extra<T> {
  /** The first page these belong to: a new first page (a reload) starts them again. */
  readonly base: unknown;
  /** Written here after the first page was read, newest first. */
  readonly added: readonly T[];
  /** Removed here since the first page was read. */
  readonly removed: readonly string[];
  /** The pages read after the first. */
  readonly older: readonly T[];
  /** The cursor after `older`; `undefined` until a further page is read. */
  readonly next: string | null | undefined;
}

/** The first page of a feed, as `useFeedFirstPage` reads it. */
export type FeedFirstPage<T> = ReturnType<
  typeof useListData<{ data: Paged<T> }>
>;

/**
 * Reads the first page of a record page's feed (comments, activity). `RecordPage` calls it beside its bundle, so the
 * three requests leave together instead of the feeds waiting for the bundle (perf-client.md Q1); the feed below takes
 * the result through `usePagedFeed`.
 */
export function useFeedFirstPage<T extends { readonly id: string }>(
  path: string,
  /** Filters sent with every page (the Nhật ký tab's time, kind and actor). */
  query: FeedQuery = NO_QUERY,
  active = true,
): FeedFirstPage<T> {
  return useListData<{ data: Paged<T> }>(
    buildListPath(path, { ...query, limit: PAGE_SIZE }),
    { keepPreviousData: true, active },
  );
}

/** Filters of a feed, sent with its first page and every older one. */
export type FeedQuery = Readonly<Record<string, string | undefined>>;
const NO_QUERY: FeedQuery = {};

/**
 * A record page's feed (comments, activity), newest first, twenty at a time: the first page from `useFeedFirstPage`,
 * the older ones on request. `refreshKey` reads the first page again, such as after a save or a step.
 */
export function usePagedFeed<T extends { readonly id: string }>(
  path: string,
  first: FeedFirstPage<T>,
  refreshKey?: unknown,
  /** The filters `first` was read with; the cursor of a filtered page is valid only with them. */
  query: FeedQuery = NO_QUERY,
) {
  const api = useApiClient();
  const { reload } = first;
  const initialRef = useRef(true);
  useEffect(() => {
    if (initialRef.current) {
      initialRef.current = false;
      return;
    }
    reload();
  }, [refreshKey, reload]);
  const base = first.data;
  const [extra, setExtra] = useState<Extra<T> | null>(null);
  const [loading, setLoading] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const own: Extra<T> =
    extra && extra.base === base
      ? extra
      : { base, added: [], removed: [], older: [], next: undefined };
  const items = base
    ? [...own.added, ...base.data.items, ...own.older].filter(
        (item) => !own.removed.includes(item.id),
      )
    : null;
  const next =
    own.next !== undefined ? own.next : (base?.data.nextCursor ?? null);

  async function loadMore(): Promise<void> {
    if (!next) return;
    setLoading(true);
    try {
      const response = await api.request<{ data: Paged<T> }>({
        path,
        query: {
          ...Object.fromEntries(
            Object.entries(query).filter(([, value]) => value !== undefined),
          ),
          limit: PAGE_SIZE,
          cursor: next,
        },
      });
      setExtra({
        ...own,
        older: [...own.older, ...response.data.items],
        next: response.data.nextCursor,
      });
      setMoreFailed(false);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return {
    items,
    next,
    loading,
    /** The first page could not be read. */
    failed: Boolean(first.error) && !base,
    moreFailed,
    retry: reload,
    loadMore,
    prepend: (item: T) => setExtra({ ...own, added: [item, ...own.added] }),
    remove: (id: string) => setExtra({ ...own, removed: [...own.removed, id] }),
  };
}
