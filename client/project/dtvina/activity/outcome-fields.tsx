import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { FormField } from '#components/overlay';
import { Checkbox } from '#components/ui/checkbox';
import { Textarea } from '#components/ui/textarea';
import { dayText } from '#lib/day-text';

import type { ActivityKind } from '../../../../server/project/dtvina/activity/kinds.js';
import {
  nextKind,
  outcomeProblem,
  usualNextDay,
  type OutcomeDraft,
} from './model.js';

/**
 * What came of the work, the next step and its day, and whether the next appointment is made at once: the same fields where work
 * is written down and where a plan is ticked off. For a plan only the next step and its day are asked.
 */
export function OutcomeFields({
  draft,
  work,
  done,
  canPlan,
  tried,
  busy,
  onChange,
}: {
  readonly draft: OutcomeDraft;
  readonly work: { readonly kind: ActivityKind; readonly time: string };
  readonly done: boolean;
  readonly canPlan: boolean;
  /** Somebody pressed save: what is missing says so. */
  readonly tried: boolean;
  readonly busy: boolean;
  readonly onChange: (next: Partial<OutcomeDraft>) => void;
}): ReactElement {
  const { t } = useTranslation();
  const label = (field: string): string => t(`dtvActivity.fields.${field}`);
  const noResult = tried && done && !draft.result.trim();
  const problem = done ? outcomeProblem(draft, canPlan) : undefined;
  const noStep = tried && problem === 'step';
  const ready = draft.nextStep.trim() && draft.nextDay && !problem;
  return (
    <>
      {done ? (
        <FormField
          id='dtv-act-result'
          className='col-span-full'
          label={label('result')}
          required
          error={noResult ? t('dtvActivity.required') : undefined}
        >
          <Textarea
            id='dtv-act-result'
            rows={3}
            maxLength={4000}
            value={draft.result}
            disabled={busy}
            aria-invalid={noResult || undefined}
            placeholder={t('dtvActivity.resultHint')}
            onChange={(event) => onChange({ result: event.target.value })}
          />
        </FormField>
      ) : null}
      <FormField
        id='dtv-act-step'
        className='col-span-full'
        label={label('nextStep')}
        error={noStep ? t('dtvActivity.required') : undefined}
      >
        <Textarea
          id='dtv-act-step'
          rows={2}
          maxLength={4000}
          value={draft.nextStep}
          disabled={busy}
          aria-invalid={noStep || undefined}
          placeholder={t('dtvActivity.stepHint')}
          onChange={(event) => {
            const nextStep = event.target.value;
            onChange({
              nextStep,
              // The first words propose a day, which may be cleared again.
              ...(done && !draft.nextStep && nextStep && !draft.nextDay
                ? { nextDay: usualNextDay() }
                : {}),
            });
          }}
        />
      </FormField>
      <FormField
        id='dtv-act-next-day'
        label={label('nextDay')}
        error={problem === 'past' ? t('dtvActivity.nextPast') : undefined}
      >
        <DatePicker
          id='dtv-act-next-day'
          label={label('nextDay')}
          value={draft.nextDay}
          disabled={busy}
          className='w-full'
          onChange={(nextDay) => onChange({ nextDay })}
        />
      </FormField>
      {done && canPlan ? (
        <label className='col-span-full flex items-start gap-2.5 text-sm pointer-coarse:min-h-11'>
          <Checkbox
            className='mt-0.5'
            checked={draft.follow}
            disabled={busy}
            onCheckedChange={(on) => onChange({ follow: on === true })}
          />
          <span className='grid gap-0.5'>
            {t('dtvActivity.follow')}
            <span className='text-13 text-muted-foreground'>
              {ready && draft.follow
                ? t('dtvActivity.followAs', {
                    kind: t(
                      `dtvActivity.kinds.${nextKind(draft.nextStep, work.kind)}`,
                    ),
                    day: dayText(draft.nextDay),
                    time: work.time,
                  })
                : t('dtvActivity.followHint')}
            </span>
          </span>
        </label>
      ) : null}
    </>
  );
}
