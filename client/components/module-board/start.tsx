/** "Bắt đầu" of an overview that has no document yet: the first steps, numbered, each with its button. */
import { useTranslation } from '@nocobase/i18n/client';
import { Check, ChevronRight } from 'lucide-react';
import type { ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '#components/ui/button';

export interface StartItem {
  readonly key: string;
  readonly title: string;
  readonly hint: string;
  readonly to: string;
  readonly done?: boolean;
}

export function BoardStart({
  steps,
}: {
  readonly steps: readonly StartItem[];
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // The first step still to do is the one to press.
  const next = steps.find((step) => !step.done)?.key;
  return (
    <section
      data-slot='board-start'
      className='overflow-hidden rounded-2xl border bg-card shadow-sm'
    >
      <h2 className='flex min-h-13.5 items-center border-b px-4 text-base font-semibold'>
        {t('homeBoard.start.title')}
      </h2>
      <ol className='divide-y'>
        {steps.map((step, index) => (
          <li
            key={step.key}
            data-start={step.key}
            className='flex items-center gap-3 px-4 py-3'
          >
            <span className='flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-muted text-sm font-bold tabular-nums'>
              {step.done ? <Check aria-hidden className='size-4' /> : index + 1}
            </span>
            <span className='min-w-0 flex-1'>
              <span className='block font-semibold'>{step.title}</span>
              <span className='block text-[13px] text-muted-foreground'>
                {step.done ? t('homeBoard.start.done') : step.hint}
              </span>
            </span>
            <Button
              type='button'
              variant={step.key === next ? 'default' : 'outline'}
              className='h-9 shrink-0 pointer-coarse:h-11'
              onClick={() => void navigate(step.to)}
            >
              {t('homeBoard.start.open')}
              <ChevronRight data-icon='inline-end' />
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}
