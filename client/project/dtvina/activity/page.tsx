import { useTranslation } from '@nocobase/i18n/client';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { ChoiceCombobox } from '#components/choice-combobox';
import { DatePicker } from '#components/date-picker';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import {
  ACTIVITY_KINDS,
  type Activity,
} from '../../../../server/project/dtvina/activity/kinds.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ActivityTable } from './activity-table.js';
import { ActivityDialogs } from './dialogs.js';
import {
  ACTIVITIES,
  activitiesShown,
  addDays,
  addMonths,
  byTime,
  monthDays,
  newPlan,
  standingOf,
  STANDINGS,
  weekDays,
  type ActivityBox,
  type Standing,
} from './model.js';
import { MonthGrid } from './month-grid.js';
import { WeekGrid } from './week-grid.js';

const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u;
const VIEWS = ['month', 'week', 'list'] as const;
/** As many as the server answers at once (`server/project/dtvina/activity/service.ts`). */
const MOST = 1000;

/**
 * Lịch làm việc: the work with customers in a month, in a week by morning and afternoon, or as a list between two days. The view
 * and its days stay in the address.
 */
export default function ActivityPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const canAdd = useDocumentCan('customer', 'update').can;
  const [box, setBox] = useState<ActivityBox>();
  const [kind, setKind] = useState('');
  const [person, setPerson] = useState('');
  const [standing, setStanding] = useState('');
  const [q, setQ] = useState('');
  const today = companyToday();
  const asked = (name: string, shape: RegExp, usual: string): string => {
    const value = params.get(name) ?? '';
    return shape.test(value) ? value : usual;
  };
  const view = VIEWS.find((one) => one === params.get('view')) ?? 'month';
  const thisMonth = today.slice(0, 7);
  const month = asked('month', MONTH, thisMonth);
  const thisWeek = weekDays(today);
  const week = weekDays(asked('week', DAY, today));
  const from = asked('from', DAY, `${thisMonth}-01`);
  const to = asked('to', DAY, addDays(`${addMonths(thisMonth, 1)}-01`, -1));
  const go = (name: string, value: string): void =>
    setParams(
      (held) => {
        const next = new URLSearchParams(held);
        next.set(name, value);
        return next;
      },
      { replace: true },
    );
  const move = (count: number): void =>
    view === 'month'
      ? go('month', addMonths(month, count))
      : go('week', addDays(week[0], 7 * count));

  const days =
    view === 'month' ? monthDays(month) : view === 'week' ? week : [from, to];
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
  // The words and the status are asked in the list only; elsewhere nothing says that some are left out.
  const shown = activitiesShown(all, {
    kind,
    person,
    standing: view === 'list' ? standing : '',
    q: view === 'list' ? q : '',
  });
  const own =
    view === 'month' ? shown.filter((one) => one.day.startsWith(month)) : shown;
  const count = (one: Standing): number =>
    own.filter((held) => standingOf(held, today) === one).length;
  const add = (day?: string): void =>
    setBox({ view: 'plan', draft: newPlan(day ? { day } : {}) });
  const onDay = (day: string, held: number): void => {
    if (held) setBox({ view: 'day', day });
    else if (canAdd) add(day);
  };
  const onOpen = (activity: Activity): void =>
    setBox({ view: 'detail', activity });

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
          options={VIEWS.map((value) => ({
            value,
            label: t(`dtvActivity.views.${value}`),
          }))}
          onChange={(next) => go('view', next)}
        />
        {view === 'list' ? (
          <>
            <DatePicker
              className='w-full sm:w-44'
              value={from}
              label={t('dtvActivity.from')}
              prefix={t('dtvActivity.from')}
              clearable={false}
              onChange={(value) => go('from', value)}
            />
            <DatePicker
              className='w-full sm:w-44'
              value={to}
              label={t('dtvActivity.to')}
              prefix={t('dtvActivity.to')}
              clearable={false}
              onChange={(value) => go('to', value)}
            />
          </>
        ) : (
          <div className='flex items-center gap-1'>
            <Button
              type='button'
              variant='outline'
              size='icon'
              className='pointer-coarse:size-11'
              aria-label={t(`dtvActivity.before.${view}`)}
              onClick={() => move(-1)}
            >
              <ChevronLeft />
            </Button>
            <h2 className='min-w-32 text-center text-16 font-semibold'>
              {view === 'month'
                ? t('dtvActivity.month', {
                    month: Number(month.slice(5)),
                    year: month.slice(0, 4),
                  })
                : t('dtvActivity.week', {
                    from: dayText(week[0]),
                    to: dayText(week[6]),
                  })}
            </h2>
            <Button
              type='button'
              variant='outline'
              size='icon'
              className='pointer-coarse:size-11'
              aria-label={t(`dtvActivity.after.${view}`)}
              onClick={() => move(1)}
            >
              <ChevronRight />
            </Button>
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11'
              disabled={
                view === 'month' ? month === thisMonth : week[0] === thisWeek[0]
              }
              onClick={() =>
                view === 'month' ? go('month', thisMonth) : go('week', today)
              }
            >
              {t(`dtvActivity.now.${view}`)}
            </Button>
          </div>
        )}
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
        {view === 'list' ? (
          <div className='grid w-full gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]'>
            <Input
              type='search'
              aria-label={t('dtvActivity.search')}
              placeholder={t('dtvActivity.search')}
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            <ChoiceCombobox
              label={t('dtvActivity.fields.status')}
              value={standing}
              options={[
                { value: '', label: t('dtvActivity.allStatuses') },
                ...STANDINGS.map((value) => ({
                  value,
                  label:
                    value === 'late'
                      ? t('dtvActivity.late')
                      : t(`dtvActivity.statuses.${value}`),
                })),
              ]}
              onChange={setStanding}
            />
          </div>
        ) : null}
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
            {count('late') ? (
              <span className='font-medium text-(--status-warning)'>
                {', '}
                {t('dtvActivity.past.late', { count: count('late') })}
              </span>
            ) : null}
          </p>
          {all.length >= MOST ? (
            <p role='status' className='text-13 text-(--status-warning)'>
              {t('dtvActivity.tooMany', { count: MOST })}
            </p>
          ) : null}
          {view === 'month' ? (
            <MonthGrid
              month={month}
              activities={shown}
              onDay={onDay}
              onOpen={onOpen}
            />
          ) : view === 'week' ? (
            <WeekGrid
              days={week}
              activities={shown}
              onDay={onDay}
              onOpen={onOpen}
            />
          ) : own.length ? (
            <ActivityTable activities={own.toSorted(byTime)} onOpen={onOpen} />
          ) : (
            <EmptyState
              icon={CalendarDays}
              tone='orange'
              title={t('dtvActivity.emptyRange')}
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
