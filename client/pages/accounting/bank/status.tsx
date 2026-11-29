import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

const TONE: Readonly<
  Record<string, 'neutral' | 'info' | 'warning' | 'success' | 'danger'>
> = {
  pending: 'neutral',
  settled: 'info',
  unreconciled: 'warning',
  reconciled: 'success',
  cancelled: 'danger',
};

/** The ERPNext status of a bank transaction (`bankTransactionStatus`): what is still to match is amber, what is done is green. */
export function BankStatusBadge({
  status,
  size,
}: {
  readonly status: string;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone={TONE[status] ?? 'neutral'} {...(size ? { size } : {})}>
      {t(`accounting.bankTransaction.options.bankTransactionStatus.${status}`, {
        defaultValue: status,
      })}
    </StatusBadge>
  );
}
