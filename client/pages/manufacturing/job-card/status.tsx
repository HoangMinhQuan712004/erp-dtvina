import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

const TONE: Record<string, string> = {
  inProgress:
    'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground',
  completed:
    'border-tone-green-border bg-tone-green-surface text-tone-green-foreground',
  onHold:
    'border-tone-slate-border bg-tone-slate-surface text-tone-slate-foreground',
  open: 'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
};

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
    <StatusBadge size='sm' dot={dot} className={TONE[status]}>
      {t(`manufacturing.jobCard.options.workStatus.${status}`)}
    </StatusBadge>
  );
}
