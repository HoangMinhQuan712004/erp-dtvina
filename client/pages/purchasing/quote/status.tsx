import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { QuotationStage, RfqStage } from './model.js';

const TONE = {
  amber:
    'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground',
  violet:
    'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
  cyan: 'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground',
  green:
    'border-tone-green-border bg-tone-green-surface text-tone-green-foreground',
  blue: 'border-tone-blue-border bg-tone-blue-surface text-tone-blue-foreground',
  rose: 'border-tone-rose-border bg-tone-rose-surface text-tone-rose-foreground',
  slate:
    'border-tone-slate-border bg-tone-slate-surface text-tone-slate-foreground',
} as const;

const RFQ_TONES: Partial<Record<RfqStage, keyof typeof TONE>> = {
  waiting: 'amber',
  received: 'cyan',
  paused: 'slate',
};

const QUOTATION_TONES: Partial<Record<QuotationStage, keyof typeof TONE>> = {
  valid: 'blue',
  partly: 'cyan',
  ordered: 'green',
  expired: 'rose',
  paused: 'slate',
};

type Plain = 'draft' | 'review' | 'returned' | 'cancelled' | 'closed';

function Chip({
  tone,
  status,
  label,
}: {
  readonly tone?: keyof typeof TONE;
  readonly status: string;
  readonly label: string;
}): ReactElement {
  if (tone)
    return (
      <StatusBadge size='sm' className={TONE[tone]}>
        {label}
      </StatusBadge>
    );
  return (
    <StatusBadge size='sm' status={status as Plain}>
      {label}
    </StatusBadge>
  );
}

export function RfqChip({ stage }: { readonly stage: RfqStage }): ReactElement {
  const { t } = useTranslation();
  return (
    <Chip
      tone={RFQ_TONES[stage]}
      status={stage}
      label={t(`purchasingDocs.rfq.stages.${stage}`)}
    />
  );
}

export function QuotationChip({
  stage,
}: {
  readonly stage: QuotationStage;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Chip
      tone={QUOTATION_TONES[stage]}
      status={stage}
      label={t(`purchasingDocs.quotation.stages.${stage}`)}
    />
  );
}
