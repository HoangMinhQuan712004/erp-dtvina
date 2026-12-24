import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  BellIcon,
  CalculatorIcon,
  CalendarClockIcon,
  GitBranchIcon,
  ListChecksIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DataTable, DataTableSearch } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { RowActions } from '#components/row-actions';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Switch } from '#components/ui/switch';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import {
  backendPath,
  OVERVIEW_PATH,
  pickBackend,
  type JobsBackendStatus,
  type JobsOverview,
} from '../background-jobs/model.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { DetailSheet, Facts } from './detail-sheet.js';
import { agoText, clockText } from './format.js';
import {
  isPaused,
  OCCURRENCES_PATH,
  rhythmOf,
  runTone,
  SCHEDULES_PATH,
  scheduleFindings,
  type Occurrence,
  type OccurrenceList,
  type Rhythm,
  type Schedule,
  type ScheduleDetail,
  type ScheduleList,
} from './schedules-model.js';
import { StatusLine } from './status-line.js';
import {
  failedCount,
  jobsRow,
  pluginRow,
  SCHEDULER_SCOPE,
  sortRows,
  type RecentRun,
  type TaskGroup,
  type TaskRow,
} from './task-rows.js';
import type { VerdictLevel } from './verdict.js';

/** The filters' "every one" item. */
const ALL = 'all';

const SCHEDULES = { type: 'settings', id: 'scheduler.schedules' } as const;
const RECENT_PATH = '/schedulerRecentRuns';
const RESULTS = [
  'succeeded',
  'failed',
  'running',
  'pending',
  'waiting',
  'skipped',
  'cancelled',
  'timed_out',
  'triggered',
] as const;

const GROUP_LOOK: Record<TaskGroup, { icon: LucideIcon; tone: Tone }> = {
  accounting: { icon: CalculatorIcon, tone: 'blue' },
  system: { icon: SlidersHorizontalIcon, tone: 'slate' },
  approval: { icon: GitBranchIcon, tone: 'violet' },
  assignment: { icon: ListChecksIcon, tone: 'lime' },
  ai: { icon: SparklesIcon, tone: 'magenta' },
  notice: { icon: BellIcon, tone: 'amber' },
};

/** The hour of an instant in the viewer's own zone, "10:00". */
function hourClock(locale: string): (iso: string) => string {
  const format = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return (iso) => format.format(new Date(iso));
}

/** "19:00" for a time today, "07:00 13/12" for another day. */
function shortClock(iso: string | undefined, locale: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  const hour = hourClock(locale)(iso);
  return date.toDateString() === new Date().toDateString()
    ? hour
    : clockText(iso, locale);
}

function useScheduleWords() {
  const { t, i18n } = useTranslation();
  const clock = useMemo(() => hourClock(i18n.language), [i18n.language]);
  /** A task's name in a person's words; the plugin's own title when nothing is written for it. */
  const name = (row: Pick<TaskRow, 'nameKey' | 'fallbackName'>): string =>
    t(`technical.schedules.v3.names.${row.nameKey}`, {
      defaultValue: t(`technical.schedules.names.${row.nameKey}`, {
        defaultValue: row.fallbackName,
      }),
    });
  const rhythm = (row: TaskRow): string => {
    if (row.everyMs) {
      const s = Math.round(row.everyMs / 1000);
      if (s % 86_400 === 0)
        return t('technical.schedules.v3.every.days', { count: s / 86_400 });
      if (s % 3600 === 0)
        return t('technical.schedules.v3.every.hours', { count: s / 3600 });
      if (s % 60 === 0)
        return t('technical.schedules.rhythm.minutes', { count: s / 60 });
      return t('technical.schedules.v3.every.seconds', { count: s });
    }
    const r: Rhythm = rhythmOf(row.cron ?? '', row.nextRunAt, clock);
    switch (r.kind) {
      case 'minutes':
        return t('technical.schedules.rhythm.minutes', { count: r.every });
      case 'hourly':
        return t('technical.schedules.rhythm.hourly', { minute: r.minute });
      case 'daily':
        return t('technical.schedules.rhythm.daily', { time: r.time });
      case 'weekly':
        return t('technical.schedules.rhythm.weekly', {
          day: t(`technical.schedules.days.${r.day}`),
          time: r.time,
        });
      case 'monthly':
        return t('technical.schedules.rhythm.monthly', {
          day: r.day,
          time: r.time,
        });
      default:
        return t('technical.schedules.rhythm.cron');
    }
  };
  return { t, i18n, name, rhythm };
}

const STRIP_RUNS = 14;

/** The last runs of one task as thin bars, oldest to the left, newest to the right; a colour and a title each. */
function RunStrip({ row }: { readonly row: TaskRow }): ReactElement {
  const { t, i18n } = useTranslation();
  if (!row.runs.length)
    return (
      <span className='text-muted-foreground'>
        {t('technical.schedules.v3.neverFirst')}
      </span>
    );
  return (
    <span
      className='flex items-center gap-px'
      role='img'
      aria-label={t('technical.schedules.stripLabel', {
        count: row.runs.length,
      })}
    >
      {/* Always STRIP_RUNS slots, so every row has the same strip and the column is measured at its full width. */}
      {Array.from({ length: Math.max(0, STRIP_RUNS - row.runs.length) }).map(
        (_, index) => (
          <span
            key={`empty-${index}`}
            aria-hidden
            className='h-4 w-1 shrink-0 rounded-[1px] bg-muted'
          />
        ),
      )}
      {[...row.runs]
        .slice(0, STRIP_RUNS)
        .reverse()
        .map((run, index) => (
          <span
            key={`${run.at}-${index}`}
            title={clockText(run.at, i18n.language)}
            className={cn(
              'h-4 w-1 shrink-0 rounded-[1px]',
              run.square === 'ok'
                ? 'bg-tone-green-foreground'
                : run.square === 'running'
                  ? 'bg-tone-blue-foreground'
                  : run.square === 'skipped'
                    ? 'bg-muted-foreground/40'
                    : 'bg-tone-rose-foreground',
            )}
          />
        ))}
    </span>
  );
}

/**
 * System settings → Tác vụ định kỳ (docs/design/lam-lai-ky-thuat.md, mục 7; v3 of vong-3/tinh-trang-ai). Replaces the
 * plugin's page through `routeComponentOverrides` (`@nocobase/app-plugin-scheduler:schedules`). One table lists the
 * scheduler plugin's tasks and every schedule of the jobs backend (the sweeps and nightly jobs), each with a strip of
 * its last 14 runs. The only write is pause and resume of the plugin's tasks, behind the same confirmation the plugin's
 * page asks; the jobs backend's schedules always run. Rules stay in code; there is no "run now" because there is none.
 */
export default function SchedulesPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = usePageSearchParams();
  const tab = params.get('tab') === 'runs' ? 'runs' : 'tasks';
  const list = useListData<ScheduleList>(`${SCHEDULES_PATH}?pageSize=100`, {
    keepPreviousData: true,
  });
  const recent = useListData<{ data: Record<string, readonly RecentRun[]> }>(
    RECENT_PATH,
    { keepPreviousData: true },
  );
  // The jobs backend is read when the viewer may; a refusal only leaves its schedules out.
  const overview = useListData<{ data: JobsOverview }>(OVERVIEW_PATH);
  const backend = overview.data
    ? pickBackend(overview.data.data, null)
    : undefined;
  const status = useListData<{ data: JobsBackendStatus }>(
    backend ? backendPath(backend.name) : OVERVIEW_PATH,
    { active: Boolean(backend), keepPreviousData: true },
  );
  const rows = useMemo(
    () =>
      sortRows([
        ...(list.data?.data ?? []).map((schedule) =>
          pluginRow(schedule, recent.data?.data[schedule.id] ?? []),
        ),
        ...(status.data?.data.queues ?? [])
          .filter((queue) => queue.scope !== SCHEDULER_SCOPE)
          .flatMap((queue) =>
            (queue.schedules ?? []).map((schedule) =>
              jobsRow(queue.scope, schedule),
            ),
          ),
      ]),
    [list.data, recent.data, status.data],
  );
  const updatedAt = useMemo(
    () => new Date().toISOString(),
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- stamps each time fresh data arrives
    [list.data, recent.data, status.data],
  );
  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      }),
    [setParams],
  );
  return (
    <SettingsModulePage
      title={t('technical.schedules.title')}
      icon={CalendarClockIcon}
      ownPage
    >
      <SettingsError error={list.error} retry={list.reload} />
      {!list.data && !list.error ? <Loading /> : null}
      {list.data ? (
        <div className='flex flex-col gap-4'>
          <SchedulesVerdict
            list={list.data}
            rows={rows}
            updatedAt={updatedAt}
          />
          <SegmentedButtons
            value={tab}
            ariaLabel={t('technical.schedules.title')}
            className='self-start'
            onChange={(value) =>
              setParam('tab', value === 'runs' ? 'runs' : null)
            }
            options={[
              { value: 'tasks', label: t('technical.schedules.tabTasks') },
              { value: 'runs', label: t('technical.schedules.tabRuns') },
            ]}
          />
          {tab === 'tasks' ? (
            <TasksTable
              rows={rows}
              selectedId={params.get('task')}
              onSelect={(id) => setParam('task', id)}
              onChanged={list.reload}
            />
          ) : (
            <RunsTable list={list.data} />
          )}
        </div>
      ) : null}
    </SettingsModulePage>
  );
}

function SchedulesVerdict({
  list,
  rows,
  updatedAt,
}: {
  readonly list: ScheduleList;
  readonly rows: readonly TaskRow[];
  readonly updatedAt: string;
}): ReactElement {
  const { name, t, i18n } = useScheduleWords();
  const failed = rows.filter((row) => row.last?.failed).length;
  const found = scheduleFindings(list).filter((f) => f.problem !== 'failed');
  const first = found[0];
  if (!rows.length)
    return (
      <StatusLine level='idle'>
        {t('technical.schedules.verdict.none')}
      </StatusLine>
    );
  const level: VerdictLevel = failed ? 'down' : first ? 'warn' : 'ok';
  const title = failed
    ? t('technical.schedules.v3.verdict', {
        failed,
        ok: rows.length - failed,
      })
    : !first
      ? t('technical.schedules.verdict.ok')
      : first.problem === 'paused'
        ? t('technical.schedules.verdict.paused', {
            count: found.filter((f) => f.problem === 'paused').length,
          })
        : first.problem === 'removed'
          ? t('technical.schedules.verdict.removed', { count: found.length })
          : t('technical.schedules.verdict.target', { count: found.length });
  return (
    <StatusLine
      level={level}
      actions={
        <span className='text-sm text-muted-foreground'>
          {t('technical.schedules.v3.updated', {
            time: hourClock(i18n.language)(updatedAt),
          })}
        </span>
      }
      detail={
        !failed && first ? (
          <p className='text-sm font-normal text-muted-foreground'>
            {first.schedule
              ? t(`technical.schedules.problem.${first.problem}`, {
                  name: name({
                    nameKey: first.schedule.key.replace(/[^A-Za-z0-9]+/g, '_'),
                    fallbackName: first.schedule.title,
                  }),
                })
              : t('technical.schedules.problem.removed', { name: first.key })}
          </p>
        ) : null
      }
    >
      {title}
    </StatusLine>
  );
}

function ResultBadge({
  run,
}: {
  readonly run: { readonly status: Occurrence['status'] };
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge dot={false} tone={runTone(run.status)} size='sm'>
      {t(`technical.schedules.results.${run.status}`)}
    </StatusBadge>
  );
}

function TasksTable({
  rows: all,
  selectedId,
  onSelect,
  onChanged,
}: {
  readonly rows: readonly TaskRow[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string | null) => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n, name, rhythm } = useScheduleWords();
  const manage = useCan({ resource: SCHEDULES, action: 'manage' }).can;
  const [query, setQuery] = useState('');
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? all.filter((row) => name(row).toLowerCase().includes(needle))
      : all;
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- `name` is rebuilt every render and only reads `t`
  }, [all, query, i18n.language]);
  const [toggling, setToggling] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const api = useApiClient();
  const toaster = useToaster();
  const toggle = async (schedule: Schedule) => {
    setBusy(true);
    try {
      await api.request({
        path: `${SCHEDULES_PATH}/${schedule.id}/${isPaused(schedule) ? 'enable' : 'disable'}`,
        method: 'POST',
      });
      toaster.show({
        type: 'success',
        title: t(
          isPaused(schedule)
            ? 'technical.schedules.resumed'
            : 'technical.schedules.pausedDone',
          {
            name: name({
              nameKey: schedule.key.replace(/[^A-Za-z0-9]+/g, '_'),
              fallbackName: schedule.title,
            }),
          },
        ),
      });
      onChanged();
    } catch {
      toaster.show({
        type: 'error',
        title: t('technical.schedules.toggleFailed'),
      });
    } finally {
      setBusy(false);
      setToggling(null);
    }
  };
  // A task that cannot be switched off has no switch at all (rule 32: a locked switch looks like a working one).
  const switchFor = (row: TaskRow) =>
    row.canToggle ? (
      <Switch
        checked={!row.paused}
        disabled={!manage}
        aria-label={t('technical.schedules.switch', { name: name(row) })}
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={() => row.schedule && setToggling(row.schedule)}
      />
    ) : (
      <span
        className='text-muted-foreground'
        title={t('technical.schedules.v3.alwaysOn')}
      >
        {t('technical.schedules.v3.alwaysOnShort')}
      </span>
    );
  /** "17:00, lỗi sau 30 giây": red when that run failed. */
  const lastRun = (row: TaskRow) => {
    if (!row.last)
      return (
        <span className='text-muted-foreground'>
          {t('technical.schedules.v3.neverYet')}
        </span>
      );
    const seconds = row.last.seconds;
    const duration =
      seconds === undefined
        ? ''
        : t('technical.schedules.v3.seconds', { count: Math.max(1, seconds) });
    return (
      <span className={cn(row.last.failed && 'font-semibold text-destructive')}>
        {t(
          row.last.failed
            ? 'technical.schedules.v3.lastFailed'
            : 'technical.schedules.v3.lastOk',
          { time: shortClock(row.last.at, i18n.language), duration },
        ).replace(/[,，]\s*$/, '')}
      </span>
    );
  };
  /** What the failure means in a sentence: the reason, how many of the last runs failed, and what stops working. */
  const problem = (row: TaskRow): string => {
    const impact = t(`technical.schedules.v3.impact.${row.nameKey}`, {
      defaultValue: '',
    });
    return [
      t('technical.schedules.v3.failedLine', {
        error: row.last?.error ?? '',
        failed: failedCount(row.runs),
        total: row.runs.length,
      }).trim(),
      impact,
    ]
      .filter(Boolean)
      .join(' ');
  };
  const columns: ColumnDef<TaskRow>[] = [
    {
      id: 'name',
      header: t('technical.schedules.task'),
      accessorFn: (row) => name(row),
      // The name never goes under ~200px: the other columns give way first (768 audit, loi-dot-1 item 5).
      meta: { wrap: true, minWidth: 200, fitWidth: 260 },
      cell: ({ row }) => {
        const item = row.original;
        const look = GROUP_LOOK[item.group];
        return (
          <span className='flex min-w-0 flex-col gap-1'>
            <span className='flex items-center gap-2'>
              <IconTile icon={look.icon} tone={look.tone} size={24} />
              <span className='min-w-0 font-medium break-words whitespace-normal'>
                {name(item)}
              </span>
              <StatusBadge dot={false} tone='neutral' size='sm'>
                {t(`technical.schedules.v3.groups.${item.group}`)}
              </StatusBadge>
            </span>
            {item.last?.failed ? (
              <span className='break-words whitespace-normal text-destructive'>
                {problem(item)}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'rhythm',
      header: t('technical.schedules.when'),
      accessorFn: (row) => rhythm(row),
      meta: { fitWidth: 150 },
      cell: ({ row }) => rhythm(row.original),
    },
    {
      id: 'strip',
      header: t('technical.schedules.strip', { count: STRIP_RUNS }),
      enableSorting: false,
      // 14 bars of 4px with 1px gaps = 69px, plus the cell's 16px padding and a heading that breaks in two ("14 lần" /
      // "gần nhất"): the column keeps 100px even though the bars carry no text. At 72 the bars lay 2px over the cell and
      // the heading 23px (UI audit 2026-12-13); with a `fitWidth` it is never squeezed under what it needs.
      meta: { fitWidth: 100, minWidth: 100 },
      cell: ({ row }) => <RunStrip row={row.original} />,
    },
    {
      id: 'last',
      header: t('technical.schedules.last'),
      accessorFn: (row) => row.last?.at ?? '',
      cell: ({ row }) => lastRun(row.original),
    },
    {
      id: 'next',
      header: t('technical.schedules.next'),
      accessorFn: (row) => row.nextRunAt ?? '',
      // The first to leave when the place is narrow (768): "Chạy khi nào" already says when the task runs.
      meta: { autoHide: 1, fitWidth: 130 },
      cell: ({ row }) =>
        row.original.paused ? (
          <StatusBadge dot={false} tone='neutral' size='sm'>
            {t('technical.schedules.paused')}
          </StatusBadge>
        ) : (
          shortClock(row.original.nextRunAt, i18n.language) ||
          t('technical.schedules.v3.neverYet')
        ),
    },
    {
      id: 'on',
      header: t('technical.schedules.on'),
      enableSorting: false,
      cell: ({ row }) => switchFor(row.original),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('settings.actions')}</span>,
      enableSorting: false,
      cell: ({ row }) => (
        <RowActions
          label={
            t('technical.schedules.v3.openRuns') + ': ' + name(row.original)
          }
          exposed={row.original.last?.failed ? ['runs'] : []}
          actions={[
            {
              key: 'runs',
              label: t('technical.schedules.v3.openRuns'),
              onClick: () => onSelect(row.original.id),
            },
          ]}
        />
      ),
    },
  ];
  const selected = all.find((row) => row.id === selectedId);
  return (
    <>
      <DataTable<TaskRow>
        tableId='settings.schedules.tasks'
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        pagination={false}
        actionsColumnId={null}
        onRowClick={(row) => onSelect(row.original.id)}
        search={
          <div className='w-full sm:w-80'>
            <DataTableSearch
              value={query}
              onSearch={setQuery}
              label={t('technical.schedules.search')}
              placeholder={t('technical.schedules.search')}
            />
          </div>
        }
        emptyState={
          <EmptyState
            icon={CalendarClockIcon}
            tone='blue'
            title={t('technical.schedules.emptyTitle')}
          />
        }
        renderCard={(row) => {
          const s = row.original;
          const look = GROUP_LOOK[s.group];
          return (
            <div
              role='button'
              tabIndex={0}
              onClick={() => onSelect(s.id)}
              onKeyDown={(event) => event.key === 'Enter' && onSelect(s.id)}
              className={cn(
                'flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11',
                s.last?.failed && 'bg-destructive/5',
              )}
            >
              <span className='flex items-start justify-between gap-3'>
                <span className='flex min-w-0 items-center gap-2'>
                  <IconTile icon={look.icon} tone={look.tone} size={24} />
                  <span className='font-semibold break-words'>{name(s)}</span>
                </span>
                {switchFor(s)}
              </span>
              <span className='text-muted-foreground'>{rhythm(s)}</span>
              <RunStrip row={s} />
              <span className='flex justify-between gap-3'>
                {lastRun(s)}
                <span className='text-muted-foreground'>
                  {s.paused
                    ? t('technical.schedules.paused')
                    : t('technical.schedules.nextShort', {
                        time: shortClock(s.nextRunAt, i18n.language),
                      })}
                </span>
              </span>
              {s.last?.failed ? (
                <span className='text-destructive'>{problem(s)}</span>
              ) : null}
              {s.last?.failed ? (
                <Button
                  variant='outline'
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelect(s.id);
                  }}
                >
                  {t('technical.schedules.v3.openRuns')}
                </Button>
              ) : null}
            </div>
          );
        }}
      />
      <TaskSheet
        row={selected}
        onClose={() => onSelect(null)}
        onAsk={setToggling}
        canManage={manage}
      />
      <ConfirmAction
        open={Boolean(toggling)}
        title={t(
          toggling && isPaused(toggling)
            ? 'technical.schedules.resumeTitle'
            : 'technical.schedules.pauseTitle',
          {
            name: toggling
              ? name({
                  nameKey: toggling.key.replace(/[^A-Za-z0-9]+/g, '_'),
                  fallbackName: toggling.title,
                })
              : '',
          },
        )}
        description={
          <span className='flex flex-col gap-2'>
            {(toggling && isPaused(toggling)
              ? ['resumeBody1', 'resumeBody2']
              : ['pauseBody1', 'pauseBody2', 'pauseBody3']
            ).map((key) => (
              <span key={key}>{t(`technical.schedules.${key}`)}</span>
            ))}
          </span>
        }
        confirmLabel={t(
          toggling && isPaused(toggling)
            ? 'technical.schedules.resume'
            : 'technical.schedules.pause',
        )}
        destructive={false}
        busy={busy}
        onCancel={() => setToggling(null)}
        onConfirm={() => toggling && void toggle(toggling)}
      />
    </>
  );
}

function TaskSheet({
  row,
  onClose,
  onAsk,
  canManage,
}: {
  readonly row: TaskRow | undefined;
  readonly onClose: () => void;
  readonly onAsk: (schedule: Schedule) => void;
  readonly canManage: boolean;
}): ReactElement {
  const { t, i18n, name, rhythm } = useScheduleWords();
  const schedule = row?.schedule;
  const id = schedule?.id ?? 'none';
  const detail = useListData<{ data: ScheduleDetail }>(
    `${SCHEDULES_PATH}/${id}`,
    { active: Boolean(schedule) },
  );
  const runs = useListData<OccurrenceList>(
    buildListPath(`${SCHEDULES_PATH}/${id}/occurrences`, { pageSize: 10 }),
    { active: Boolean(schedule) },
  );
  return (
    <DetailSheet
      open={Boolean(row)}
      onClose={onClose}
      title={row ? name(row) : ''}
      badge={schedule?.lastRun ? <ResultBadge run={schedule.lastRun} /> : null}
    >
      {row ? (
        <>
          <Facts
            items={[
              [t('technical.schedules.when'), rhythm(row)],
              [
                t('technical.schedules.next'),
                row.paused
                  ? t('technical.schedules.paused')
                  : (detail.data?.data.upcomingRuns ?? [])
                      .map((at) => clockText(at, i18n.language))
                      .join(', ') || clockText(row.nextRunAt, i18n.language),
              ],
              ...(schedule
                ? ([
                    [
                      t('technical.schedules.totals'),
                      t('technical.schedules.totalsValue', {
                        runs: schedule.runCount,
                        ok: schedule.completedCount,
                      }),
                    ],
                    [
                      t('technical.schedules.on'),
                      <span key='on' className='flex items-center gap-3'>
                        <Switch
                          checked={!row.paused}
                          disabled={
                            !canManage || schedule.lifecycleState !== 'active'
                          }
                          aria-label={t('technical.schedules.switch', {
                            name: name(row),
                          })}
                          onCheckedChange={() => onAsk(schedule)}
                        />
                        {row.paused
                          ? t('technical.schedules.paused')
                          : t('technical.schedules.running')}
                      </span>,
                    ],
                  ] as const)
                : []),
            ]}
          />
          <section className='flex flex-col gap-2'>
            <h3 className='font-medium'>{t('technical.schedules.recent')}</h3>
            {schedule ? (
              runs.data?.data.length ? (
                <ul className='divide-y rounded-lg border'>
                  {runs.data.data.map((run) => (
                    <li
                      key={run.id}
                      className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'
                    >
                      <span className='flex items-center gap-2'>
                        <ResultBadge run={run} />
                        <span>
                          {clockText(
                            run.scheduledAt ?? run.startedAt,
                            i18n.language,
                          )}
                        </span>
                      </span>
                      <span className='text-muted-foreground'>
                        {durationText(run, t)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='text-muted-foreground'>
                  {runs.loading ? '' : t('technical.schedules.noRuns')}
                </p>
              )
            ) : row.runs.length ? (
              <ul className='divide-y rounded-lg border'>
                {row.runs.map((run, index) => (
                  <li
                    key={`${run.at}-${index}`}
                    className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'
                  >
                    <StatusBadge
                      dot={false}
                      size='sm'
                      tone={
                        run.square === 'ok'
                          ? 'success'
                          : run.square === 'failed'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {t(
                        run.square === 'ok'
                          ? 'technical.schedules.results.succeeded'
                          : 'technical.schedules.results.failed',
                      )}
                    </StatusBadge>
                    <span>{clockText(run.at, i18n.language)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className='text-muted-foreground'>
                {t('technical.schedules.noRuns')}
              </p>
            )}
          </section>
        </>
      ) : null}
    </DetailSheet>
  );
}

function durationText(
  run: Pick<Occurrence, 'startedAt' | 'finishedAt'>,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (!run.finishedAt) return '';
  const ms =
    new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime();
  if (!(ms >= 0)) return '';
  return ms < 1000
    ? t('technical.schedules.ms', { count: ms })
    : t('technical.schedules.seconds', { count: Math.round(ms / 1000) });
}

function RunsTable({ list }: { readonly list: ScheduleList }): ReactElement {
  const { t, i18n, name } = useScheduleWords();
  const scheduleName = (s: Schedule) =>
    name({
      nameKey: s.key.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, ''),
      fallbackName: s.title,
    });
  const [task, setTask] = useState('');
  const [result, setResult] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const path = buildListPath(OCCURRENCES_PATH, {
    scheduleId: task,
    status: result,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : '',
    to: to ? new Date(`${to}T23:59:59`).toISOString() : '',
    pageSize: 25,
  });
  const [pages, setPages] = useState<Record<string, readonly Occurrence[]>>({});
  const [token, setToken] = useState<{ path: string; token: string } | null>(
    null,
  );
  const first = useListData<OccurrenceList>(path, { keepPreviousData: true });
  const asking = Boolean(token && token.path === path);
  const more = useListData<OccurrenceList>(
    `${path}&pageToken=${encodeURIComponent(token?.token ?? '')}`,
    { active: asking },
  );
  const extra = pages[path] ?? [];
  const runs = [
    ...(first.data?.data ?? []),
    ...extra,
    ...(asking ? (more.data?.data ?? []) : []),
  ];
  const next = asking
    ? more.data?.meta.nextPageToken
    : first.data?.meta.nextPageToken;
  const nameOf = (id: string) => {
    const s = list.data.find((item) => item.id === id);
    return s ? scheduleName(s) : id;
  };
  const columns: ColumnDef<Occurrence>[] = [
    {
      id: 'task',
      header: t('technical.schedules.task'),
      cell: ({ row }) => nameOf(row.original.scheduleId),
    },
    {
      id: 'at',
      header: t('technical.schedules.planned'),
      cell: ({ row }) =>
        clockText(
          row.original.scheduledAt ?? row.original.startedAt,
          i18n.language,
        ),
    },
    {
      id: 'result',
      header: t('technical.schedules.result'),
      cell: ({ row }) => <ResultBadge run={row.original} />,
    },
    {
      id: 'duration',
      header: t('technical.schedules.duration'),
      cell: ({ row }) => durationText(row.original, t),
    },
    {
      id: 'summary',
      header: t('technical.schedules.summary'),
      cell: ({ row }) => summaryText(row.original),
    },
  ];
  return (
    <div className='flex flex-col gap-3'>
      <div className='flex flex-wrap items-end gap-3'>
        <label className='flex flex-col gap-1 text-sm'>
          {t('technical.schedules.task')}
          <Select
            items={[
              { value: ALL, label: t('technical.schedules.allTasks') },
              ...list.data.map((s) => ({
                value: s.id,
                label: scheduleName(s),
              })),
            ]}
            value={task || ALL}
            onValueChange={(value) =>
              setTask(value === ALL ? '' : String(value))
            }
          >
            <SelectTrigger className='min-w-44 data-[size=default]:h-9 pointer-coarse:data-[size=default]:h-11'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className='w-max min-w-(--anchor-width)'>
              <SelectItem value={ALL} className='pointer-coarse:min-h-11'>
                {t('technical.schedules.allTasks')}
              </SelectItem>
              {list.data.map((s) => (
                <SelectItem
                  key={s.id}
                  value={s.id}
                  className='pointer-coarse:min-h-11'
                >
                  {scheduleName(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className='flex flex-col gap-1 text-sm'>
          {t('technical.schedules.result')}
          <Select
            items={[
              { value: ALL, label: t('technical.schedules.allResults') },
              ...RESULTS.map((r) => ({
                value: r,
                label: t(`technical.schedules.results.${r}`),
              })),
            ]}
            value={result || ALL}
            onValueChange={(value) =>
              setResult(value === ALL ? '' : String(value))
            }
          >
            <SelectTrigger className='min-w-44 data-[size=default]:h-9 pointer-coarse:data-[size=default]:h-11'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className='w-max min-w-(--anchor-width)'>
              <SelectItem value={ALL} className='pointer-coarse:min-h-11'>
                {t('technical.schedules.allResults')}
              </SelectItem>
              {RESULTS.map((r) => (
                <SelectItem
                  key={r}
                  value={r}
                  className='pointer-coarse:min-h-11'
                >
                  {t(`technical.schedules.results.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className='flex flex-col gap-1 text-sm'>
          {t('technical.schedules.from')}
          <input
            type='date'
            className='h-9 rounded-md border bg-background px-2 pointer-coarse:h-11'
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className='flex flex-col gap-1 text-sm'>
          {t('technical.schedules.to')}
          <input
            type='date'
            className='h-9 rounded-md border bg-background px-2 pointer-coarse:h-11'
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
      </div>
      <SettingsError error={first.error} retry={first.reload} />
      <DataTable<Occurrence>
        tableId='settings.schedules.runs'
        columns={columns}
        data={runs}
        getRowId={(run) => run.id}
        pagination={false}
        loading={first.loading && !first.data}
        emptyState={
          <EmptyState
            icon={CalendarClockIcon}
            tone='blue'
            title={t('technical.schedules.noRunsTitle')}
            description={t('technical.schedules.noRuns')}
          />
        }
        renderCard={(row) => (
          <div className='flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm'>
            <span className='flex items-center justify-between gap-2'>
              <span className='font-semibold'>
                {nameOf(row.original.scheduleId)}
              </span>
              <ResultBadge run={row.original} />
            </span>
            <span className='text-muted-foreground'>
              {clockText(
                row.original.scheduledAt ?? row.original.startedAt,
                i18n.language,
              )}
              {', '}
              {durationText(row.original, t)}
            </span>
            <span>{summaryText(row.original)}</span>
          </div>
        )}
      />
      {next ? (
        <Button
          variant='outline'
          className='self-start'
          onClick={() => {
            // The page just read joins the list; the next token asks for the one after it.
            setPages((current) => ({
              ...current,
              [path]: [...extra, ...(asking ? (more.data?.data ?? []) : [])],
            }));
            setToken({ path, token: next });
          }}
        >
          {t('technical.schedules.more')}
        </Button>
      ) : null}
      <p className='text-xs text-muted-foreground'>
        {t('technical.schedules.ago', {
          time: agoText(runs[0]?.startedAt, i18n.language),
        })}
      </p>
    </div>
  );
}

/** "reminded: 0, disabled: 0": the task's own counts, joined by commas. */
function summaryText(run: Occurrence): string {
  const entries = Object.entries(run.resultSummary ?? {}).filter(
    ([, value]) => typeof value === 'number' || typeof value === 'string',
  );
  return entries.length
    ? entries.map(([key, value]) => `${key}: ${String(value)}`).join(', ')
    : (run.reason ?? '');
}
