import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { StatusBadge } from '#components/status-badge';

import { today } from '../../accounting/invoices/draft.js';
import { daysPast, numberOf } from '../model.js';

/** The mark of an invoice whose supplier was to correct it and has not. */
export function AwaitingChip({
  record,
}: {
  readonly record: Readonly<Record<string, unknown>>;
}): ReactElement | null {
  const { t } = useTranslation();
  if (record.awaitingAdjustment !== true) return null;
  return (
    <StatusBadge
      size='sm'
      className='border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground'
    >
      {t('purchasingScreens.invoice.status.awaitingAdjustment')}
    </StatusBadge>
  );
}

/** Under the due date of an invoice still owed: how many days late, or how soon. */
export function DueNote({
  record,
}: {
  readonly record: Readonly<Record<string, unknown>>;
}): ReactElement | null {
  const { t } = useTranslation();
  const due = typeof record.dueDate === 'string' ? record.dueDate : '';
  if (
    !due ||
    record.status !== 'approved' ||
    numberOf(record.outstandingAmount) <= 0
  )
    return null;
  const past = daysPast(due, today());
  // Further than a week away says nothing the date does not.
  if (past < -7) return null;
  return (
    <span
      className={cn(
        'block text-12 whitespace-nowrap',
        past > 0 ? 'text-destructive' : 'text-tone-amber-foreground',
      )}
    >
      {past > 0
        ? t('purchasingScreens.invoice.due.past', { count: past })
        : past === 0
          ? t('purchasingScreens.invoice.due.today')
          : past === -1
            ? t('purchasingScreens.invoice.due.tomorrow')
            : t('purchasingScreens.invoice.due.left', { count: -past })}
    </span>
  );
}
