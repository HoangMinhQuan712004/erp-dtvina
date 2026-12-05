import { useTranslation } from '@nocobase/i18n/client';
import type { CSSProperties, ReactElement } from 'react';
import { cn } from 'cn';

import {
  invoiceStatusOf,
  type PaymentTone,
} from '#components/accounting-document/invoice-status';
import { StatusBadge } from '#components/status-badge';
import { Badge } from '#components/ui/badge';

const style = (tone: PaymentTone): CSSProperties =>
  ({
    '--badge-status': `var(--status-pay-${tone === 'unpaid' ? 'unpaid' : tone})`,
    '--badge-status-foreground': `var(--status-pay-${tone}-foreground)`,
  }) as CSSProperties;

/** The status of an invoice, and "Quá hạn" beside it while it is overdue. */
export function InvoiceStatusBadge({
  record,
  size,
  className,
}: {
  readonly record: Readonly<Record<string, unknown>>;
  readonly size?: 'sm';
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const view = invoiceStatusOf(record);
  if (!view) return null;
  return (
    <span
      data-slot='invoice-status'
      className={cn('inline-flex flex-wrap items-center gap-1.5', className)}
    >
      {view.payment ? (
        <Badge
          variant='outline'
          data-size={size}
          data-status='payment'
          data-dot=''
          data-payment={view.payment.key}
          style={style(view.payment.tone)}
        >
          {t(`accountingInvoice.paymentStatus.${view.payment.key}`)}
        </Badge>
      ) : view.document ? (
        <StatusBadge status={view.document} size={size}>
          {t(`docs.statuses.${view.document}`)}
        </StatusBadge>
      ) : null}
      {view.overdue ? (
        <span
          data-slot='overdue-mark'
          className='text-xs font-semibold whitespace-nowrap text-destructive'
        >
          {t('accountingInvoice.overdue')}
        </span>
      ) : null}
    </span>
  );
}
