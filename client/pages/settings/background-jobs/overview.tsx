import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BellIcon,
  CircleCheckIcon,
  HourglassIcon,
  LayersIcon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ServerIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';

import {
  DataTable,
  matchesConditions,
  type DataTableFilterField,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { ConfirmDialog } from '#components/overlay';
import { PersonAvatar } from '#components/person-avatar';
import { RowActions } from '#components/row-actions';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { cn } from 'cn';

import { SettingsError } from '../shared.js';
import { DetailSheet } from '../technical/detail-sheet.js';
import { StatusLine } from '../technical/status-line.js';
import { Tile } from '../technical/tile.js';
import {
  backendPath,
  discardPath,
  doneTotal,
  durationText,
  failedPath,
  firstLine,
  JOBS_SETTINGS,
  longestWaitSeconds,
  processesOf,
  queueRowsOf,
  rowsByActivity,
  reasonOf,
  REFRESH_MS,
  retryPath,
  statusOf,
  type FailedJob,
  type JobsBackend,
  type JobsBackendStatus,
  type JobsOverview,
  type JobsQueue,
  type QueueRow,
} from './model.js';
import { WorkersSection } from './processes.js';
import { useQueueTitle } from './queue-title.js';
import { momentText } from '#lib/day-text';

/** Failed jobs read for each queue on the page; the rest are in the queue's own failed-jobs drawer. */
const FAILED_SHOWN = 20;

/**
 * The page of a Redis backend (bản phác v3, `storage/ui-workflow/vong-3/tinh-trang-ai/v3/viec-nen-*.png`): one line that
 * says whether anything needs a look, four figures, the failed jobs with the way to run or skip each, and every queue
 * as a short row of three numbers. It reads the backend again every 15 seconds while the tab is visible. The worker
 * processes open from their figure; the failed job's error and stack open in the drawer of its queue.
 */
export function BackendView({
  overview,
  backend,
  reloadRef,
  onQueues,
  onPick,
}: {
  readonly overview: JobsOverview;
  readonly backend: JobsBackend;
  readonly reloadRef: { current: (() => void) | undefined };
  readonly onQueues: (queues: readonly JobsQueue[]) => void;
  readonly onPick: (name: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const status = useListData<{ data: JobsBackendStatus }>(
    backendPath(backend.name),
    { keepPreviousData: true },
  );
  const current = status.data?.data;
  // When the shown figures were asked for: the first read, then each refresh (the button or the 15-second timer).
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const { reload: read } = status;
  const reload = useCallback(() => {
    setUpdatedAt(new Date());
    read();
  }, [read]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload]);
  const unreachable = statusOf(status.error) === 503;
  const queues = useMemo(() => current?.queues ?? [], [current]);
  useEffect(() => {
    reloadRef.current = reload;
    return () => {
      reloadRef.current = undefined;
    };
  }, [reload, reloadRef]);
  useEffect(() => onQueues(queues), [queues, onQueues]);
  return (
    <div className='flex flex-col gap-5'>
      <div className='flex flex-col gap-3'>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
          {current ? (
            <div className='min-w-0 basis-full sm:basis-0 sm:flex-1'>
              <JobsVerdict queues={queues} />
            </div>
          ) : null}
          <div className='flex flex-wrap items-center gap-3'>
            {overview.backends.length > 1 ? (
              <Select
                items={overview.backends.map((each) => ({
                  value: each.name,
                  label: each.name,
                }))}
                value={backend.name}
                onValueChange={(next) => {
                  if (next) onPick(String(next));
                }}
              >
                <SelectTrigger
                  aria-label={t('backgroundJobs.backendPicker')}
                  className='w-full sm:w-48'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {overview.backends.map((each) => (
                    <SelectItem key={each.name} value={each.name}>
                      {each.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <span className='text-sm text-muted-foreground'>
              {t('backgroundJobs.updated', {
                time: updatedAt.toLocaleTimeString(i18n.language, {
                  hour: '2-digit',
                  minute: '2-digit',
                  hourCycle: 'h23',
                }),
              })}
            </span>
            <Button variant='outline' onClick={reload}>
              <RefreshCwIcon aria-hidden />
              {t('backgroundJobs.refresh')}
            </Button>
          </div>
        </div>
        {overview.defaultAdapter === 'memory' ? (
          <Alert>
            <AlertDescription>
              {t('backgroundJobs.defaultMemory')}
            </AlertDescription>
          </Alert>
        ) : null}
        {unreachable ? (
          <Alert variant='destructive' data-with-action=''>
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>{t('backgroundJobs.unavailable.title')}</AlertTitle>
            <AlertDescription>
              {t('backgroundJobs.unavailable.description', {
                name: backend.name,
                target: backend.target,
              })}
            </AlertDescription>
            <AlertAction>
              <Button variant='outline' onClick={reload}>
                {t('backgroundJobs.refresh')}
              </Button>
            </AlertAction>
          </Alert>
        ) : (
          <SettingsError error={status.error} retry={reload} />
        )}
      </div>
      {!current && !status.error ? <Loading /> : null}
      {current ? (
        <>
          <Tiles status={current} now={updatedAt.getTime()} />
          <FailedTable
            backend={backend}
            queues={queues}
            reload={reload}
            stamp={updatedAt.getTime()}
          />
          <QueueLists queues={queues} done={current.doneByQueue ?? {}} />
        </>
      ) : null}
    </div>
  );
}

/**
 * The first line: the same three levels as the `jobs` check of Tình trạng hệ thống, worked out from the queues this page
 * has already read. Down when nobody is taking jobs, "look" when something failed, otherwise good.
 */
function JobsVerdict({
  queues,
}: {
  readonly queues: readonly JobsQueue[];
}): ReactElement {
  const { t } = useTranslation();
  const failed = queues.reduce((sum, queue) => sum + queue.counts.failed, 0);
  const workers = processesOf(queues).length;
  if (!workers)
    return (
      <StatusLine level='down'>
        {t('technical.jobs.verdict.noWorker')}
      </StatusLine>
    );
  if (failed > 0) {
    const failing = queues.filter((queue) => queue.counts.failed > 0).length;
    return (
      <StatusLine level='warn'>
        {failing < queues.length
          ? t('technical.jobs.v3.failedOthersOk', { count: failed })
          : t('technical.jobs.verdict.failed', { count: failed })}
      </StatusLine>
    );
  }
  return (
    <StatusLine level='ok'>
      {t('technical.jobs.verdict.ok')}
      <span className='font-normal text-muted-foreground'>
        {' '}
        {t('technical.jobs.verdict.okHint', {
          queues: queues.length,
          workers,
        })}
      </span>
    </StatusLine>
  );
}

function Tiles({
  status,
  now,
}: {
  readonly status: JobsBackendStatus;
  readonly now: number;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const title = useQueueTitle();
  const [search, setSearch] = usePageSearchParams();
  const queues = status.queues;
  const number = new Intl.NumberFormat(i18n.language);
  const waiting = queues.reduce(
    (sum, queue) => sum + queue.counts.waiting + queue.counts.prioritized,
    0,
  );
  const active = queues.reduce((sum, queue) => sum + queue.counts.active, 0);
  const longest = longestWaitSeconds(queues, now);
  const running = queues
    .filter((queue) => queue.counts.active > 0)
    .map((queue) => title(queue.scope));
  const processes = processesOf(queues);
  const covered = queues.filter((queue) => queue.workers.length > 0).length;
  const hours = status.doneByHour ?? [];
  const peak = Math.max(1, ...hours.map((hour) => hour.count));
  const open = search.get('processes') === '1';
  const setOpen = (next: boolean) =>
    setSearch(
      (current) => {
        const params = new URLSearchParams(current);
        if (next) params.set('processes', '1');
        else params.delete('processes');
        return params;
      },
      { replace: true },
    );
  return (
    <>
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
        <Tile
          icon={HourglassIcon}
          tone='amber'
          label={t('technical.jobs.v3.tiles.waiting')}
          value={number.format(waiting)}
          hint={
            waiting > 0 && longest !== null
              ? t('technical.jobs.v3.tiles.waitingLongest', {
                  time: durationText(longest, i18n.language),
                })
              : t('technical.jobs.v3.tiles.waitingNone')
          }
        />
        <Tile
          icon={PlayIcon}
          tone='blue'
          label={t('technical.jobs.v3.tiles.running')}
          value={number.format(active)}
          hint={
            running.length
              ? running.join(', ')
              : t('technical.jobs.v3.tiles.runningNone')
          }
        />
        <Tile
          icon={CircleCheckIcon}
          tone='green'
          label={t('technical.jobs.v3.tiles.done')}
          value={number.format(doneTotal(status))}
          extra={
            hours.length ? (
              <span
                role='img'
                aria-label={t('technical.jobs.v3.tiles.doneBars')}
                data-testid='done-by-hour'
                className='flex h-8 min-w-0 flex-1 items-end justify-end gap-px'
              >
                {hours.map((hour) => (
                  <span
                    key={hour.at}
                    className='w-1 max-w-1 flex-1 rounded-[1px] bg-chart-1'
                    style={{
                      height: `${(hour.count / peak) * 100}%`,
                      minHeight: hour.count ? 2 : 1,
                      opacity: hour.count ? 1 : 0.25,
                    }}
                  />
                ))}
              </span>
            ) : null
          }
        />
        <Tile
          icon={ServerIcon}
          tone='slate'
          label={t('technical.jobs.v3.tiles.processes')}
          value={number.format(processes.length)}
          hint={
            processes.length
              ? t('technical.jobs.v3.tiles.processesHint', { queues: covered })
              : t('technical.jobs.v3.tiles.processesNone')
          }
          onClick={() => setOpen(true)}
        />
      </div>
      <DetailSheet
        open={open}
        onClose={() => setOpen(false)}
        title={t('technical.jobs.v3.processesTitle')}
      >
        <WorkersSection queues={queues} />
      </DetailSheet>
    </>
  );
}

/** "17:52", and "17:52 13/12" when it was not today. */
function clockOf(at: string, locale: string): string {
  const date = new Date(at);
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${time} ${new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit' }).format(date)}`;
}

interface FailedRowData {
  readonly id: string;
  readonly queue: JobsQueue;
  readonly job: FailedJob;
}

interface FailedPage {
  readonly data: readonly FailedJob[];
  readonly meta: { readonly total: number };
}

/**
 * The newest failed jobs of every queue that has any (at most `FAILED_SHOWN` each), read again whenever `stamp` changes
 * (the page's own 15-second read and each action). A queue whose read fails is left out; the rest still show.
 */
function useFailedJobs(
  backend: string,
  failing: readonly JobsQueue[],
  stamp: number,
): {
  rows: readonly FailedRowData[] | null;
  more: Readonly<Record<string, number>>;
} {
  const api = useApiClient();
  const key = failing.map((queue) => queue.name).join('|');
  const [state, setState] = useState<{
    rows: readonly FailedRowData[] | null;
    more: Readonly<Record<string, number>>;
  }>({ rows: null, more: {} });
  useEffect(() => {
    const controller = new AbortController();
    const names = key ? key.split('|') : [];
    void Promise.all(
      names.map(async (name) => {
        try {
          const page = await api.request<FailedPage>({
            path: buildListPath(failedPath(backend), {
              queue: name,
              limit: FAILED_SHOWN,
              offset: 0,
            }),
            signal: controller.signal,
          });
          return { name, page };
        } catch {
          return { name, page: null };
        }
      }),
    ).then((answers) => {
      if (controller.signal.aborted) return;
      const rows: FailedRowData[] = [];
      const more: Record<string, number> = {};
      for (const { name, page } of answers) {
        const queue = failing.find((each) => each.name === name);
        if (!page || !queue) continue;
        for (const job of page.data)
          rows.push({ id: `${name}/${job.id}`, queue, job });
        if (page.meta.total > page.data.length)
          more[name] = page.meta.total - page.data.length;
      }
      setState({ rows, more });
    });
    return () => controller.abort();
    // `failing` is read through `key`: a new array with the same queues must not read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
  }, [api, backend, key, stamp]);
  return state;
}

/**
 * The failed jobs of the queues that have any, in the app's table (bản phác v3): what it was, why it failed, when and
 * after how many tries, who asked, and the two ways out. "Chạy lại" puts the job back to waiting, "Bỏ qua" removes it
 * for good after a question. The first line of the error is in the row; the whole error and the stack open in the
 * queue's drawer from the job's name.
 */
function FailedTable({
  backend,
  queues,
  reload,
  stamp,
}: {
  readonly backend: JobsBackend;
  readonly queues: readonly JobsQueue[];
  readonly reload: () => void;
  readonly stamp: number;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const title = useQueueTitle();
  const api = useApiClient();
  const toaster = useToaster();
  const canRetry = useCan({ resource: JOBS_SETTINGS, action: 'retry' }).can;
  const failing = useMemo(
    () => queues.filter((queue) => queue.counts.failed > 0),
    [queues],
  );
  const { rows, more } = useFailedJobs(backend.name, failing, stamp);
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<FailedRowData | null>(null);
  const run = async (row: FailedRowData, kind: 'retry' | 'skip') => {
    const name = title(row.queue.scope);
    setBusy(row.id);
    try {
      await api.request({
        path:
          kind === 'retry'
            ? retryPath(backend.name, row.job.id)
            : discardPath(backend.name, row.job.id),
        method: 'POST',
        json: { queue: row.queue.name },
      });
      toaster.show({
        type: 'success',
        title:
          kind === 'retry'
            ? t('backgroundJobs.failed.retried', { name })
            : t('technical.jobs.v3.failed.skipped', { name }),
      });
      setAsking(null);
    } catch (error) {
      const gone =
        reasonOf(error) === 'JOB_NOT_FAILED' ||
        reasonOf(error) === 'JOB_NOT_FOUND';
      toaster.show({
        type: 'error',
        title: gone
          ? t('backgroundJobs.failed.notFailed')
          : kind === 'retry'
            ? t('backgroundJobs.failed.retryFailed')
            : t('technical.jobs.v3.failed.skipFailed'),
      });
      if (gone) setAsking(null);
    } finally {
      setBusy(null);
      reload();
    }
  };
  const columns: ColumnDef<FailedRowData>[] = [
    {
      id: 'job',
      header: t('technical.jobs.v3.failed.job'),
      accessorFn: (row) => title(row.queue.scope),
      cell: ({ row }) => {
        const name = title(row.original.queue.scope);
        return (
          <Link
            to={`failed?${new URLSearchParams({ backend: backend.name, queue: row.original.queue.name }).toString()}`}
            aria-label={t('technical.jobs.v3.failed.detail', { name })}
            className='flex w-full min-w-0 items-center gap-2 rounded-md hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:min-h-11'
          >
            <IconTile icon={BellIcon} tone='rose' size={24} />
            <span className='flex min-w-0 flex-col'>
              <span className='font-semibold break-words'>{name}</span>
              <span className='text-xs break-all text-muted-foreground'>
                {row.original.job.jobName}
              </span>
            </span>
          </Link>
        );
      },
    },
    {
      id: 'reason',
      header: t('technical.jobs.v3.failed.reason'),
      accessorFn: (row) => firstLine(row.job.failedReason),
      cell: ({ row }) => (
        <span className='break-words whitespace-normal'>
          {firstLine(row.original.job.failedReason)}
        </span>
      ),
    },
    {
      id: 'when',
      header: t('technical.jobs.v3.failed.when'),
      accessorFn: (row) =>
        row.job.finishedAt ?? row.job.processedAt ?? row.job.enqueuedAt,
      cell: ({ row }) => {
        const at =
          row.original.job.finishedAt ??
          row.original.job.processedAt ??
          row.original.job.enqueuedAt;
        return (
          <time
            dateTime={at}
            title={momentText(at)}
            className='whitespace-nowrap'
          >
            {t('technical.jobs.v3.failed.attempts', {
              time: clockOf(at, i18n.language),
              made: row.original.job.attemptsMade,
              max: backend.attempts,
            })}
          </time>
        );
      },
    },
    {
      id: 'requester',
      header: t('technical.jobs.v3.failed.requester'),
      accessorFn: (row) => row.job.requestedByName ?? '',
      cell: ({ row }) =>
        row.original.job.requestedBy && row.original.job.requestedByName ? (
          <span className='flex min-w-0 items-center gap-2'>
            <PersonAvatar
              id={row.original.job.requestedBy}
              name={row.original.job.requestedByName}
              size={24}
              decorative
            />
            <span className='min-w-0 break-words whitespace-normal'>
              {row.original.job.requestedByName}
            </span>
          </span>
        ) : (
          <span className='text-muted-foreground'>—</span>
        ),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('settings.actions')}</span>,
      enableSorting: false,
      cell: ({ row }) =>
        canRetry ? (
          <RowActions
            label={t('backgroundJobs.queues.actions', {
              name: title(row.original.queue.scope),
            })}
            exposed={['retry']}
            actions={[
              {
                key: 'retry',
                label: t('technical.jobs.v3.failed.retry'),
                disabled: busy !== null,
                onClick: () => void run(row.original, 'retry'),
              },
              {
                key: 'skip',
                label: t('technical.jobs.v3.failed.skip'),
                destructive: true,
                disabled: busy !== null,
                onClick: () => setAsking(row.original),
              },
            ]}
          />
        ) : null,
    },
  ];
  if (!failing.length) return null;
  const extra = Object.values(more).reduce((sum, count) => sum + count, 0);
  return (
    <section
      aria-label={t('technical.jobs.failedTitle')}
      className='flex flex-col gap-2'
    >
      <DataTable<FailedRowData>
        tableId='settings.backgroundJobs.failed'
        columns={columns}
        data={rows ?? []}
        loading={rows === null}
        getRowId={(row) => row.id}
        pagination={false}
        actionsColumnId={null}
        renderCard={(row) => {
          const item = row.original;
          return (
            <div
              data-job={item.job.id}
              className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'
            >
              <span className='font-semibold'>{title(item.queue.scope)}</span>
              <span className='break-words'>
                {firstLine(item.job.failedReason)}
              </span>
              <span className='text-muted-foreground'>
                {item.job.requestedByName ?? '—'}
              </span>
              {canRetry ? (
                <div className='flex gap-2'>
                  <Button
                    variant='outline'
                    disabled={busy !== null}
                    onClick={() => void run(item, 'retry')}
                  >
                    <RotateCcwIcon aria-hidden />
                    {t('technical.jobs.v3.failed.retry')}
                  </Button>
                  <Button
                    variant='outline'
                    disabled={busy !== null}
                    onClick={() => setAsking(item)}
                  >
                    {t('technical.jobs.v3.failed.skip')}
                  </Button>
                </div>
              ) : null}
            </div>
          );
        }}
      />
      {extra > 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('technical.jobs.v3.failed.more', { count: extra })}
        </p>
      ) : null}
      {asking ? (
        <ConfirmDialog
          onClose={() => setAsking(null)}
          title={t('technical.jobs.v3.failed.skipTitle')}
          description={t('technical.jobs.v3.failed.skipDescription', {
            name: title(asking.queue.scope),
          })}
          confirmLabel={t('technical.jobs.v3.failed.skip')}
          note={t('technical.jobs.v3.failed.skipNote')}
          busy={busy === asking.id}
          onConfirm={() => void run(asking, 'skip')}
        />
      ) : null}
    </section>
  );
}

const QUEUE_NUMBERS = ['waiting', 'active', 'done'] as const;

/**
 * Every queue in the app's table, the ones with work first: waiting, running and done in 24 hours, sortable and with the
 * Filter menu on the three counts (the old "Failed" filter went with the failed jobs now being on top of the page).
 */
function QueueLists({
  queues,
  done,
}: {
  readonly queues: readonly JobsQueue[];
  readonly done: Readonly<Record<string, number>>;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const title = useQueueTitle();
  const number = new Intl.NumberFormat(i18n.language);
  const rows = useMemo(
    () => rowsByActivity(queueRowsOf(queues, done), (row) => title(row.scope)),
    [queues, done, title],
  );
  const fields = useMemo<DataTableFilterField[]>(
    () =>
      QUEUE_NUMBERS.map((key) => ({
        name: key,
        label: t(
          `technical.jobs.v3.queues.${key === 'active' ? 'running' : key}`,
        ),
        kind: 'integer' as const,
        operators: ['gt', 'gte', 'eq', 'lt', 'lte'] as const,
      })),
    [t],
  );
  const filter = useTableFilterUrlState({ fields });
  const shown = useMemo(
    () =>
      rows.filter((row) =>
        matchesConditions(
          filter.conditions,
          fields,
          (name) => row[name as (typeof QUEUE_NUMBERS)[number]],
        ),
      ),
    [rows, filter.conditions, fields],
  );
  const count = (id: (typeof QUEUE_NUMBERS)[number]): ColumnDef<QueueRow> => ({
    id,
    header: t(`technical.jobs.v3.queues.${id === 'active' ? 'running' : id}`),
    accessorFn: (row) => row[id],
    meta: { align: 'end' },
    cell: ({ row }) => (
      <span
        className={cn(
          'tabular-nums',
          id !== 'done' && row.original[id] > 0
            ? 'font-semibold'
            : id !== 'done' && 'text-muted-foreground',
        )}
      >
        {number.format(row.original[id])}
      </span>
    ),
  });
  const columns: ColumnDef<QueueRow>[] = [
    {
      id: 'name',
      header: t('technical.jobs.v3.queues.name'),
      accessorFn: (row) => title(row.scope),
      cell: ({ row }) => (
        <span
          title={row.original.scope}
          className={cn(
            'break-words whitespace-normal',
            row.original.waiting + row.original.active > 0 && 'font-semibold',
          )}
        >
          {title(row.original.scope)}
        </span>
      ),
    },
    count('waiting'),
    count('active'),
    count('done'),
  ];
  return (
    <section
      aria-label={t('technical.jobs.v3.queues.title')}
      className='flex flex-col gap-3'
    >
      <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1'>
        <h2 className='flex items-center gap-2 text-16 font-semibold'>
          <IconTile icon={LayersIcon} tone='blue' size={24} />
          {t('technical.jobs.v3.queues.title')}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('technical.jobs.v3.queues.note', { count: rows.length })}
        </p>
      </div>
      <DataTable<QueueRow>
        tableId='settings.backgroundJobs.queues'
        columns={columns}
        data={shown}
        getRowId={(row) => row.scope}
        pagination={false}
        actionsColumnId={null}
        conditions={{
          fields,
          value: filter.conditions,
          onChange: filter.setConditions,
        }}
        filtered={filter.conditions.length > 0}
        onClearFilters={filter.clear}
        emptyState={
          <EmptyState
            icon={LayersIcon}
            tone='blue'
            title={t('backgroundJobs.queues.emptyTitle')}
            description={t('backgroundJobs.queues.emptyDescription')}
          />
        }
        noResultsState={
          <EmptyState
            variant='filtered'
            icon={LayersIcon}
            tone='blue'
            description={t('backgroundJobs.queues.filteredDescription')}
            onClearFilters={filter.clear}
          />
        }
        renderCard={(row) => (
          <div
            data-queue={row.original.scope}
            className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'
          >
            <span className='font-semibold'>{title(row.original.scope)}</span>
            <dl className='grid grid-cols-3 gap-x-3'>
              {QUEUE_NUMBERS.map((key) => (
                <div key={key} className='flex flex-col'>
                  <dt className='text-xs text-muted-foreground'>
                    {t(
                      `technical.jobs.v3.queues.${key === 'active' ? 'running' : key}`,
                    )}
                  </dt>
                  <dd className='tabular-nums'>
                    {number.format(row.original[key])}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      />
    </section>
  );
}
