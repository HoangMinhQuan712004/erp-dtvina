import { useTranslation } from '@nocobase/i18n/client';
import { Plus, X } from 'lucide-react';
import { useId, type ReactElement, type ReactNode } from 'react';

import { ChoiceSelect } from '#components/approval/choice-select';
import { Button } from '#components/ui/button';

import {
  OVERDUE,
  RESUBMIT,
  RETURN_TARGETS,
  type FlowLevel,
} from './flow-model.js';
import { OptionalNumber, type EditorContext } from './flow-parts.js';

type Extra =
  'remind' | 'due' | 'noAdd' | 'noTransfer' | 'returnTo' | 'resubmit';

/** The rare settings of one step: what each is, whether the step has it now, how to turn it on (a default the machine fills) and off. */
const EXTRAS: readonly {
  readonly key: Extra;
  readonly on: (level: FlowLevel) => boolean;
  readonly add: Partial<FlowLevel>;
  readonly off: Partial<FlowLevel>;
}[] = [
  {
    key: 'remind',
    on: (level) => level.remindAfterHours !== null,
    add: { remindAfterHours: 24 },
    off: { remindAfterHours: null },
  },
  {
    key: 'due',
    on: (level) => level.dueAfterHours !== null,
    add: { dueAfterHours: 72, onOverdue: 'escalate' },
    off: { dueAfterHours: null, onOverdue: 'none' },
  },
  {
    key: 'noAdd',
    on: (level) => !level.allowAdd,
    add: { allowAdd: false },
    off: { allowAdd: true },
  },
  {
    key: 'noTransfer',
    on: (level) => !level.allowTransfer,
    add: { allowTransfer: false },
    off: { allowTransfer: true },
  },
  {
    key: 'returnTo',
    on: (level) => level.returnTo !== 'submitter',
    add: { returnTo: 'previous' },
    off: { returnTo: 'submitter' },
  },
  {
    key: 'resubmit',
    on: (level) => level.resubmit !== 'restart',
    add: { resubmit: 'resume' },
    off: { resubmit: 'restart' },
  },
];

/**
 * The rare settings of a step (reminder, deadline, who may add or hand over, where a rejection goes, what a resubmission
 * does), never behind a switch: a setting the step already has is open with an ×, the others are small
 * text buttons in one row ("+ Nhắc nhở"). Turning one on fills what most people want; × puts the default back.
 */
export function LevelExtras({
  level,
  onChange,
  context,
  path,
}: {
  readonly level: FlowLevel;
  readonly onChange: (level: FlowLevel) => void;
  readonly context: EditorContext;
  readonly path: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const id = useId();
  const { problem } = context;
  const on = EXTRAS.filter((extra) => extra.on(level));
  const off = EXTRAS.filter((extra) => !extra.on(level));
  const set = (patch: Partial<FlowLevel>): void =>
    onChange({ ...level, ...patch });
  const line = (extra: Extra, children: ReactNode): ReactElement => {
    const spec = EXTRAS.find((item) => item.key === extra)!;
    return (
      <div key={extra} className='flex items-start gap-2'>
        <div className='flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-2 text-sm'>
          {children}
        </div>
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          className='pointer-coarse:size-11'
          aria-label={t('quyTrinh5.extra.remove')}
          title={t('quyTrinh5.extra.remove')}
          onClick={() => set(spec.off)}
        >
          <X aria-hidden />
        </Button>
      </div>
    );
  };
  const hours = (
    field: 'remindAfterHours' | 'dueAfterHours',
    value: number | null,
  ): ReactElement => (
    <>
      <div className='w-20 [&_input]:text-right'>
        <OptionalNumber
          id={`${id}-${field}`}
          value={value}
          path={`${path}.${field}`}
          invalid={Boolean(problem(`${path}.${field}`))}
          onChange={(next) =>
            set(
              field === 'dueAfterHours' && next === null
                ? { dueAfterHours: null, onOverdue: 'none' }
                : { [field]: next },
            )
          }
        />
      </div>
      <span>{t('quyTrinh5.extra.hours')}</span>
    </>
  );
  const rows: Record<Extra, ReactElement> = {
    remind: line(
      'remind',
      <>
        <span>{t('quyTrinh5.extra.remindLine')}</span>
        {hours('remindAfterHours', level.remindAfterHours)}
      </>,
    ),
    due: line(
      'due',
      <div className='grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-2'>
        <div className='flex flex-wrap items-center gap-x-2 gap-y-2'>
          <span>{t('quyTrinh5.extra.dueLine')}</span>
          {hours('dueAfterHours', level.dueAfterHours)}
        </div>
        <div className='flex flex-wrap items-center gap-x-2 gap-y-2'>
          <span>{t('quyTrinh5.extra.overdueLine')}</span>
          <ChoiceSelect
            className='w-80 max-w-full'
            ariaLabel={t('quyTrinh5.extra.overdueLine')}
            value={level.onOverdue}
            onChange={(value) =>
              set({ onOverdue: value as FlowLevel['onOverdue'] })
            }
            options={OVERDUE.map((value) => ({
              value,
              label: t(`process.admin.flow.level.overdue.${value}`),
            }))}
          />
        </div>
      </div>,
    ),
    noAdd: line('noAdd', <span>{t('quyTrinh5.extra.noAddLine')}</span>),
    noTransfer: line(
      'noTransfer',
      <span>{t('quyTrinh5.extra.noTransferLine')}</span>,
    ),
    returnTo: line(
      'returnTo',
      <>
        <span>{t('quyTrinh5.extra.returnLine')}</span>
        <ChoiceSelect
          className='w-64 max-w-full'
          ariaLabel={t('quyTrinh5.extra.returnLine')}
          value={level.returnTo}
          onChange={(value) =>
            set({ returnTo: value as FlowLevel['returnTo'] })
          }
          options={RETURN_TARGETS.map((value) => ({
            value,
            label: t(`process.admin.flow.level.returnTargets.${value}`),
          }))}
        />
      </>,
    ),
    resubmit: line(
      'resubmit',
      <>
        <span>{t('quyTrinh5.extra.resubmitLine')}</span>
        <ChoiceSelect
          className='w-64 max-w-full'
          ariaLabel={t('quyTrinh5.extra.resubmitLine')}
          value={level.resubmit}
          onChange={(value) =>
            set({ resubmit: value as FlowLevel['resubmit'] })
          }
          options={RESUBMIT.map((value) => ({
            value,
            label: t(`process.admin.flow.level.resubmitModes.${value}`),
          }))}
        />
      </>,
    ),
  };
  if (!on.length && !off.length) return null;
  return (
    <div className='grid gap-3'>
      {on.map((extra) => rows[extra.key])}
      {off.length ? (
        <div className='flex flex-wrap gap-x-1 gap-y-1'>
          {off.map((extra) => (
            <Button
              key={extra.key}
              type='button'
              variant='ghost'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={() => set(extra.add)}
            >
              <Plus aria-hidden />
              {t(`quyTrinh5.extra.${extra.key}`)}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
