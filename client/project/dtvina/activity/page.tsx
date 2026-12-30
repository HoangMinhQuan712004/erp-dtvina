import { useTranslation } from '@nocobase/i18n/client';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { ChoiceCombobox } from '#components/choice-combobox';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';

import {
  ACTIVITY_KINDS,
  type Activity,
} from '../../../../server/project/dtvina/activity/kinds.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ActivityList } from './activity-list.js';
import { ActivityDialogs } from './dialogs.js';
import {
  ACTIVITIES,
  addMonths,
  byTime,
  monthDays,
  newPlan,
  type ActivityBox,
} from './model.js';
import { MonthGrid } from './month-grid.js';

const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;

/** Lịch làm việc: a month of work with customers, as a calendar or as a list. The month and the view stay in the address. */
export default function ActivityPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const canAdd = useDocumentCan('customer', 'update').can;
  const [box, setBox] = useState<ActivityBox>();
  const [kind, setKind] = useState('');
  const [person, setPerson] = useState('');
  const thisMonth = companyToday().slice(0, 7);
  const asked = params.get('month') ?? '';
  const month = MONTH.test(asked) ? asked : thisMonth;
  const view = params.get('view') === 'list' ? 'list' : 'month';
  const go = (name: string, value: string): void =>
    setParams(
      (held) => {
        const next = new URLSearchParams(held);
        next.set(name, value);
        return next;
      },
      { replace: true },
    );

  const days = monthDays(month);
  const read = useListData<{ data: readonly Activity[] }>(
    buildListPath(ACTIVITIES, { from: days[0], to: days.at(-1) }),
    { keepPreviousData: true, scopes: [ACTIVITIES] },
  );
  const all = read.data?.data ?? [];
  const people = [
    ...new Map(
      all.map((one): [string, string] => [one.salesUserId, one.salesUserName]),
    ),
  ].map(([value, label]) => ({ value, label }));
  const shown = all.filter(
    (one) =>
      (!kind || one.kind === kind) && (!person || one.salesUserId === person),
  );
  const own = shown.filter((one) => one.day.startsWith(month));
  const count = (status: Activity['status']): number =>
    own.filter((one) => one.status === status).length;
  const add = (day?: string): void =>
    setBox({ view: 'plan', draft: newPlan(day ? { day } : {}) });

  return (
    <PageContainer>
      <PageHeader
        title={t('dtvActivity.title')}
        icon={CalendarDays}
        tone='orange'
        primaryAction={
          canAdd
            ? {
                label: t('dtvActivity.newTitle'),
                icon: Plus,
                onClick: () => add(),
              }
            : undefined
        }
      />
      <div className='flex flex-wrap items-center gap-2'>
        <SegmentedButtons
          ariaLabel={t('dtvActivity.view')}
          value={view}
          options={[
            { value: 'month', label: t('dtvActivity.views.month') },
            { value: 'list', label: t('dtvActivity.views.list') },
          ]}
          onChange={(next) => go('view', next)}
        />
        <div className='flex items-center gap-1'>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='pointer-coarse:size-11'
            aria-label={t('dtvActivity.before')}
            onClick={() => go('month', addMonths(month, -1))}
          >
            <ChevronLeft />
          </Button>
          <h2 className='min-w-32 text-center text-16 font-semibold'>
            {t('dtvActivity.month', {
              month: Number(month.slice(5)),
              year: month.slice(0, 4),
            })}
          </h2>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='pointer-coarse:size-11'
            aria-label={t('dtvActivity.after')}
            onClick={() => go('month', addMonths(month, 1))}
          >
            <ChevronRight />
          </Button>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={month === thisMonth}
            onClick={() => go('month', thisMonth)}
          >
            {t('dtvActivity.today')}
          </Button>
        </div>
        <div className='grid w-full grid-cols-2 gap-2 sm:ml-auto sm:w-96'>
          <ChoiceCombobox
            label={t('dtvActivity.fields.kind')}
            value={kind}
            options={[
              { value: '', label: t('dtvActivity.allKinds') },
              ...ACTIVITY_KINDS.map((one) => ({
                value: one,
                label: t(`dtvActivity.kinds.${one}`),
              })),
            ]}
            onChange={setKind}
          />
          <ChoiceCombobox
            label={t('dtvActivity.fields.salesUserId')}
            value={person}
            options={[
              { value: '', label: t('dtvActivity.allPeople') },
              ...people,
            ]}
            onChange={setPerson}
          />
        </div>
      </div>
      {read.data === undefined ? (
        read.error ? (
          <EmptyState
            icon={CalendarDays}
            tone='orange'
            title={t('dtvActivity.loadFailed')}
            action={
              <Button type='button' variant='outline' onClick={read.reload}>
                {t('dtvActivity.retry')}
              </Button>
            }
          />
        ) : (
          <Skeleton className='h-96 w-full' />
        )
      ) : (
        <>
          <p className='text-13 text-muted-foreground'>
            {t('dtvActivity.summary', {
              planned: count('planned'),
              done: count('done'),
            })}
          </p>
          {view === 'month' ? (
            <MonthGrid
              month={month}
              activities={shown}
              onDay={(day, held) => {
                if (held) setBox({ view: 'day', day });
                else if (canAdd) add(day);
              }}
              onOpen={(activity) => setBox({ view: 'detail', activity })}
            />
          ) : own.length ? (
            <ActivityList
              activities={own.toSorted(byTime)}
              onOpen={(activity) => setBox({ view: 'detail', activity })}
            />
          ) : (
            <EmptyState
              icon={CalendarDays}
              tone='orange'
              title={t('dtvActivity.empty')}
            />
          )}
        </>
      )}
      <ActivityDialogs
        box={box}
        onBox={setBox}
        activities={shown}
        canAdd={canAdd}
      />
    </PageContainer>
  );
}
