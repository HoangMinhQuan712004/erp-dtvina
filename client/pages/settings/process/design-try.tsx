import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, FileSearch, FlaskConical } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { AmountInput } from '#components/amount-input';
import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { DatePicker } from '#components/date-picker';
import { SegmentedButtons } from '#components/segmented-buttons';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { UserPicker } from '../organization/user-picker.js';
import { typePath } from './data.js';
import type { SampleDocument } from './design-api.js';
import type { SplitMode } from './design-model.js';
import type { Trial } from './design-try-model.js';
import { isDateField, type FlowField } from './flow-model.js';

/**
 * "Thử luồng" (v6/01 to v6/04): the person tries a sample document ("Một chứng từ") or reads what the last 30 days
 * would have done ("30 ngày qua"). The sample's submitter, the value of the field the flow splits by, or a real
 * document; the lane it takes and the people at each step answer below, in the tree.
 */
export function TryPanel({
  type,
  trial,
  onTrial,
  field,
  mode,
  learn,
}: {
  readonly type: string;
  readonly trial: Trial;
  readonly onTrial: (change: Partial<Trial>) => void;
  readonly field: FlowField | undefined;
  readonly mode: SplitMode | null;
  readonly learn: (people: readonly { id: string; name: string }[]) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const title = field ? t(field.title, { defaultValue: field.name }) : '';
  const choices = useMemo<Choice[]>(() => {
    if (mode === 'yesno')
      return [
        { value: 'true', label: t('quyTrinh7.try.yes') },
        { value: 'false', label: t('quyTrinh7.try.no') },
      ];
    return (field?.options ?? []).map((option) => ({
      value: option.value,
      label: t(option.title, { defaultValue: option.value }),
    }));
  }, [field, mode, t]);
  const [open, setOpen] = useState(false);
  const summary = [
    trial.submitter?.name,
    field && trial.value !== '' && mode !== 'scale'
      ? (choices.find((item) => item.value === String(trial.value))?.label ??
        String(trial.value))
      : null,
    field && trial.value !== '' && mode === 'scale'
      ? Number.isFinite(Number(trial.value)) && !isDateField(field)
        ? Number(trial.value).toLocaleString(i18n.language)
        : String(trial.value)
      : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <section
      className='grid min-w-0 gap-3 rounded-lg border bg-card px-3 py-2.5 lg:flex lg:flex-wrap lg:items-end lg:gap-x-4'
      aria-label={t('quyTrinh7.try.title')}
    >
      <div className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 lg:min-h-9'>
        <FlaskConical
          aria-hidden
          className='size-4 shrink-0 text-muted-foreground'
        />
        <span className='text-sm font-semibold'>
          {t('quyTrinh7.try.title')}
        </span>
        <SegmentedButtons
          value={trial.view}
          ariaLabel={t('quyTrinh7.try.title')}
          options={[
            { value: 'one', label: t('quyTrinh7.try.one') },
            { value: 'month', label: t('quyTrinh7.try.month') },
          ]}
          onChange={(view) => onTrial({ view })}
        />
      </div>
      {trial.view === 'one' ? (
        <>
          <button
            type='button'
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className='flex min-h-11 min-w-0 items-center gap-2 text-left text-sm md:hidden'
          >
            <span className='min-w-0 flex-1 truncate text-muted-foreground'>
              {summary || t('quyTrinh7.try.empty')}
            </span>
            <ChevronDown
              aria-hidden
              className={cn('size-4 shrink-0', open && 'rotate-180')}
            />
          </button>
          <div
            className={cn(
              'grid min-w-0 flex-1 grid-cols-2 items-end gap-2 md:grid-cols-3 lg:flex lg:flex-wrap lg:gap-x-3',
              !open && 'max-md:hidden',
            )}
          >
            <div className='grid min-w-0 gap-1 text-xs font-medium text-muted-foreground lg:w-52'>
              <span>{t('quyTrinh7.try.submitter')}</span>
              <UserPicker
                label={t('quyTrinh7.try.submitter')}
                placeholder={t('quyTrinh7.try.anyone')}
                value={trial.submitter ? [trial.submitter] : []}
                onChange={(chosen) => {
                  learn(chosen);
                  onTrial({ submitter: chosen[0] ?? null, documentId: null });
                }}
              />
            </div>
            {field && mode && mode !== 'generic' ? (
              <label className='grid min-w-0 gap-1 text-xs font-medium text-muted-foreground lg:w-52'>
                <span>{title}</span>
                {mode === 'scale' && isDateField(field) ? (
                  <DatePicker
                    value={typeof trial.value === 'string' ? trial.value : ''}
                    label={title}
                    onChange={(value) => onTrial({ value, documentId: null })}
                  />
                ) : mode === 'scale' ? (
                  <AmountInput
                    value={trial.value}
                    onValue={(value) => onTrial({ value, documentId: null })}
                    aria-label={title}
                    className='h-9 text-right pointer-coarse:min-h-11'
                  />
                ) : (
                  <ChoiceSelect
                    value={trial.value === '' ? null : String(trial.value)}
                    onChange={(value) => onTrial({ value, documentId: null })}
                    options={choices}
                    ariaLabel={title}
                    placeholder={title}
                  />
                )}
              </label>
            ) : null}
            <SamplePicker type={type} trial={trial} onTrial={onTrial} />
          </div>
        </>
      ) : null}
    </section>
  );
}

function SamplePicker({
  type,
  trial,
  onTrial,
}: {
  readonly type: string;
  readonly trial: Trial;
  readonly onTrial: (change: Partial<Trial>) => void;
}): ReactElement {
  const { t } = useTranslation();
  const samples = useListData<{ data: readonly SampleDocument[] }>(
    `${typePath(type)}/sampleDocuments?limit=10`,
    { keepPreviousData: true },
  );
  const items = samples.data?.data ?? [];
  const current = items.find((item) => item.id === trial.documentId);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type='button'
            className='col-span-2 inline-flex min-h-9 md:col-auto items-center gap-1.5 rounded-md px-1.5 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
          />
        }
      >
        <FileSearch aria-hidden className='size-4' />
        {current
          ? t('quyTrinh7.try.fromDoc', { number: current.number ?? current.id })
          : t('quyTrinh7.try.pickDoc')}
      </PopoverTrigger>
      <PopoverContent align='start' className='w-72 gap-1 p-1'>
        {items.length === 0 ? (
          <p className='px-2 py-1.5 text-sm text-muted-foreground'>
            {t('quyTrinh7.try.noDocs')}
          </p>
        ) : (
          <ul className='grid'>
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type='button'
                  onClick={() =>
                    onTrial({ documentId: item.id, submitter: null, value: '' })
                  }
                  className='flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
                >
                  <span className='font-medium'>{item.number ?? item.id}</span>
                  <span className='truncate text-xs text-muted-foreground'>
                    {item.createdByName}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
