import { resolveListState } from '@nocobase/app-client';
import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import { FileSpreadsheetIcon } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { isActive, type ExcelTask } from '#components/excel/model';
import { RowActions } from '#components/row-actions';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageNavigate } from '#hooks/use-page-navigate';
import { usePageSearch } from '#hooks/use-page-search';

import { useTaskDownload, useTaskWords } from './hooks.js';
import { TaskStatus } from './parts.js';

const PAGE_SIZES = [20, 50, 100] as const;

/**
 * The history of exports and imports (permissions.md, "Lịch sử nhập"): the person's own on `/excel`, everyone's in
 * System settings. A row opens its drawer (`tasks/:taskId` under the page), which follows a running task and undoes an
 * import; the "⋮" menu downloads its files.
 */
export function ExcelHistory({
  scope,
}: {
  readonly scope: 'mine' | 'all';
}): ReactElement {
  const words = useTaskWords();
  const { t } = words;
  const download = useTaskDownload();
  // Page-scoped, not `useLocation`/`useNavigate`: those re-render this list whenever its drawer opens (drawer.md).
  const navigate = usePageNavigate();
  const pageSearch = usePageSearch();
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  });
  const path = buildListPath('excel/tasks', {
    scope,
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
  });
  const list = useListData<{ data: ExcelTask[]; meta: { total: number } }>(
    path,
    { keepPreviousData: true },
  );
  const rows = list.data?.data ?? [];
  // A running task is followed here as well, so its row turns finished without a reload.
  const running = rows.some((task) => isActive(task));
  useRefreshWhile(running, list.reload);
  const open = (task: ExcelTask) =>
    void navigate({
      pathname: `tasks/${encodeURIComponent(task.id)}`,
      search: pageSearch,
    });

  const actions = (task: ExcelTask) => (
    <RowActions
      label={t('excel.task.actions')}
      actions={[
        task.hasFile && task.kind === 'export' && task.status === 'completed'
          ? {
              key: 'file',
              label: t('excel.task.download'),
              onClick: () => download(task, 'file'),
            }
          : null,
        task.hasFile && task.kind === 'import'
          ? {
              key: 'source',
              label: t('excel.task.downloadSource'),
              onClick: () => download(task, 'file'),
            }
          : null,
        task.hasErrors
          ? {
              key: 'errors',
              label: t('excel.task.downloadErrors'),
              onClick: () => download(task, 'errors'),
            }
          : null,
        { key: 'open', label: t('excel.task.open'), onClick: () => open(task) },
      ]}
    />
  );

  const columns: ColumnDef<ExcelTask>[] = [
    {
      id: 'what',
      header: t('excel.task.what'),
      meta: { label: t('excel.task.what') },
      enableHiding: false,
      cell: ({ row }) => (
        <span className='flex min-w-0 flex-col'>
          <Link
            to={{
              pathname: `tasks/${encodeURIComponent(row.original.id)}`,
              search: pageSearch,
            }}
            className='truncate font-medium text-primary hover:underline pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center'
          >
            {words.typeTitle(row.original)}
          </Link>
          <span className='truncate text-xs text-muted-foreground'>
            {words.what(row.original)}
          </span>
        </span>
      ),
    },
    {
      id: 'status',
      header: t('excel.task.status'),
      meta: { label: t('excel.task.status') },
      cell: ({ row }) => <TaskStatus task={row.original} />,
    },
    {
      id: 'result',
      header: t('excel.task.result'),
      meta: { label: t('excel.task.result') },
      cell: ({ row }) => (
        <span className='text-sm tabular-nums'>
          {words.result(row.original)}
        </span>
      ),
    },
    ...(scope === 'all'
      ? [
          {
            id: 'user',
            header: t('excel.task.user'),
            meta: { label: t('excel.task.user') },
            cell: ({ row }) => row.original.userName ?? row.original.userId,
          } satisfies ColumnDef<ExcelTask>,
        ]
      : []),
    {
      id: 'createdAt',
      header: t('excel.task.createdAt'),
      meta: { label: t('excel.task.createdAt') },
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {words.time(row.original.createdAt)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('excel.task.actions')}</span>,
      enableHiding: false,
      cell: ({ row }) => actions(row.original),
    },
  ];

  const listState = resolveListState(
    {
      data: list.data,
      error: list.error,
      isPending: list.loading && !list.data,
    },
    rows.length,
  );
  return (
    <DataTable<ExcelTask>
      tableId={null}
      columns={columns}
      data={rows}
      getRowId={(task) => task.id}
      manualPagination
      rowCount={list.data?.meta.total ?? 0}
      paginationState={pagination}
      onPaginationChange={setPagination}
      pageSizeOptions={PAGE_SIZES}
      loading={list.loading}
      loadingIdentity={path}
      listState={listState}
      onRetry={list.reload}
      actionsColumnId='actions'
      emptyState={
        <EmptyState
          icon={FileSpreadsheetIcon}
          tone='teal'
          title={t('excel.history.emptyTitle')}
          description={t(
            scope === 'all'
              ? 'excel.history.emptyAll'
              : 'excel.history.emptyMine',
          )}
        />
      }
      onRowClick={(row) => open(row.original)}
      renderCard={(row, card) => {
        const task = row.original;
        return (
          <div className='flex flex-col gap-1.5 rounded-lg border border-border bg-card p-3 text-sm'>
            <span className='flex items-start justify-between gap-2'>
              <Link
                to={{
                  pathname: `tasks/${encodeURIComponent(task.id)}`,
                  search: pageSearch,
                }}
                className='flex min-h-11 min-w-0 flex-col justify-center'
              >
                <span className='truncate font-medium text-primary'>
                  {words.typeTitle(task)}
                </span>
                <span className='truncate text-xs text-muted-foreground'>
                  {words.what(task)}
                </span>
              </Link>
              {card.actions}
            </span>
            <span className='flex flex-wrap items-center gap-2'>
              <TaskStatus task={task} size='sm' />
              <span className='tabular-nums'>{words.result(task)}</span>
            </span>
            <span className='text-xs text-muted-foreground tabular-nums'>
              {scope === 'all' && task.userName ? `${task.userName}, ` : ''}
              {words.time(task.createdAt)}
            </span>
          </div>
        );
      }}
    />
  );
}

/**
 * Reads the list again every two seconds while one of its tasks runs and the tab is visible (perf-client.md P1): a
 * hidden tab sends nothing, and showing it again reads once at once, then every two seconds again.
 */
function useRefreshWhile(active: boolean, reload: () => void) {
  useEffect(() => {
    if (!active) return undefined;
    let timer: number | undefined;
    const start = () => {
      timer ??= window.setInterval(reload, 2000);
    };
    const stop = () => {
      window.clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return stop();
      if (timer !== undefined) return;
      reload();
      start();
    };
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active, reload]);
}
