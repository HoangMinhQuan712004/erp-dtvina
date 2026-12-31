import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { dayText } from '#lib/day-text';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { ActivityList, ActivityStatusBadge } from './activity-list.js';
import { isLate, minutesIn } from './model.js';

const NUMBER = 'text-right tabular-nums';

/** Danh sách: a row for each piece of work and what they come to; on a phone the days with their work, under the same sums. */
export function ActivityTable({
  activities,
  onOpen,
}: {
  readonly activities: readonly Activity[];
  readonly onOpen: (activity: Activity) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const field = (name: string): string => t(`dtvActivity.fields.${name}`);
  const sum = new Intl.NumberFormat(i18n.language).format(
    minutesIn(activities),
  );
  const count = t('dtvActivity.sum', { count: activities.length });
  return (
    <>
      <div className='grid gap-3 md:hidden'>
        <p className='text-sm font-medium'>
          {count}, {t('dtvActivity.sumMinutes', { minutes: sum })}
        </p>
        <ActivityList activities={activities} onOpen={onOpen} />
      </div>
      <div className='hidden rounded-lg border bg-card md:block'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{field('code')}</TableHead>
              <TableHead>{field('day')}</TableHead>
              <TableHead>{field('time')}</TableHead>
              <TableHead>{field('customerId')}</TableHead>
              <TableHead>{field('salesUserId')}</TableHead>
              <TableHead>{field('kind')}</TableHead>
              <TableHead>{field('content')}</TableHead>
              <TableHead className={NUMBER}>
                {t('dtvActivity.shortMinutes')}
              </TableHead>
              <TableHead>{field('status')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {activities.map((one) => (
              <TableRow
                key={one.id}
                className='cursor-pointer'
                onClick={() => onOpen(one)}
              >
                <TableCell
                  className={cn(
                    isLate(one) &&
                      'shadow-[inset_3px_0_0_var(--status-warning)]',
                  )}
                >
                  <button
                    type='button'
                    className='font-medium text-primary tabular-nums hover:underline pointer-coarse:min-h-11'
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpen(one);
                    }}
                  >
                    {one.code}
                  </button>
                </TableCell>
                <TableCell className='tabular-nums'>
                  {dayText(one.day)}
                </TableCell>
                <TableCell className='tabular-nums'>{one.time}</TableCell>
                <TableCell className='min-w-36 whitespace-normal'>
                  {one.customerName}
                </TableCell>
                <TableCell className='min-w-32 whitespace-normal'>
                  {one.salesUserName}
                </TableCell>
                <TableCell>{t(`dtvActivity.kinds.${one.kind}`)}</TableCell>
                <TableCell className='min-w-52 whitespace-normal'>
                  <span className='line-clamp-2 break-words'>
                    {one.content}
                  </span>
                  {one.result ? (
                    <span className='line-clamp-2 text-13 break-words text-muted-foreground'>
                      {field('result')}: {one.result}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className={NUMBER}>{one.minutes}</TableCell>
                <TableCell>
                  <ActivityStatusBadge activity={one} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={7}>{count}</TableCell>
              <TableCell className={NUMBER}>{sum}</TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </>
  );
}
