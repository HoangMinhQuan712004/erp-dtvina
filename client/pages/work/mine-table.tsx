/**
 * "Việc của tôi" (mockup cv-toi): the steps' work and what a person asked by hand in one table, by deadline, one button
 * per row to make the document.
 */
import { useFeatureOff } from '#lib/features';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ListChecks } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';

import { WORK_QUERY, type WorkItem } from '#components/assignment/model';
import { useWorkLinks } from '#components/assignment/use-work-links';
import {
  DataTable,
  DataTableColumnHeader,
  type DataTableCardParts,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { useMediaQuery } from '#components/list-detail/layout';
import { recordPath, type RecordTodo } from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';

import { useWorkItems } from './data.js';
import { ReturnDialog } from './dialogs.js';
import {
  isFiltered,
  matches,
  NO_FILTER,
  type WorkFilterValue,
} from './filter-model.js';
import { WorkFilter } from './filter.js';
import {
  dueLabel,
  goodsText,
  lookOf,
  MANUAL_LOOK,
  partyText,
  TABLE_CLASS,
  useWorkAction,
  stepName,
} from './model.js';
import {
  DueText,
  GiverCell,
  GoodsCell,
  MakeButton,
  MoreMenu,
  ReturnedNote,
  SourceLink,
  TaskCell,
  ViewSwitch,
} from './shared.js';
import { Failed } from './unit-table.js';

interface MyTodo extends RecordTodo {
  readonly record: {
    readonly type: string;
    readonly typeTitle: string;
    readonly titleKey: string;
    readonly id: string;
    readonly number: string | null;
  };
}

interface TodoPage {
  readonly items: readonly MyTodo[];
  readonly nextCursor: string | null;
}

type MineRow =
  | { readonly key: string; readonly item: WorkItem; readonly todo?: undefined }
  | { readonly key: string; readonly todo: MyTodo; readonly item?: undefined };

function useTodos(status: 'open' | 'closed') {
  const api = useApiClient();
  const query = useInfiniteQuery({
    queryKey: [...WORK_QUERY, 'todos', status],
    queryFn: ({ pageParam, signal }) => {
      const search = new URLSearchParams({ status, limit: '100' });
      if (pageParam) search.set('cursor', pageParam);
      return api.request<{ data: TodoPage }>({
        path: `todos?${search}`,
        signal,
      });
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
    refetchInterval: 60_000,
    retry: 1,
  });
  const rows = useMemo(
    () =>
      query.data?.pages
        .flatMap((page) => page.data.items)
        .filter((todo) => todo.mine),
    [query.data],
  );
  return { rows, query };
}

const dueOf = (row: MineRow): number => {
  if (row.item)
    return row.item.dueAt
      ? new Date(row.item.dueAt).getTime()
      : Number.MAX_SAFE_INTEGER;
  return row.todo.dueDate
    ? new Date(`${row.todo.dueDate.slice(0, 10)}T23:59:59`).getTime()
    : Number.MAX_SAFE_INTEGER;
};

export function MineTable({
  view,
  onView,
  onOpen,
  count,
  now,
}: {
  readonly view: 'open' | 'done';
  readonly onView: (view: 'open' | 'done') => void;
  readonly onOpen: (itemId: string) => void;
  /** Open work of mine, as the badge counts it. */
  readonly count: number | undefined;
  readonly now: number;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const links = useWorkLinks();
  const client = useQueryClient();
  const action = useWorkAction();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const wide = useMediaQuery('(min-width: 1360px)');
  const open = view === 'open';
  const items = useWorkItems(open ? 'mine' : 'done');
  const todos = useTodos(open ? 'open' : 'closed');
  // Short edition: work has one way only, so hand ToDos (no place creates them there) are not listed.
  const noTodos = useFeatureOff('fullEntry');
  const [filter, setFilter] = useState<WorkFilterValue>(NO_FILTER);
  const [returning, setReturning] = useState<WorkItem | null>(null);
  const [closing, setClosing] = useState<string | null>(null);

  const all = useMemo((): readonly MineRow[] | undefined => {
    if (!items.rows || !todos.rows) return undefined;
    const rows: MineRow[] = [
      ...items.rows.map((item) => ({ key: item.id, item })),
      ...(noTodos ? [] : todos.rows).map((todo) => ({
        key: `todo:${todo.id}`,
        todo,
      })),
    ];
    return open
      ? rows.sort((a, b) => dueOf(a) - dueOf(b))
      : rows.sort((a, b) =>
          (b.item?.doneAt ?? b.item?.updatedAt ?? '').localeCompare(
            a.item?.doneAt ?? a.item?.updatedAt ?? '',
          ),
        );
  }, [items.rows, todos.rows, open, noTodos]);

  const kindOf = (row: MineRow) => row.item?.stepId ?? 'manual';
  const nameOf = (row: MineRow) =>
    row.item ? stepName(row.item, t) : row.todo.description;
  const kinds = [
    ...new Map(
      (all ?? []).map((row) => [
        kindOf(row),
        row.item ? nameOf(row) : t('workPage.party.manual'),
      ]),
    ),
  ].map(([id, label]) => ({ id, label }));
  const rows = (all ?? []).filter((row) =>
    matches(filter, {
      text: row.item
        ? [
            nameOf(row),
            row.item.summary?.party,
            row.item.summary?.goods?.name,
            row.item.source.number,
          ]
            .filter(Boolean)
            .join(' ')
        : `${row.todo.description} ${row.todo.record.number ?? ''}`,
      kind: kindOf(row),
      late: row.item ? row.item.overdue : dueOf(row) < now,
    }),
  );

  const close = async (todo: MyTodo) => {
    setClosing(todo.id);
    try {
      await api.request({
        path: `${recordPath(todo.record.type, todo.record.id)}/assignments/${encodeURIComponent(todo.assignee.id)}/close`,
        method: 'POST',
      });
      toaster.show({ type: 'success', title: t('workPage.toast.closed') });
      await client.invalidateQueries({ queryKey: WORK_QUERY });
    } catch {
      toaster.show({
        type: 'error',
        title: t('todo.block.failed', { name: todo.assignee.name }),
      });
    } finally {
      setClosing(null);
    }
  };

  const recordLink = (todo: MyTodo) =>
    `/records/${encodeURIComponent(todo.record.type)}/${encodeURIComponent(todo.record.id)}`;

  const workCell = (row: MineRow) => {
    if (row.todo)
      return (
        <TaskCell
          look={MANUAL_LOOK}
          title={row.todo.description}
          sub={t('workPage.party.manual')}
          onOpen={() => void navigate(recordLink(row.todo))}
        />
      );
    const { item } = row;
    const party = partyText(item, t);
    return narrow ? (
      <TaskCell
        look={lookOf(item.stepId)}
        title={[stepName(item, t), party].filter(Boolean).join(', ')}
        sub={goodsText(item, t, i18n.language).main}
        extra={<ReturnedNote item={item} />}
        onOpen={() => onOpen(item.id)}
      />
    ) : (
      <TaskCell
        look={lookOf(item.stepId)}
        title={stepName(item, t)}
        sub={party}
        onOpen={() => onOpen(item.id)}
      />
    );
  };

  const sourceCell = (row: MineRow) =>
    row.item ? (
      <SourceLink
        type={row.item.source.type}
        id={row.item.source.id}
        number={row.item.source.number}
      />
    ) : (
      <Link
        to={recordLink(row.todo)}
        onClick={(event) => event.stopPropagation()}
        className='font-semibold text-primary underline-offset-4 hover:underline'
      >
        {row.todo.record.number ??
          t(row.todo.record.titleKey, {
            defaultValue: row.todo.record.typeTitle,
          })}
      </Link>
    );

  const giverCell = (row: MineRow) => (
    <GiverCell
      person={
        row.item ? (row.item.assignedBy ?? null) : (row.todo.assignedBy ?? null)
      }
      at={
        row.item
          ? (row.item.assignedAt ?? row.item.arrivedAt)
          : row.todo.createdAt
      }
      now={now}
    />
  );

  const dueCell = (row: MineRow) => {
    if (!open)
      return (
        <DueText
          due={
            row.item?.doneAt
              ? dueLabel(row.item.doneAt, t, Number.MAX_SAFE_INTEGER)
              : null
          }
        />
      );
    return (
      <DueText
        due={
          row.item
            ? dueLabel(row.item.dueAt, t, now)
            : dueLabel(row.todo.dueDate, t, now, true)
        }
      />
    );
  };

  const doCell = (row: MineRow) => {
    if (row.todo)
      return open ? (
        <Button
          variant='outline'
          className='min-h-9 w-full !border-border font-semibold !text-foreground pointer-coarse:min-h-11'
          data-slot='todo-done'
          disabled={closing === row.todo.id}
          onClick={(event) => {
            event.stopPropagation();
            void close(row.todo);
          }}
        >
          {t('workPage.actions.done')}
        </Button>
      ) : null;
    const { item } = row;
    if (open) return <MakeButton item={item} className='w-full' />;
    return item.downstream ? (
      <Button
        variant='outline'
        nativeButton={false}
        className='min-h-9 w-full pointer-coarse:min-h-11'
        render={
          <Link
            to={links.record(item.downstream.type, item.downstream.id, null)}
          />
        }
        onClick={(event) => event.stopPropagation()}
      >
        {t('workPage.actions.open')}
      </Button>
    ) : null;
  };

  const menu = (row: MineRow) => {
    if (row.todo)
      return (
        <MoreMenu
          name={row.todo.description}
          actions={[
            {
              key: 'source',
              label: t('workPage.actions.open'),
              onClick: () => void navigate(recordLink(row.todo)),
            },
          ]}
        />
      );
    const { item } = row;
    return (
      <MoreMenu
        name={`${stepName(item, t)}, ${item.source.number ?? ''}`}
        actions={[
          {
            key: 'detail',
            label: t('workPage.actions.openDetail'),
            onClick: () => onOpen(item.id),
          },
          {
            key: 'source',
            label: t('workPage.actions.openSource', {
              type: t(item.source.typeTitle, {
                defaultValue: item.source.type,
              }).toLocaleLowerCase(i18n.language),
            }),
            onClick: () =>
              void navigate(
                links.record(
                  item.source.type,
                  item.source.id,
                  item.source.number,
                ),
              ),
          },
          open && {
            key: 'return',
            label: t('workPage.actions.giveBack'),
            onClick: () => setReturning(item),
          },
        ]}
      />
    );
  };

  const column = (
    id: string,
    label: string,
    width: number,
    value: (row: MineRow) => string | number,
    cell: (row: MineRow) => ReactElement | null,
    minWidth = width,
  ): ColumnDef<MineRow> => ({
    id,
    accessorFn: value,
    header: ({ column: held }) => (
      <DataTableColumnHeader column={held} title={label} />
    ),
    cell: ({ row }) => cell(row.original),
    meta: { label, fitWidth: width, minWidth, wrap: true },
  });

  // Widths of the mockup at 1440; a smaller screen shrinks the goods, giver and source first.
  const columns: ColumnDef<MineRow>[] = [
    column(
      'work',
      t('workPage.columns.work'),
      wide ? 311 : 220,
      nameOf,
      workCell,
    ),
    ...(narrow
      ? []
      : [
          column(
            'goods',
            t('workPage.columns.goods'),
            wide ? 300 : 190,
            (row) => row.item?.summary?.goods?.name ?? '',
            (row) =>
              row.item ? (
                <GoodsCell item={row.item} />
              ) : (
                // A hand ToDo has no goods: what was written to the person stands here in full.
                <span className='line-clamp-2 whitespace-normal'>
                  {row.todo.description}
                </span>
              ),
          ),
          column(
            'source',
            t('workPage.columns.source'),
            wide ? 180 : 140,
            (row) =>
              row.item?.source.number ?? row.todo?.record.number ?? '',
            sourceCell,
          ),
          column(
            'giver',
            t('workPage.columns.giver'),
            wide ? 190 : 130,
            (row) =>
              (row.item?.assignedBy ?? row.todo?.assignedBy)?.name ?? '',
            giverCell,
          ),
        ]),
    column(
      'due',
      t(open ? 'workPage.columns.due' : 'workPage.columns.finished'),
      wide ? 126 : 96,
      dueOf,
      dueCell,
    ),
    column(
      'do',
      t('workPage.columns.do'),
      wide ? 175 : 150,
      () => '',
      doCell,
    ),
    {
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      header: () => <span className='sr-only'>{t('workPage.actions.more')}</span>,
      cell: ({ row }) => menu(row.original),
    },
  ];

  const card = (
    row: { original: MineRow },
    parts: DataTableCardParts,
  ): ReactElement => {
    const held = row.original;
    return (
      <div
        className='grid gap-2.5'
        onClick={() => (held.item ? onOpen(held.item.id) : undefined)}
      >
        <div className='flex items-start gap-2'>
          <div className='min-w-0 flex-1'>
            {held.item ? (
              <TaskCell
                look={lookOf(held.item.stepId)}
                title={stepName(held.item, t)}
                sub={partyText(held.item, t)}
              />
            ) : (
              <TaskCell
                look={MANUAL_LOOK}
                title={held.todo.description}
                sub={t('workPage.party.manual')}
              />
            )}
          </div>
          {dueCell(held)}
          <span onClick={(event) => event.stopPropagation()}>
            {parts.actions}
          </span>
        </div>
        {held.item ? <GoodsCell item={held.item} withNote /> : null}
        {/* The document's number: a phone has no column for it. */}
        {sourceCell(held)}
        <div onClick={(event) => event.stopPropagation()}>{doCell(held)}</div>
      </div>
    );
  };

  const failed = items.failed || todos.query.isError;
  const filtered = isFiltered(filter);
  return (
    <>
      <div className='flex flex-wrap items-center gap-3'>
        <ViewSwitch
          value={view}
          onChange={onView}
          options={[
            { value: 'open', label: t('workPage.views.open'), count },
            { value: 'done', label: t('workPage.views.done') },
          ]}
        />
        <WorkFilter value={filter} kinds={kinds} onChange={setFilter} />
      </div>
      {failed ? (
        <Failed
          onRetry={() => {
            items.retry();
            void todos.query.refetch();
          }}
        />
      ) : !all ? (
        <Skeleton className='h-72 w-full' />
      ) : (
        <DataTable
          tableId={`work.mine.${view}`}
          tableLabel={t('workPage.tabs.mine')}
          columns={columns}
          data={rows}
          className={TABLE_CLASS}
          getRowId={(row) => row.key}
          pagination={false}
          getColumnLabel={(held) => held.columnDef.meta?.label ?? held.id}
          renderCard={card}
          onRowClick={(row) => {
            const held = row.original;
            if (held.item) onOpen(held.item.id);
            else void navigate(recordLink(held.todo));
          }}
          emptyState={
            <EmptyState
              icon={ListChecks}
              tone='blue'
              title={t(
                filtered
                  ? 'workPage.empty.filtered'
                  : open
                    ? 'workPage.empty.mine'
                    : 'workPage.empty.mineDone',
              )}
              action={
                filtered ? (
                  <Button variant='outline' onClick={() => setFilter(NO_FILTER)}>
                    {t('workPage.actions.clearFilter')}
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}
      {items.more || todos.query.hasNextPage ? (
        <Button
          variant='outline'
          className='w-fit pointer-coarse:min-h-11'
          disabled={items.loadingMore || todos.query.isFetchingNextPage}
          onClick={() => {
            if (items.more) items.loadMore();
            if (todos.query.hasNextPage) void todos.query.fetchNextPage();
          }}
        >
          {t('workPage.actions.loadMore')}
        </Button>
      ) : null}
      <ReturnDialog
        open={returning !== null}
        busy={action.busy}
        onClose={() => setReturning(null)}
        onConfirm={(reason) => {
          const item = returning!;
          setReturning(null);
          void action.send(
            `return:${item.id}`,
            item.updatedAt,
            `work/items/${item.id}/return`,
            { reason },
            t('workPage.toast.returned'),
          );
        }}
      />
    </>
  );
}
