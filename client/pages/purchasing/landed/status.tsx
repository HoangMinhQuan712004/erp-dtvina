import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import { statusOfRecord, type ViewStatus } from './model.js';

const GREEN =
  'border-tone-green-border bg-tone-green-surface text-tone-green-foreground';

/** The one chip of a voucher: draft, in review, sent back, confirmed or cancelled. */
export function LandedChip({
  status,
}: {
  readonly status: string;
}): ReactElement {
  const { t } = useTranslation();
  const shown: ViewStatus = statusOfRecord(status);
  const label = t(`purchasingLanded.status.${shown}`);
  if (shown === 'confirmed')
    return (
      <StatusBadge size='sm' className={GREEN}>
        {label}
      </StatusBadge>
    );
  return (
    <StatusBadge size='sm' status={shown}>
      {label}
    </StatusBadge>
  );
}
