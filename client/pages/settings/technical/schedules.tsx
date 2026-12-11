import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarClockIcon } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';

import { CellStack, DataTable, DataTableSearch } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';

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
  slug,
  type Occurrence,
  type OccurrenceList,
  type Rhythm,
  type Schedule,
  type ScheduleDetail,
  type ScheduleList,
} from './schedules-model.js';
import { Verdict, type VerdictLevel } from './verdict.js';

const SCHEDULES = { type: 'settings', id: 'scheduler.schedules' } as const;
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

/** The hour of an instant in the viewer's own zone, "10:00". */
function hourClock(locale: string): (iso: string) => string {
  const format = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return (iso) => format.format(new Date(iso));
}

function useScheduleWords() {
  const { t, i18n } = useTranslation();
  const clock = useMemo(() => hourClock(i18n.language), [i18n.language]);
  const name = (schedule: Pick<Schedule, 'key' | 'title'>): string =>
    t(`technical.schedules.names.${slug(schedule.key)}`, {
      defaultValue: schedule.title,
    });
  const about = (schedule: Schedule): string =>
    t(`technical.schedules.about.${slug(schedule.key)}`, {
      defaultValue: schedule.description ?? '',
    });
  const rhythm = (schedule: Schedule): string => {
    const r: Rhythm = rhythmOf(schedule.cron, schedule.nextRunAt, clock);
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
  return { t, i18n, name, about, rhythm };
}

/**
 * System settings → Tác vụ định kỳ (docs/design/lam-lai-ky-thuat.md, mục 7). Replaces the plugin's page through
 * `routeComponentOverrides` (`@nocobase/app-plugin-scheduler:schedules`) and reads the plugin's own routes: the
 * schedules, one schedule with its next runs, and the runs. The only write is pause and resume, behind the same
 * confirmation the plugin's page asks. Rules stay in code; there is no "run now" because the plugin has none.
 */
export default function SchedulesPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = usePageSearchParams();
  const tab = params.get('tab') === 'runs' ? 'runs' : 'tasks';
  const list = useListData<ScheduleList>(`${SCHEDULES_PATH}?pageSize=100`, {
    keepPreviousData: true,
  });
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
      description={t('technical.schedules.description')}
      icon={CalendarClockIcon}
      layout='form'
      ownPage
    >
      <SettingsError error={list.error} retry={list.reload} />
      {!list.data && !list.error ? <Loading /> : null}
      {list.data ? (
        <div className='flex flex-col gap-4'>
          <SchedulesVerdict list={list.data} />
          <Tabs
            value={tab}
            onValueChange={(value) =>
              setParam('tab', value === 'runs' ? 'runs' : null)
            }
          >
            <TabsList variant='line'>
              <TabsTrigger value='tasks'>
                {t('technical.schedules.tabTasks')}
              </TabsTrigger>
              <TabsTrigger value='runs'>
                {t('technical.schedules.tabRuns')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {tab === 'tasks' ? (
            <TasksTable
              list={list.data}
              selectedId={params.get('task')}
              onSelect={(id) => setParam('task', id)}
              onChanged={list.reload}
            />
          ) : (
            <RunsTable list={list.data} />
          )}
          <JobsDetails list={list.data} />
        </div>
      ) : null}
    </SettingsModulePage>
  );
}

function SchedulesVerdict({
  list,
}: {
  readonly list: ScheduleList;
}): ReactElement {
  const { name, t } = useScheduleWords();
  const found = scheduleFindings(list);
  const first = found[0];
  if (!list.data.length)
    return (
      <Verdict level='idle' title={t('technical.schedules.verdict.none')} />
    );
  const level: VerdictLevel = !first
    ? 'ok'
    : first.problem === 'failed'
      ? 'down'
      : 'warn';
  const failed = found.filter((f) => f.problem === 'failed').length;
  const title = !first
    ? t('technical.schedules.verdict.ok')
    : first.problem === 'failed'
      ? t('technical.schedules.verdict.failed', { count: failed })
      : first.problem === 'paused'
        ? t('technical.schedules.verdict.paused', {
            count: found.filter((f) => f.problem === 'paused').length,
          })
        : first.problem === 'removed'
          ? t('technical.schedules.verdict.removed', { count: found.length })
          : t('technical.schedules.verdict.target', { count: found.length });
  return (
    <Verdict level={level} title={title}>
      {first?.schedule
        ? t(`technical.schedules.problem.${first.problem}`, {
            name: name(first.schedule),
          })
        : first
          ? t('technical.schedules.problem.removed', { name: first.key })
          : t('technical.schedules.verdict.okHint', {
              count: list.data.length,
            })}
    </Verdict>
  );
}

function ResultBadge({
  run,
}: {
  readonly run: { readonly status: Occurrence['status'] };
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone={runTone(run.status)} size='sm'>
      {t(`technical.schedules.results.${run.status}`)}
    </StatusBadge>
  );
}

function TasksTable({
  list,
  selectedId,
  onSelect,
  onChanged,
}: {
  readonly list: ScheduleList;
  readonly selectedId: string | null;
  readonly onSelect: (id: string | null) => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n, name, about, rhythm } = useScheduleWords();
  const manage = useCan({ resource: SCHEDULES, action: 'manage' }).can;
  const [query, setQuery] = useState('');
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? list.data.filter((s) => name(s).toLowerCase().includes(needle))
      : list.data;
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- `name` is rebuilt every render and only reads `t`
  }, [list.data, query, i18n.language]);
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
          { name: name(schedule) },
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
  const switchFor = (schedule: Schedule) => (
    <Switch
      checked={!isPaused(schedule)}
      disabled={!manage || schedule.lifecycleState !== 'active'}
      aria-label={t('technical.schedules.switch', { name: name(schedule) })}
      onClick={(event) => event.stopPropagation()}
      onCheckedChange={() => setToggling(schedule)}
    />
  );
  const lastRun = (schedule: Schedule) =>
    schedule.lastRun ? (
      <span className='flex flex-wrap items-center gap-2'>
        <ResultBadge run={schedule.lastRun} />
        <span className='text-muted-foreground'>
          {clockText(
            schedule.lastRun.finishedAt ?? schedule.lastRunAt,
            i18n.language,
          )}
        </span>
      </span>
    ) : (
      <span className='text-muted-foreground'>
        {t('technical.schedules.neverRun')}
      </span>
    );
  const columns: ColumnDef<Schedule>[] = [
    {
      id: 'name',
      header: t('technical.schedules.task'),
      accessorFn: (s) => name(s),
      cell: ({ row }) => (
        <CellStack
          wrap
          primary={name(row.original)}
          secondary={about(row.original)}
        />
      ),
    },
    {
      id: 'rhythm',
      header: t('technical.schedules.when'),
      accessorFn: (s) => rhythm(s),
      cell: ({ row }) => rhythm(row.original),
    },
    {
      id: 'last',
      header: t('technical.schedules.last'),
      accessorFn: (s) => s.lastRunAt ?? '',
      cell: ({ row }) => lastRun(row.original),
    },
    {
      id: 'next',
      header: t('technical.schedules.next'),
      accessorFn: (s) => s.nextRunAt ?? '',
      cell: ({ row }) =>
        isPaused(row.original) ? (
          <StatusBadge tone='neutral' size='sm'>
            {t('technical.schedules.paused')}
          </StatusBadge>
        ) : (
          clockText(row.original.nextRunAt, i18n.language)
        ),
    },
    {
      id: 'on',
      header: t('technical.schedules.on'),
      enableSorting: false,
      cell: ({ row }) => switchFor(row.original),
    },
  ];
  const selected = list.data.find((s) => s.id === selectedId);
  return (
    <>
      <DataTable<Schedule>
        tableId='settings.schedules.tasks'
        columns={columns}
        data={rows}
        getRowId={(s) => s.id}
        pagination={false}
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
            description={t('technical.schedules.emptyDescription')}
          />
        }
        renderCard={(row) => {
          const s = row.original;
          return (
            <div
              role='button'
              tabIndex={0}
              onClick={() => onSelect(s.id)}
              onKeyDown={(event) => event.key === 'Enter' && onSelect(s.id)}
              className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
            >
              <span className='flex items-start justify-between gap-3'>
                <span className='font-semibold'>{name(s)}</span>
                {switchFor(s)}
              </span>
              {lastRun(s)}
              <span className='text-muted-foreground'>
                {rhythm(s)}
                {', '}
                {isPaused(s)
                  ? t('technical.schedules.paused')
                  : t('technical.schedules.nextShort', {
                      time: clockText(s.nextRunAt, i18n.language),
                    })}
              </span>
            </div>
          );
        }}
      />
      <TaskSheet
        schedule={selected}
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
          { name: toggling ? name(toggling) : '' },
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
  schedule,
  onClose,
  onAsk,
  canManage,
}: {
  readonly schedule: Schedule | undefined;
  readonly onClose: () => void;
  readonly onAsk: (schedule: Schedule) => void;
  readonly canManage: boolean;
}): ReactElement {
  const { t, i18n, name, about, rhythm } = useScheduleWords();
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
      open={Boolean(schedule)}
      onClose={onClose}
      title={schedule ? name(schedule) : ''}
      badge={schedule?.lastRun ? <ResultBadge run={schedule.lastRun} /> : null}
      description={schedule ? about(schedule) : undefined}
      technical={
        schedule ? (
          <Facts
            items={[
              [t('technical.schedules.key'), schedule.key],
              [t('technical.schedules.cron'), schedule.cron],
              [t('technical.schedules.zone'), schedule.timezone],
              [t('technical.schedules.target'), schedule.targetType],
              [
                t('technical.schedules.totals'),
                t('technical.schedules.totalsValue', {
                  runs: schedule.runCount,
                  ok: schedule.completedCount,
                }),
              ],
            ]}
          />
        ) : null
      }
    >
      {schedule ? (
        <>
          <Facts
            items={[
              [t('technical.schedules.when'), rhythm(schedule)],
              [
                t('technical.schedules.next'),
                isPaused(schedule)
                  ? t('technical.schedules.paused')
                  : (detail.data?.data.upcomingRuns ?? [])
                      .map((at) => clockText(at, i18n.language))
                      .join(', ') ||
                    clockText(schedule.nextRunAt, i18n.language),
              ],
              [
                t('technical.schedules.on'),
                <span key='on' className='flex items-center gap-3'>
                  <Switch
                    checked={!isPaused(schedule)}
                    disabled={
                      !canManage || schedule.lifecycleState !== 'active'
                    }
                    aria-label={t('technical.schedules.switch', {
                      name: name(schedule),
                    })}
                    onCheckedChange={() => onAsk(schedule)}
                  />
                  {isPaused(schedule)
                    ? t('technical.schedules.paused')
                    : t('technical.schedules.running')}
                </span>,
              ],
            ]}
          />
          <section className='flex flex-col gap-2'>
            <h3 className='font-medium'>{t('technical.schedules.recent')}</h3>
            {runs.data?.data.length ? (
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
    return s ? name(s) : id;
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
          <select
            className='h-9 rounded-md border bg-background px-2 pointer-coarse:h-11'
            value={task}
            onChange={(event) => setTask(event.target.value)}
          >
            <option value=''>{t('technical.schedules.allTasks')}</option>
            {list.data.map((s) => (
              <option key={s.id} value={s.id}>
                {name(s)}
              </option>
            ))}
          </select>
        </label>
        <label className='flex flex-col gap-1 text-sm'>
          {t('technical.schedules.result')}
          <select
            className='h-9 rounded-md border bg-background px-2 pointer-coarse:h-11'
            value={result}
            onChange={(event) => setResult(event.target.value)}
          >
            <option value=''>{t('technical.schedules.allResults')}</option>
            {RESULTS.map((r) => (
              <option key={r} value={r}>
                {t(`technical.schedules.results.${r}`)}
              </option>
            ))}
          </select>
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

function JobsDetails({
  list,
}: {
  readonly list: ScheduleList;
}): ReactElement | null {
  const { t } = useTranslation();
  const jobs = list.meta.jobs;
  if (!jobs) return null;
  const items: (readonly [string, string])[] = [
    [t('technical.schedules.jobsConfig'), `${jobs.configuration ?? ''}`],
    [t('technical.schedules.jobsAdapter'), `${jobs.adapter ?? ''}`],
    [
      t('technical.schedules.jobsMulti'),
      jobs.multiInstance ? t('technical.common.yes') : t('technical.common.no'),
    ],
    [t('technical.schedules.jobsNamespace'), `${jobs.namespace ?? ''}`],
    [t('technical.schedules.jobsConcurrency'), `${jobs.concurrency ?? ''}`],
  ];
  return (
    <Collapsible className='rounded-lg border'>
      <CollapsibleTrigger className='flex min-h-11 w-full items-center px-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring'>
        {t('technical.common.technical')}
      </CollapsibleTrigger>
      <CollapsibleContent className='border-t p-3 text-sm'>
        <Facts items={items.filter(([, value]) => value)} />
      </CollapsibleContent>
    </Collapsible>
  );
}
