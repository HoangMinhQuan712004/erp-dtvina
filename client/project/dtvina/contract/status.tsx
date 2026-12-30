import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

/** Confirmed means signed here; the other states keep the core's words. */
export function ContractStatus({
  status,
}: {
  readonly status: string;
}): ReactElement {
  const { t } = useTranslation();
  const look =
    status === 'approved'
      ? { tone: 'success' as const }
      : status === 'draft'
        ? { status: 'draft' as const }
        : status === 'cancelled'
          ? { status: 'cancelled' as const }
          : {};
  return (
    <StatusBadge size='sm' {...look}>
      {status === 'approved'
        ? t('dtvContract.signed')
        : t(`docs.statuses.${status}`, { defaultValue: status })}
    </StatusBadge>
  );
}
