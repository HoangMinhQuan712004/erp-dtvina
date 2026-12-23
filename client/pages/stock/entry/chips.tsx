import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { TransitStatus } from '../voucher-config.js';

const TONES = {
  inTransit: 'warning',
  partlyReceived: 'info',
  received: 'success',
} as const;

/** The second state of a two-step transfer ("Đang đi đường", "Nhận một phần", "Đã nhận đủ"), its own bright colour (record-layout rule 1). */
export function TransitChip({
  status,
  size,
  label,
}: {
  readonly label?: string;
  readonly status: TransitStatus;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone={TONES[status]} size={size}>
      {label ?? t(`stockVouchers.options.transitStatus.${status}`)}
    </StatusBadge>
  );
}
