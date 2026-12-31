import { useTranslation } from '@nocobase/i18n/client';
import { CalendarDays, Plus } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import {
  ConfirmDialog,
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import {
  ACTIVITY_PAPERS,
  type Activity,
  type ActivityPaper,
} from '../../../../server/project/dtvina/activity/kinds.js';
import {
  ORDER_PATH,
  QUOTATION_PATH,
} from '../../../pages/sales/selling/config.js';
import { CONTRACT_PATH } from '../contract/model.js';
import { AddFiles } from '../record-files.js';
import { ActivityList, ActivityStatusBadge } from './activity-list.js';
import { DoneDialog } from './done-dialog.js';
import { ActivityFiles, FilesDialog } from './files.js';
import {
  byTime,
  KIND_ICONS,
  newPlan,
  nextPlan,
  planOf,
  weekday,
  type ActivityBox,
} from './model.js';
import { PlanDialog } from './plan-dialog.js';
import { useActivityWrite } from './use-activity-write.js';

const PAPER_PATHS: Readonly<Record<ActivityPaper, string>> = {
  quotation: QUOTATION_PATH,
  salesOrder: ORDER_PATH,
  contract: CONTRACT_PATH,
};

interface BoxProps {
  readonly onBox: (box: ActivityBox | undefined) => void;
}

function CancelDialog({
  activity,
  onBox,
}: BoxProps & { readonly activity: Activity }): ReactElement {
  const { t } = useTranslation();
  const { busy, error, write } = useActivityWrite();
  return (
    <ConfirmDialog
      onClose={() => onBox(undefined)}
      title={t('dtvActivity.cancelTitle')}
      description={t('dtvActivity.cancelText', {
        customer: activity.customerName,
        day: dayText(activity.day),
      })}
      error={error}
      busy={busy}
      confirmLabel={t('dtvActivity.cancel')}
      cancelLabel={t('dtvActivity.keep')}
      onConfirm={() =>
        void write(
          `/${encodeURIComponent(activity.id)}/cancel`,
          'POST',
          {},
          'dtvActivity.cancelled',
        ).then((saved) => {
          if (saved) onBox(undefined);
        })
      }
    />
  );
}

function DetailDialog({
  activity,
  onBox,
}: BoxProps & { readonly activity: Activity }): ReactElement {
  const { t } = useTranslation();
  const open = activity.status === 'planned' && activity.canEdit;
  const field = (name: string): string => t(`dtvActivity.fields.${name}`);
  const facts: readonly (readonly [string, ReactNode])[] = [
    [
      field('day'),
      `${t(`dtvActivity.weekdays.${weekday(activity.day)}`)}, ${dayText(activity.day)}, ${activity.time}`,
    ],
    [
      field('minutes'),
      activity.minutes === null ? null : String(activity.minutes),
    ],
    [field('place'), activity.place],
    [field('salesUserId'), activity.salesUserName],
    [field('content'), activity.content],
    ...ACTIVITY_PAPERS.map((paper): readonly [string, ReactNode] => {
      const held = activity.papers[paper];
      return [
        t(`dtvActivity.papers.${paper}`),
        held?.number ? (
          <Link
            to={`${PAPER_PATHS[paper]}/${encodeURIComponent(held.id)}`}
            className='font-medium text-primary hover:underline'
          >
            {held.number}
          </Link>
        ) : null,
      ];
    }),
    [field('result'), activity.result],
    [field('nextStep'), activity.nextStep],
    [field('nextDay'), activity.nextDay ? dayText(activity.nextDay) : null],
  ];
  return (
    <FormDialog
      open
      onClose={() => onBox(undefined)}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={KIND_ICONS[activity.kind]} tone='orange' />}
          eyebrow={`${activity.code}, ${t(`dtvActivity.kinds.${activity.kind}`)}`}
          title={activity.customerName}
          meta={<ActivityStatusBadge activity={activity} />}
        />
      }
      footer={
        open ? (
          <OverlayFooter
            cleanText=' '
            cancelLabel={t('actions.close')}
            primary={{
              label: t('dtvActivity.markDone'),
              onClick: () => onBox({ view: 'done', activity }),
            }}
          />
        ) : (
          <OverlayFooter
            cleanText=' '
            hideCancel
            primary={{
              label: t('actions.close'),
              onClick: () => onBox(undefined),
              quiet: true,
            }}
          />
        )
      }
    >
      <dl className='grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm'>
        {facts.map(([name, value]) =>
          value ? (
            <div key={name} className='contents'>
              <dt className='text-muted-foreground'>{name}</dt>
              <dd className='break-words whitespace-pre-wrap'>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      <ActivityFiles activity={activity} />
      {activity.canEdit ? (
        <div className='mt-4 flex flex-wrap gap-2'>
          {open ? (
            <>
              <Button
                type='button'
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={() =>
                  onBox({
                    view: 'plan',
                    draft: planOf(activity),
                    id: activity.id,
                    canPlan: activity.canPlan,
                  })
                }
              >
                {t('dtvActivity.edit')}
              </Button>
              <Button
                type='button'
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={() => onBox({ view: 'cancel', activity })}
              >
                {t('dtvActivity.cancel')}
              </Button>
            </>
          ) : activity.canPlan ? (
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={() =>
                onBox({ view: 'plan', draft: nextPlan(activity), next: true })
              }
            >
              <Plus aria-hidden />
              {t('dtvActivity.nextTitle')}
            </Button>
          ) : null}
          <AddFiles
            busy={false}
            onFiles={(files) =>
              onBox({ view: 'files', activity, files, back: true })
            }
          />
        </div>
      ) : null}
    </FormDialog>
  );
}

function DayDialog({
  day,
  activities,
  canAdd,
  onBox,
}: BoxProps & {
  readonly day: string;
  readonly activities: readonly Activity[];
  readonly canAdd: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <FormDialog
      open
      onClose={() => onBox(undefined)}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={CalendarDays} tone='orange' />}
          title={`${t(`dtvActivity.weekdays.${weekday(day)}`)}, ${dayText(day)}`}
        />
      }
      footer={
        <OverlayFooter
          cleanText=' '
          hideCancel={!canAdd}
          cancelLabel={t('actions.close')}
          primary={
            canAdd
              ? {
                  label: t('dtvActivity.addOnDay'),
                  onClick: () =>
                    onBox({ view: 'plan', draft: newPlan({ day }) }),
                }
              : {
                  label: t('actions.close'),
                  onClick: () => onBox(undefined),
                  quiet: true,
                }
          }
        />
      }
    >
      <ActivityList
        activities={activities
          .filter((one) => one.day === day)
          .toSorted(byTime)}
        showDay={false}
        onOpen={(activity) => onBox({ view: 'detail', activity })}
      />
    </FormDialog>
  );
}

/** Every box of the calendar, one at a time; a box may lead to the next. */
export function ActivityDialogs({
  box,
  onBox,
  activities,
  canAdd,
}: BoxProps & {
  readonly box: ActivityBox | undefined;
  readonly activities: readonly Activity[];
  readonly canAdd: boolean;
}): ReactElement | null {
  switch (box?.view) {
    case 'day':
      return (
        <DayDialog
          day={box.day}
          activities={activities}
          canAdd={canAdd}
          onBox={onBox}
        />
      );
    case 'detail':
      return <DetailDialog activity={box.activity} onBox={onBox} />;
    case 'done':
      return <DoneDialog activity={box.activity} onBox={onBox} />;
    case 'files':
      return <FilesDialog box={box} onBox={onBox} />;
    case 'cancel':
      return <CancelDialog activity={box.activity} onBox={onBox} />;
    case 'plan':
      return <PlanDialog box={box} onBox={onBox} />;
    default:
      return null;
  }
}
