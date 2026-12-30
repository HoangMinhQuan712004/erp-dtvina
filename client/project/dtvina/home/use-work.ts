import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

import { useListData } from '#hooks/use-list-data';

import {
  tasksPath,
  type TaskItem,
  type TaskPage,
} from '../../../components/approval/model.js';
import {
  TABS,
  ZONES,
  type HomeWork,
  type TabKey,
} from '../../../pages/home/factory/model.js';
import type { OpenKind } from '../../../pages/home/factory/panel.js';
import { useHomeLinks } from '../../../pages/home/links.js';
import { WORK_KEYS, type HomeSummary } from '../../../pages/home/model.js';
import { useWorkTarget, WORK } from '../../../pages/home/work.js';
import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { buildRouteNavigation } from '../../../routing/route-navigation.js';
import { ISSUE_KEY, RECEIPT_KEY } from '../slip-paths.js';

/** The papers whose changes make the list read again. */
const SCOPES = [
  'salesOrder',
  'purchaseOrder',
  'materialRequest',
  'workOrder',
  'stockEntry',
  RECEIPT_KEY,
  ISSUE_KEY,
].map((type) => `documents/${type}`);

/**
 * What waits for the person, as the core's home reads it (`client/pages/home/factory/index.tsx`): the late work of the modules in
 * their menu, what they are asked to approve and what they left open. The same three reads, and the core draws the rows.
 */
export function useWork() {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const modules = useMemo(() => {
    const own = new Set(
      buildRouteNavigation(routes, denied).map((item) => item.subsystem),
    );
    return ZONES.filter(({ module }) => own.has(module)).map(({ key }) => key);
  }, [routes, denied]);
  const working = modules.length > 0;
  const work = useListData<{ data: HomeWork }>(
    `accounting/homeWork?modules=${modules.join(',')}`,
    { remember: true, scopes: SCOPES, active: working },
  );
  const tasks = useListData<{ data: TaskPage<TaskItem> }>(
    tasksPath({ view: 'pending', limit: 6 }),
    { remember: true, scopes: ['approvals'] },
  );
  const taskCount = useListData<{ data: { pending: number; ever: boolean } }>(
    'approvals/tasks/count',
    { remember: true, scopes: ['approvals'] },
  );
  const summary = useListData<{ data: HomeSummary }>(
    'accounting/homeSummary?detail=true',
    { remember: true, scopes: ['approvals', ...SCOPES] },
  );
  const target = useWorkTarget();
  const links = useHomeLinks();

  const figures = summary.data?.data;
  const open = useMemo(() => {
    if (!figures) return summary.error ? { count: 0, rows: [] } : undefined;
    const rows = WORK_KEYS.flatMap((key): OpenKind[] => {
      const figure = figures[key];
      // A paper sent back is the person's own unfinished work, though the core counts it as waiting.
      if (!figure?.count || (figure.group !== 'open' && key !== 'returned'))
        return [];
      const one =
        key === 'returned' && figure.count === 1
          ? figures.returned?.latest
          : undefined;
      const to =
        (one && links.recordPath(one.type, one.recordId)) ?? target(key);
      // A list that is closed here (money in and out) would leave a row that opens nothing.
      if (!to) return [];
      return [
        {
          key,
          icon: WORK[key].icon,
          label: one
            ? t('homeDashboard.focus.returnedShort', {
                type: t(one.typeTitle),
                number: one.number ?? '',
              })
            : t(`homeDashboard.todo.items.${key}`),
          sub: one?.reason
            ? t('homeDashboard.focus.reason', { reason: one.reason })
            : undefined,
          count: figure.count,
          to,
        },
      ];
    });
    return { count: rows.reduce((sum, row) => sum + row.count, 0), rows };
  }, [figures, summary.error, links, target, t]);
  // A read that failed counts nothing rather than leaving the list waiting for it.
  const approvals =
    tasks.data && taskCount.data
      ? { count: taskCount.data.data.pending, rows: tasks.data.data.items }
      : tasks.error || taskCount.error
        ? { count: 0, rows: [] }
        : undefined;
  const has: Record<TabKey, boolean> = {
    late: working,
    approval: Boolean(taskCount.data?.data.ever) || Boolean(approvals?.count),
    open: working || Boolean(open?.count),
  };
  return {
    tabs: TABS.filter((key) => has[key]),
    late: work.data?.data.late,
    approvals,
    open,
    currency: work.data?.data.currency ?? 'VND',
    failed: Boolean(work.error) && !work.data,
    retry: () => {
      for (const read of [work, tasks, taskCount, summary]) void read.reload();
    },
  };
}
