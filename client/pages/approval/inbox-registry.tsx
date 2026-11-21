import { useState } from 'react';

import {
  tasksPath,
  type SubmittedItem,
  type TaskItem,
  type TaskPage,
} from '#components/approval/model';
import type {
  InboxCollectionCategory,
  InboxCollectionInput,
  InboxCollectionState,
} from '#extensions/nocobase-inbox/model';
import { defineInboxFeed } from '#extensions/nocobase-inbox/registry';
import { useListData } from '#hooks/use-list-data';

import {
  ApprovalViewList,
  CollectionDetail,
  FeedDetail,
  FeedList,
} from './inbox.js';
import { APPROVAL_QUERY, VIEWS, type View } from './inbox-model.js';

/*
 * The approval contribution to the Inbox (approval.md, "Giao diện: chi tiết"): a feed of the tasks waiting on me at the
 * top, and "Duyệt" in the kind filter. client/pages/inbox.tsx composes them with the other contributions (phase 10's
 * assigned work goes beside them there), so each feature keeps its own file.
 */

/** The pending tasks as an Inbox feed: `?approvalTask=<id>`, the link of every task notice. */
export const approvalFeed = defineInboxFeed<TaskItem>({
  id: 'approval',
  param: 'approvalTask',
  query: (api) => ({
    queryKey: [...APPROVAL_QUERY, 'pending'],
    queryFn: () =>
      api.request<{ data: TaskPage<TaskItem> }>({
        path: tasksPath({ view: 'pending', limit: 100 }),
      }),
    select: (data) => (data as { data: TaskPage<TaskItem> }).data.items,
    staleTime: 15_000,
  }),
  List: FeedList,
  Detail: FeedDetail,
});

function useApprovalCollection(
  input: InboxCollectionInput,
): InboxCollectionState {
  const { params } = input;
  const requested = params.get('approvalView');
  const view: View = VIEWS.includes(requested as View)
    ? (requested as View)
    : 'pending';
  const overdue =
    params.get('approvalOverdue') === 'true' && view !== 'submitted';
  const type = params.get('approvalType');
  const [limit, setLimit] = useState(50);
  // The group in the "every kind" list stays empty: the waiting tasks are already the feed at the top.
  const active = input.filter.kind === 'approval';
  const list = useListData<{ data: TaskPage<TaskItem | SubmittedItem> }>(
    tasksPath({ view, type, overdue, limit }),
    { active, keepPreviousData: true },
  );
  const items = list.data?.data.items ?? [];
  return {
    count: 0,
    loaded: true,
    group: null,
    list: (
      <ApprovalViewList
        input={input}
        view={view}
        items={items}
        loaded={Boolean(list.data)}
        failed={Boolean(list.error)}
        onRetry={list.reload}
        more={Boolean(list.data?.data.nextCursor) && limit < 100}
        onMore={() => setLimit(100)}
      />
    ),
  };
}

/** "Duyệt" in the Inbox's kind filter: the three views of approval.md, by `approvalItem`. */
export const approvalCategory: InboxCollectionCategory = {
  type: 'collection',
  id: 'approval',
  label: (t) => t('approval.inbox.kind', { defaultValue: 'Approvals' }),
  param: 'approvalItem',
  params: ['approvalView', 'approvalType', 'approvalOverdue'],
  useCollection: useApprovalCollection,
  Detail: CollectionDetail,
};
