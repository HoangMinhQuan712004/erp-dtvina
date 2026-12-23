import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

/** A payment reads as money gone or not: "Đã trả" once approved, else the process state. */
export function PayChip({
  status,
  refund = false,
}: {
  readonly status: string;
  /** A refund that went through is "paid out", not "collected". */
  readonly refund?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const done = ['approved', 'active', 'completed'].includes(status);
  const shown = done
    ? 'completed'
    : (status as 'draft' | 'review' | 'returned' | 'cancelled');
  return (
    <StatusBadge size='sm' status={shown}>
      {t(`salesCollect.status.${done ? (refund ? 'refunded' : 'paid') : status}`, {
        defaultValue: status,
      })}
    </StatusBadge>
  );
}
