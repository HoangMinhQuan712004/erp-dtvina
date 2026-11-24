import { useApiClient } from '@nocobase/app-client';
import { useCallback, useMemo } from 'react';

import { useSettingsData } from '../hooks.js';
import { userListState } from './list-query.js';
import { USER_LIST_KEYS } from './model.js';

interface ListPage {
  readonly data: readonly { readonly id: string }[];
  readonly meta?: { readonly total: number };
}

/** The list's public keys in an address; empty when it carries none. */
export function listKeysOf(search: string): string {
  const kept = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(search))
    if ((USER_LIST_KEYS as readonly string[]).includes(key))
      kept.append(key, value);
  const query = kept.toString();
  return query ? `?${query}` : '';
}

export interface Sibling {
  readonly id: string;
  /** The list page it is on, 1-based: the profile's address follows it, so the list does too. */
  readonly page: number;
}

/**
 * Trước and Sau of the profile (roles-page-ui.md, mục 4, "Danh sách rộng"): the person's place in the list as it is
 * filtered, sorted and paged ("12 / 42"), and the person before or after, across a page boundary when needed. Reads
 * the same page the list reads. Without a place (the person is not on that page, as when opened from elsewhere) there
 * is no Trước and Sau.
 */
export function useProfileSiblings(
  userId: string,
  listSearch: string,
  /** False when the profile was not opened from the Users list: nothing is read and there is no place. */
  active = true,
): {
  readonly position: number | undefined;
  readonly total: number;
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
  readonly step: (delta: 1 | -1) => Promise<Sibling | undefined>;
} {
  const api = useApiClient();
  const state = useMemo(
    () => userListState(new URLSearchParams(listSearch)),
    [listSearch],
  );
  const answer = useSettingsData<ListPage>(state.pathOf(state.page), {
    active,
  });
  const rows = answer.data?.data;
  const total = answer.data?.meta?.total ?? 0;
  const index = rows ? rows.findIndex((row) => row.id === userId) : -1;
  const position =
    index < 0 ? undefined : (state.page - 1) * state.pageSize + index + 1;
  const step = useCallback(
    async (delta: 1 | -1): Promise<Sibling | undefined> => {
      if (!rows || index < 0) return undefined;
      const at = index + delta;
      if (at >= 0 && at < rows.length)
        return { id: rows[at].id, page: state.page };
      const page = state.page + delta;
      if (page < 1) return undefined;
      const next = await api.request<ListPage>({ path: state.pathOf(page) });
      const row = delta > 0 ? next.data[0] : next.data[next.data.length - 1];
      return row ? { id: row.id, page } : undefined;
    },
    [api, index, rows, state],
  );
  return {
    position,
    total,
    hasPrevious: position !== undefined && position > 1,
    hasNext: position !== undefined && position < total,
    step,
  };
}
