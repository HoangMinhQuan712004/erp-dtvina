import { cn } from 'cn';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  TriangleAlert,
} from 'lucide-react';
import type { CSSProperties, ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { SCOPES } from '../order/use-order-next.js';
import {
  addDays,
  barOf,
  daysFrom,
  lanesOf,
  mondayOf,
  rightNow,
  rowsOf,
  SPANS,
  VIEWS,
  weekday,
  type Bar,
  type Board,
  type BoardRow,
  type BoardWork,
  type Span,
  type View,
} from './board-model.js';
import { planHref } from './model.js';
import { PaperLink } from './refs.js';
import { usePlanWords } from './words.js';

/** The width of a day, so that a week fills the page and a month scrolls. */
const DAY_WIDTH: Readonly<Record<Span, number>> = {
  '7': 120,
  '14': 72,
  '30': 44,
};
const LANE = 30;
const LABEL = 'sticky left-0 z-10 w-40 shrink-0 border-r bg-card sm:w-52';

const placed = ({ left, width }: Bar, lane: number): CSSProperties => ({
  left: `${left * 100}%`,
  width: `max(${width * 100}%, 6px)`,
  top: lane * LANE + 4,
  height: LANE - 6,
});

const toneOf = ({ late, status }: BoardWork): string =>
  status === 'completed'
    ? 'border-(--status-success)/40 bg-(--status-success-background) text-(--status-success)'
    : late
      ? 'border-destructive/50 bg-destructive/15 text-destructive'
      : status === 'inProgress'
        ? 'border-primary bg-primary text-primary-foreground'
        : 'border-primary/40 bg-primary/15 text-foreground';

/**
 * "Lịch sản xuất": the operations of the unfinished work orders over the days, by order or by machine. It is read only: a bar opens
 * its work order, where its hours are changed.
 */
export function CalendarTab({
  view,
  span,
  from,
  onChange,
}: {
  readonly view: View;
  readonly span: Span;
  /** The first day; empty for the Monday of this week. */
  readonly from: string;
  readonly onChange: (
    values: Readonly<Partial<Record<'view' | 'span' | 'from', string>>>,
  ) => void;
}): ReactElement {
  const { words, moment } = usePlanWords();
  const today = companyToday();
  const first = from || mondayOf(today);
  const count = Number(span);
  const last = addDays(first, count - 1);
  const read = useListData<{ data: Board }>(
    buildListPath('dtv/plan/board', { from: first, to: last }),
    { keepPreviousData: true, scopes: SCOPES },
  );
  const board = read.data?.data;
  const days = daysFrom(first, count);
  const rows = board ? rowsOf(board, view) : [];
  const width = DAY_WIDTH[span] * count;
  const now = barOf(
    { from: rightNow(), to: '9999-12-31T00:00:00.000Z' },
    first,
    count,
  );
  const past = today > last;

  const step = (label: string, to: string, icon: ReactElement) => (
    <Button
      type='button'
      variant='outline'
      size='icon'
      className='pointer-coarse:size-11'
      aria-label={label}
      onClick={() => onChange({ from: to })}
    >
      {icon}
    </Button>
  );
  const bar = (work: BoardWork, lane: number): ReactElement | null => {
    const at = barOf(work, first, count);
    if (!at) return null;
    const name =
      view === 'order'
        ? work.operationName
        : `${work.number ?? ''} ${work.operationName}`;
    const said = [
      work.number ?? '',
      work.operationName,
      words('calendar.hours', {
        from: moment(work.from),
        to: moment(work.to),
      }),
      ...(work.person ? [work.person] : []),
      ...(work.late ? [words('calendar.late')] : []),
      ...(work.clash ? [words('calendar.clash')] : []),
    ].join(', ');
    return (
      <Link
        key={`${work.orderId}:${work.place}`}
        to={`${WORK_ORDER_PATH}/${encodeURIComponent(work.orderId)}`}
        aria-label={said}
        title={said}
        data-late={work.late || undefined}
        data-clash={work.clash || undefined}
        style={placed(at, lane)}
        className={cn(
          'absolute flex items-center gap-1 overflow-hidden rounded-md border px-1.5 text-12 whitespace-nowrap hover:z-10 hover:shadow-sm',
          toneOf(work),
          work.clash && 'border-2 border-dashed border-destructive',
        )}
      >
        {work.clash ? (
          <TriangleAlert aria-hidden className='size-3 shrink-0' />
        ) : null}
        <span className='truncate'>{name}</span>
      </Link>
    );
  };
  const label = ({ order, station }: BoardRow): ReactElement =>
    order ? (
      <>
        <PaperLink to={planHref(order.orderId)}>{order.number ?? ''}</PaperLink>
        <span className='block truncate text-13' title={order.itemName}>
          {order.itemName}
        </span>
        <span
          className={cn(
            'block text-13',
            order.late ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {order.end
            ? words('works.due', { date: dayText(order.end) })
            : words('works.noDay')}
        </span>
      </>
    ) : (
      <b className='block text-sm font-medium break-words'>
        {station ? station.name : words('calendar.noMachine')}
      </b>
    );
  const row = (one: BoardRow): ReactElement => {
    const lanes = lanesOf(one.works);
    const height = Math.max(...lanes.map((lane) => lane + 1), 1) * LANE + 4;
    return (
      <li key={one.key} className='flex border-b last:border-b-0'>
        <div className={cn(LABEL, 'px-3 py-2')}>{label(one)}</div>
        <div
          className='relative shrink-0 grow'
          style={{ width, minHeight: Math.max(height, one.order ? 68 : 40) }}
        >
          <Columns days={days} today={today} />
          {one.blocks.map((block) => {
            const at = barOf(block, first, count);
            const said = words(`calendar.${block.kind}`, {
              machine: block.machine,
            });
            return at ? (
              <span
                key={`${block.kind}:${block.from}`}
                role='img'
                aria-label={said}
                title={said}
                data-block={block.kind}
                className='absolute inset-y-0 overflow-hidden border-x border-tone-slate-border bg-tone-slate-surface px-1 pt-0.5 text-12 whitespace-nowrap text-tone-slate-foreground'
                style={{
                  left: `${at.left * 100}%`,
                  width: `${at.width * 100}%`,
                }}
              >
                {words(`calendar.${block.kind}Short`)}
              </span>
            ) : null;
          })}
          {one.works.map((work, index) => bar(work, lanes[index]))}
          {now && !past && first <= today ? (
            <i
              aria-hidden
              data-slot='dtv-plan-now'
              className='absolute inset-y-0 w-0.5 bg-destructive'
              style={{ left: `${now.left * 100}%` }}
            />
          ) : null}
        </div>
      </li>
    );
  };
  return (
    <div className='grid gap-3'>
      <div className='flex flex-wrap items-center gap-2'>
        <SegmentedButtons
          ariaLabel={words('calendar.view')}
          value={view}
          options={VIEWS.map((value) => ({
            value,
            label: words(`calendar.views.${value}`),
          }))}
          onChange={(next) => onChange({ view: next })}
        />
        <SegmentedButtons
          ariaLabel={words('calendar.span')}
          value={span}
          options={SPANS.map((value) => ({
            value,
            label: words(`calendar.spans.${value}`),
          }))}
          onChange={(next) => onChange({ span: next })}
        />
        <div className='flex items-center gap-1'>
          {step(
            words('calendar.before'),
            addDays(first, -count),
            <ChevronLeft />,
          )}
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            onClick={() => onChange({ from: '' })}
          >
            {words('calendar.today')}
          </Button>
          {step(
            words('calendar.after'),
            addDays(first, count),
            <ChevronRight />,
          )}
        </div>
        <span className='text-sm font-medium tabular-nums'>
          {dayText(first)} – {dayText(last)}
        </span>
      </div>
      {board?.unplanned.length ? (
        <p className='text-13 text-pretty text-tone-amber-foreground'>
          {words('calendar.unplanned', { count: board.unplanned.length })}{' '}
          {board.unplanned.slice(0, 8).map((order, index) => (
            <span key={order.id}>
              {index ? ', ' : ''}
              <PaperLink to={planHref(order.id)}>
                {order.number ?? ''}
              </PaperLink>
            </span>
          ))}
          {board.unplanned.length > 8 ? '…' : ''}
        </p>
      ) : null}
      {!board ? (
        read.error ? (
          <p role='alert' className='py-6 text-sm text-destructive'>
            {words('readFailed')}
          </p>
        ) : (
          <Skeleton className='h-64 w-full' />
        )
      ) : !rows.length ? (
        <EmptyState
          icon={CalendarRange}
          tone='violet'
          title={words('calendar.empty')}
        />
      ) : (
        <div className='overflow-x-auto rounded-lg border bg-card'>
          <div className='min-w-max'>
            <div className='flex border-b'>
              <div className={cn(LABEL, 'px-3 py-2 text-13 font-medium')}>
                {words(`calendar.views.${view}`)}
              </div>
              <div className='flex shrink-0 grow' style={{ width }}>
                {days.map((day) => (
                  <span
                    key={day}
                    aria-current={day === today ? 'date' : undefined}
                    className={cn(
                      'flex-1 border-l py-1 text-center text-12 tabular-nums first:border-l-0',
                      weekday(day) === 0 && 'bg-muted text-muted-foreground',
                      day === today && 'font-semibold text-destructive',
                    )}
                  >
                    {words(`calendar.weekdays.${weekday(day)}`)}
                    <br />
                    {day.slice(8)}/{day.slice(5, 7)}
                  </span>
                ))}
              </div>
            </div>
            <ul>{rows.map(row)}</ul>
          </div>
        </div>
      )}
      <ul className='flex flex-wrap gap-x-5 gap-y-1 text-13 text-muted-foreground'>
        {(
          [
            ['planned', 'border-primary/40 bg-primary/15'],
            ['running', 'border-primary bg-primary'],
            ['late', 'border-destructive/50 bg-destructive/15'],
            ['clash', 'border-2 border-dashed border-destructive'],
            ['stopped', 'border-tone-slate-border bg-tone-slate-surface'],
          ] as const
        ).map(([key, look]) => (
          <li key={key} className='flex items-center gap-1.5'>
            <i aria-hidden className={cn('h-3 w-5 rounded-sm border', look)} />
            {words(`calendar.legend.${key}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The days behind the bars of a row: the lines between them, and Sunday when nobody works. */
function Columns({
  days,
  today,
}: {
  readonly days: readonly string[];
  readonly today: string;
}): ReactElement {
  return (
    <div aria-hidden className='absolute inset-0 flex'>
      {days.map((day) => (
        <i
          key={day}
          className={cn(
            'flex-1 border-l first:border-l-0',
            weekday(day) === 0 && 'bg-muted',
            day === today && 'bg-destructive/5',
          )}
        />
      ))}
    </div>
  );
}
