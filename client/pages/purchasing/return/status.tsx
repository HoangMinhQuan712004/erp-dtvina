import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { ViewStatus } from './model.js';

const TONE: Partial<Record<ViewStatus, string>> = {
  confirmed:
    'border-tone-green-border bg-tone-green-surface text-tone-green-foreground',
  awaitingAdjustment:
    'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
};

/** The one chip of a return: draft, confirmed, waiting for the adjustment invoice or cancelled. */
export function ReturnChip({
  status,
}: {
  readonly status: ViewStatus;
}): ReactElement {
  const { t } = useTranslation();
  const label = t(`purchasingReturns.status.${status}`);
  if (
    status === 'draft' ||
    status === 'review' ||
    status === 'returned' ||
    status === 'cancelled'
  )
    return (
      <StatusBadge size='sm' status={status}>
        {label}
      </StatusBadge>
    );
  return (
    <StatusBadge size='sm' className={TONE[status]}>
      {label}
    </StatusBadge>
  );
}
