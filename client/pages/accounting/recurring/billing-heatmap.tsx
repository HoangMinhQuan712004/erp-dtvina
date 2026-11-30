import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';

import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../catalogs/form-model.js';

/** One day of the heatmap, as `get_billing_heatmap` returns it (`GET accounting/subscriptions/:id/heatmap`). */
interface Cell {
  readonly date: string;
  readonly status: Status;
  readonly invoice?: string | null;
  readonly amount?: number;
  readonly periodStart?: string | null;
}

const STATUSES = [
  'paid',
  'unpaid',
  'overdue',
  'cancelled',
  'refunded',
  'planned',
] as const;
type Status = (typeof STATUSES)[number];

/** subscription.js 141 to 148: each state its own colour, taken from the application's status tokens. */
const COLOURS: Readonly<Record<Status, string>> = {
  paid: 'var(--status-pay-paid)',
  unpaid: 'var(--status-pay-unpaid)',
  overdue: 'var(--status-returned)',
  cancelled: 'var(--status-cancelled)',
  refunded: 'var(--status-pay-return)',
  planned: 'color-mix(in oklab, var(--status-draft) 38%, transparent)',
};

const SQUARE = 12;
const GAP = 3;

/** The weekday of `2026-12-01` as 0 (Sunday) to 6, the row of its square. */
const weekdayOf = (date: string): number =>
  new Date(`${date}T00:00:00Z`).getUTCDay();

/**
 * "Lịch sử thanh toán" of a subscription (ERPNext's `render_billing_heatmap`): a calendar of twelve months from the first day of the
 * month it starts in, a square for each day, painted by the state of the billing period the day falls in. A planned day outside
 * the subscription's own span stays blank (subscription.js 188 to 195). Squares are columns of weeks, Sunday on top, as frappe-charts
 * draws them; the box scrolls sideways at a narrow width. Each square says its day, state and invoice in its title.
 */
export function BillingHeatmap({
  subscriptionId,
  startDate,
  endDate,
  invoiceNumbers,
}: {
  readonly subscriptionId: string;
  readonly startDate: string;
  readonly endDate: string;
  /** The invoice numbers by id, for the text of a square. */
  readonly invoiceNumbers: ReadonlyMap<string, string | null>;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const read = useListData<{ data: Cell[] }>(
    `accounting/subscriptions/${encodeURIComponent(subscriptionId)}/heatmap`,
    { scopes: ['documents/subscription'] },
  );
  const cells = useMemo(() => read.data?.data ?? [], [read.data]);
  // The calendar is about 800px wide, wider than a phone: the page never scrolls sideways for it, only this frame does, and it says so
  // (a hint under it, the edge faded where more follows) while the calendar does not fit (docs: components.md, "Luật 390").
  const frameRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState<{
    readonly start: boolean;
    readonly end: boolean;
  }>({
    start: false,
    end: false,
  });
  const loaded = cells.length > 0;
  useEffect(() => {
    const node = frameRef.current;
    if (!node) return undefined;
    const measure = (): void =>
      setMore({
        start: node.scrollLeft > 1,
        end: node.scrollLeft + node.clientWidth < node.scrollWidth - 1,
      });
    measure();
    node.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      node.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [loaded]);
  const painted = useMemo(
    () =>
      cells.map((cell) => {
        const outside =
          cell.status === 'planned' &&
          ((startDate && cell.date < startDate) ||
            (endDate && cell.date > endDate));
        return { ...cell, outside: Boolean(outside) };
      }),
    [cells, startDate, endDate],
  );
  if (!painted.length) return null;
  const lead = weekdayOf(painted[0].date);
  const weeks = Math.ceil((lead + painted.length) / 7);
  const months = new Map<number, string>();
  for (const [index, cell] of painted.entries())
    if (cell.date.endsWith('-01') || index === 0)
      months.set(
        Math.floor((lead + index) / 7),
        new Intl.DateTimeFormat(i18n.language, {
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(`${cell.date}T00:00:00Z`)),
      );
  const counted = STATUSES.map((status) => ({
    status,
    days: painted.filter((cell) => cell.status === status && !cell.outside)
      .length,
  }));
  const text = (cell: (typeof painted)[number]): string => {
    const day = dayText(cell.date);
    if (cell.outside) return `${day}, ${t('accounting.recurring.subscription.heatmap.outside')}`;
    const state = t(`accounting.recurring.subscription.heatmap.status.${cell.status}`);
    if (!cell.invoice) return `${day}, ${state}`;
    const number = invoiceNumbers.get(cell.invoice);
    const named = number
      ? t('accounting.recurring.subscription.heatmap.invoice', { number })
      : t('accounting.recurring.subscription.heatmap.draft');
    return `${day}, ${state}, ${named}, ${formatAmount(String(cell.amount ?? 0), i18n.language)}`;
  };
  return (
    <section
      data-slot='billing-heatmap'
      aria-label={t('accounting.recurring.subscription.heatmap.title')}
      className='flex w-full max-w-full min-w-0 flex-col gap-2 rounded-lg border bg-card p-3'
    >
      <h3 className='text-sm font-medium'>
        {t('accounting.recurring.subscription.heatmap.title')}
      </h3>
      <div
        ref={frameRef}
        data-scroller
        data-scroll-x={more.start || more.end ? 'true' : undefined}
        className='max-w-full min-w-0 touch-pan-x overflow-x-auto overscroll-x-contain pb-1'
        style={{
          maskImage:
            more.start || more.end
              ? `linear-gradient(to right, ${more.start ? 'transparent, #000 24px' : '#000, #000'}, ${more.end ? '#000 calc(100% - 24px), transparent' : '#000, #000'})`
              : undefined,
        }}
      >
        <div
          role='img'
          aria-label={`${t('accounting.recurring.subscription.heatmap.aria')}: ${counted
            .filter((item) => item.days)
            .map(
              (item) =>
                `${t(`accounting.recurring.subscription.heatmap.status.${item.status}`)} ${item.days}`,
            )
            .join(', ')}`}
          className='grid w-max'
          style={{
            gridTemplateColumns: `repeat(${weeks}, ${SQUARE}px)`,
            columnGap: GAP,
            rowGap: 2,
          }}
        >
          {Array.from({ length: weeks }, (_, week) => (
            <span
              key={`m${week}`}
              aria-hidden
              className='whitespace-nowrap text-[11px] leading-none text-muted-foreground'
              style={{ gridColumn: week + 1, gridRow: 1 }}
            >
              {months.get(week) ?? ''}
            </span>
          ))}
          {painted.map((cell, index) => {
            const at = lead + index;
            return (
              <span
                key={cell.date}
                title={text(cell)}
                data-status={cell.outside ? 'outside' : cell.status}
                className='rounded-[2px] bg-muted'
                style={{
                  gridColumn: Math.floor(at / 7) + 1,
                  gridRow: (at % 7) + 2,
                  width: SQUARE,
                  height: SQUARE,
                  ...(cell.outside ? {} : { background: COLOURS[cell.status] }),
                }}
              />
            );
          })}
        </div>
      </div>
      {more.start || more.end ? (
        <p className='text-xs text-muted-foreground'>
          {t('accounting.recurring.subscription.heatmap.scrollHint')}
        </p>
      ) : null}
      <ul className='flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground'>
        {STATUSES.map((status) => (
          <li key={status} className='inline-flex items-center gap-1.5'>
            <span
              aria-hidden
              className='inline-block size-3 rounded-[2px]'
              style={{ background: COLOURS[status] }}
            />
            {t(`accounting.recurring.subscription.heatmap.status.${status}`)}
          </li>
        ))}
      </ul>
    </section>
  );
}
