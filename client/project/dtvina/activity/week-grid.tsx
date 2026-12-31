import { useTranslation } from '@nocobase/i18n/client';
import { Fragment, type ReactElement } from 'react';
import { cn } from 'cn';

import { TONE_CLASSES, toneOf } from '#components/tone';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { ActivityList, ActivityStatusBadge } from './activity-list.js';
import { byTime, isLate, isMorning, weekday } from './model.js';

const BANDS = ['morning', 'afternoon'] as const;
const COLUMNS = 'grid grid-cols-[4.5rem_repeat(7,minmax(0,1fr))]';

/**
 * Seven days side by side, the morning over the afternoon. Every piece of work is shown whole, for a week is where the day is
 * planned; on a phone the days stand under each other as in the list.
 */
export function WeekGrid({
  days,
  activities,
  onDay,
  onOpen,
}: {
  readonly days: readonly string[];
  readonly activities: readonly Activity[];
  readonly onDay: (day: string, count: number) => void;
  readonly onOpen: (activity: Activity) => void;
}): ReactElement {
  const { t } = useTranslation();
  const today = companyToday();
  const sorted = activities.toSorted(byTime);
  const on = (day: string): readonly Activity[] =>
    sorted.filter((one) => one.day === day);
  return (
    <>
      <div className='md:hidden'>
        {sorted.length ? (
          <ActivityList activities={sorted} onOpen={onOpen} />
        ) : (
          <p className='py-6 text-sm text-muted-foreground'>
            {t('dtvActivity.emptyRange')}
          </p>
        )}
      </div>
      <div
        data-slot='dtv-week'
        className={cn(
          COLUMNS,
          'overflow-hidden rounded-xl border bg-card max-md:hidden',
        )}
      >
        <div className='border-b bg-muted/40' />
        {days.map((day) => (
          <button
            key={day}
            type='button'
            aria-label={t('dtvActivity.dayLabel', {
              day: dayText(day),
              count: on(day).length,
            })}
            onClick={() => onDay(day, on(day).length)}
            className={cn(
              'grid min-w-0 gap-0.5 border-b border-l bg-muted/40 px-2 py-2 text-left text-12 text-muted-foreground outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
              day === today && 'text-primary',
            )}
          >
            <span className='truncate font-medium'>
              {t(`dtvActivity.weekdays.${weekday(day)}`)}
            </span>
            <span
              className={cn(
                'text-16 font-semibold tabular-nums',
                day !== today && 'text-foreground',
              )}
            >
              {day.slice(8)}/{day.slice(5, 7)}
            </span>
          </button>
        ))}
        {BANDS.map((band) => (
          <Fragment key={band}>
            <div className='border-b px-2 py-2 text-12 font-medium text-muted-foreground'>
              {t(`dtvActivity.bands.${band}`)}
            </div>
            {days.map((day) => (
              <div
                key={day}
                data-day={day}
                className={cn(
                  'flex min-h-36 min-w-0 flex-col gap-1 border-b border-l p-1',
                  day === today && 'bg-primary/5',
                )}
              >
                {on(day)
                  .filter((one) => isMorning(one) === (band === 'morning'))
                  .map((one) => (
                    <button
                      key={one.id}
                      type='button'
                      title={`${one.salesUserName}\n${one.content}`}
                      onClick={() => onOpen(one)}
                      className={cn(
                        'grid min-w-0 gap-0.5 rounded-md border px-1.5 py-1 text-left text-12 outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                        one.status === 'planned'
                          ? cn(
                              TONE_CLASSES[toneOf(one.salesUserId)].soft,
                              TONE_CLASSES[toneOf(one.salesUserId)].border,
                            )
                          : 'border-transparent bg-muted text-muted-foreground',
                        isLate(one, today) && 'border-(--status-warning)',
                      )}
                    >
                      <span
                        className={cn(
                          'font-medium break-words',
                          one.status === 'cancelled' && 'line-through',
                        )}
                      >
                        <span className='tabular-nums'>{one.time}</span>{' '}
                        {one.customerName}
                      </span>
                      <span className='truncate'>
                        {t(`dtvActivity.kinds.${one.kind}`)}
                      </span>
                      {one.status === 'planned' &&
                      !isLate(one, today) ? null : (
                        <span>
                          <ActivityStatusBadge activity={one} />
                        </span>
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </>
  );
}
