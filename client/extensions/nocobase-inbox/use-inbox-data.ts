/**
 * Everything the Inbox page reads, one source per number (docs/design/inbox-redo.md, "Một con số"): the in-app
 * messages (the notification plugin's), the approval tasks and the work assigned to the viewer, and, only while the
 * Done tab shows, what was handled. `useInboxCounts` is the one place the unread figure and the to-do figure come
 * from, for the bell, the sidebar, the phone bar and the home page as much as for the page's tabs.
 */
import { useApiClient } from '@nocobase/app-client';
import {
  useInboxItems,
  useInboxUnreadCount,
} from '@nocobase/app-plugin-notification-in-app/client/inbox';
import { inboxKeys } from '@nocobase/app-plugin-notification-in-app/client/inbox';
import {
  keepPreviousData,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useMemo } from 'react';

import {
  tasksPath,
  type SubmittedItem,
  type TaskItem,
  type TaskPage,
} from '#components/approval/model';
import {
  itemsPath,
  WORK_QUERY,
  type WorkItem,
  type WorkPage,
} from '#components/assignment/model';
import type { InboxItem } from '@nocobase/app-plugin-notification-in-app/client/inbox';

import { APPROVAL_QUERY } from '../../pages/approval/inbox-model.js';

const SOON = 15_000;

/** The unread messages: the plugin's count, the figure every part of the shell shows. */
export function useUnreadCount(): number | undefined {
  const unread = useInboxUnreadCount();
  return typeof unread.data === 'number' ? unread.data : undefined;
}

/** How many approvals and work items wait on the viewer, from the two indexed counts. */
export function useTodoCount(): number | undefined {
  const api = useApiClient();
  const approvals = useQuery({
    queryKey: [...APPROVAL_QUERY, 'count'],
    queryFn: ({ signal }) =>
      api.request<{ data: { pending: number } }>({
        path: 'approvals/tasks/count',
        signal,
      }),
    staleTime: SOON,
    retry: false,
  });
  const work = useQuery({
    queryKey: [...WORK_QUERY, 'count'],
    queryFn: ({ signal }) =>
      api.request<{ data: { assigned: number; queue: number } }>({
        path: 'work/count',
        signal,
      }),
    staleTime: SOON,
    retry: false,
  });
  if (!approvals.data && !approvals.isError) return undefined;
  if (!work.data && !work.isError) return undefined;
  return (
    (approvals.data?.data.pending ?? 0) +
    (work.data?.data.assigned ?? 0) +
    (work.data?.data.queue ?? 0)
  );
}

export interface InboxCounts {
  readonly unread: number | undefined;
  readonly todo: number | undefined;
}

export function useInboxCounts(): InboxCounts {
  return { unread: useUnreadCount(), todo: useTodoCount() };
}

/** "99+" past ninety-nine, the one cap every badge uses. */
export function capCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

// Stable selectors: an inline `select` is a new function on every render and makes the query hand out new arrays, which
// redraws every row of the list on any state change of the page.
const selectTasks = (data: unknown): readonly TaskItem[] =>
  (data as { data: TaskPage<TaskItem> }).data.items;
const selectWork = (data: unknown): readonly WorkItem[] =>
  (data as { data: WorkPage }).data.items;
const selectSent = (data: unknown): readonly SubmittedItem[] =>
  (data as { data: TaskPage<SubmittedItem> }).data.items;
const NONE: never[] = [];

function usePage<T>(
  key: readonly unknown[],
  path: string,
  select: (data: unknown) => T,
  enabled = true,
): UseQueryResult<T> {
  const api = useApiClient();
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.request<unknown>({ path, signal }),
    select,
    enabled,
    staleTime: SOON,
    placeholderData: keepPreviousData,
  });
}

export interface InboxData {
  readonly items: readonly InboxItem[];
  readonly tasks: readonly TaskItem[];
  readonly work: readonly WorkItem[];
  readonly handled: readonly TaskItem[];
  readonly doneWork: readonly WorkItem[];
  readonly sent: readonly SubmittedItem[];
  /** Messages found by the server's search beyond those loaded. */
  readonly found: readonly InboxItem[];
  /** Whether what the first screen needs has loaded. */
  readonly loaded: boolean;
  readonly failed: boolean;
  readonly searching: boolean;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly fetchMore: () => void;
  readonly retry: () => void;
  readonly refreshing: boolean;
}

/** The server's search finds messages the loaded pages do not hold; two characters at least. */
export const SEARCH_MIN = 2;

export function useInboxData(input: {
  readonly done: boolean;
  /** The search, already settled (debounced). */
  readonly q: string;
  readonly pageSize?: number;
}): InboxData {
  const api = useApiClient();
  const pages = useInboxItems(input.pageSize ?? 30);
  const tasks = usePage(
    [...APPROVAL_QUERY, 'pending'],
    tasksPath({ view: 'pending', limit: 100 }),
    selectTasks,
  );
  const work = usePage(
    [...WORK_QUERY, 'mine'],
    itemsPath({ view: 'mine', limit: 100 }),
    selectWork,
  );
  const queue = usePage(
    [...WORK_QUERY, 'queue'],
    itemsPath({ view: 'queue', limit: 100 }),
    selectWork,
  );
  const handled = usePage(
    [...APPROVAL_QUERY, 'handled'],
    tasksPath({ view: 'handled', limit: 50 }),
    selectTasks,
    input.done,
  );
  const sent = usePage(
    [...APPROVAL_QUERY, 'submitted'],
    tasksPath({ view: 'submitted', limit: 30 }),
    selectSent,
    input.done,
  );
  const doneWork = usePage(
    [...WORK_QUERY, 'done'],
    itemsPath({ view: 'done', limit: 50 }),
    selectWork,
    input.done,
  );
  const q = input.q.trim();
  const search = useQuery({
    queryKey: [...inboxKeys.all, 'search', q],
    queryFn: ({ signal }) =>
      api.request<{ data: { items: InboxItem[] } }>({
        path: 'inbox/search',
        query: { q },
        signal,
      }),
    enabled: q.length >= SEARCH_MIN,
    staleTime: SOON,
    placeholderData: keepPreviousData,
  });
  const pageData = pages.data;
  const items = useMemo(
    () => pageData?.pages.flatMap((page) => page.data) ?? NONE,
    [pageData],
  );
  const mine = work.data;
  const queued = queue.data;
  const work_ = useMemo(
    () =>
      [...(mine ?? NONE), ...(queued ?? NONE)].filter(
        (item, index, all) =>
          all.findIndex((other) => other.id === item.id) === index,
      ),
    [mine, queued],
  );
  const found = search.data?.data.items;
  return {
    items,
    tasks: tasks.data ?? NONE,
    work: work_,
    handled: handled.data ?? NONE,
    doneWork: doneWork.data ?? NONE,
    sent: sent.data ?? NONE,
    found: q.length >= SEARCH_MIN ? (found ?? NONE) : NONE,
    // The messages decide the first screen; approvals and work fill in as they arrive and a failure of either leaves
    // the rest usable (their section is then empty rather than the whole page an error).
    loaded:
      pages.data !== undefined &&
      !tasks.isPending &&
      !work.isPending &&
      !queue.isPending,
    failed: pages.isError && pages.data === undefined,
    searching: q.length >= SEARCH_MIN && search.isFetching,
    hasMore: Boolean(pages.hasNextPage),
    loadingMore: pages.isFetchingNextPage,
    fetchMore: () => void pages.fetchNextPage(),
    retry: () => void pages.refetch(),
    refreshing:
      (pages.isFetching && !pages.isFetchingNextPage) ||
      tasks.isFetching ||
      work.isFetching,
  };
}
