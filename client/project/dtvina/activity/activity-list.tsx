import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { StatusBadge } from '#components/status-badge';
import { dayText } from '#lib/day-text';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { isLate, KIND_ICONS, weekday } from './model.js';

/** Planned, done, cancelled; a plan whose day went by without a result says so. */
export function ActivityStatusBadge({
  activity,
}: {
  readonly activity: Activity;
}): ReactElement {
  const { t } = useTranslation();
  if (isLate(activity))
    return (
      <StatusBadge size='sm' tone='warning'>
        {t('dtvActivity.late')}
      </StatusBadge>
    );
  return (
    <StatusBadge
      size='sm'
      tone={
        activity.status === 'done'
          ? 'success'
          : activity.status === 'planned'
            ? 'info'
            : 'neutral'
      }
    >
      {t(`dtvActivity.statuses.${activity.status}`)}
    </StatusBadge>
  );
}

/** Work under the day it is on, in the order given. One press opens it. */
export function ActivityList({
  activities,
  onOpen,
  showDay = true,
  showCustomer = true,
}: {
  readonly activities: readonly Activity[];
  readonly onOpen: (activity: Activity) => void;
  /** Off where the title says the day already. */
  readonly showDay?: boolean;
  /** Off in the customer's own tab. */
  readonly showCustomer?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const days = [...new Set(activities.map((one) => one.day))];
  return (
    <div data-slot='dtv-activity-list' className='grid gap-4'>
      {days.map((day) => (
        <section key={day} className='grid gap-1.5'>
          {showDay ? (
            <h3 className='text-13 font-semibold text-muted-foreground'>
              {t(`dtvActivity.weekdays.${weekday(day)}`)}, {dayText(day)}
            </h3>
          ) : null}
          <ul className='divide-y rounded-lg border bg-card'>
            {activities
              .filter((one) => one.day === day)
              .map((one) => {
                const Icon = KIND_ICONS[one.kind];
                return (
                  <li key={one.id}>
                    <button
                      type='button'
                      onClick={() => onOpen(one)}
                      className='flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
                    >
                      <span className='w-11 shrink-0 font-semibold tabular-nums'>
                        {one.time}
                      </span>
                      <Icon
                        aria-hidden
                        className='mt-0.5 size-4 shrink-0 text-muted-foreground'
                      />
                      <span className='grid min-w-0 flex-1 gap-0.5'>
                        <span
                          className={cn(
                            'font-medium break-words',
                            one.status === 'cancelled' &&
                              'text-muted-foreground line-through',
                          )}
                        >
                          {t(`dtvActivity.kinds.${one.kind}`)}
                          {showCustomer ? `, ${one.customerName}` : ''}
                        </span>
                        <span className='line-clamp-2 break-words'>
                          {one.content}
                        </span>
                        {one.result ? (
                          <span className='line-clamp-2 break-words text-muted-foreground'>
                            {t('dtvActivity.fields.result')}: {one.result}
                          </span>
                        ) : null}
                        <span className='text-13 text-muted-foreground'>
                          {[one.salesUserName, one.place]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </span>
                      <span className='shrink-0'>
                        <ActivityStatusBadge activity={one} />
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}
