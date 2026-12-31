import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { TimeInput } from '#components/time-input';
import { Input } from '#components/ui/input';
import { companyToday } from '#lib/company-day';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { FilesField } from './files.js';
import {
  KIND_ICONS,
  minutesOf,
  outcomeInput,
  outcomeOf,
  outcomeProblem,
  type ActivityBox,
  type OutcomeDraft,
} from './model.js';
import { OutcomeFields } from './outcome-fields.js';
import { Refusal } from './refusal.js';
import { useActivityWrite } from './use-activity-write.js';

/** A plan that took place: what came of it, what is next, and the next appointment made at once. */
export function DoneDialog({
  activity,
  onBox,
}: {
  readonly activity: Activity;
  readonly onBox: (box: ActivityBox | undefined) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { busy, error, write } = useActivityWrite();
  const [draft, setDraft] = useState<OutcomeDraft>(() => outcomeOf(activity));
  const [changed, setChanged] = useState(false);
  const [files, setFiles] = useState<readonly File[]>([]);
  const [day, setDay] = useState(() => {
    const today = companyToday();
    return activity.day > today ? today : activity.day;
  });
  const [time, setTime] = useState(activity.time);
  const [length, setLength] = useState(
    activity.minutes ? String(activity.minutes) : '',
  );
  const [tried, setTried] = useState(false);
  const ahead = day > companyToday();
  const minutes = minutesOf(length);
  const work = { kind: activity.kind, time };

  async function save(): Promise<void> {
    setTried(true);
    if (!draft.result.trim() || !day || ahead || minutes === undefined) return;
    if (outcomeProblem(draft, activity.canPlan)) return;
    const outcome = outcomeInput(draft, work, activity.canPlan);
    const saved = await write(
      `/${encodeURIComponent(activity.id)}/done`,
      'POST',
      { result: draft.result, day, time, minutes, ...outcome },
      outcome.next ? 'dtvActivity.doneAndNext' : 'dtvActivity.doneSaved',
    );
    if (saved)
      onBox(
        files.length ? { view: 'files', activity: saved, files } : undefined,
      );
  }

  return (
    <FormDialog
      open
      onClose={() => onBox(undefined)}
      size='lg'
      busy={busy}
      dirty={changed || files.length > 0}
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
      <div className='empty:hidden'>
        <Refusal>{error}</Refusal>
      </div>
      <FormSection columns={2}>
        <p className='col-span-full text-sm break-words text-muted-foreground'>
          {activity.content}
        </p>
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
        <div className='grid grid-cols-2 items-start gap-4'>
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
          <FormField
            id='dtv-done-minutes'
            label={t('dtvActivity.fields.minutes')}
            error={
              minutes === undefined ? t('dtvActivity.minutesWrong') : undefined
            }
          >
            <Input
              id='dtv-done-minutes'
              inputMode='numeric'
              maxLength={4}
              value={length}
              disabled={busy}
              aria-invalid={minutes === undefined || undefined}
              onChange={(event) => setLength(event.target.value)}
            />
          </FormField>
        </div>
      </FormSection>
      <FormSection title={t('dtvActivity.parts.outcome')} columns={2}>
        <OutcomeFields
          draft={draft}
          work={work}
          done
          canPlan={activity.canPlan}
          tried={tried}
          busy={busy}
          onChange={(next) => {
            setChanged(true);
            setDraft((held) => ({ ...held, ...next }));
          }}
        />
        <FilesField files={files} busy={busy} onChange={setFiles} />
      </FormSection>
    </FormDialog>
  );
}
