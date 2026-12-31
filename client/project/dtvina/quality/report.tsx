/**
 * Báo cáo lỗi: how many defects the inspections of a period found, what they are measured against and where they come from. A part
 * of any drawing that is pressed keeps only its defects in the table below.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  Ban,
  ChartColumn,
  Layers,
  Percent,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';

import type { DefectReport } from '../../../../server/project/dtvina/quality/report.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { formats, type Formats } from '../../../pages/reports/model.js';
import {
  FIRST_PERIOD,
  PERIODS,
  spanOf,
  type Period,
  type Span,
} from '../overview/model.js';
import { PeriodPicker } from '../period-picker.js';
import { DefectTable } from './defect-table.js';
import { INSPECTION } from './model.js';
import {
  byMonth,
  isKind,
  pareto,
  picked,
  SEVERAL,
  sumOf,
  tally,
  totalsOf,
  type Chosen,
  type Tally,
  type View,
} from './report-model.js';
import { useDefectWords } from './use-defect-words.js';

const load = () => import('./report-charts.js');
const ParetoChart = lazy(() =>
  load().then((module) => ({ default: module.ParetoChart })),
);
const DefectMonthsChart = lazy(() =>
  load().then((module) => ({ default: module.DefectMonthsChart })),
);

/** Bars of one list; the rest is in the table. */
const BARS = 8;
/** Work orders held back that are named; all of them are counted. */
const NAMED = 6;

export default function DefectReportPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const asked = params.get('period');
  const period = PERIODS.find((one) => one === asked) ?? FIRST_PERIOD;
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const span = spanOf(period, companyToday(), from, to);
  const read = useListData<{ data: DefectReport }>(
    buildListPath('dtv/inspections/report', {
      from: span?.from,
      to: span?.to,
    }),
    {
      active: Boolean(span),
      keepPreviousData: true,
      scopes: [
        `documents/${INSPECTION}`,
        'documents/manufactureEntry',
        'documents/workOrder',
      ],
    },
  );
  const report = read.data?.data;
  const set = (next: {
    readonly period: Period;
    readonly from?: string;
    readonly to?: string;
  }): void =>
    setParams(
      Object.fromEntries(Object.entries(next).filter(([, value]) => value)),
      { replace: true },
    );
  return (
    <PageContainer className='space-y-4' data-slot='dtv-defect-report'>
      <PageHeader
        title={t('dtvInspection.report.title')}
        icon={ChartColumn}
        tone='amber'
      />
      <PeriodPicker
        period={period}
        from={from}
        to={to}
        span={span}
        onChange={set}
      />
      {!span ? (
        <p role='alert' className='text-sm text-destructive'>
          {t('dtvOverview.period.wrong')}
        </p>
      ) : read.error && !report ? (
        <EmptyState
          icon={ChartColumn}
          tone='amber'
          title={t('dtvInspection.report.failed')}
          action={
            <Button type='button' variant='outline' onClick={read.reload}>
              {t('dtvInspection.report.retry')}
            </Button>
          }
        />
      ) : report ? (
        // Another period begins with nothing pressed.
        <Figures key={`${span.from} ${span.to}`} report={report} span={span} />
      ) : (
        <Skeleton className='h-96 w-full rounded-xl' />
      )}
    </PageContainer>
  );
}

function Figures({
  report,
  span,
}: {
  readonly report: DefectReport;
  readonly span: Span;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const fmt = useMemo(() => formats(i18n.language), [i18n.language]);
  const kinds = useDefectWords();
  const [pick, setPick] = useState<Chosen>();
  const { defects, withCustomers, made, blocked } = report;
  const totals = totalsOf(report);
  const word = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvInspection.report.${key}`, values ?? {});

  /** The name of a group in words: a kind, a month, or what has no name. */
  const nameOf = (by: View, { id, name }: Omit<Tally, 'qty'>): string => {
    if (by === 'kind') return isKind(id) ? kinds.kind(id) : id;
    if (by === 'month') return `${id.slice(5)}/${id.slice(0, 4)}`;
    if (id === SEVERAL) return word('several');
    return name || word(`unknown.${by}`);
  };
  const groups = (by: View): readonly Tally[] =>
    tally(defects, by).map((one) => ({ ...one, name: nameOf(by, one) }));
  const toggle = (by: View, id: string): void =>
    setPick(pick?.by === by && pick.id === id ? undefined : { by, id });
  const rows = picked(defects, pick);
  const pickedName =
    pick &&
    nameOf(
      pick.by,
      tally(rows, pick.by).find(({ id }) => id === pick.id) ?? {
        id: pick.id,
        name: '',
      },
    );
  const kindRows = pareto(defects).map((one) => ({
    ...one,
    name: nameOf('kind', one),
  }));
  const months = byMonth(defects, span);
  const bars = (by: View): ReactElement => (
    <Card title={word(`by.${by}`)}>
      <Bars
        groups={groups(by)}
        fmt={fmt}
        chosen={pick?.by === by ? pick.id : undefined}
        onPick={(id) => toggle(by, id)}
      />
    </Card>
  );
  return (
    <div className='@container space-y-4'>
      {report.more ? (
        <p role='status' className='text-sm text-(--status-warning)'>
          {word('more')}
        </p>
      ) : null}
      <div className='grid grid-cols-1 gap-3 @[34rem]:grid-cols-2 @[60rem]:grid-cols-4'>
        <Figure
          icon={TriangleAlert}
          tone='rose'
          label={word('cases')}
          value={fmt.number(totals.cases)}
          hint={word('waiting', { count: totals.waiting })}
        />
        <Figure
          icon={Layers}
          tone='orange'
          label={word('pieces')}
          value={fmt.number(totals.pieces)}
          hint={totals.late ? word('late', { count: totals.late }) : ''}
        />
        <Figure
          icon={Percent}
          tone='violet'
          label={word('rate')}
          value={totals.rate === null ? '–' : fmt.percent(totals.rate)}
          hint={
            made === null
              ? word('madeHidden')
              : totals.rate === null
                ? word('madeNone')
                : word('made', {
                    made: fmt.number(made),
                    defects: fmt.number(totals.pieces),
                  })
          }
        />
        <Figure
          icon={Ban}
          tone='amber'
          label={word('blocked')}
          value={fmt.number(blocked.length)}
          hint={
            blocked.length ? (
              <span className='flex flex-wrap gap-x-3'>
                {blocked.slice(0, NAMED).map((order) => (
                  <Link
                    key={order.id}
                    to={`${WORK_ORDER_PATH}/${encodeURIComponent(order.id)}`}
                    title={order.inspectionNumber}
                    className='font-medium text-primary tabular-nums hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                  >
                    {order.number}
                  </Link>
                ))}
                {blocked.length > NAMED
                  ? word('others', { count: blocked.length - NAMED })
                  : null}
              </span>
            ) : (
              word('blockedNone')
            )
          }
        />
      </div>
      {!defects.length ? (
        <EmptyState icon={ChartColumn} tone='amber' title={word('empty')} />
      ) : (
        <>
          <div className='grid gap-4 @[60rem]:grid-cols-2'>
            <Card title={word('by.kind')} note={word('paretoNote')}>
              {kindRows.length ? (
                <Suspense fallback={<Skeleton className='h-64 w-full' />}>
                  <ParetoChart
                    rows={kindRows}
                    label={word('by.kind')}
                    words={{ qty: word('pieces'), upTo: word('upTo') }}
                    number={fmt.number}
                    percent={fmt.percent}
                    onPick={(id) => toggle('kind', id)}
                  />
                </Suspense>
              ) : null}
              <ul className='mt-2 divide-y text-sm'>
                {kindRows.map((one) => (
                  <li key={one.id}>
                    <PickRow
                      chosen={pick?.by === 'kind' && pick.id === one.id}
                      onPick={() => toggle('kind', one.id)}
                    >
                      <span className='min-w-0 flex-1'>{one.name}</span>
                      <span className='font-medium tabular-nums'>
                        {fmt.number(one.qty)}
                      </span>
                      <span className='w-16 text-right text-muted-foreground tabular-nums'>
                        {fmt.percent(one.share)}
                      </span>
                    </PickRow>
                  </li>
                ))}
                {totals.late ? (
                  <li>
                    <PickRow
                      chosen={pick?.by === 'kind' && pick.id === 'overdue'}
                      onPick={() => toggle('kind', 'overdue')}
                    >
                      <span className='min-w-0 flex-1'>
                        {kinds.kind('overdue')}
                      </span>
                      <span className='text-muted-foreground'>
                        {word('lateRow', { count: totals.late })}
                      </span>
                    </PickRow>
                  </li>
                ) : null}
              </ul>
            </Card>
            <Card title={word('by.month')}>
              <Suspense fallback={<Skeleton className='h-64 w-full' />}>
                <DefectMonthsChart
                  months={months}
                  label={word('by.month')}
                  word={word('pieces')}
                  number={fmt.number}
                  onPick={(id) => toggle('month', id)}
                />
              </Suspense>
            </Card>
          </div>
          <div
            className={cn(
              'grid gap-4',
              withCustomers ? '@[60rem]:grid-cols-3' : '@[60rem]:grid-cols-2',
            )}
          >
            {bars('item')}
            {bars('operation')}
            {withCustomers ? bars('customer') : null}
          </div>
          <section className='space-y-2' aria-label={word('table')}>
            <div className='flex min-h-9 flex-wrap items-center gap-2'>
              <h2 className='font-heading font-semibold'>{word('table')}</h2>
              {pick ? (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  aria-label={word('clear', { name: pickedName })}
                  onClick={() => setPick(undefined)}
                >
                  {pickedName}
                  <X aria-hidden />
                </Button>
              ) : (
                <span className='text-sm text-muted-foreground'>
                  {word('pickHint')}
                </span>
              )}
            </div>
            <DefectTable
              rows={rows}
              withCustomers={withCustomers}
              sum={sumOf(rows)}
            />
          </section>
        </>
      )}
    </div>
  );
}

function Figure({
  icon,
  tone,
  label,
  value,
  hint,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly label: string;
  readonly value: string;
  readonly hint: ReactNode;
}): ReactElement {
  return (
    <div className='flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-3'>
      <span className='flex items-center gap-2 text-sm text-muted-foreground'>
        <IconTile icon={icon} tone={tone} size={24} />
        <span className='min-w-0'>{label}</span>
      </span>
      <span className='font-heading text-xl leading-8 font-semibold tracking-tight tabular-nums'>
        {value}
      </span>
      <span className='min-h-4 text-xs text-muted-foreground'>{hint}</span>
    </div>
  );
}

function Card({
  title,
  note,
  children,
}: {
  readonly title: string;
  readonly note?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section
      aria-label={title}
      className='min-w-0 rounded-xl border bg-card p-4'
    >
      <h2 className='font-heading font-semibold'>{title}</h2>
      {note ? <p className='text-xs text-muted-foreground'>{note}</p> : null}
      <div className='mt-3'>{children}</div>
    </section>
  );
}

function PickRow({
  chosen,
  onPick,
  children,
}: {
  readonly chosen: boolean;
  readonly onPick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type='button'
      aria-pressed={chosen}
      onClick={onPick}
      className={cn(
        'flex w-full items-center gap-3 rounded-md px-1.5 py-1.5 text-left outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11',
        chosen && 'bg-primary/10',
      )}
    >
      {children}
    </button>
  );
}

/** The groups with a bar each, the most first. */
function Bars({
  groups,
  fmt,
  chosen,
  onPick,
}: {
  readonly groups: readonly Tally[];
  readonly fmt: Formats;
  readonly chosen: string | undefined;
  readonly onPick: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  if (!groups.length)
    return (
      <p className='py-6 text-center text-sm text-muted-foreground'>
        {t('dtvInspection.report.noPieces')}
      </p>
    );
  return (
    <ul className='space-y-1 text-sm'>
      {groups.slice(0, BARS).map(({ id, name, qty }) => (
        <li key={id}>
          <PickRow chosen={chosen === id} onPick={() => onPick(id)}>
            <span className='grid min-w-0 flex-1 gap-1'>
              <span className='flex items-baseline justify-between gap-3'>
                <span className='min-w-0 truncate' title={name}>
                  {name}
                </span>
                <span className='shrink-0 font-medium tabular-nums'>
                  {fmt.number(qty)}
                </span>
              </span>
              <span
                aria-hidden
                className='block h-2 rounded-r-sm bg-tone-orange'
                style={{
                  width: `${Math.max((qty / groups[0].qty) * 100, 1)}%`,
                }}
              />
            </span>
          </PickRow>
        </li>
      ))}
    </ul>
  );
}
