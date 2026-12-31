import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { TONE_CLASSES, toneOf } from '#components/tone';
import { companyToday } from '#lib/company-day';
import { dayOf } from '#lib/day-format';
import { dayText } from '#lib/day-text';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { byTime, isLate, monthDays, standingOf } from './model.js';

const WEEK = [0, 1, 2, 3, 4, 5, 6] as const;
/** What a day gone by comes to; a plan nobody updated stands out. */
const PAST = ['done', 'late', 'cancelled'] as const;
/** Cards of a day to come; the rest are counted. */
const CARDS = 3;
/** The weekend is narrower where there is room for words, as in the demo. */
const COLUMNS =
  'grid grid-cols-7 sm:grid-cols-[repeat(5,minmax(0,1fr))_repeat(2,minmax(0,0.7fr))]';

/**
 * A month in whole weeks. From 640px a day gone by says how many were done and how many nobody updated, and a day to come names its
 * first pieces of work in the colour of who is in charge; on a phone a day shows how many there are. The day opens them.
 */
export function MonthGrid({
  month,
  activities,
  onDay,
  onOpen,
}: {
  readonly month: string;
  readonly activities: readonly Activity[];
  readonly onDay: (day: string, count: number) => void;
  readonly onOpen: (activity: Activity) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const days = monthDays(month);
  // "T2" to "CN": the page starts on a Monday.
  const narrow = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' });
  const shortDays = days.slice(0, 7).map((day) => narrow.format(dayOf(day)));
  const today = companyToday();
  const sorted = activities.toSorted(byTime);
  return (
    <div
      data-slot='dtv-month'
      className='overflow-hidden rounded-xl border bg-card'
    >
      <div className={cn(COLUMNS, 'border-b bg-muted/40')}>
        {WEEK.map((at) => (
          <div
            key={at}
            className='truncate px-1 py-2 text-center text-12 font-medium text-muted-foreground sm:px-3 sm:text-left'
          >
            <span className='sm:hidden'>{shortDays[at]}</span>
            <span className='max-sm:hidden'>
              {t(`dtvActivity.weekdays.${at}`)}
            </span>
          </div>
        ))}
      </div>
      <div className={COLUMNS}>
        {days.map((day) => {
          const work = sorted.filter((one) => one.day === day);
          const past = day < today;
          const shown = past ? [] : work.slice(0, CARDS);
          const late = work.some((one) => isLate(one, today));
          return (
            <div
              key={day}
              data-day={day}
              className={cn(
                'relative flex min-h-16 min-w-0 flex-col gap-1 border-r border-b p-1 sm:min-h-28 sm:p-1.5',
                '[&:nth-child(7n)]:border-r-0',
                day === today && 'bg-primary/5',
              )}
            >
              <button
                type='button'
                aria-label={t('dtvActivity.dayLabel', {
                  day: dayText(day),
                  count: work.length,
                })}
                onClick={() => onDay(day, work.length)}
                className='absolute inset-0 outline-none hover:bg-hover/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset'
              />
              <span
                aria-hidden
                className={cn(
                  'pointer-events-none relative grid h-6 min-w-6 place-items-center self-start rounded-full px-1.5 text-13 tabular-nums max-sm:self-center',
                  day === today
                    ? 'bg-primary font-semibold text-primary-foreground'
                    : day.slice(0, 7) === month
                      ? 'font-medium'
                      : 'text-muted-foreground/60',
                )}
              >
                {Number(day.slice(8))}
              </span>
              {work.length ? (
                <span
                  aria-hidden
                  className={cn(
                    'pointer-events-none relative self-center rounded-full px-1.5 text-12 font-semibold tabular-nums sm:hidden',
                    late
                      ? 'bg-(--status-warning-background) text-(--status-warning)'
                      : 'bg-primary/10 text-primary',
                  )}
                >
                  {work.length}
                </span>
              ) : null}
              {past
                ? PAST.map((standing) => {
                    const count = work.filter(
                      (one) => standingOf(one, today) === standing,
                    ).length;
                    return count ? (
                      <span
                        key={standing}
                        className={cn(
                          'pointer-events-none relative truncate rounded-md px-1.5 py-0.5 text-12 max-sm:hidden',
                          standing === 'late'
                            ? 'bg-(--status-warning-background) font-medium text-(--status-warning)'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {t(`dtvActivity.past.${standing}`, { count })}
                      </span>
                    ) : null;
                  })
                : null}
              {shown.map((one) => (
                <button
                  key={one.id}
                  type='button'
                  title={`${one.time} ${t(`dtvActivity.kinds.${one.kind}`)}, ${one.customerName}\n${one.salesUserName}\n${one.content}`}
                  onClick={() => onOpen(one)}
                  className={cn(
                    'relative flex min-w-0 items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-left text-12 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:hidden',
                    one.status === 'planned'
                      ? cn(
                          TONE_CLASSES[toneOf(one.salesUserId)].soft,
                          TONE_CLASSES[toneOf(one.salesUserId)].border,
                        )
                      : 'border-transparent bg-muted text-muted-foreground',
                    one.status === 'cancelled' && 'line-through',
                    isLate(one, today) && 'border-(--status-warning)',
                  )}
                >
                  <span className='shrink-0 tabular-nums'>{one.time}</span>
                  <span className='truncate font-medium'>
                    {one.customerName}
                  </span>
                </button>
              ))}
              {!past && work.length > shown.length ? (
                <span
                  aria-hidden
                  className='pointer-events-none relative px-1.5 text-12 text-primary max-sm:hidden'
                >
                  {t('dtvActivity.more', { count: work.length - shown.length })}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
