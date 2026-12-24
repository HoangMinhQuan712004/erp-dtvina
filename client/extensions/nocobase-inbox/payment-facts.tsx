import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { formatAmount } from '#components/approval/money';
import { useListData } from '#hooks/use-list-data';

interface Paid {
  readonly number: string | null;
  readonly amount: number;
}

interface PaymentView {
  readonly supplier?: { readonly name: string };
  readonly customer?: { readonly name: string };
  readonly source: {
    readonly kind: 'cash' | 'bank' | null;
    readonly name: string | null;
    readonly accountNo: string | null;
  };
  readonly ahead: number;
  readonly invoices: readonly Paid[];
  readonly orders: readonly Paid[];
  readonly returns?: readonly Paid[];
  readonly credits: readonly Paid[];
}

/**
 * Who a payment is for, where the money moves from and what it settles: the approver of a payment or a receipt decides on
 * these, and the record itself holds only ids. Read with the viewer's own right; without it nothing is drawn.
 */
export function PaymentFacts({
  recordId,
  record,
}: {
  readonly recordId: string;
  readonly record: Readonly<Record<string, unknown>> | undefined;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const supplier = record?.partyType === 'supplier';
  const view = useListData<{ data: PaymentView }>(
    `${supplier ? 'purchasing/payments' : 'sales/receipts'}/${encodeURIComponent(recordId)}`,
    { active: supplier || record?.partyType === 'customer' },
  ).data?.data;
  if (!view) return null;
  const money = (value: number): string => formatAmount(value, i18n.language);
  const incoming = !supplier && record?.paymentType === 'receive';
  const source = [
    view.source.name ??
      t(
        view.source.kind
          ? view.source.kind === 'cash'
            ? 'inboxPage.drawer.paymentCash'
            : 'inboxPage.drawer.paymentBank'
          : 'shortForms.view.notChosen',
      ),
    view.source.name ? view.source.accountNo : null,
  ]
    .filter(Boolean)
    .join(' ');
  const rows = [
    ...view.invoices.map((one) => ({ label: one.number, value: one.amount })),
    ...view.orders.map((one) => ({
      label: `${t('inboxPage.drawer.paymentAdvance')} ${one.number ?? ''}`,
      value: one.amount,
    })),
    ...(supplier ? view.credits : (view.returns ?? [])).map((one) => ({
      label: `${t('inboxPage.drawer.paymentReturned')} ${one.number ?? ''}`,
      value: -Math.abs(one.amount),
    })),
    ...(view.ahead
      ? [{ label: t('inboxPage.drawer.paymentAhead'), value: view.ahead }]
      : []),
  ].filter((row) => row.value !== 0);
  return (
    <div
      data-testid='inbox-drawer-payment'
      className='overflow-hidden rounded-[10px] border bg-card text-sm'
    >
      <dl className='grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-2 px-3.5 py-3'>
        <dt className='text-muted-foreground'>
          {t(
            incoming
              ? 'inboxPage.drawer.paymentReceivedFrom'
              : 'inboxPage.drawer.paymentPaidTo',
          )}
        </dt>
        <dd className='min-w-0 font-semibold break-words'>
          {(view.supplier ?? view.customer)?.name}
        </dd>
        <dt className='text-muted-foreground'>
          {t('inboxPage.drawer.paymentSource')}
        </dt>
        <dd className='min-w-0 font-semibold break-words'>{source}</dd>
      </dl>
      {rows.length ? (
        <ul className='divide-y border-t'>
          {rows.map((row) => (
            <li key={row.label} className='flex justify-between gap-3 px-3.5 py-2'>
              <span className='min-w-0 break-words'>{row.label}</span>
              <span className='font-semibold tabular-nums'>
                {money(row.value)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
