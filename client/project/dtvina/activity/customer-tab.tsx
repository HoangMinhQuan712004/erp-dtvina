import { useTranslation } from '@nocobase/i18n/client';
import { CalendarDays, Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { dayText } from '#lib/day-text';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { ActivityList } from './activity-list.js';
import { ActivityDialogs } from './dialogs.js';
import {
  ACTIVITIES,
  customerFigures,
  newPlan,
  type ActivityBox,
} from './model.js';

/** How often somebody dealt with the customer, when they last met, and what is next. */
function Figures({
  activities,
  onOpen,
}: {
  readonly activities: readonly Activity[];
  readonly onOpen: (activity: Activity) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { times, met, longAgo, next } = customerFigures(activities);
  const word = (key: string): string => t(`dtvActivity.figures.${key}`);
  return (
    <dl
      data-slot='dtv-customer-figures'
      className='grid gap-3 rounded-lg border bg-card p-3 text-sm sm:grid-cols-3'
    >
      <div className='min-w-0'>
        <dt className='text-13 text-muted-foreground'>{word('times')}</dt>
        <dd className='text-16 font-semibold tabular-nums'>{times}</dd>
      </div>
      <div className='min-w-0'>
        <dt className='text-13 text-muted-foreground'>{word('met')}</dt>
        <dd
          className={cn(
            'text-16 font-semibold tabular-nums',
            longAgo && 'text-destructive',
          )}
        >
          {met ? dayText(met) : word('never')}
          {met && longAgo ? (
            <span className='block text-13 font-normal'>{word('longAgo')}</span>
          ) : null}
        </dd>
      </div>
      <div className='min-w-0'>
        <dt className='text-13 text-muted-foreground'>{word('next')}</dt>
        <dd className='text-16 font-semibold tabular-nums'>
          {next ? (
            <button
              type='button'
              className='text-left text-primary hover:underline pointer-coarse:min-h-11'
              onClick={() => onOpen(next)}
            >
              {dayText(next.day)}, {next.time}
              <span className='block text-13 font-normal'>
                {t(`dtvActivity.kinds.${next.kind}`)}
              </span>
            </button>
          ) : (
            word('none')
          )}
        </dd>
      </div>
    </dl>
  );
}

/** The work with one customer: what it comes to, then each piece, latest first. */
export function CustomerActivitiesTab({
  customerId,
  customerName,
  canAdd,
}: {
  readonly customerId: string;
  readonly customerName: string;
  readonly canAdd: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [box, setBox] = useState<ActivityBox>();
  const read = useListData<{ data: readonly Activity[] }>(
    buildListPath(ACTIVITIES, { customerId }),
    { keepPreviousData: true, scopes: [ACTIVITIES] },
  );
  const activities = read.data?.data;
  return (
    <div className='grid gap-4 py-2'>
      {activities ? (
        <Figures
          activities={activities}
          onOpen={(activity) => setBox({ view: 'detail', activity })}
        />
      ) : null}
      {canAdd ? (
        <Button
          type='button'
          className='justify-self-start pointer-coarse:min-h-11'
          onClick={() =>
            setBox({
              view: 'plan',
              draft: newPlan({ customerId, customerName }),
            })
          }
        >
          <Plus aria-hidden />
          {t('dtvActivity.newTitle')}
        </Button>
      ) : null}
      {activities ? (
        activities.length ? (
          <ActivityList
            activities={activities}
            showCustomer={false}
            onOpen={(activity) => setBox({ view: 'detail', activity })}
          />
        ) : (
          <EmptyState
            icon={CalendarDays}
            tone='orange'
            title={t('dtvActivity.emptyCustomer')}
          />
        )
      ) : read.error ? (
        <p className='text-sm text-muted-foreground'>
          {t('dtvActivity.loadFailed')}
        </p>
      ) : (
        <Skeleton className='h-32 w-full' />
      )}
      <ActivityDialogs
        box={box}
        onBox={setBox}
        activities={activities ?? []}
        canAdd={canAdd}
      />
    </div>
  );
}
