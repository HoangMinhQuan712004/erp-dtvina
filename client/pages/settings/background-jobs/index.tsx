import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CalendarClockIcon,
  CpuIcon,
  ListTreeIcon,
  RefreshCwIcon,
  ServerCogIcon,
  ServerIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, Outlet } from 'react-router';

import {
  CellStack,
  DataTable,
  matchesConditions,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { ToneChip, ToneChipList } from '#components/tone-chip';
import type { Tone } from '#components/tone';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '#components/ui/alert';
import { Button, buttonVariants } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import { cn } from 'cn';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { slug } from '../technical/schedules-model.js';
import { Verdict } from '../technical/verdict.js';
import {
  backendPath,
  durationText,
  firstLine,
  OVERVIEW_PATH,
  pickBackend,
  processesOf,
  REFRESH_MS,
  schedulesOf,
  statusOf,
  type JobsBackend,
  type JobsBackendStatus,
  type JobsOverview,
  type JobsProcess,
  type JobsQueue,
  type ScheduleRow,
} from './model.js';

/** What the failed-jobs drawer reads from the page through the outlet. */
export interface BackgroundJobsOutlet {
  /** Reads the backend again, after a retry. */
  readonly refresh: () => void;
  /** The scope a queue serves, for the drawer's description; undefined until the backend is read. */
  readonly scopeOf: (queue: string) => string | undefined;
}

/** A queue in a person's words (`technical.jobs.queueNames.<slug of its scope>`); the raw id when nothing is written for it. */
function useQueueTitle(): (scope: string) => string {
  const { t } = useTranslation();
  return (scope) =>
    t(`technical.jobs.queueNames.${slug(scope)}`, { defaultValue: scope });
}

const KIND_TONES: Readonly<Record<JobsQueue['kind'], Tone>> = {
  jobs: 'blue',
  schedule: 'amber',
};

/**
 * System settings → Việc nền (docs/design/redis-plugins.md, "Trang Việc nền"). Modelled on ERPNext's RQ Job, RQ Worker
 * and Scheduled Job Type pages and on Sidekiq, Horizon, Bull Board and Hangfire dashboards, in this application's
 * visual language: the backend's state and four figures under the header, then queues, schedules and worker
 * processes. Read-only apart from retrying a failed job in the drawer. It reads the backend again every 15 seconds
 * while the tab is visible. On the memory backend it says that work runs in one process, with nothing to watch or retry.
 */
export default function BackgroundJobsPage(): ReactElement {
  const { t } = useTranslation();
  const overview = useListData<{ data: JobsOverview }>(OVERVIEW_PATH);
  // Not `useSearchParams`: it re-renders the page whenever the failed-jobs drawer opens (drawer.md).
  const [search, setSearch] = usePageSearchParams();
  const data = overview.data?.data;
  const backend = data ? pickBackend(data, search.get('backend')) : undefined;
  // One outlet for the whole page, so the drawer does not remount while the overview and the backend load.
  const reloadRef = useRef<() => void>(undefined);
  const [queues, setQueues] = useState<readonly JobsQueue[]>([]);
  const { reload: reloadOverview } = overview;
  const refresh = useCallback(() => {
    if (reloadRef.current) reloadRef.current();
    else reloadOverview();
  }, [reloadOverview]);
  const outlet = useMemo<BackgroundJobsOutlet>(
    () => ({
      refresh,
      scopeOf: (name) => queues.find((queue) => queue.name === name)?.scope,
    }),
    [refresh, queues],
  );
  return (
    <SettingsModulePage
      title={t('backgroundJobs.title')}
      description={t('backgroundJobs.description')}
      icon={ServerCogIcon}
    >
      <SettingsError error={overview.error} retry={overview.reload} />
      {!data && !overview.error ? <Loading /> : null}
      {data && !backend ? <NoRedisBackend overview={data} /> : null}
      {data && backend ? (
        <BackendView
          key={backend.name}
          overview={data}
          backend={backend}
          reloadRef={reloadRef}
          onQueues={setQueues}
          onPick={(name) =>
            setSearch(
              (current) => {
                const next = new URLSearchParams(current);
                next.set('backend', name);
                return next;
              },
              { replace: true },
            )
          }
        />
      ) : null}
      <Outlet context={outlet} />
    </SettingsModulePage>
  );
}

/** The memory case: one process, no queue, nothing to retry; or a backend whose adapter offers no view. */
function NoRedisBackend({
  overview,
}: {
  readonly overview: JobsOverview;
}): ReactElement {
  const { t } = useTranslation();
  const memory = overview.defaultAdapter === 'memory';
  return (
    <div className='flex flex-col gap-4'>
      <FactsRow
        items={[
          {
            key: 'status',
            value: (
              <StatusBadge tone='neutral'>
                {memory
                  ? t('backgroundJobs.facts.memory')
                  : overview.defaultAdapter}
              </StatusBadge>
            ),
          },
          {
            key: 'default',
            label: t('backgroundJobs.facts.default'),
            value: overview.defaultName ?? overview.defaultAdapter,
          },
        ]}
      />
      {memory ? (
        <EmptyState
          icon={CpuIcon}
          tone='violet'
          title={t('backgroundJobs.memory.title')}
          description={t('backgroundJobs.memory.description')}
          action={
            <p className='max-w-md text-sm text-pretty text-muted-foreground'>
              <MemoryHint />
            </p>
          }
        />
      ) : (
        <EmptyState
          icon={ServerCogIcon}
          tone='violet'
          title={t('backgroundJobs.notInspectable.title')}
          description={t('backgroundJobs.notInspectable.description', {
            adapter: overview.defaultAdapter,
          })}
        />
      )}
    </div>
  );
}

/** "… select a redis backend with `jobs.default: redis` in the configuration": the setting set in code type. */
function MemoryHint(): ReactElement {
  const { t } = useTranslation();
  const marker = '\u0000';
  const [before, after = ''] = t('backgroundJobs.memory.hint', {
    setting: marker,
  }).split(marker);
  return (
    <>
      {before}
      <code className='rounded-sm bg-muted px-1 py-0.5 font-mono text-xs text-foreground'>
        jobs.default: redis
      </code>
      {after}
    </>
  );
}

interface Fact {
  readonly key: string;
  readonly label?: string;
  readonly value: ReactNode;
}

/** The backend's state and settings as label and value pairs; wraps on a phone, never separated by dots. */
function FactsRow({
  items,
}: {
  readonly items: readonly Fact[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <dl
      aria-label={t('backgroundJobs.facts.label')}
      className='flex flex-wrap items-center gap-x-6 gap-y-2 text-sm'
    >
      {items.map((item) => (
        <div key={item.key} className='flex min-w-0 items-baseline gap-2'>
          {item.label ? (
            <dt className='shrink-0 whitespace-nowrap text-muted-foreground'>
              {item.label}
            </dt>
          ) : (
            <dt className='sr-only'>{t('backgroundJobs.facts.label')}</dt>
          )}
          <dd className='min-w-0 font-medium break-all'>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function BackendView({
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
  // "Failed" was a figure tile; it is a field of the queue table's Filter menu now, as each count of a queue is
  // (docs/design/table.md, "Số liệu trên trang danh sách" and "Lọc nâng cao", 2026-11-22), and each queue's own counts
  // stay on its row.
  const queueFields = useMemo<DataTableFilterField[]>(
    () =>
      QUEUE_COUNTS.map((key) => ({
        name: key,
        label: t(`backgroundJobs.queues.${key}`),
        kind: 'integer' as const,
        operators: ['gt', 'gte', 'eq', 'lt', 'lte'] as const,
      })),
    [t],
  );
  const queueFilter = useTableFilterUrlState({
    fields: queueFields,
    legacyPresets: {
      conditions: { failed: [{ field: 'failed', op: 'gt', value: '0' }] },
    },
  });
  const current = status.data?.data;
  // When the shown figures were asked for: the first read, then each refresh (the button or the 15-second timer).
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const { reload: read } = status;
  const reload = useCallback(() => {
    setUpdatedAt(new Date());
    read();
  }, [read]);
  // ERPNext's RQ Job list reads again every 15 seconds; a hidden tab does not.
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
    <div className='flex flex-col gap-8'>
      <div className='flex flex-col gap-4'>
        {current ? (
          <JobsVerdict backend={backend.name} queues={queues} />
        ) : null}
        <div className='flex flex-col gap-3'>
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
            {updatedAt ? (
              <span className='text-sm text-muted-foreground'>
                {t('backgroundJobs.updated', {
                  time: updatedAt.toLocaleTimeString(i18n.language),
                })}
              </span>
            ) : null}
            <Button variant='outline' onClick={reload}>
              <RefreshCwIcon aria-hidden />
              {t('backgroundJobs.refresh')}
            </Button>
          </div>
          <Collapsible className='rounded-lg border'>
            <CollapsibleTrigger className='flex min-h-11 w-full items-center px-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring'>
              {t('technical.common.technical')}
            </CollapsibleTrigger>
            <CollapsibleContent className='border-t p-3'>
              <FactsRow
                items={[
                  {
                    key: 'status',
                    value: unreachable ? (
                      <StatusBadge tone='danger'>
                        {t('backgroundJobs.facts.unreachable')}
                      </StatusBadge>
                    ) : current ? (
                      <StatusBadge tone='success'>
                        {t('backgroundJobs.facts.connected')}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone='neutral'>Redis</StatusBadge>
                    ),
                  },
                  {
                    key: 'server',
                    label: t('backgroundJobs.facts.server'),
                    value: backend.target,
                  },
                  {
                    key: 'namespace',
                    label: t('backgroundJobs.facts.namespace'),
                    value: backend.namespace,
                  },
                  {
                    key: 'concurrency',
                    label: t('backgroundJobs.facts.concurrency'),
                    value: backend.concurrency,
                  },
                  {
                    key: 'attempts',
                    label: t('backgroundJobs.facts.attempts'),
                    value: backend.attempts,
                  },
                ]}
              />
            </CollapsibleContent>
          </Collapsible>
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
          <FailedBlock backend={backend.name} queues={queues} />
          <ViewTabs
            queues={
              <QueuesSection
                backend={backend.name}
                queues={queues}
                fields={queueFields}
                conditions={queueFilter.conditions}
                onConditions={queueFilter.setConditions}
                onClearFilter={queueFilter.clear}
              />
            }
            schedules={<SchedulesSection queues={queues} />}
            workers={<WorkersSection queues={queues} />}
          />
        </>
      ) : null}
    </div>
  );
}

/** How many worker processes are connected across the queues (the same count the Workers tab lists). */
function workerCount(queues: readonly JobsQueue[]): number {
  return processesOf(queues).length;
}

/**
 * The first line of the page (docs/design/lam-lai-ky-thuat.md, mục 8): the same three levels as the `jobs` check of
 * Tình trạng hệ thống, worked out from the queues this page has already read. Down when nobody is taking jobs, "look"
 * when something failed, otherwise good.
 */
function JobsVerdict({
  backend,
  queues,
}: {
  readonly backend: string;
  readonly queues: readonly JobsQueue[];
}): ReactElement {
  const { t } = useTranslation();
  const failed = queues.reduce((sum, queue) => sum + queue.counts.failed, 0);
  const workers = workerCount(queues);
  const first = queues.find((queue) => queue.counts.failed > 0);
  if (!workers)
    return (
      <Verdict level='down' title={t('technical.jobs.verdict.noWorker')}>
        {t('technical.jobs.verdict.noWorkerHint')}
      </Verdict>
    );
  if (failed > 0 && first)
    return (
      <Verdict
        level='warn'
        title={t('technical.jobs.verdict.failed', { count: failed })}
        actions={
          <Link
            to={failedLink(backend, first)}
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            {t('technical.jobs.viewAndRetry')}
          </Link>
        }
      >
        {t('technical.jobs.verdict.failedHint')}
      </Verdict>
    );
  return (
    <Verdict level='ok' title={t('technical.jobs.verdict.ok')}>
      {t('technical.jobs.verdict.okHint', {
        queues: queues.length,
        workers,
      })}
    </Verdict>
  );
}

/** The queues with failed jobs, first on the page; nothing at all when there are none. */
function FailedBlock({
  backend,
  queues,
}: {
  readonly backend: string;
  readonly queues: readonly JobsQueue[];
}): ReactElement | null {
  const { t } = useTranslation();
  const title = useQueueTitle();
  const failing = queues.filter((queue) => queue.counts.failed > 0);
  if (!failing.length) return null;
  return (
    <section className='flex flex-col gap-3' aria-labelledby='jobs-failed'>
      <h2 id='jobs-failed' className='text-16 font-semibold'>
        {t('technical.jobs.failedTitle')}
      </h2>
      <ul className='divide-y rounded-lg border bg-card'>
        {failing.map((queue) => (
          <li
            key={queue.name}
            className='flex flex-wrap items-center justify-between gap-3 p-3'
          >
            <span className='flex min-w-0 flex-col'>
              <span className='font-medium'>{title(queue.scope)}</span>
              <span className='text-sm text-muted-foreground'>
                {t('technical.jobs.failedCount', {
                  count: queue.counts.failed,
                })}
              </span>
            </span>
            <Link
              to={failedLink(backend, queue)}
              className={cn(buttonVariants({ variant: 'outline' }))}
            >
              {t('technical.jobs.viewAndRetry')}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Queues, schedules and workers as three tabs (`?view=`), queues first. */
function ViewTabs({
  queues,
  schedules,
  workers,
}: {
  readonly queues: ReactNode;
  readonly schedules: ReactNode;
  readonly workers: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [search, setSearch] = usePageSearchParams();
  const view = ['schedules', 'workers'].includes(search.get('view') ?? '')
    ? (search.get('view') as 'schedules' | 'workers')
    : 'queues';
  return (
    <div className='flex flex-col gap-4'>
      <Tabs
        value={view}
        onValueChange={(next) =>
          setSearch(
            (current) => {
              const params = new URLSearchParams(current);
              if (next === 'queues') params.delete('view');
              else params.set('view', String(next));
              return params;
            },
            { replace: true },
          )
        }
      >
        <TabsList variant='line'>
          <TabsTrigger value='queues'>
            {t('technical.jobs.tabQueues')}
          </TabsTrigger>
          <TabsTrigger value='schedules'>
            {t('technical.jobs.tabSchedules')}
          </TabsTrigger>
          <TabsTrigger value='workers'>
            {t('technical.jobs.tabWorkers')}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {view === 'queues' ? queues : view === 'schedules' ? schedules : workers}
    </div>
  );
}

function SectionTitle({
  icon,
  tone,
  title,
  count,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly title: string;
  readonly count: number;
}): ReactElement {
  const { i18n } = useTranslation();
  return (
    <h2 className='flex items-center gap-2 text-16 font-semibold'>
      <IconTile icon={icon} tone={tone} size={24} />
      <span>{title}</span>
      <span className='text-sm font-normal text-muted-foreground tabular-nums'>
        {new Intl.NumberFormat(i18n.language).format(count)}
      </span>
    </h2>
  );
}

/** A relative time ("3 minutes ago", "in 20 seconds") with the full date and time on hover. */
function When({ at }: { readonly at: string }): ReactElement {
  const { i18n } = useTranslation();
  return (
    <time
      dateTime={at}
      title={new Date(at).toLocaleString(i18n.language)}
      className='whitespace-nowrap'
    >
      {relativeTime(at, i18n.language)}
    </time>
  );
}

function Count({
  value,
  danger = false,
}: {
  readonly value: number;
  readonly danger?: boolean;
}): ReactElement {
  const { i18n } = useTranslation();
  const text = new Intl.NumberFormat(i18n.language).format(value);
  if (danger && value > 0)
    return (
      <StatusBadge tone='danger' size='sm'>
        {text}
      </StatusBadge>
    );
  return (
    <span
      className={
        value === 0 ? 'text-muted-foreground tabular-nums' : 'tabular-nums'
      }
    >
      {text}
    </span>
  );
}

/** The counts of a queue the Filter menu offers, in the columns' order. */
const QUEUE_COUNTS = [
  'waiting',
  'active',
  'delayed',
  'failed',
  'completed',
] as const;
type QueueCount = (typeof QUEUE_COUNTS)[number];

/** A queue's count as its column shows it: "Waiting" includes the prioritised jobs. */
function queueCount(queue: JobsQueue, name: QueueCount): number {
  return name === 'waiting'
    ? queue.counts.waiting + queue.counts.prioritized
    : queue.counts[name];
}

function failedLink(backend: string, queue: JobsQueue): string {
  const query = new URLSearchParams({ backend, queue: queue.name });
  return `failed?${query.toString()}`;
}

function QueuesSection({
  backend,
  queues,
  fields,
  conditions,
  onConditions,
  onClearFilter,
}: {
  readonly backend: string;
  readonly queues: readonly JobsQueue[];
  readonly fields: readonly DataTableFilterField[];
  readonly conditions: readonly FilterCondition[];
  readonly onConditions: (conditions: FilterCondition[]) => void;
  readonly onClearFilter: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const title = useQueueTitle();
  const shown = useMemo(
    () =>
      queues.filter((queue) =>
        matchesConditions(conditions, fields, (name) =>
          queueCount(queue, name as QueueCount),
        ),
      ),
    [queues, conditions, fields],
  );
  const kindChip = (queue: JobsQueue) => (
    <ToneChip tone={KIND_TONES[queue.kind]}>
      {t(`technical.jobs.kinds.${queue.kind}`)}
    </ToneChip>
  );
  const actions = (queue: JobsQueue) => (
    <RowActions
      label={t('backgroundJobs.queues.actions', { name: queue.scope })}
      actions={[
        queue.counts.failed > 0 && {
          key: 'failed',
          label: t('backgroundJobs.queues.viewFailed'),
          render: <Link to={failedLink(backend, queue)} />,
        },
      ]}
    />
  );
  const number = (
    id: keyof JobsQueue['counts'],
    header: string,
    danger = false,
  ): ColumnDef<JobsQueue> => ({
    id,
    header,
    accessorFn: (queue) => queue.counts[id],
    meta: { align: 'end' },
    cell: ({ row }) => (
      <Count value={row.original.counts[id]} danger={danger} />
    ),
  });
  const columns: ColumnDef<JobsQueue>[] = [
    {
      id: 'name',
      header: t('backgroundJobs.queues.name'),
      accessorFn: (queue) => title(queue.scope),
      cell: ({ row }) => (
        <span className='flex min-w-0 items-center gap-2'>
          <CellStack
            wrap
            primary={title(row.original.scope)}
            secondary={
              title(row.original.scope) === row.original.scope
                ? undefined
                : row.original.scope
            }
          />
          {kindChip(row.original)}
        </span>
      ),
    },
    {
      id: 'waiting',
      header: t('backgroundJobs.queues.waiting'),
      accessorFn: (queue) => queue.counts.waiting + queue.counts.prioritized,
      meta: { align: 'end' },
      cell: ({ row }) => (
        <Count
          value={row.original.counts.waiting + row.original.counts.prioritized}
        />
      ),
    },
    number('active', t('backgroundJobs.queues.active')),
    number('delayed', t('backgroundJobs.queues.delayed')),
    number('failed', t('backgroundJobs.queues.failed'), true),
    number('completed', t('backgroundJobs.queues.completed')),
    {
      id: 'workers',
      header: t('backgroundJobs.queues.workers'),
      accessorFn: (queue) => queue.workers.length,
      meta: { align: 'end' },
      cell: ({ row }) => <Count value={row.original.workers.length} />,
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('settings.actions')}</span>,
      enableSorting: false,
      cell: ({ row }) => actions(row.original),
    },
  ];
  return (
    <section className='flex flex-col gap-3' aria-labelledby='jobs-queues'>
      <div id='jobs-queues'>
        <SectionTitle
          icon={ListTreeIcon}
          tone='blue'
          title={t('backgroundJobs.queues.title')}
          count={queues.length}
        />
      </div>
      <DataTable<JobsQueue>
        tableId='settings.backgroundJobs.queues'
        columns={columns}
        data={shown}
        getRowId={(queue) => queue.name}
        pagination={false}
        conditions={{ fields, value: conditions, onChange: onConditions }}
        filtered={conditions.length > 0}
        onClearFilters={onClearFilter}
        emptyState={
          <EmptyState
            icon={ListTreeIcon}
            tone='blue'
            title={t('backgroundJobs.queues.emptyTitle')}
            description={t('backgroundJobs.queues.emptyDescription')}
          />
        }
        noResultsState={
          <EmptyState
            variant='filtered'
            icon={ListTreeIcon}
            tone='blue'
            description={t('backgroundJobs.queues.filteredDescription')}
            onClearFilters={onClearFilter}
          />
        }
        renderCard={(row, parts) => {
          const queue = row.original;
          return (
            <div className='flex items-start gap-3 rounded-lg border bg-card p-3 text-sm'>
              <div className='flex min-w-0 flex-1 flex-col gap-2'>
                <span className='flex flex-wrap items-center gap-2'>
                  <span className='font-semibold break-all'>
                    {title(queue.scope)}
                  </span>
                  {kindChip(queue)}
                </span>
                <dl className='grid grid-cols-3 gap-x-3 gap-y-1'>
                  {(
                    [
                      [
                        'waiting',
                        queue.counts.waiting + queue.counts.prioritized,
                      ],
                      ['active', queue.counts.active],
                      ['failed', queue.counts.failed],
                      ['delayed', queue.counts.delayed],
                      ['completed', queue.counts.completed],
                      ['workers', queue.workers.length],
                    ] as const
                  ).map(([key, value]) => (
                    <div key={key} className='flex flex-col'>
                      <dt className='text-xs text-muted-foreground'>
                        {t(`backgroundJobs.queues.${key}`)}
                      </dt>
                      <dd>
                        <Count value={value} danger={key === 'failed'} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              {parts.actions}
            </div>
          );
        }}
      />
    </section>
  );
}

function RepeatsText({
  schedule,
}: {
  readonly schedule: ScheduleRow;
}): ReactElement {
  const { t, i18n } = useTranslation();
  if (schedule.every !== undefined)
    return (
      <span>
        {t('backgroundJobs.schedules.every', {
          interval: durationText(schedule.every / 1000, i18n.language),
        })}
      </span>
    );
  return (
    <span className='flex flex-wrap items-center gap-2'>
      <code className='font-mono text-xs'>{schedule.cron ?? ''}</code>
      {schedule.tz ? (
        <span className='min-w-0 break-all whitespace-normal text-muted-foreground'>
          {schedule.tz}
        </span>
      ) : null}
    </span>
  );
}

function LastRun({
  schedule,
}: {
  readonly schedule: ScheduleRow;
}): ReactElement {
  const { t } = useTranslation();
  const last = schedule.lastRun;
  if (!last)
    return (
      <span className='text-muted-foreground'>
        {t('backgroundJobs.schedules.never')}
      </span>
    );
  return (
    <span className='flex min-w-0 flex-col gap-1'>
      <span className='flex flex-wrap items-center gap-2'>
        <StatusBadge
          tone={last.outcome === 'completed' ? 'success' : 'danger'}
          size='sm'
        >
          {t(`backgroundJobs.schedules.${last.outcome}`)}
        </StatusBadge>
        <When at={last.finishedAt} />
      </span>
      {last.error ? (
        <span
          className='line-clamp-2 text-xs break-words text-muted-foreground'
          title={last.error}
        >
          {firstLine(last.error)}
        </span>
      ) : null}
    </span>
  );
}

function NextRun({
  schedule,
}: {
  readonly schedule: ScheduleRow;
}): ReactElement {
  const { t } = useTranslation();
  return schedule.nextRunAt ? (
    <When at={schedule.nextRunAt} />
  ) : (
    <span className='text-muted-foreground'>
      {t('backgroundJobs.schedules.notPlanned')}
    </span>
  );
}

function SchedulesSection({
  queues,
}: {
  readonly queues: readonly JobsQueue[];
}): ReactElement {
  const { t } = useTranslation();
  const rows = useMemo(() => schedulesOf(queues), [queues]);
  const columns: ColumnDef<ScheduleRow>[] = [
    {
      id: 'rule',
      header: t('backgroundJobs.schedules.rule'),
      accessorFn: (row) => row.id,
      meta: { wrap: true },
      cell: ({ row }) => (
        <CellStack
          primary={row.original.jobName}
          secondary={row.original.scope}
          wrap='full'
        />
      ),
    },
    {
      id: 'repeats',
      header: t('backgroundJobs.schedules.repeats'),
      accessorFn: (row) => row.every ?? row.cron ?? '',
      cell: ({ row }) => <RepeatsText schedule={row.original} />,
    },
    {
      id: 'lastRun',
      header: t('backgroundJobs.schedules.lastRun'),
      accessorFn: (row) => row.lastRun?.finishedAt ?? '',
      // The state chip and the time share a line: the column keeps the width they need instead of being squeezed.
      meta: { minWidth: 190 },
      cell: ({ row }) => <LastRun schedule={row.original} />,
    },
    {
      id: 'nextRun',
      header: t('backgroundJobs.schedules.nextRun'),
      accessorFn: (row) => row.nextRunAt ?? '',
      cell: ({ row }) => <NextRun schedule={row.original} />,
    },
    {
      id: 'runs',
      header: t('backgroundJobs.schedules.runs'),
      accessorFn: (row) => row.iterationCount ?? 0,
      meta: { align: 'end' },
      cell: ({ row }) => <Count value={row.original.iterationCount ?? 0} />,
    },
  ];
  return (
    <section className='flex flex-col gap-3' aria-labelledby='jobs-schedules'>
      <div id='jobs-schedules'>
        <SectionTitle
          icon={CalendarClockIcon}
          tone='amber'
          title={t('backgroundJobs.schedules.title')}
          count={rows.length}
        />
      </div>
      <DataTable<ScheduleRow>
        tableId='settings.backgroundJobs.schedules'
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        pagination={false}
        actionsColumnId={null}
        emptyState={
          <EmptyState
            icon={CalendarClockIcon}
            tone='amber'
            title={t('backgroundJobs.schedules.emptyTitle')}
            description={t('backgroundJobs.schedules.emptyDescription')}
          />
        }
        renderCard={(row) => (
          <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
            <span className='flex min-w-0 flex-col'>
              <span className='font-semibold break-all'>
                {row.original.jobName}
              </span>
              <span className='text-muted-foreground break-all'>
                {row.original.scope}
              </span>
            </span>
            <RepeatsText schedule={row.original} />
            <dl className='grid grid-cols-2 gap-x-3 gap-y-1'>
              <div className='flex min-w-0 flex-col gap-0.5'>
                <dt className='text-xs text-muted-foreground'>
                  {t('backgroundJobs.schedules.lastRun')}
                </dt>
                <dd>
                  <LastRun schedule={row.original} />
                </dd>
              </div>
              <div className='flex min-w-0 flex-col gap-0.5'>
                <dt className='text-xs text-muted-foreground'>
                  {t('backgroundJobs.schedules.nextRun')}
                </dt>
                <dd>
                  <NextRun schedule={row.original} />
                </dd>
              </div>
            </dl>
          </div>
        )}
      />
    </section>
  );
}

function WorkersSection({
  queues,
}: {
  readonly queues: readonly JobsQueue[];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const rows = useMemo(() => processesOf(queues), [queues]);
  const chips = (row: JobsProcess, max: number) => (
    <ToneChipList
      label={t('backgroundJobs.workers.queues')}
      max={max}
      items={row.scopes.map((scope) => ({
        key: scope,
        label: scope,
        tone: 'slate',
      }))}
    />
  );
  const columns: ColumnDef<JobsProcess>[] = [
    {
      id: 'process',
      header: t('backgroundJobs.workers.process'),
      accessorFn: (row) => row.process,
      cell: ({ row }) => (
        <span className='font-mono text-xs break-all'>
          {row.original.process}
        </span>
      ),
    },
    {
      id: 'queues',
      header: t('backgroundJobs.workers.queues'),
      accessorFn: (row) => row.scopes.length,
      cell: ({ row }) => chips(row.original, 2),
    },
    {
      id: 'connected',
      header: t('backgroundJobs.workers.connected'),
      accessorFn: (row) => row.ageSeconds,
      cell: ({ row }) => durationText(row.original.ageSeconds, i18n.language),
    },
    {
      id: 'idle',
      header: t('backgroundJobs.workers.idle'),
      accessorFn: (row) => row.idleSeconds,
      cell: ({ row }) => durationText(row.original.idleSeconds, i18n.language),
    },
  ];
  return (
    <section className='flex flex-col gap-3' aria-labelledby='jobs-workers'>
      <div id='jobs-workers'>
        <SectionTitle
          icon={ServerIcon}
          tone='violet'
          title={t('backgroundJobs.workers.title')}
          count={rows.length}
        />
      </div>
      <DataTable<JobsProcess>
        tableId='settings.backgroundJobs.workers'
        columns={columns}
        data={rows}
        getRowId={(row) => row.process}
        pagination={false}
        actionsColumnId={null}
        emptyState={
          <EmptyState
            icon={ServerIcon}
            tone='violet'
            title={t('backgroundJobs.workers.emptyTitle')}
            description={t('backgroundJobs.workers.emptyDescription')}
          />
        }
        renderCard={(row) => (
          <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
            <span className='font-mono text-xs font-semibold break-all'>
              {row.original.process}
            </span>
            {chips(row.original, 3)}
            <dl className='grid grid-cols-2 gap-x-3 gap-y-1'>
              <div className='flex flex-col'>
                <dt className='text-xs text-muted-foreground'>
                  {t('backgroundJobs.workers.connected')}
                </dt>
                <dd>{durationText(row.original.ageSeconds, i18n.language)}</dd>
              </div>
              <div className='flex flex-col'>
                <dt className='text-xs text-muted-foreground'>
                  {t('backgroundJobs.workers.idle')}
                </dt>
                <dd>{durationText(row.original.idleSeconds, i18n.language)}</dd>
              </div>
            </dl>
          </div>
        )}
      />
    </section>
  );
}
