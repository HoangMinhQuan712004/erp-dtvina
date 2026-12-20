import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { DocumentStatus } from '#components/document-status';
import { StatusBadge } from '#components/status-badge';

/** The one chip of a work order: the approval part and the execution part in one word ("Chưa bắt đầu" is an approved order). */
export function WorkOrderChip({
  status,
}: {
  readonly status: DocumentStatus;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge size='sm' status={status}>
      {t(`manufacturingScreens.workOrder.status.${status}`)}
    </StatusBadge>
  );
}
