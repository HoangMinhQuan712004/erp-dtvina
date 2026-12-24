import { useTranslation } from '@nocobase/i18n/client';
import { invoiceWord } from '#components/accounting-document/invoice-words';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { formatAmount } from '#components/approval/money';
import type { RelatedItem } from '#components/record-page/model';
import { useListData } from '#hooks/use-list-data';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { StatusBadge } from '#components/status-badge';

/**
 * The body of an invoice's "Thanh toán" tab (record-layout.md rule 5, wave 2): the payment schedule and the advances, which the
 * form or the view draws into `setSlot`'s box (their state stays in the tab that holds the invoice), and, once the invoice is
 * approved, "Đã thanh toán N", the payment entries recorded against it.
 */
export function InvoicePaymentsTab({
  sale = false,
  setSlot,
  payments,
  invoiceId,
  advances,
  linkTo,
}: {
  /** A sales invoice names its payments "Đã thu", a purchase invoice "Đã thanh toán". */
  readonly sale?: boolean;
  readonly setSlot: (node: HTMLDivElement | null) => void;
  readonly payments: readonly RelatedItem[];
  readonly invoiceId: string;
  /** The invoice's own `advances` rows: what it took from money paid ahead. */
  readonly advances: readonly Readonly<Record<string, unknown>>[];
  /** Left out (Kế toán is off), a payment opens on the screen of Mua hàng or Bán hàng. */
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
              {invoiceWord(t, sale, 'paidTitle')}
            </h3>
            <span className='text-[13px] text-muted-foreground tabular-nums'>
              {payments.length}
            </span>
          </div>
          <ul className='divide-y rounded-lg border'>
            {payments.map((item) => (
              <PaymentRow
                key={item.id}
                item={item}
                sale={sale}
                invoiceId={invoiceId}
                advances={advances}
                linkTo={linkTo}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** One voucher that paid the invoice: its number, how much of it went to this invoice, and its state. */
function PaymentRow({
  item,
  sale,
  invoiceId,
  advances,
  linkTo,
}: {
  readonly item: RelatedItem;
  readonly sale: boolean;
  readonly invoiceId: string;
  readonly advances: readonly Readonly<Record<string, unknown>>[];
  readonly linkTo:
    ((type: string, id: string, number?: string | null) => string) | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const base = sale ? 'sales/receipts' : 'purchasing/payments';
  const id = item.id ?? '';
  const voucher = item.type === 'paymentEntry' && Boolean(id);
  const view = useListData<{
    data: { invoices: readonly { id: string; amount: number }[] };
  }>(`${base}/${encodeURIComponent(id)}`, { active: voucher }).data?.data;
  const ahead = advances
    .filter((row) => row.referenceName === id)
    .reduce((sum, row) => sum + Number(row.allocatedAmount ?? 0), 0);
  const paid =
    view?.invoices.find((one) => one.id === invoiceId)?.amount || ahead;
  const to = linkTo
    ? linkTo(item.type, id, item.number)
    : view
      ? `/${base}/${encodeURIComponent(id)}`
      : undefined;
  return (
    <li className='flex items-center justify-between gap-3 px-3 py-2 text-[13px] pointer-coarse:min-h-11'>
      {to ? (
        <Link
          to={to}
          className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
        >
          {item.number ?? item.id}
        </Link>
      ) : (
        <span className='font-medium'>{item.number ?? item.id}</span>
      )}
      {paid ? (
        <span className='ml-auto font-semibold tabular-nums'>
          {formatAmount(paid, i18n.language)}
        </span>
      ) : null}
      {item.status &&
      (DOCUMENT_STATUSES as readonly string[]).includes(item.status) ? (
        <StatusBadge status={item.status as DocumentStatus} size='sm'>
          {t(`docs.statuses.${item.status}`)}
        </StatusBadge>
      ) : null}
    </li>
  );
}
