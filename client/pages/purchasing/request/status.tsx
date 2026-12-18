import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { RequestStage } from './model.js';

const TONE: Partial<Record<RequestStage, string>> = {
  waiting:
    'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
  partly:
    'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground',
  awaiting:
    'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground',
  paused:
    'border-tone-slate-border bg-tone-slate-surface text-tone-slate-foreground',
};

/** The one chip of a request: how far it has come, in the words of its purpose. */
export function RequestChip({
  stage,
  purpose,
}: {
  readonly stage: RequestStage;
  readonly purpose: string;
}): ReactElement {
  const { t } = useTranslation();
  const label = t(
    `purchasingDocs.request.stages.${purpose || 'purchase'}.${stage}`,
  );
  const tone = TONE[stage];
  if (tone)
    return (
      <StatusBadge size='sm' className={tone}>
        {label}
      </StatusBadge>
    );
  return (
    <StatusBadge
      size='sm'
      status={
        stage === 'done'
          ? 'completed'
          : (stage as 'draft' | 'review' | 'returned' | 'cancelled' | 'closed')
      }
    >
      {label}
    </StatusBadge>
  );
}
