import { useTranslation } from '@nocobase/i18n/client';
import { CalendarDays, Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { ActivityList } from './activity-list.js';
import { ActivityDialogs } from './dialogs.js';
import { ACTIVITIES, newPlan, type ActivityBox } from './model.js';

/** The work with one customer, latest first. */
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
