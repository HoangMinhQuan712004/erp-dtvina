import { useTranslation } from '@nocobase/i18n/client';
import { Building2, CalendarDays, Plus, UserRound } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { ChoiceCombobox } from '#components/choice-combobox';
import { DatePicker } from '#components/date-picker';
import {
  ConfirmDialog,
  FormDialog,
  FormField,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { TimeInput } from '#components/time-input';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import {
  ACTIVITY_KINDS,
  type Activity,
} from '../../../../server/project/dtvina/activity/kinds.js';
import { ActivityList, ActivityStatusBadge } from './activity-list.js';
import {
  ACTIVITIES,
  byTime,
  KIND_ICONS,
  newPlan,
  nextPlan,
  planOf,
  weekday,
  type ActivityBox,
  type PlanDraft,
} from './model.js';
import { useActivityWrite } from './use-activity-write.js';

interface BoxProps {
  readonly onBox: (box: ActivityBox | undefined) => void;
}

function Refusal({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement | null {
  return children ? (
    <Alert variant='destructive'>
      <AlertTitle>{children}</AlertTitle>
    </Alert>
  ) : null;
}

function PlanDialog({
  box,
  onBox,
}: BoxProps & {
  readonly box: Extract<ActivityBox, { view: 'plan' }>;
}): ReactElement {
  const { t } = useTranslation();
  const { busy, error, write } = useActivityWrite();
  const [draft, setDraft] = useState<PlanDraft>(box.draft);
  const [tried, setTried] = useState(false);
  const set = (next: Partial<PlanDraft>): void =>
    setDraft((held) => ({ ...held, ...next }));
  const label = (field: string): string => t(`dtvActivity.fields.${field}`);
  const missing = (empty: boolean): string | undefined =>
    tried && empty ? t('dtvActivity.required') : undefined;
  const noContent = !draft.content.trim();

  async function save(): Promise<void> {
    setTried(true);
    if (!draft.customerId || !draft.day || !draft.time || noContent) return;
    const saved = await write(
      box.id ? `/${encodeURIComponent(box.id)}` : '',
      box.id ? 'PATCH' : 'POST',
      {
        customerId: draft.customerId,
        salesUserId: draft.salesUserId,
        kind: draft.kind,
        day: draft.day,
        time: draft.time,
        place: draft.place,
        content: draft.content,
      },
      'dtvActivity.saved',
    );
    if (saved) onBox(undefined);
  }

  return (
    <FormDialog
      open
      onClose={() => onBox(undefined)}
      size='md'
      busy={busy}
      dirty={draft !== box.draft}
      header={
        <OverlayHeader
          lead={<TileLead icon={CalendarDays} tone='orange' />}
          title={t(
            box.id
              ? 'dtvActivity.editTitle'
              : box.next
                ? 'dtvActivity.nextTitle'
                : 'dtvActivity.newTitle',
          )}
        />
      }
      footer={
        <OverlayFooter
          cleanText=' '
          cancelLabel={box.next ? t('dtvActivity.skipNext') : undefined}
          primary={{
            label: t('dtvActivity.save'),
            onClick: () => void save(),
            busy,
          }}
        />
      }
    >
      <div className='grid grid-cols-2 items-start gap-4'>
        <div className='col-span-2 empty:hidden'>
          <Refusal>{error}</Refusal>
        </div>
        <FormField
          id='dtv-act-customer'
          className='col-span-2'
          label={label('customerId')}
          required
          error={missing(!draft.customerId)}
        >
          <CatalogPicker
            id='dtv-act-customer'
            label={label('customerId')}
            noun={t('dtvActivity.customerNoun')}
            source={`${ACTIVITIES}/customers`}
            icon={Building2}
            tone='orange'
            value={draft.customerId}
            selected={
              draft.customerId
                ? { code: '', name: draft.customerName, active: true }
                : undefined
            }
            disabled={busy}
            invalid={Boolean(missing(!draft.customerId))}
            onChange={(id, option) =>
              set({ customerId: id, customerName: option?.name ?? '' })
            }
          />
        </FormField>
        <FormField
          id='dtv-act-kind'
          className='max-sm:col-span-2'
          label={label('kind')}
          required
        >
          <ChoiceCombobox
            id='dtv-act-kind'
            label={label('kind')}
            value={draft.kind}
            disabled={busy}
            options={ACTIVITY_KINDS.map((kind) => {
              const Icon = KIND_ICONS[kind];
              return {
                value: kind,
                label: t(`dtvActivity.kinds.${kind}`),
                icon: <Icon aria-hidden className='size-4' />,
              };
            })}
            onChange={(next) =>
              set({
                kind: ACTIVITY_KINDS.find((one) => one === next) ?? draft.kind,
              })
            }
          />
        </FormField>
        <FormField
          id='dtv-act-person'
          className='max-sm:col-span-2'
          label={label('salesUserId')}
        >
          <CatalogPicker
            id='dtv-act-person'
            label={label('salesUserId')}
            noun={t('dtvActivity.personNoun')}
            source={`${ACTIVITIES}/people`}
            icon={UserRound}
            tone='orange'
            emptyText={t('dtvActivity.me')}
            value={draft.salesUserId}
            selected={
              draft.salesUserId
                ? { code: '', name: draft.salesUserName, active: true }
                : undefined
            }
            clearable
            disabled={busy}
            onChange={(id, option) =>
              set({ salesUserId: id, salesUserName: option?.name ?? '' })
            }
          />
        </FormField>
        <FormField
          id='dtv-act-day'
          label={label('day')}
          required
          error={missing(!draft.day)}
        >
          <DatePicker
            id='dtv-act-day'
            label={label('day')}
            value={draft.day}
            clearable={false}
            disabled={busy}
            className='w-full'
            onChange={(day) => set({ day })}
          />
        </FormField>
        <FormField id='dtv-act-time' label={label('time')} required>
          <TimeInput
            id='dtv-act-time'
            label={label('time')}
            value={draft.time}
            disabled={busy}
            className='w-full'
            onChange={(time) => set({ time })}
          />
        </FormField>
        <FormField
          id='dtv-act-place'
          className='col-span-2'
          label={label('place')}
        >
          <Input
            id='dtv-act-place'
            maxLength={255}
            value={draft.place}
            disabled={busy}
            onChange={(event) => set({ place: event.target.value })}
          />
        </FormField>
        <FormField
          id='dtv-act-content'
          className='col-span-2'
          label={label('content')}
          required
          error={missing(noContent)}
        >
          <Textarea
            id='dtv-act-content'
            rows={3}
            maxLength={4000}
            value={draft.content}
            disabled={busy}
            aria-invalid={Boolean(missing(noContent)) || undefined}
            onChange={(event) => set({ content: event.target.value })}
          />
        </FormField>
      </div>
    </FormDialog>
  );
}

function DoneDialog({
  activity,
  onBox,
}: BoxProps & { readonly activity: Activity }): ReactElement {
  const { t } = useTranslation();
  const { busy, error, write } = useActivityWrite();
  const [result, setResult] = useState('');
  const [day, setDay] = useState(() => {
    const today = companyToday();
    return activity.day > today ? today : activity.day;
  });
  const [time, setTime] = useState(activity.time);
  const [tried, setTried] = useState(false);
  const noResult = tried && !result.trim();
  const ahead = day > companyToday();

  async function save(): Promise<void> {
    setTried(true);
    if (!result.trim() || !day || ahead) return;
    const saved = await write(
      `/${encodeURIComponent(activity.id)}/done`,
      'POST',
      { result, day, time },
      'dtvActivity.doneSaved',
    );
    // What was agreed usually has a next step: its box opens by itself, filled in.
    if (saved) onBox({ view: 'plan', draft: nextPlan(saved), next: true });
  }

  return (
    <FormDialog
      open
      onClose={() => onBox(undefined)}
      size='md'
      busy={busy}
      dirty={result !== ''}
      header={
        <OverlayHeader
          lead={<TileLead icon={KIND_ICONS[activity.kind]} tone='orange' />}
          eyebrow={`${t(`dtvActivity.kinds.${activity.kind}`)}, ${activity.customerName}`}
          title={t('dtvActivity.doneTitle')}
        />
      }
      footer={
        <OverlayFooter
          cleanText=' '
          primary={{
            label: t('dtvActivity.saveResult'),
            onClick: () => void save(),
            busy,
          }}
        />
      }
    >
      <div className='grid grid-cols-2 items-start gap-4'>
        <div className='col-span-2 empty:hidden'>
          <Refusal>{error}</Refusal>
        </div>
        <p className='col-span-2 text-sm break-words text-muted-foreground'>
          {activity.content}
        </p>
        <FormField
          id='dtv-done-result'
          className='col-span-2'
          label={t('dtvActivity.fields.result')}
          required
          error={noResult ? t('dtvActivity.required') : undefined}
        >
          <Textarea
            id='dtv-done-result'
            rows={4}
            maxLength={4000}
            value={result}
            disabled={busy}
            aria-invalid={noResult || undefined}
            placeholder={t('dtvActivity.resultHint')}
            onChange={(event) => setResult(event.target.value)}
          />
        </FormField>
        <FormField
          id='dtv-done-day'
          label={t('dtvActivity.doneDay')}
          required
          error={ahead ? t('dtvActivity.notAhead') : undefined}
        >
          <DatePicker
            id='dtv-done-day'
            label={t('dtvActivity.doneDay')}
            value={day}
            clearable={false}
            disabled={busy}
            className='w-full'
            onChange={setDay}
          />
        </FormField>
        <FormField id='dtv-done-time' label={t('dtvActivity.fields.time')}>
          <TimeInput
            id='dtv-done-time'
            label={t('dtvActivity.fields.time')}
            value={time}
            disabled={busy}
            className='w-full'
            onChange={setTime}
          />
        </FormField>
      </div>
    </FormDialog>
  );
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
  const facts: readonly (readonly [string, string | null])[] = [
    [
      'day',
      `${t(`dtvActivity.weekdays.${weekday(activity.day)}`)}, ${dayText(activity.day)}, ${activity.time}`,
    ],
    ['place', activity.place],
    ['salesUserId', activity.salesUserName],
    ['content', activity.content],
    ['result', activity.result],
  ];
  return (
    <FormDialog
      open
      onClose={() => onBox(undefined)}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={KIND_ICONS[activity.kind]} tone='orange' />}
          eyebrow={t(`dtvActivity.kinds.${activity.kind}`)}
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
        {facts.map(([field, value]) =>
          value ? (
            <div key={field} className='contents'>
              <dt className='text-muted-foreground'>
                {t(`dtvActivity.fields.${field}`)}
              </dt>
              <dd className='break-words whitespace-pre-wrap'>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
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
          ) : (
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
          )}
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
    case 'cancel':
      return <CancelDialog activity={box.activity} onBox={onBox} />;
    case 'plan':
      return <PlanDialog box={box} onBox={onBox} />;
    default:
      return null;
  }
}
