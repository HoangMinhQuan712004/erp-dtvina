import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { dayText } from '#lib/day-text';

import { DELIVERY_PATH, ORDER_PATH } from '../selling/config.js';
import { useChainHead } from './chain-head.js';

const LINK =
  'relative font-medium text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5';

const CUSTOMER_PATH = '/sales/customers';

/**
 * Where an invoice came from, as one row of "label value" under the title (mock `hoa-don-nhap`, `hoa-don-da-thu`): the customer, the
 * order and the delivery note its rows bill, and the day the goods left. Nothing is drawn for an invoice that names neither the order
 * nor the note (a sale typed directly).
 */
export function ChainFacts({
  order,
  note,
  customer = '',
  customerName = '',
}: {
  readonly order: string;
  readonly note: string;
  readonly customer?: string;
  readonly customerName?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const orderHead = useChainHead('salesOrder', order);
  const noteHead = useChainHead('deliveryNote', note);
  if (!order && !note) return null;
  const fact = (
    label: string,
    value: ReactElement,
    slot: string,
  ): ReactElement => (
    <span
      key={slot}
      data-slot={slot}
      className='flex min-w-0 items-baseline gap-2 text-13'
    >
      <span className='text-muted-foreground'>{label}</span>
      {value}
    </span>
  );
  const link = (path: string, id: string, text: string): ReactElement => (
    <Link to={`${path}/${encodeURIComponent(id)}`} className={LINK}>
      {text || '…'}
    </Link>
  );
  return (
    <div
      data-slot='invoice-chain-facts'
      className='flex min-w-0 flex-wrap gap-x-8 gap-y-1'
    >
      {customer
        ? fact(
            t('sales.screens.invoice.chain.customer'),
            link(CUSTOMER_PATH, customer, customerName),
            'fact-customer',
          )
        : null}
      {order
        ? fact(
            t('sales.screens.invoice.chain.order'),
            link(ORDER_PATH, order, orderHead.number),
            'fact-order',
          )
        : null}
      {note
        ? fact(
            t('sales.screens.invoice.chain.note'),
            link(DELIVERY_PATH, note, noteHead.number),
            'fact-note',
          )
        : null}
      {note && noteHead.date
        ? fact(
            t('sales.screens.invoice.chain.deliveredOn'),
            <span className='font-medium tabular-nums'>
              {dayText(noteHead.date)}
            </span>,
            'fact-date',
          )
        : null}
    </div>
  );
}
