import { useTranslation } from '@nocobase/i18n/client';
import type { CSSProperties, ReactElement } from 'react';
import { cn } from 'cn';

import {
  invoiceStatusOf,
  type PaymentTone,
} from '#components/accounting-document/invoice-status';
import {
  invoiceWord,
  isSaleRecord,
} from '#components/accounting-document/invoice-words';
import { StatusBadge } from '#components/status-badge';
import { Badge } from '#components/ui/badge';

const style = (tone: PaymentTone): CSSProperties =>
  ({
    '--badge-status': `var(--status-pay-${tone === 'unpaid' ? 'unpaid' : tone})`,
    '--badge-status-foreground': `var(--status-pay-${tone}-foreground)`,
  }) as CSSProperties;

/** Overdue is the same red as a cancelled document's chip (the owner's "Quá hạn" red). */
const overdueStyle = {
  '--badge-status': 'var(--status-cancelled)',
  '--badge-status-foreground': 'var(--status-cancelled-foreground)',
} as CSSProperties;

/**
 * The status of an invoice: one chip per dimension (owner 2026-12-06, record-layout rule 1). While the invoice is overdue
 * the payment chip itself is "Quá hạn" in red, never a second chip beside "Chưa trả" or "Trả một phần"; how many days
 * late is a row of the property column.
 */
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
      {view.payment && view.overdue ? (
        <Badge
          variant='outline'
          data-size={size}
          data-status='payment'
          data-dot=''
          data-payment='overdue'
          style={overdueStyle}
        >
          {t('accountingInvoice.overdue')}
        </Badge>
      ) : view.payment ? (
        <Badge
          variant='outline'
          data-size={size}
          data-status='payment'
          data-dot=''
          data-payment={view.payment.key}
          style={style(view.payment.tone)}
        >
          {invoiceWord(
            t,
            isSaleRecord(record),
            `paymentStatus.${view.payment.key}`,
          )}
        </Badge>
      ) : view.document ? (
        <StatusBadge status={view.document} size={size}>
          {t(`docs.statuses.${view.document}`)}
        </StatusBadge>
      ) : null}
    </span>
  );
}
