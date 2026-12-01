import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

const TONES = {
  planned: 'info',
  overdue: 'danger',
  completed: 'success',
  cancelled: 'neutral',
} as const;

/** The state of a log's work (`maintenance_status`): planned, overdue, completed or cancelled, each in its own tone. */
export function LogStatusBadge({
  status,
  size,
}: {
  readonly status: string;
  readonly size?: 'sm';
}): ReactElement | null {
  const { t } = useTranslation();
  if (!status) return null;
  const tone = TONES[status as keyof typeof TONES] ?? 'neutral';
  return (
    <StatusBadge tone={tone} size={size} data-log-status={status}>
      {t(`accounting.assetMaintenanceLog.options.maintenanceStatus.${status}`, {
        defaultValue: status,
      })}
    </StatusBadge>
  );
}
