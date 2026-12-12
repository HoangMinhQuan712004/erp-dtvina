import { useTranslation } from '@nocobase/i18n/client';
import {
  CircleCheck,
  CircleX,
  RefreshCw,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { SegmentedButtons } from '#components/segmented-buttons';
import { buttonVariants } from '#components/ui/button';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  SYSTEM_RANGES,
  SYSTEM_SERIES_PATH,
  SYSTEM_STATUS_PATH,
  type SystemCheck,
  type SystemCheckKey,
  type SystemLevel,
  type SystemRange,
  type SystemSeries,
  type SystemStatus,
} from '#hooks/use-system-status';

import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { RowChart, TimeAxis } from './chart.js';
import type { ChartSpan } from './geometry.js';
import { RowDetail } from './detail.js';
import { useFormatters, type Formatters } from './format.js';
import { actionOf } from './model.js';
import {
  collectingSince,
  GROUPS,
  isUnconnected,
  pointAt,
  readingAt,
  spanOf,
  withCurrent,
  summaryOf,
  type RowSpec,
} from './rows.js';
import { checkSentence, LEVEL_TEXT } from './sentence.js';

const LEVEL_ICON: Readonly<Record<SystemLevel, LucideIcon>> = {
  ok: CircleCheck,
  warn: TriangleAlert,
  down: CircleX,
};

const RANGE_KEY = 'erp2.systemStatus.range';
const DEFAULT_RANGE: SystemRange = '7d';
const HOLD_MS = 350;

/** The range the viewer chose last, kept in this browser only; any failure of storage leaves the default. */
function readRange(): SystemRange {
  try {
    const stored = window.localStorage.getItem(RANGE_KEY);
    return SYSTEM_RANGES.find((range) => range === stored) ?? DEFAULT_RANGE;
  } catch {
    return DEFAULT_RANGE;
  }
}

/** The names of the checks that are not good, in the sentence of the conclusion: "dung lượng đĩa, sao lưu". */
function listNames(names: readonly string[], language: string): string {
  return names
    .map((name) =>
      name === name.toUpperCase() ? name : name.toLocaleLowerCase(language),
    )
    .join(', ');
}

/**
 * System settings → Tình trạng hệ thống, bản 2 (docs/design/tinh-trang-2.md): the conclusion as the head of the page, the
 * range, what needs a look with the screen to deal with it, one frame of nine rows on one time axis, and below it the
 * technical screens the viewer may open. A row opens its detail in the common drawer.
 */
export default function SystemStatusPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const format = useFormatters();
  const [range, setRange] = useState<SystemRange>(readRange);
  // "Kiểm lại" asks the server for a new run instead of the one it remembers.
  const [fresh, setFresh] = useState(false);
  const read = useListData<{ data: SystemStatus }>(
    fresh ? `${SYSTEM_STATUS_PATH}?refresh=true` : SYSTEM_STATUS_PATH,
    { keepPreviousData: true },
  );
  const series = useListData<{ data: SystemSeries }>(
    buildListPath(SYSTEM_SERIES_PATH, { range }),
    { keepPreviousData: true },
  );
  const status = read.data?.data;
  const data = series.data?.data;
  const [selected, setSelected] = useState<RowSpec | undefined>();
  const routes = useRouteTree();
  const { denied, loading: accessLoading } = useRouteAccess();

  const chooseRange = useCallback((next: SystemRange) => {
    setRange(next);
    try {
      window.localStorage.setItem(RANGE_KEY, next);
    } catch {
      // The choice then lasts until the page is closed.
    }
  }, []);
  const recheck = () => {
    if (fresh) read.reload();
    else setFresh(true);
    series.reload();
  };

  const checks = useMemo(
    () => new Map((status?.checks ?? []).map((check) => [check.key, check])),
    [status],
  );
  // What the data on screen is about, not what was just chosen: the old chart stays until the new one is there.
  const shownRange = data?.range ?? range;
  const span = useMemo<ChartSpan>(
    () => spanOf(data, shownRange),
    [data, shownRange],
  );
  const outages = useMemo(
    () => (data?.episodes.uptime ?? []).filter((e) => e.level === 'down'),
    [data],
  );
  const problems = (status?.checks ?? []).filter((c) => c.level !== 'ok');
  const level: SystemLevel = status?.level ?? 'ok';
  const ConclusionIcon = LEVEL_ICON[level];

  const detailAction = useMemo(
    () =>
      selected && !accessLoading && checks.get(selected.check)
        ? actionOf(checks.get(selected.check)!, routes, denied)
        : undefined,
    [selected, accessLoading, checks, routes, denied],
  );

  return (
    <SettingsModulePage
      title={t('systemStatus.title')}
      icon={undefined}
      layout='form'
      bare
    >
      <div className='flex flex-wrap items-center gap-x-4 gap-y-3'>
        <div className='min-w-0 basis-full sm:basis-0 sm:flex-1'>
          {status ? (
            <p
              role='status'
              data-level={level}
              className='flex min-w-0 items-center gap-2 text-lg font-semibold text-balance'
            >
              <ConclusionIcon
                aria-hidden
                className={cn('size-6 shrink-0', LEVEL_TEXT[level])}
              />
              <span className='min-w-0'>
                {problems.length
                  ? t('systemStatus.named', {
                      count: problems.length,
                      names: listNames(
                        problems.map((c) => t(`systemStatus.names.${c.key}`)),
                        i18n.language,
                      ),
                    })
                  : t('systemStatus.allGood')}
              </span>
            </p>
          ) : (
            <span className='text-lg font-semibold text-muted-foreground'>
              {t('systemStatus.checking')}
            </span>
          )}
        </div>
        <SegmentedButtons
          value={range}
          ariaLabel={t('systemStatus.range.label')}
          onChange={chooseRange}
          options={SYSTEM_RANGES.map((value) => ({
            value,
            label: t(`systemStatus.range.${value}`),
          }))}
        />
        <button
          type='button'
          onClick={recheck}
          disabled={read.loading}
          aria-label={t('systemStatus.recheck')}
          className={cn(buttonVariants(), 'shrink-0 pointer-coarse:min-h-11')}
        >
          <RefreshCw aria-hidden className='size-4' />
          {/* On a narrow screen the range and this button share a row: the label gives way to the icon. */}
          <span className='max-sm:sr-only'>{t('systemStatus.recheck')}</span>
        </button>
      </div>
      <SettingsError error={read.error} retry={read.reload} />
      {!status && !read.error ? <Loading /> : null}
      {status ? (
        <div className='flex flex-col gap-4' aria-busy={read.loading}>
          {problems.length ? (
            <Attention problems={problems} format={format} />
          ) : null}
          <Frame
            checks={checks}
            data={data}
            range={shownRange}
            span={span}
            outages={outages}
            onOpen={setSelected}
            format={format}
          />
        </div>
      ) : null}
      <RowDetail
        row={selected}
        check={selected ? checks.get(selected.check) : undefined}
        data={data}
        span={span}
        range={shownRange}
        outages={outages}
        action={detailAction}
        onClose={() => setSelected(undefined)}
      />
    </SettingsModulePage>
  );
}

/** What needs a look: why, since when, and the screen to deal with it; nothing at all when everything is good. */
function Attention({
  problems,
  format,
}: {
  readonly problems: readonly SystemCheck[];
  readonly format: Formatters;
}): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  return (
    <ul className='divide-y rounded-lg border bg-card'>
      {problems.map((check) => {
        const Icon = LEVEL_ICON[check.level];
        const action = loading ? undefined : actionOf(check, routes, denied);
        const name = t(`systemStatus.names.${check.key}`);
        return (
          <li
            key={check.key}
            data-check={check.key}
            data-level={check.level}
            className='flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3'
          >
            <div className='flex min-w-0 flex-1 items-start gap-2.5'>
              <Icon
                aria-hidden
                className={cn(
                  'mt-0.5 size-5 shrink-0',
                  LEVEL_TEXT[check.level],
                )}
              />
              <p className='min-w-0 text-sm text-pretty'>
                <span className='font-semibold'>
                  {t('systemStatus.nameColon', { name })}
                </span>{' '}
                {checkSentence(t, format, check)}
                {check.since ? (
                  <span className='whitespace-nowrap text-muted-foreground max-sm:block'>
                    {' '}
                    {t('systemStatus.since', {
                      time: format.dateTime(check.since),
                    })}
                  </span>
                ) : null}
              </p>
            </div>
            {action ? (
              <Link
                to={action.path}
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'self-start pointer-coarse:min-h-11 max-sm:ml-7 sm:self-center',
                )}
              >
                {t(action.label)}
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

const CHART_HEIGHT = 56;
const DAY_MS = 24 * 3_600_000;

/**
 * The frame of nine rows on one time axis. Moving the mouse over a chart, or holding a finger on it, draws one vertical
 * line through every row and each row says its number at that moment. The line moves by a style written straight to the
 * element and the numbers re-render only when the pointer crosses into another stretch, so the page never lags.
 */
function Frame({
  checks,
  data,
  range,
  span,
  outages,
  onOpen,
  format,
}: {
  readonly checks: ReadonlyMap<SystemCheckKey, SystemCheck>;
  readonly data: SystemSeries | undefined;
  readonly range: SystemRange;
  readonly span: ChartSpan;
  readonly outages: SystemSeries['episodes']['uptime'];
  readonly onOpen: (row: RowSpec) => void;
  readonly format: Formatters;
}): ReactElement {
  const { t } = useTranslation();
  const frameRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);
  const holdTimerRef = useRef<number | undefined>(undefined);
  const downAtRef = useRef<{ x: number; y: number } | undefined>(undefined);
  const justScrubbedRef = useRef(false);
  const [hover, setHover] = useState<{ at: number; fraction: number } | null>(
    null,
  );
  const step = data?.stepMs ?? 3_600_000;
  const collecting = useMemo(() => collectingSince(data), [data]);

  const leave = useCallback(() => {
    if (lineRef.current) lineRef.current.style.display = 'none';
    setHover(null);
  }, []);

  /** Puts the line at `clientX` when it is over the charts' column, and tells the rows which moment it is on. */
  const place = useCallback(
    (clientX: number) => {
      const frame = frameRef.current;
      const chart = frame?.querySelector<HTMLElement>('[data-chart]');
      if (!frame || !chart) return;
      const box = chart.getBoundingClientRect();
      const fraction = (clientX - box.left) / box.width;
      // A chart with no width (not laid out yet) has no moment under the pointer.
      if (!(box.width > 0) || !(fraction >= 0 && fraction <= 1)) {
        leave();
        return;
      }
      const line = lineRef.current;
      if (line) {
        line.style.display = 'block';
        line.style.left = `${clientX - frame.getBoundingClientRect().left}px`;
      }
      const at =
        Math.floor((span.from + fraction * (span.to - span.from)) / step) *
        step;
      // The same stretch again changes nothing, so the rows are not drawn again.
      setHover((current) =>
        current && current.at === at ? current : { at, fraction },
      );
    },
    [leave, span.from, span.to, step],
  );

  // A finger held on a chart scrubs it instead of scrolling: the browser may only be told so by a listener that is not
  // passive.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const stop = (event: TouchEvent) => {
      if (scrubbingRef.current && event.cancelable) event.preventDefault();
    };
    frame.addEventListener('touchmove', stop, { passive: false });
    return () => frame.removeEventListener('touchmove', stop);
  }, []);
  useEffect(() => () => window.clearTimeout(holdTimerRef.current), []);

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') {
      if (scrubbingRef.current) {
        place(event.clientX);
        return;
      }
      const start = downAtRef.current;
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10
      )
        window.clearTimeout(holdTimerRef.current);
      return;
    }
    place(event.clientX);
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') return;
    downAtRef.current = { x: event.clientX, y: event.clientY };
    window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      scrubbingRef.current = true;
      place(event.clientX);
    }, HOLD_MS);
  };
  const onPointerEnd = () => {
    window.clearTimeout(holdTimerRef.current);
    if (scrubbingRef.current) {
      // The lift of a hold is not a tap: it does not open a row.
      justScrubbedRef.current = true;
      window.setTimeout(() => {
        justScrubbedRef.current = false;
      }, 400);
      scrubbingRef.current = false;
      leave();
    }
  };
  const open = (row: RowSpec) => {
    if (!justScrubbedRef.current) onOpen(row);
  };

  return (
    <div
      ref={frameRef}
      data-slot='status-frame'
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'touch') leave();
      }}
      onContextMenu={(event) => {
        if (scrubbingRef.current || downAtRef.current) event.preventDefault();
      }}
      className='relative overflow-hidden rounded-lg border bg-card select-none [-webkit-touch-callout:none]'
    >
      <div className='grid sm:grid-cols-[13rem_1fr]'>
        <div className='hidden border-r sm:block' />
        <div className='border-b'>
          <TimeAxis range={range} span={span} format={format.tick} />
        </div>
      </div>
      {collecting !== undefined ? (
        <p className='border-b px-3 py-1 text-xs text-muted-foreground'>
          {t('systemStatus.collecting', {
            time: format.dateTime(collecting),
          })}
        </p>
      ) : null}
      {GROUPS.map((group) => (
        <section
          key={group.key}
          aria-label={t(`systemStatus.groups.${group.key}`)}
        >
          <h3 className='flex items-center gap-2 border-b bg-muted/50 px-3 py-1.5 text-sm font-semibold'>
            <IconTile icon={group.icon} tone={group.tone} size={24} />
            {t(`systemStatus.groups.${group.key}`)}
          </h3>
          {group.rows.map((row) => (
            <Row
              key={row.key}
              row={row}
              check={checks.get(row.check)}
              data={data}
              range={range}
              span={span}
              outages={outages}
              hover={hover}
              step={step}
              format={format}
              onOpen={open}
            />
          ))}
        </section>
      ))}
      <div
        ref={lineRef}
        aria-hidden
        className='pointer-events-none absolute inset-y-0 z-10 hidden w-px bg-foreground/40'
      />
    </div>
  );
}

function Row({
  row,
  check,
  data,
  range,
  span,
  outages,
  hover,
  step,
  format,
  onOpen,
}: {
  readonly row: RowSpec;
  readonly check: SystemCheck | undefined;
  readonly data: SystemSeries | undefined;
  readonly range: SystemRange;
  readonly span: ChartSpan;
  readonly outages: SystemSeries['episodes']['uptime'];
  readonly hover: { at: number; fraction: number } | null;
  readonly step: number;
  readonly format: Formatters;
  readonly onOpen: (row: RowSpec) => void;
}): ReactElement {
  const { t } = useTranslation();
  const name = t(`systemStatus.rows.${row.key}`);
  const summary = summaryOf(row, check, data);
  const unconnected = isUnconnected(check);
  const points = useMemo(
    () =>
      withCurrent(
        row,
        data?.series[row.series] ?? NONE,
        summary?.main.value,
        step,
        span.to,
      ),
    [row, data, summary?.main.value, step, span.to],
  );
  const point =
    hover && !unconnected
      ? row.kind === 'nightly'
        ? // A night is one column about its own moment: the hover reaches it from half a day either side.
          pointAt(points, DAY_MS, hover.at + DAY_MS / 2)
        : pointAt(points, step, hover.at)
      : undefined;
  const tip =
    hover && !unconnected
      ? t('systemStatus.tip', {
          time: format.dateTime(hover.at),
          value: point
            ? format.point(readingAt(row, point))
            : t('systemStatus.noNumber'),
        })
      : undefined;
  const keyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(row);
    }
  };
  return (
    <div
      role='button'
      tabIndex={0}
      data-row={row.key}
      data-level={check?.level}
      aria-label={name}
      onClick={() => onOpen(row)}
      onKeyDown={keyDown}
      className='grid cursor-pointer border-b outline-none last:border-b-0 hover:bg-hover/60 focus-visible:bg-hover/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:grid-cols-[13rem_1fr]'
    >
      <div className='grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 px-3 py-2 sm:grid-cols-[auto_1fr] sm:border-r'>
        <IconTile
          icon={row.icon}
          tone={row.tone}
          size={32}
          className='sm:row-span-2'
        />
        <span className='min-w-0 truncate text-sm font-medium'>{name}</span>
        <span className='flex min-w-0 items-baseline gap-2 whitespace-nowrap max-sm:justify-self-end'>
          <span className='text-base font-semibold tabular-nums'>
            {summary ? format.reading(summary.main) : '–'}
          </span>
          {summary?.sub ? (
            <span className='text-xs text-muted-foreground tabular-nums'>
              {format.reading(summary.sub)}
            </span>
          ) : null}
          {check ? (
            <span
              className={cn(
                'text-xs font-semibold',
                unconnected ? 'text-muted-foreground' : LEVEL_TEXT[check.level],
              )}
            >
              {unconnected
                ? t('systemStatus.notConnected')
                : t(`systemStatus.levels.${check.level}`)}
            </span>
          ) : null}
        </span>
      </div>
      <div data-chart className='relative min-w-0 touch-pan-y'>
        <RowChart
          row={row}
          points={points}
          stepMs={step}
          span={span}
          range={range}
          outages={outages}
          height={CHART_HEIGHT}
          empty={unconnected || !data}
          label={t('systemStatus.chartLabel', { name })}
        />
        {tip && hover ? (
          <span
            data-slot='status-tip'
            className={cn(
              'pointer-events-none absolute top-1 z-20 rounded-sm border bg-popover px-1.5 py-0.5 text-xs whitespace-nowrap text-popover-foreground tabular-nums shadow-sm',
              hover.fraction > 0.6 ? '-translate-x-full' : '',
            )}
            style={{
              left: `calc(${hover.fraction * 100}% ${hover.fraction > 0.6 ? '-' : '+'} 6px)`,
            }}
          >
            {tip}
          </span>
        ) : null}
      </div>
    </div>
  );
}

const NONE: SystemSeries['series']['uptime'] = [];
