import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { StatusBadge } from '#components/status-badge';

import type { OrderShown, ReceiptShown } from './model.js';

const TONE = {
  violet:
    'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
  cyan: 'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground',
  amber:
    'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground',
  slate:
    'border-tone-slate-border bg-tone-slate-surface text-tone-slate-foreground',
} as const;

const TONED: Partial<Record<OrderShown | ReceiptShown, keyof typeof TONE>> = {
  // Waiting and half done are orange everywhere.
  waiting: 'amber',
  partial: 'amber',
  awaitingBill: 'amber',
  waitingBill: 'amber',
  paused: 'slate',
};

/** The one chip of a purchase document: what a person reads it as, not the process status underneath. */
export function ShownChip({
  shown,
  size = 'sm',
}: {
  readonly shown: OrderShown | ReceiptShown;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  const tone = TONED[shown];
  const label = t(`purchasingScreens.status.${shown}`);
  if (tone)
    return (
      <StatusBadge size={size} className={TONE[tone]}>
        {label}
      </StatusBadge>
    );
  const status =
    shown === 'billed'
      ? 'completed'
      : (shown as
          | 'draft'
          | 'review'
          | 'returned'
          | 'cancelled'
          | 'closed'
          | 'completed');
  return (
    <StatusBadge size={size} status={status}>
      {label}
    </StatusBadge>
  );
}

/** A thin progress bar: amber while partial, green when complete, red when the day is past and nothing has come. */
export function Progress({
  value,
  late = false,
  label,
}: {
  readonly value: number;
  readonly late?: boolean;
  readonly label: string;
}): ReactElement {
  const shown = Math.min(100, Math.max(0, value));
  return (
    <div
      className='h-1.5 w-full overflow-hidden rounded-full bg-muted'
      role='progressbar'
      aria-label={label}
      aria-valuenow={Math.round(shown)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          'h-full rounded-full',
          shown >= 100 ? 'bg-bar-ok' : late ? 'bg-bar-late' : 'bg-bar-partial',
        )}
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}
