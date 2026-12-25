import { useTranslation } from '@nocobase/i18n/client';
import {
  Bell,
  CircleCheck,
  CircleX,
  RefreshCw,
  Server,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PersonAvatar } from '#components/person-avatar';
import { TONE_CLASSES } from '#components/tone';
import { Button, buttonVariants } from '#components/ui/button';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  SYSTEM_ERRORS_PATH,
  SYSTEM_OVERVIEW_PATH,
  SYSTEM_SERIES_PATH,
  SYSTEM_STATUS_PATH,
  type SystemCheck,
  type SystemCheckKey,
  type SystemErrorRoute,
  type SystemLevel,
  type SystemOverview,
  type SystemSeries,
  type SystemStatus,
} from '#hooks/use-system-status';

import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { RowDetail } from './detail.js';
import { featureKeyOf, topFeature } from './error-features.js';
import { BackupGuideDrawer, ErrorsDrawer } from './errors-drawer.js';
import { useFormatters, type Formatters } from './format.js';
import { HourStrip } from './hour-strip.js';
import { actionOf } from './model.js';
import { PAGE_ORDER, ROWS, summaryOf, type RowSpec } from './rows.js';
import { checkSentence, LEVEL_TEXT } from './sentence.js';

const LEVEL_ICON: Readonly<Record<SystemLevel, LucideIcon>> = {
  ok: CircleCheck,
  warn: TriangleAlert,
  down: CircleX,
};

const CHIP: Readonly<Record<SystemLevel, string>> = {
  ok: TONE_CLASSES.green.soft,
  warn: TONE_CLASSES.amber.soft,
  down: TONE_CLASSES.rose.soft,
};

/** The grid of a row from a tablet up: name, now, strip, status. Under it a row is two tiers (see `Row`). */
const COLUMNS =
  'md:grid-cols-[minmax(11rem,1.15fr)_minmax(12rem,1.2fr)_minmax(13rem,1.6fr)_6.5rem]';

/**
 * System settings → Tình trạng hệ thống, bản phác v3 (`storage/ui-workflow/vong-3/tinh-trang-ai/v3`): one dense table
 * where every part of the system is a row (name, the number now, the last 24 hours as one cell an hour, the status), the
 * rows that need a look on top with a second tier that says what it costs and the button to deal with it, and at the side
 * who is told and which build runs. The range of the chart moved into the drawer a row opens.
 */
export default function SystemStatusPage(): ReactElement {
  const { t } = useTranslation();
  const format = useFormatters();
  // "Kiểm lại" asks the server for a new run instead of the one it remembers.
  const [fresh, setFresh] = useState(false);
  const read = useListData<{ data: SystemStatus }>(
    fresh ? `${SYSTEM_STATUS_PATH}?refresh=true` : SYSTEM_STATUS_PATH,
    { keepPreviousData: true },
  );
  const series = useListData<{ data: SystemSeries }>(
    buildListPath(SYSTEM_SERIES_PATH, { range: '24h' }),
    { keepPreviousData: true },
  );
  const overview = useListData<{ data: SystemOverview }>(SYSTEM_OVERVIEW_PATH, {
    keepPreviousData: true,
  });
  const status = read.data?.data;
  const data = series.data?.data;
  const checks = useMemo(
    () => new Map((status?.checks ?? []).map((check) => [check.key, check])),
    [status],
  );
  const problems = (status?.checks ?? []).filter((c) => c.level !== 'ok');
  const errorsBroken =
    checks.get('errors')?.level !== undefined &&
    checks.get('errors')?.level !== 'ok';
  // The worst route is told on the "Lỗi máy chủ" row, so it is read only when that row has something to say.
  const routes = useListData<{ data: SystemErrorRoute[] }>(SYSTEM_ERRORS_PATH, {
    active: errorsBroken,
  });
  const level: SystemLevel = status?.level ?? 'ok';
  const ConclusionIcon = LEVEL_ICON[level];
  const routeAccess = useRouteTree();
  const { denied, loading: accessLoading } = useRouteAccess();

  const [selected, setSelected] = useState<RowSpec | undefined>();
  const [errorsOpen, setErrorsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  // A row that needs a look goes first, in the order of the page; the good rows keep the order of the page.
  const ordered = useMemo(
    () =>
      [...PAGE_ORDER]
        .map((key) => ROWS.find((row) => row.key === key)!)
        .sort((a, b) => {
          const bad = (row: RowSpec) =>
            (checks.get(row.check)?.level ?? 'ok') === 'ok' ? 1 : 0;
          return bad(a) - bad(b);
        }),
    [checks],
  );
  const recheck = () => {
    if (fresh) read.reload();
    else setFresh(true);
    series.reload();
    overview.reload();
  };
  const detailAction = useMemo(
    () =>
      selected && !accessLoading && checks.get(selected.check)
        ? actionOf(checks.get(selected.check)!, routeAccess, denied)
        : undefined,
    [selected, accessLoading, checks, routeAccess, denied],
  );
  // Until the series is read, the strip is drawn against the moment the page opened.
  const [openedAt] = useState(() => Date.now());
  const now = data ? Date.parse(data.to) : openedAt;

  return (
    <SettingsModulePage title={t('systemStatus.title')} icon={undefined} bare>
      <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
        <p
          role='status'
          data-level={level}
          className='flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-1 text-xl font-semibold text-balance sm:basis-0 sm:flex-1'
        >
          {status ? (
            <>
              <ConclusionIcon
                aria-hidden
                className={cn('size-6 shrink-0', LEVEL_TEXT[level])}
              />
              <span className='min-w-0'>
                {problems.length
                  ? t('systemStatus.v3.summary', {
                      todo: problems.length,
                      good: status.checks.length - problems.length,
                    })
                  : t('systemStatus.allGood')}
              </span>
              <span className='text-sm font-normal whitespace-nowrap text-muted-foreground'>
                {t('systemStatus.checkedAt', {
                  time: format.dateTime(status.checkedAt),
                })}
              </span>
            </>
          ) : (
            <span className='text-muted-foreground'>
              {t('systemStatus.checking')}
            </span>
          )}
        </p>
        <Button
          variant='outline'
          onClick={recheck}
          disabled={read.loading}
          className='shrink-0 pointer-coarse:min-h-11'
        >
          <RefreshCw aria-hidden className='size-4' />
          {t('systemStatus.recheck')}
        </Button>
      </div>
      <SettingsError error={read.error} retry={read.reload} />
      {!status && !read.error ? <Loading /> : null}
      {status ? (
        <div
          className='grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_20rem]'
          aria-busy={read.loading}
        >
          <div>
            <div className='overflow-hidden rounded-lg border bg-card'>
              <div
                className={cn(
                  'hidden items-center gap-0 border-b bg-muted/50 text-xs font-medium text-muted-foreground md:grid',
                  COLUMNS,
                )}
              >
                <span className='px-3 py-1.5'>{t('systemStatus.v3.part')}</span>
                <span className='border-l px-3 py-1.5'>
                  {t('systemStatus.v3.now')}
                </span>
                <span className='flex justify-between gap-2 border-l px-3 py-1.5'>
                  <span>{t('systemStatus.v3.stripLabel')}</span>
                </span>
                <span className='border-l px-3 py-1.5'>
                  {t('systemStatus.v3.state')}
                </span>
              </div>
              <ul>
                {ordered.map((row) => (
                  <Row
                    key={row.key}
                    row={row}
                    check={checks.get(row.check)}
                    data={data}
                    overview={overview.data?.data}
                    errorRoute={topFeature(routes.data?.data ?? [])}
                    now={now}
                    format={format}
                    onOpen={() => setSelected(row)}
                    onErrors={() => setErrorsOpen(true)}
                    onGuide={() => setGuideOpen(true)}
                    actionFor={(check) =>
                      accessLoading
                        ? undefined
                        : actionOf(check, routeAccess, denied)
                    }
                  />
                ))}
              </ul>
            </div>
            <p className='mt-2 text-xs text-muted-foreground'>
              {t('systemStatus.v3.openHint')}
            </p>
          </div>
          <Side overview={overview.data?.data} format={format} />
        </div>
      ) : null}
      <RowDetail
        row={selected}
        check={selected ? checks.get(selected.check) : undefined}
        action={detailAction}
        onClose={() => setSelected(undefined)}
      />
      <ErrorsDrawer open={errorsOpen} onClose={() => setErrorsOpen(false)} />
      <BackupGuideDrawer open={guideOpen} onClose={() => setGuideOpen(false)} />
    </SettingsModulePage>
  );
}

/** What the "Hiện tại" cell says for a row: the main number and, quieter, what it is measured in. */
function nowOf(
  t: ReturnType<typeof useTranslation>['t'],
  format: Formatters,
  row: RowSpec,
  check: SystemCheck | undefined,
  data: SystemSeries | undefined,
  overview: SystemOverview | undefined,
): { main: ReactNode; sub?: string } {
  const summary = summaryOf(row, check, data);
  const figures = overview?.figures;
  switch (row.key) {
    case 'errors':
      return summary
        ? {
            main: t('systemStatus.v3.errorsNow', {
              count: Math.round(summary.main.value),
            }),
            sub: t('systemStatus.v3.in24h'),
          }
        : { main: '–' };
    case 'disk':
      return summary
        ? {
            main: t('systemStatus.v3.usedNow', {
              value: format.reading(summary.main),
            }),
            ...(figures?.diskFreeBytes !== undefined
              ? {
                  sub: t('systemStatus.v3.freeNow', {
                    value: format.gigabytes(figures.diskFreeBytes),
                  }),
                }
              : {}),
          }
        : { main: '–' };
    case 'ram':
      return summary
        ? {
            main: t('systemStatus.v3.usedNow', {
              value: format.reading(summary.main),
            }),
            ...(figures?.ramUsedBytes !== undefined &&
            figures.ramTotalBytes !== undefined
              ? {
                  sub: t('systemStatus.v3.usedOf', {
                    used: format.gigabytes(figures.ramUsedBytes),
                    total: format.gigabytes(figures.ramTotalBytes),
                  }),
                }
              : {}),
          }
        : { main: '–' };
    case 'cpu':
      return summary
        ? {
            main: format.reading(summary.main),
            sub: t('systemStatus.v3.hourAverage'),
          }
        : { main: '–' };
    case 'database':
      return summary
        ? {
            main: format.reading(summary.main),
            ...(figures?.dbConnectionsUsed !== undefined &&
            figures.dbConnectionsMax !== undefined
              ? {
                  sub: t('systemStatus.v3.connections', {
                    used: figures.dbConnectionsUsed,
                    max: figures.dbConnectionsMax,
                  }),
                }
              : {}),
          }
        : { main: '–' };
    case 'jobs':
      return figures?.jobsDone === undefined
        ? { main: check ? checkSentence(t, format, check) : '–' }
        : {
            main: t('systemStatus.v3.jobsDone', { count: figures.jobsDone }),
            sub: t('systemStatus.v3.failedCount', {
              count: figures.jobsFailed ?? 0,
            }),
          };
    case 'email':
      return figures?.emailSent === undefined
        ? { main: check ? checkSentence(t, format, check) : '–' }
        : {
            main: t('systemStatus.v3.mailsSent', { count: figures.emailSent }),
            sub: t('systemStatus.v3.failedCount', {
              count: figures.emailFailed ?? 0,
            }),
          };
    default:
      return { main: check ? checkSentence(t, format, check) : '–' };
  }
}

function Row({
  row,
  check,
  data,
  overview,
  errorRoute,
  now,
  format,
  onOpen,
  onErrors,
  onGuide,
  actionFor,
}: {
  readonly row: RowSpec;
  readonly check: SystemCheck | undefined;
  readonly data: SystemSeries | undefined;
  readonly overview: SystemOverview | undefined;
  readonly errorRoute: SystemErrorRoute | undefined;
  readonly now: number;
  readonly format: Formatters;
  readonly onOpen: () => void;
  readonly onErrors: () => void;
  readonly onGuide: () => void;
  readonly actionFor: (
    check: SystemCheck,
  ) => { path: string; label: string } | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const level: SystemLevel = check?.level ?? 'ok';
  const bad = level !== 'ok';
  const name = t(`systemStatus.rows.${row.key}`);
  const current = nowOf(t, format, row, check, data, overview);
  const points = data?.series[row.series] ?? [];
  const key: SystemCheckKey = row.check;
  const action = check ? actionFor(check) : undefined;
  // Two buttons are not a link: the list of failing routes and the guide to switch backups on open drawers.
  const custom =
    key === 'errors'
      ? { label: t('systemStatus.v3.seeErrors'), run: onErrors }
      : key === 'backup'
        ? { label: t('systemStatus.v3.seeBackupGuide'), run: onGuide }
        : undefined;
  const cause =
    key === 'errors' && errorRoute
      ? t('systemStatus.v3.consequence.errorsAt', {
          count: errorRoute.count,
          total: Math.round(
            summaryOf(row, check, data)?.main.value ?? errorRoute.count,
          ),
          feature: t(
            `systemStatus.v3.features.${featureKeyOf(errorRoute.route)}`,
          ),
          time: format.dateTime(errorRoute.lastAt),
        })
      : null;
  return (
    <li
      data-row={row.key}
      data-level={level}
      className={cn('border-b last:border-b-0', bad && 'bg-tone-amber-surface')}
    >
      <button
        type='button'
        onClick={onOpen}
        aria-label={t('systemStatus.v3.openRow', { name })}
        className={cn(
          'grid w-full cursor-pointer pointer-coarse:min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center text-left hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.03]',
          COLUMNS,
        )}
      >
        <span className='flex min-w-0 items-center gap-2 px-3 py-1'>
          <IconTile icon={row.icon} tone={row.tone} size={24} />
          <span className='truncate font-semibold'>{name}</span>
        </span>
        <span className='flex min-w-0 flex-wrap items-baseline gap-x-2 px-3 text-[13px] max-md:order-3 max-md:col-span-2 max-md:pb-1 md:border-l md:py-1.5'>
          <span className='min-w-0 text-pretty'>{current.main}</span>
          {current.sub ? (
            <span className='text-xs text-muted-foreground'>{current.sub}</span>
          ) : null}
        </span>
        <span className='block px-3 max-md:order-4 max-md:col-span-2 max-md:pb-2 md:border-l md:py-1.5'>
          {row.kind === 'nightly' ? (
            <span className='block text-xs text-pretty text-muted-foreground'>
              {t('systemStatus.v3.nightlyNote')}
            </span>
          ) : (
            <HourStrip
              series={row.series}
              points={points}
              now={now}
              label={t('systemStatus.v3.stripOf', { name })}
            />
          )}
        </span>
        <span className='block px-3 py-1.5 max-md:order-2 md:border-l'>
          <span
            className={cn(
              'inline-flex min-h-6 items-center rounded-md px-2 text-xs font-semibold',
              CHIP[level],
            )}
          >
            {t(`systemStatus.levels.${level}`)}
          </span>
        </span>
      </button>
      {bad && check ? (
        <div className='flex flex-wrap items-center gap-x-4 gap-y-2 px-3 pb-2.5 md:pl-11'>
          <p className='min-w-0 flex-1 basis-64 text-[13px] text-pretty'>
            {cause ?? ''}
            {cause ? ' ' : ''}
            {/* "This feature" means nothing without its name before it. */}
            {key === 'errors' && !cause
              ? null
              : check.code === 'inboxPassword'
                ? // Not about the letters that go out: say what is really wrong.
                  checkSentence(t, format, check)
                : t(`systemStatus.v3.consequence.${key}`)}
          </p>
          {custom ? (
            <Button
              size='sm'
              onClick={custom.run}
              className='pointer-coarse:min-h-11 max-md:w-full'
            >
              {custom.label}
            </Button>
          ) : action ? (
            <Link
              to={action.path}
              className={cn(
                buttonVariants({ size: 'sm' }),
                'pointer-coarse:min-h-11 max-md:w-full',
              )}
            >
              {t(action.label)}
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Who is told and which build runs. Quiet facts in two small cards (one layer of frame each). */
function Side({
  overview,
  format,
}: {
  readonly overview: SystemOverview | undefined;
  readonly format: Formatters;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!overview) return null;
  const { alerts, server } = overview;
  const uptime = server.uptimeSeconds;
  const days = Math.floor(uptime / 86_400);
  const hours = Math.floor((uptime % 86_400) / 3_600);
  const minutes = Math.floor((uptime % 3_600) / 60);
  const fact = (label: string, value: ReactNode) => (
    <div className='flex items-baseline justify-between gap-3 px-4 py-1.5 text-sm'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='text-right font-medium tabular-nums'>{value}</dd>
    </div>
  );
  return (
    <div className='flex flex-col gap-3'>
      <section className='overflow-hidden rounded-lg border bg-card'>
        <header className='flex items-center gap-2 border-b px-4 py-2.5'>
          <IconTile icon={Bell} tone='amber' size={24} />
          <h2 className='text-sm font-semibold'>
            {t('systemStatus.v3.incidentTitle')}
          </h2>
        </header>
        <div className='space-y-2 px-4 py-3'>
          <p className='text-sm text-muted-foreground'>
            {t('systemStatus.v3.incidentTo')}
          </p>
          {alerts.recipients.length ? (
            <ul className='space-y-2'>
              {alerts.recipients.map((person) => (
                <li key={person.id} className='flex items-center gap-2'>
                  <PersonAvatar id={person.id} name={person.name} size={32} />
                  <span className='min-w-0'>
                    <span className='block truncate text-sm font-medium'>
                      {person.name}
                    </span>
                    <span className='block text-xs text-muted-foreground'>
                      {t('systemStatus.v3.administrator')}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className='text-sm text-tone-amber-foreground'>
              {t('systemStatus.v3.noRecipients')}
            </p>
          )}
        </div>
        <dl className='border-t py-1'>
          {fact(
            t('systemStatus.v3.alertWhen'),
            t('systemStatus.v3.alertAfter', { count: alerts.afterRuns }),
          )}
          {fact(
            t('systemStatus.v3.lastAlert'),
            alerts.lastAlertAt
              ? format.dateTime(alerts.lastAlertAt)
              : t('systemStatus.v3.never'),
          )}
        </dl>
      </section>
      <section className='overflow-hidden rounded-lg border bg-card'>
        <header className='flex items-center gap-2 border-b px-4 py-2.5'>
          <IconTile icon={Server} tone='slate' size={24} />
          <h2 className='text-sm font-semibold'>
            {t('systemStatus.v3.serverTitle')}
          </h2>
        </header>
        <dl className='py-1'>
          {server.version
            ? fact(t('systemStatus.v3.version'), server.version)
            : null}
          {fact(
            t('systemStatus.v3.uptime'),
            days
              ? t('systemStatus.v3.uptimeDays', { days, hours })
              : hours
                ? t('systemStatus.v3.uptimeHours', { hours, minutes })
                : minutes
                  ? t('systemStatus.v3.uptimeMinutes', { minutes })
                  : t('systemStatus.v3.uptimeJustNow'),
          )}
          {server.processes
            ? fact(t('systemStatus.v3.processes'), server.processes)
            : null}
          {fact(
            t('systemStatus.v3.autoCheck'),
            t('systemStatus.v3.everyMinutes', {
              count: server.checkEveryMinutes,
            }),
          )}
        </dl>
      </section>
    </div>
  );
}
