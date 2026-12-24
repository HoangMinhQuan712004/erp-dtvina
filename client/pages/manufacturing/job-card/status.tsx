import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

// One set of words and colours for job cards and work orders: not started and in progress orange, paused grey, done green.
const TONE = {
  open: 'warning',
  inProgress: 'warning',
  onHold: 'neutral',
  completed: 'success',
} as const;

/** The state of the work on a card (Mở, Đang làm, Tạm dừng, Hoàn thành, Huỷ), which the server writes apart from the approval. */
export function WorkChip({
  status,
  dot,
}: {
  readonly status: string;
  readonly dot?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!status || status === 'cancelled') return null;
  return (
    <StatusBadge size='sm' dot={dot} tone={TONE[status as keyof typeof TONE]}>
      {t(`manufacturing.jobCard.options.workStatus.${status}`)}
    </StatusBadge>
  );
}
