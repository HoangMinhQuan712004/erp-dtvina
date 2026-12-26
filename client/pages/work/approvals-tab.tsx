/**
 * "Công việc › Duyệt" (mockup cv-duyet): the documents waiting for the viewer with the way each one goes, those the
 * viewer sent, and those already decided. "Duyệt" waits five seconds as in the Inbox.
 */
import { useDecideRefusals } from '#components/approval/decide-refused';
import { RecordLink } from '#components/record-link';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  FileCheck2,
  FileText,
  ShoppingBasket,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { PersonChain } from '#components/approval/person-chain';
import type { StepState } from '#components/approval/step-state';
import {
  runStatusKey,
  taskPath,
  taskStatusKey,
  tasksPath,
  type SubmittedItem,
  type TaskItem,
  type TaskPage,
} from '#components/approval/model';
import { formatAmount, formatMoney } from '#components/approval/money';
import { useWorkLinks } from '#components/assignment/use-work-links';
import { documentTypeTone } from '#components/command-palette-model';
import {
  DataTable,
  DataTableColumnHeader,
  type DataTableCardParts,
} from '#components/data-table';
import { SortSlotContext } from '#components/data-table/sort-slot';
import { EmptyState } from '#components/empty-state';
import { useMediaQuery } from '#components/list-detail/layout';
import { PersonAvatar } from '#components/person-avatar';
import { useShownName } from '#components/shown-name';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Skeleton } from '#components/ui/skeleton';
import { useDeferredApprovals } from '#extensions/nocobase-inbox/deferred-context';
import { originState } from '#lib/return-origin';

import { APPROVAL_QUERY } from '../approval/inbox-model.js';
import { ApprovalPeek } from './approval-peek.js';
import { ReturnDialog } from './dialogs.js';
import {
  shortName,
  TABLE_CLASS,
  useWorkAction,
  whenLabel,
  type Translate,
} from './model.js';
import { MoreMenu, TaskCell, ViewSwitch } from './shared.js';
import { Failed } from './unit-table.js';

export type ApprovalView = 'waiting' | 'sent' | 'handled';

interface Person {
  readonly id: string;
  readonly name: string | null;
}

interface Shown {
  readonly party?: string | null;
  readonly steps?: readonly {
    readonly status: StepState;
    readonly who: Person | null;
    readonly more?: number;
  }[];
}

type Row = Shown & {
  readonly key: string;
  readonly task?: TaskItem;
  readonly run?: SubmittedItem;
};

const SERVER_VIEW = {
  waiting: 'pending',
  sent: 'submitted',
  handled: 'handled',
} as const;

const ICONS: Record<string, LucideIcon> = {
  purchaseOrder: ShoppingBasket,
  salesOrder: ShoppingCart,
};

function useApprovalRows(view: ApprovalView) {
  const api = useApiClient();
  const query = useInfiniteQuery({
    queryKey: [...APPROVAL_QUERY, 'work', view],
    queryFn: ({ pageParam, signal }) =>
      api.request<{ data: TaskPage<(TaskItem | SubmittedItem) & Shown> }>({
        path: tasksPath({
          view: SERVER_VIEW[view],
          cursor: pageParam || null,
        }),
        signal,
      }),
    initialPageParam: '',
    getNextPageParam: (last) => last.data.nextCursor ?? undefined,
    refetchInterval: 60_000,
    retry: 1,
  });
  const rows = useMemo(
    () =>
      query.data?.pages.flatMap((page) =>
        page.data.items.map((item): Row => {
          if ('taskId' in item)
            return {
              key: item.taskId,
              task: item,
              party: item.party,
              steps: item.steps,
            };
          return {
            key: item.runId,
            run: item,
            party: item.party,
            steps: item.steps,
          };
        }),
      ),
    [query.data],
  );
  return { rows, query };
}

/** How long since it came: "12 phút", "3 giờ", "2 ngày". */
function ageText(iso: string, t: Translate, now: number): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return t('workPage.age.now');
  if (minutes < 60) return t('workPage.age.minutes', { count: minutes });
  if (minutes < 60 * 24)
    return t('workPage.age.hours', { count: Math.floor(minutes / 60) });
  return t('workPage.age.days', { count: Math.floor(minutes / 1440) });
}

export function ApprovalsTab({
  view,
  onView,
  counts,
  now,
}: {
  readonly view: ApprovalView;
  readonly onView: (view: ApprovalView) => void;
  readonly counts: { readonly waiting: number | undefined };
  readonly now: number;
}): ReactElement {
  const shownName = useShownName();
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const links = useWorkLinks();
  const action = useWorkAction();
  const deferred = useDeferredApprovals();
  const refusals = useDecideRefusals();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const { rows: all, query } = useApprovalRows(view);
  const sent = useApprovalRows('sent').rows;
  const [returning, setReturning] = useState<Row | null>(null);
  const [bulk, setBulk] = useState<readonly Row[] | null>(null);
  const [sortSlot, setSortSlot] = useState<HTMLElement | null>(null);
  const rows = (all ?? []).filter(
    (row) => !row.task || view !== 'waiting' || !deferred.waiting.has(row.key),
  );
  const showAmount = rows.some(
    (row) => row.task?.amount !== null && row.task?.amount !== undefined,
  );

  const record = (row: Row) => (row.task ?? row.run)!;
  const typeName = (row: Row) =>
    t(record(row).typeTitle, { defaultValue: record(row).type });
  const titleOf = (row: Row) =>
    [typeName(row), row.party].filter(Boolean).join(', ');
  // A waiting document opens in the Inbox's drawer over this tab (#249); the others open their own record, and closing
  // either comes back here.
  const openPath = (row: Row) => {
    if (row.task && view === 'waiting') {
      const next = new URLSearchParams(params);
      next.set('tab', 'approvals');
      next.set('approvalTask', row.task.taskId);
      return `/work?${next}`;
    }
    return links.record(record(row).type, record(row).recordId);
  };
  // Where closing returns to: this tab, as it stands.
  const from = () => originState(location, t('navigation.work'));
  const openRow = (row: Row) => {
    const to = openPath(row);
    if (to) void navigate(to, { state: from() });
  };
  const peek = view === 'waiting' ? params.get('approvalTask') : null;
  const approve = (held: readonly Row[]) =>
    deferred.defer(
      held.map((row) => ({
        taskId: row.task!.taskId,
        // The number beside the type: a refusal has to say which paper stayed (#295).
        title: [
          [typeName(row), record(row).number].filter(Boolean).join(' '),
          row.party,
        ]
          .filter(Boolean)
          .join(', '),
        number: record(row).number ?? undefined,
        comment: '',
      })),
    );

  const withdraw = async (row: Row) => {
    const run = row.run!;
    const base = `documents/${encodeURIComponent(run.type)}/records/${encodeURIComponent(run.recordId)}`;
    try {
      const process = await api.request<{ data: { version: number } }>({
        path: `${base}/process`,
      });
      await action.send(
        `withdraw:${run.runId}`,
        String(process.data.version),
        `${base}/transitions/withdraw`,
        { expectVersion: process.data.version },
        t('approval.submit.withdrawn'),
      );
      await query.refetch();
    } catch {
      toaster.show({ type: 'error', title: t('workPage.loadFailed') });
    }
  };

  const documentCell = (row: Row, wrap = false) => (
    <TaskCell
      wrap={wrap}
      look={{
        icon: ICONS[record(row).type] ?? FileText,
        tone: documentTypeTone(record(row).type, null),
      }}
      title={titleOf(row)}
      sub={
        <>
          <RecordLink
            to={openPath(row)}
            state={from()}
            onClick={(event) => event.stopPropagation()}
            className='font-semibold text-primary'
          >
            {record(row).number}
          </RecordLink>
          {/* An approval the server refused: why, on the row it came back to (#316). */}
          {refusals.has(row.task?.taskId ?? '') ? (
            <span className='block whitespace-normal text-destructive'>
              {refusals.get(row.task!.taskId)}
            </span>
          ) : null}
        </>
      }
    />
  );

  const amountOf = (row: Row) =>
    row.task?.amount === null || row.task?.amount === undefined
      ? ''
      : formatMoney(row.task.amount, i18n.language);

  const senderCell = (row: Row) => {
    const sender = row.task?.submitter;
    const name = shownName(sender);
    return sender ? (
      <span className='flex min-w-0 items-center gap-2.5'>
        <PersonAvatar
          id={sender.id}
          name={name}
          size={24}
          className='size-[26px]'
          decorative
        />
        <span className='truncate'>{name}</span>
      </span>
    ) : null;
  };

  const pathNote = (row: Row): string => {
    const steps = row.steps ?? [];
    if (view === 'sent') {
      const current = steps.find((step) => step.status === 'current');
      return current?.who?.name
        ? t('workPage.path.waiting', { name: shortName(current.who.name) })
        : '';
    }
    if (view === 'handled') return '';
    const after = steps.find((step) => step.status === 'later');
    return after?.who?.name
      ? t('workPage.path.after', { name: shortName(after.who.name) })
      : t('workPage.path.last');
  };

  const pathCell = (row: Row) => (
    <span className='flex min-w-0 items-center gap-3.5'>
      <PersonChain steps={row.steps ?? []} />
      <span className='truncate text-[0.8125rem] text-muted-foreground'>
        {pathNote(row)}
      </span>
    </span>
  );

  const ageCell = (row: Row) => {
    const task = row.task;
    if (view === 'sent')
      return <span>{whenLabel(row.run!.submittedAt, t, now)}</span>;
    if (view === 'handled')
      return (
        <span>{task?.decidedAt ? whenLabel(task.decidedAt, t, now) : ''}</span>
      );
    if (task?.overdue && task.dueAt)
      return (
        <span className='font-semibold whitespace-nowrap text-tone-rose-foreground'>
          {t('workPage.due.lateHours', {
            count: Math.max(
              1,
              Math.floor((now - new Date(task.dueAt).getTime()) / 3_600_000),
            ),
          })}
        </span>
      );
    return (
      <span className='whitespace-nowrap'>
        {task ? ageText(task.createdAt, t, now) : ''}
      </span>
    );
  };

  // The column says where the document stands; what this person did stands under it.
  const statusCell = (row: Row) => {
    if (row.run) return <span>{t(runStatusKey(row.run.status))}</span>;
    const task = row.task!;
    const current = (row.steps ?? []).find((step) => step.status === 'current');
    const running = task.runStatus === 'running';
    const mine =
      task.status === 'approved'
        ? 'approval.taskStatus.youApproved'
        : task.status === 'rejected' && task.level?.returnTo !== 'end'
          ? 'approval.taskStatus.youReturned'
          : taskStatusKey(task.status);
    return (
      <span className='grid min-w-0 gap-0.5'>
        <span>
          {running && current?.who?.name
            ? t('workPage.path.waitingFor', {
                name: shortName(current.who.name),
              })
            : task.runStatus
              ? t(runStatusKey(task.runStatus))
              : t(mine)}
        </span>
        {task.runStatus ? (
          <span className='text-[0.8125rem] text-muted-foreground'>
            {t(mine)}
          </span>
        ) : null}
      </span>
    );
  };

  const decisionCell = (row: Row, equal = false) => (
    <span className='flex gap-2' onClick={(event) => event.stopPropagation()}>
      {openPath(row) ? (
        <Button
          variant='outline'
          className={cn(
            'min-h-9 px-5 font-semibold pointer-coarse:min-h-11 max-lg:px-3',
            equal ? 'flex-1' : 'flex-none',
          )}
          nativeButton={false}
          render={<Link to={openPath(row)!} state={from()} />}
        >
          {t('workPage.actions.open')}
        </Button>
      ) : null}
      <Button
        variant='outline'
        className='min-h-9 flex-1 font-semibold text-primary pointer-coarse:min-h-11'
        onClick={() => approve([row])}
      >
        {t('workPage.actions.approve')}
      </Button>
    </span>
  );

  const menu = (row: Row) => (
    <MoreMenu
      name={`${titleOf(row)} ${record(row).number ?? ''}`}
      actions={[
        view === 'waiting' && {
          key: 'return',
          label: t(
            row.task?.level?.returnTo === 'end'
              ? 'approval.decide.reject'
              : 'approval.decide.sendBack',
          ),
          onClick: () => setReturning(row),
        },
        view === 'waiting' && {
          key: 'more',
          label: t('workPage.actions.moreApproval'),
          onClick: () => openRow(row),
        },
        view === 'waiting' && {
          key: 'delegations',
          label: t('workPage.actions.delegations'),
          onClick: () => void navigate('/settings/process/delegations'),
        },
        view === 'sent' &&
          row.run?.status === 'running' && {
            key: 'withdraw',
            label: t('workPage.actions.withdraw'),
            onClick: () => void withdraw(row),
          },
        view !== 'waiting' && {
          key: 'open',
          label: t('workPage.actions.open'),
          onClick: () => openRow(row),
        },
      ]}
    />
  );

  const column = (
    id: string,
    label: string,
    fitWidth: number,
    value: (row: Row) => string | number,
    cell: (row: Row) => ReactElement | string | null,
    extra: { minWidth?: number; align?: 'end'; wrap?: boolean } = {},
  ): ColumnDef<Row> => ({
    id,
    accessorFn: value,
    header: ({ column: held }) => (
      <DataTableColumnHeader column={held} title={label} />
    ),
    cell: ({ row }) => cell(row.original),
    meta: { label, fitWidth, ...extra },
  });

  const columns: ColumnDef<Row>[] = [
    column(
      'document',
      t('workPage.columns.document'),
      330,
      titleOf,
      documentCell,
      // The name column: it takes the width nothing else needs, so no empty column stands before the menu.
      { minWidth: 220, wrap: true },
    ),
    ...(showAmount && view !== 'sent'
      ? [
          column(
            'amount',
            t('workPage.columns.amount'),
            150,
            (row) => row.task?.amount ?? 0,
            (row) => (
              <span className='font-semibold tabular-nums'>
                {row.task?.amount === null || row.task?.amount === undefined
                  ? ''
                  : formatAmount(row.task.amount, i18n.language)}
              </span>
            ),
            { align: 'end' },
          ),
        ]
      : []),
    ...(view !== 'sent' && !narrow
      ? [
          column(
            'sender',
            t('workPage.columns.sender'),
            180,
            (row) => shownName(row.task?.submitter),
            senderCell,
          ),
        ]
      : []),
    ...(narrow && view === 'waiting'
      ? []
      : [column('path', t('workPage.columns.path'), 290, pathNote, pathCell)]),
    column(
      'age',
      t(
        view === 'waiting'
          ? 'workPage.columns.age'
          : view === 'sent'
            ? 'workPage.columns.sentAt'
            : 'workPage.columns.finished',
      ),
      110,
      (row) =>
        row.task?.decidedAt ?? row.task?.createdAt ?? row.run!.submittedAt,
      ageCell,
    ),
    view === 'waiting'
      ? column(
          'decision',
          t('workPage.columns.decision'),
          187,
          () => '',
          decisionCell,
          { minWidth: 170 },
        )
      : column(
          'status',
          t('workPage.columns.status'),
          150,
          (row) => row.run?.status ?? row.task!.runStatus ?? row.task!.status,
          statusCell,
        ),
    {
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      header: () => (
        <span className='sr-only'>{t('workPage.actions.more')}</span>
      ),
      cell: ({ row }) => menu(row.original),
    },
  ];

  const card = (
    row: { original: Row },
    parts: DataTableCardParts,
  ): ReactElement => {
    const held = row.original;
    return (
      <div className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5 rounded-xl border bg-card p-4'>
        <div className='flex items-start gap-2'>
          {parts.select}
          <div className='min-w-0 flex-1'>{documentCell(held, true)}</div>
          {parts.actions}
        </div>
        <div className='flex items-center justify-between gap-3'>
          <span className='font-semibold tabular-nums'>{amountOf(held)}</span>
          {ageCell(held)}
        </div>
        {pathCell(held)}
        {view === 'waiting' ? decisionCell(held, true) : statusCell(held)}
      </div>
    );
  };

  const total = (bulk ?? []).reduce(
    (sum, row) => sum + (row.task?.amount ?? 0),
    0,
  );
  return (
    <>
      {/* The phone's sort button stands beside the switch, not on a band of its own above the cards (#230). */}
      <div className='flex flex-wrap items-center gap-2'>
        <ViewSwitch
          value={view}
          onChange={onView}
          options={[
            {
              value: 'waiting',
              label: t('workPage.views.waiting'),
              count: counts.waiting,
            },
            {
              value: 'sent',
              label: t('workPage.views.sent'),
              count:
                sent?.filter((row) => row.run?.status === 'running').length ||
                undefined,
            },
            { value: 'handled', label: t('workPage.views.handled') },
          ]}
        />
        <div ref={setSortSlot} className='contents' />
      </div>
      {query.isError && !all ? (
        <Failed onRetry={() => void query.refetch()} />
      ) : !all ? (
        <Skeleton className='h-72 w-full' />
      ) : (
        <SortSlotContext.Provider value={sortSlot}>
          <DataTable
            key={view}
            tableId={`work.approvals.${view}`}
            tableLabel={t('workPage.tabs.approvals')}
            columns={columns}
            data={rows}
            className={TABLE_CLASS}
            getRowId={(row) => row.key}
            pagination={false}
            getColumnLabel={(held) => held.columnDef.meta?.label ?? held.id}
            renderCard={card}
            // The decision buttons and the pinned "…" do not fit a tablet beside the sidebar (#184).
            cardsBelow='xl'
            onRowClick={(row) => openRow(row.original)}
            {...(view === 'waiting'
              ? {
                  bulkActions: (held: readonly { original: Row }[]) => [
                    {
                      key: 'approve',
                      label: t('workPage.actions.approve'),
                      icon: FileCheck2,
                      // Only what can be decided: a consultation picked beside them is left as it is (#306).
                      onSelect: () => {
                        const can = held
                          .map((row) => row.original)
                          .filter(
                            (row) => row.task && row.task.kind !== 'consult',
                          );
                        if (can.length) setBulk(can);
                      },
                    },
                  ],
                }
              : {})}
            emptyState={
              <EmptyState
                icon={FileCheck2}
                tone='blue'
                title={t(
                  view === 'waiting'
                    ? 'workPage.empty.approvals'
                    : view === 'sent'
                      ? 'workPage.empty.sent'
                      : 'workPage.empty.handled',
                )}
              />
            }
          />
        </SortSlotContext.Provider>
      )}
      {query.hasNextPage ? (
        <Button
          variant='outline'
          className='w-fit pointer-coarse:min-h-11'
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('workPage.actions.loadMore')}
        </Button>
      ) : null}
      <Dialog
        open={bulk !== null}
        onOpenChange={(open) => (open ? undefined : setBulk(null))}
      >
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>
              {t('workPage.bulk.approveTitle', { count: bulk?.length ?? 0 })}
            </DialogTitle>
            <DialogDescription>
              {total
                ? t('workPage.bulk.approveTotal', {
                    total: formatMoney(total, i18n.language),
                  })
                : (bulk ?? []).map((row) => record(row).number).join(', ')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              className='pointer-coarse:min-h-11'
              onClick={() => {
                approve(bulk!);
                setBulk(null);
              }}
            >
              {t('workPage.bulk.approveConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {peek ? (
        <ApprovalPeek
          taskId={peek}
          tasks={(all ?? []).flatMap((row) => (row.task ? [row.task] : []))}
          spoken={(task) =>
            [
              t(task.typeTitle, {
                defaultValue: task.typeTitle,
              }).toLocaleLowerCase(i18n.language),
              task.number,
            ]
              .filter(Boolean)
              .join(' ')
          }
        />
      ) : null}
      <ReturnDialog
        open={returning !== null}
        busy={action.busy}
        title={t(
          returning?.task?.level?.returnTo === 'end'
            ? 'approval.decide.rejectTitle'
            : 'approval.decide.sendBackTitle',
        )}
        hint=''
        onClose={() => setReturning(null)}
        onConfirm={(reason) => {
          const row = returning!;
          setReturning(null);
          void action
            .send(
              `reject:${row.task!.taskId}`,
              row.task!.createdAt,
              `${taskPath(row.task!.taskId)}/reject`,
              { reason },
              t(
                row.task!.level?.returnTo === 'end'
                  ? 'approval.decide.rejected'
                  : 'approval.decide.sentBack',
              ),
            )
            .then(() => query.refetch());
        }}
      />
    </>
  );
}
