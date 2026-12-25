import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { DeliveryShown, OrderShown, QuotationShown } from './model.js';

const TONE = {
  violet:
    'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
  cyan: 'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground',
  amber:
    'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground',
  slate:
    'border-tone-slate-border bg-tone-slate-surface text-tone-slate-foreground',
  rose: 'border-tone-rose-border bg-tone-rose-surface text-tone-rose-foreground',
  green:
    'border-tone-green-border bg-tone-green-surface text-tone-green-foreground',
} as const;

const TONED: Partial<
  Record<OrderShown | QuotationShown | DeliveryShown, keyof typeof TONE>
> = {
  toBill: 'amber',
  partlyBilled: 'amber',
  return: 'rose',
  goodsReturned: 'slate',
  open: 'violet',
  partlyOrdered: 'amber',
  ordered: 'green',
  lost: 'rose',
  expired: 'amber',
  superseded: 'slate',
  toDeliver: 'amber',
  toDeliverAndBill: 'amber',
  paused: 'slate',
};

/** The one chip of a quotation or an order: what a person reads it as, not the process status underneath. */
export function SellingChip({
  shown,
  kind,
}: {
  readonly shown: OrderShown | QuotationShown | DeliveryShown;
  readonly kind: 'quotation' | 'order' | 'delivery';
}): ReactElement {
  const { t } = useTranslation();
  const label = t(`sales.screens.${kind}.status.${shown}`);
  const tone = TONED[shown];
  if (tone)
    return (
      <StatusBadge size='sm' className={TONE[tone]}>
        {label}
      </StatusBadge>
    );
  const status =
    shown === 'completed'
      ? 'completed'
      : (shown as 'draft' | 'review' | 'returned' | 'cancelled' | 'closed');
  return (
    <StatusBadge size='sm' status={status}>
      {label}
    </StatusBadge>
  );
}
