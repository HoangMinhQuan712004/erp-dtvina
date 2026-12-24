import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { formatAmount } from '#components/approval/money';

/** What a new payment fills: what is owed less what vouchers still being approved hold; all of it where they hold it all. */
// eslint-disable-next-line react-refresh/only-export-components -- goes with the note
export function freeOf(
  owed: number,
  held: { readonly pending?: number | undefined },
): number {
  const free = Math.round((owed - (held.pending ?? 0)) * 100) / 100;
  return free > 0 ? free : owed;
}

/** Said on the invoice itself, so that it is not paid twice while the first voucher waits. */
export function PendingNote({
  amount,
}: {
  readonly amount: number | undefined;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!amount) return null;
  return (
    <span className='block text-13 font-normal whitespace-normal text-(--status-warning)'>
      {t('shortForms.view.waitingApproval', {
        amount: formatAmount(amount, i18n.language),
      })}
    </span>
  );
}
