import { useTranslation } from '@nocobase/i18n/client';
import { Check, ChevronDown } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { StatusBadge } from '#components/status-badge';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '#components/ui/popover';

import { isStatus, statusSteps, type RecordProcess } from './model.js';

/**
 * The status badge of a record page's header (record-page.md, "Nhãn trạng thái bấm được"): it opens the document's
 * road, with the steps done ticked and the current one marked. A catalog, or a status outside the document palette,
 * shows the badge alone.
 */
export function StatusPath({
  status,
  process,
  plain = false,
}: {
  /**
   * The label as the short screens of Kho and Tài sản draw it (mau-xem-kho, mau-tai-san): no dot, no arrow, and a
   * record nobody approves is "Đã xác nhận". It still opens the road.
   */
  readonly plain?: boolean;
  readonly status: unknown;
  readonly process: RecordProcess | null;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!isStatus(status)) return null;
  // A record nobody approves was confirmed, never "approved": the badge and its road say the same word.
  const confirms = process?.submitLabel === 'confirm';
  const word = (name: string): string =>
    name === 'approved' && confirms
      ? t('stockShort.view.confirmed')
      : t(`docs.statuses.${name}`);
  const label = word(status);
  if (!process)
    return (
      <StatusBadge status={status} dot={!plain} data-slot='record-status'>
        {label}
      </StatusBadge>
    );
  const steps = statusSteps(status, process.history, {
    review: process.submitLabel !== 'confirm',
    execution: process.hasExecution,
  });
  return (
    <Popover>
      <PopoverTrigger
        data-slot='record-status'
        aria-label={t('recordPage.status.open', { status: label })}
        className='inline-flex shrink-0 items-center rounded-(--radius-control) outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:-my-2 pointer-coarse:py-2'
      >
        <StatusBadge
          // "Đã xác nhận" of a record nobody approves is green, not the colour of an approval.
          {...(plain && status === 'approved' && process.submitLabel === 'confirm'
            ? { tone: 'success' as const }
            : { status })}
          dot={!plain}
          className='cursor-pointer gap-1'
        >
          {label}
          {plain ? null : <ChevronDown className='size-3' aria-hidden />}
        </StatusBadge>
      </PopoverTrigger>
      <PopoverContent align='start' className='w-64'>
        <PopoverTitle className='text-sm font-medium'>
          {t('recordPage.status.title')}
        </PopoverTitle>
        <ol className='grid gap-0.5' aria-label={t('recordPage.status.title')}>
          {steps.map((step) => {
            // Confirming is the end of such a paper: the step it stands on is ticked, not waiting.
            const ticked =
              step.state === 'done' ||
              (confirms &&
                step.state === 'current' &&
                step.status === 'approved');
            return (
            <li
              key={step.status}
              aria-current={step.state === 'current' ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                step.state === 'current' && 'bg-muted font-medium',
                step.state === 'next' && 'text-muted-foreground',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'grid size-5 shrink-0 place-items-center rounded-full border',
                  ticked &&
                    'border-transparent bg-(--status-completed) text-(--status-completed-foreground)',
                  step.state === 'current' &&
                    !ticked &&
                    'border-2 border-foreground',
                )}
              >
                {ticked ? <Check className='size-3' /> : null}
              </span>
              <span className='min-w-0 flex-1'>
                {word(step.status)}
              </span>
              <span className='sr-only'>
                {t(`recordPage.status.${step.state}`)}
              </span>
            </li>
            );
          })}
        </ol>
      </PopoverContent>
    </Popover>
  );
}
