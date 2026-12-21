import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { DocumentStatus } from '#components/document-status';
import { StatusBadge } from '#components/status-badge';

const CONFIRMED = new Set(['approved', 'active', 'completed']);

/** The one chip of a paper of a work order (issue, entry, consumption, job card): draft, in approval, confirmed or cancelled. */
export function PaperChip({
  status,
}: {
  readonly status: string;
}): ReactElement {
  const { t } = useTranslation();
  const shown = CONFIRMED.has(status) ? 'confirmed' : status;
  return (
    <StatusBadge size='sm' status={status as DocumentStatus}>
      {t(`manufacturingScreens.paper.status.${shown}`, {
        defaultValue: status,
      })}
    </StatusBadge>
  );
}
