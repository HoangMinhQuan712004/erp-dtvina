import { useState } from 'react';

import {
  itemsPath,
  useOnWorkChanged,
  WORK_QUERY,
  WORK_VIEWS,
  type WorkItem,
  type WorkPage,
  type WorkView,
} from '#components/assignment/model';
import type {
  InboxCollectionCategory,
  InboxCollectionInput,
  InboxCollectionState,
} from '#extensions/nocobase-inbox/model';
import { defineInboxFeed } from '#extensions/nocobase-inbox/registry';
import { useListData } from '#hooks/use-list-data';

import { WorkDetailPane, WorkFeedList, WorkViewList } from './inbox.js';

/*
 * The work assignment contribution to the Inbox (assignment.md, "Giao diện"; build-plan.md, phase 10): the work assigned
 * to me as a feed beside the approval tasks, and "Phân việc" in the kind filter with three views (mine, Hàng chờ,
 * done). client/pages/inbox.tsx composes them; the Inbox shell (client/extensions/nocobase-inbox/) is not changed.
 */

/** The open work assigned to me: `?workItem=<id>`, the link of every work notice. */
export const workFeed = defineInboxFeed<WorkItem>({
  id: 'work',
  param: 'workItem',
  query: (api) => ({
    queryKey: [...WORK_QUERY, 'mine'],
    queryFn: () =>
      api.request<{ data: WorkPage }>({
        path: itemsPath({ view: 'mine', limit: 100 }),
      }),
    select: (data) => (data as { data: WorkPage }).data.items,
    staleTime: 15_000,
  }),
  List: WorkFeedList,
  Detail: ({ id, onBack }) => <WorkDetailPane id={id} onBack={onBack} />,
});

function useWorkCollection(input: InboxCollectionInput): InboxCollectionState {
  const { params } = input;
  const requested = params.get('workView');
  const view: WorkView = WORK_VIEWS.includes(requested as WorkView)
    ? (requested as WorkView)
    : 'mine';
  const unitId = view === 'queue' ? params.get('workUnit') : null;
  const [limit, setLimit] = useState(50);
  const active = input.filter.kind === 'work';
  const list = useListData<{ data: WorkPage }>(
    itemsPath({ view, unitId, limit }),
    { active, keepPreviousData: true },
  );
  useOnWorkChanged(list.reload);
  const page = list.data?.data;
  return {
    // The group in the "every kind" list stays empty: the work assigned to me is already the feed at the top.
    count: 0,
    loaded: true,
    group: null,
    list: (
      <WorkViewList
        input={input}
        view={view}
        items={page?.items ?? []}
        units={page?.units ?? []}
        loaded={Boolean(page)}
        failed={Boolean(list.error)}
        onRetry={list.reload}
        more={Boolean(page?.nextCursor) && limit < 200}
        onMore={() => setLimit(200)}
      />
    ),
  };
}

/** "Phân việc" in the Inbox's kind filter, by `workEntry`. */
export const workCategory: InboxCollectionCategory = {
  type: 'collection',
  id: 'work',
  label: (t) => t('assignment.inbox.kind', { defaultValue: 'Work' }),
  param: 'workEntry',
  params: ['workView', 'workUnit'],
  useCollection: useWorkCollection,
  Detail: WorkDetailPane,
};
