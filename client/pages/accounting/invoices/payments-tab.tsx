import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { RelatedItem } from '#components/record-page/model';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { StatusBadge } from '#components/status-badge';

/** The type key of a payment entry in the record page's chain. */
export const PAYMENT_TYPE = 'paymentEntry';

/** The payment entries below an invoice (the chain's direct descendants of that type). */
export function paymentsOf(
  descendants: readonly RelatedItem[],
): readonly RelatedItem[] {
  return descendants.filter(
    (item) => item.type === PAYMENT_TYPE && !item.forbidden && item.id,
  );
}

/**
 * The body of an invoice's "Thanh toán" tab (record-layout.md rule 5, wave 2): the payment schedule and the advances, which the
 * form or the view draws into `setSlot`'s box (their state stays in the tab that holds the invoice), and, once the invoice is
 * approved, "Đã thanh toán N", the payment entries recorded against it.
 */
export function InvoicePaymentsTab({
  setSlot,
  payments,
  linkTo,
}: {
  readonly setSlot: (node: HTMLDivElement | null) => void;
  readonly payments: readonly RelatedItem[];
  /** Left out, the payments are named without a link: their screen is Kế toán's, which is off. */
  readonly linkTo:
    ((type: string, id: string, number?: string | null) => string) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-slot='invoice-payments-tab' className='grid gap-6'>
      <div ref={setSlot} className='grid min-w-0 gap-6 empty:hidden' />
      {payments.length ? (
        <section data-slot='doc-section' className='grid gap-2.5'>
          <div className='flex min-h-8 items-center gap-2'>
            <h3 className='text-sm font-semibold'>
              {t('accountingInvoice.paidTitle')}
            </h3>
            <span className='text-[13px] text-muted-foreground tabular-nums'>
              {payments.length}
            </span>
          </div>
          <ul className='divide-y rounded-lg border'>
            {payments.map((item) => (
              <li
                key={item.id}
                className='flex items-center justify-between gap-3 px-3 py-2 text-[13px] pointer-coarse:min-h-11'
              >
                {linkTo ? (
                  <Link
                    to={linkTo(item.type, item.id ?? '', item.number)}
                    className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                  >
                    {item.number ?? item.id}
                  </Link>
                ) : (
                  <span className='font-medium'>{item.number ?? item.id}</span>
                )}
                {item.status &&
                (DOCUMENT_STATUSES as readonly string[]).includes(
                  item.status,
                ) ? (
                  <StatusBadge status={item.status as DocumentStatus} size='sm'>
                    {t(`docs.statuses.${item.status}`)}
                  </StatusBadge>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
