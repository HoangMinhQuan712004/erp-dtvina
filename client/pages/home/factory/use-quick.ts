import { useMemo } from 'react';

import { useListData } from '#hooks/use-list-data';

import { useHomeLinks } from '../links.js';
import type { QuickItem } from '../model.js';

/** The kinds of document the person may make, as `accounting/homeQuickCreate` offers them, each with the page that opens it. */
export function useQuickItems(count: number): {
  readonly items: readonly { type: string; title: string; path: string }[];
  readonly loading: boolean;
} {
  const links = useHomeLinks();
  const read = useListData<{ data: readonly QuickItem[] }>(
    'accounting/homeQuickCreate?count=4',
    { remember: true },
  );
  const items = useMemo(
    () =>
      (read.data?.data ?? [])
        .flatMap((item) => {
          const path = links.creates.find((c) => c.type === item.type)?.path;
          return path ? [{ type: item.type, title: item.title, path }] : [];
        })
        .slice(0, count),
    [read.data, links, count],
  );
  return { items, loading: !read.data && !read.error };
}
