/**
 * The view of a customer payment in a project of short forms (`de-bai-man-xem.md`, mock `mau-that/xem-thu-tien`): which
 * invoices it paid and what each still owes. A draft opens the entry form; a refund keeps its own screen.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import {
  ShortAmount,
  ShortFacts,
  ShortMore,
  ShortParty,
  ShortTable,
  ShortTotals,
} from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import { useMoney } from '../../purchasing/shared-hooks.js';
import { INVOICE_PATH } from '../return/model.js';
import { ORDER_PATH } from '../selling/config.js';
import { daysSince } from '../selling/days.js';
import type { PaymentDetail } from './model.js';

interface PaidRow {
  readonly id: string;
  readonly to: string;
  readonly number: string;
  readonly date: string | null;
  readonly due: string | null;
  readonly amount: number;
  readonly left: number;
}

const rowsOf = (detail: PaymentDetail): PaidRow[] => [
  ...detail.invoices
    .filter((one) => one.amount > 0)
    .map((one) => ({
      id: one.id,
      to: `${INVOICE_PATH}/${encodeURIComponent(one.id)}`,
      number: one.number ?? '',
      date: one.invoiceDate,
      due: one.dueDate,
      amount: one.amount,
      left: one.outstanding,
    })),
  ...detail.orders.map((one) => ({
    id: one.id,
    to: `${ORDER_PATH}/${encodeURIComponent(one.id)}`,
    number: one.number ?? '',
    date: one.orderDate,
    due: one.deliveryDate,
    amount: one.amount,
    left: Number.NaN,
  })),
];

export function ReceiptViewLeft({
  detail,
  companyCurrency,
}: {
  readonly detail: PaymentDetail;
  readonly companyCurrency: string;
}): ReactElement {
  const { t } = useTranslation();
  const money = useMoney(detail.currency, companyCurrency);
  const debt = useMoney(detail.debtCurrency, companyCurrency);
  const source = [detail.source.name, detail.source.accountNo ? `…${detail.source.accountNo.slice(-4)}` : '']
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <ShortParty
        label={t('sales.screens.customer')}
        id={detail.customer.id}
        name={detail.customer.name}
        sub={t('shortForms.view.stillOwes', { amount: debt(detail.owed) })}
      />
      <ShortAmount label={t('shortForms.view.receivedAmount')}>
        <b className='text-28 font-bold tabular-nums'>{money(detail.amount)}</b>
      </ShortAmount>
      <ShortFacts>
        <ViewFact label={t('shortForms.view.receivedOn')}>
          {detail.date ? dayText(detail.date) : ''}
        </ViewFact>
        <ViewFact label={t('shortForms.view.moneySource')}>
          {source || t(`shortForms.view.${detail.source.kind}`)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.referenceNo')}>{detail.referenceNo}</ViewFact>
        <ViewFact label={t('shortForms.view.referenceDate')}>
          {detail.referenceDate ? dayText(detail.referenceDate) : ''}
        </ViewFact>
        <ViewFact label={t('shortForms.view.remarks')} secondary>{detail.remarks}</ViewFact>
        <ShortMore />
      </ShortFacts>
    </>
  );
}

export function ReceiptViewMain({
  detail,
  companyCurrency,
}: {
  readonly detail: PaymentDetail;
  readonly companyCurrency: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const money = useMoney(detail.currency, companyCurrency);
  const debt = useMoney(detail.debtCurrency, companyCurrency);
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value);
  const rows = rowsOf(detail);
  const paid = rows.reduce((sum, row) => sum + row.amount, 0);
  const taken = detail.returns.reduce((sum, one) => sum + one.amount, 0);
  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const columns: DocLineColumn[] = [
    { key: 'invoice', header: t('shortForms.view.invoice'), role: 'name' },
    figure('date', t('shortForms.view.invoiceDate'), 'text', '8rem'),
    figure('due', t('shortForms.view.dueDate'), 'text', '9rem'),
    figure('amount', t('shortForms.view.thisTime'), 'amount', '9rem'),
    figure('left', t('shortForms.view.leftToPay'), 'amount', '9rem'),
  ];
  const cell = (row: PaidRow, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'invoice':
        return (
          <Link to={row.to} className='font-bold text-primary hover:underline'>
            {row.number || row.id}
          </Link>
        );
      case 'date':
        return row.date ? dayText(row.date) : '';
      case 'due': {
        if (!row.due) return '';
        const late = detail.date && row.due.slice(0, 10) < detail.date.slice(0, 10);
        return (
          <span className='grid'>
            {dayText(row.due)}
            <small className={late ? 'text-13 font-semibold text-destructive' : 'text-13 text-muted-foreground'}>
              {late
                ? t('salesCollect.overdueDays', {
                    count: daysSince(row.due.slice(0, 10), detail.date!.slice(0, 10)),
                  })
                : t('shortForms.view.onTime')}
            </small>
          </span>
        );
      }
      case 'amount':
        return <b>{number(row.amount)}</b>;
      case 'left':
        return Number.isNaN(row.left)
          ? ''
          : row.left <= 0
            ? t('shortForms.view.collectedAll')
            : number(row.left);
      default:
        return '';
    }
  };
  return (
    <div data-slot='view-main'>
      {rows.length ? (
      <ShortTable>
        <DocLines<PaidRow>
          mode='view'
          short
          shortCardLabels
          tableId='salesReceipt.view'
          rows={rows}
          columns={columns}
          renderCell={(row, column) => cell(row, column)}
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) => row.number}
        />
      </ShortTable>
      ) : (
        <p data-view-empty className='flex-1'>{t('shortForms.view.noInvoiceYet')}</p>
      )}
      {detail.returns.length ? (
        <section className='grid max-w-[30rem] gap-2'>
          <h3 className='text-14 font-bold'>{t('shortForms.view.deducted')}</h3>
          {detail.returns.map((one) => (
            <div
              key={one.invoiceId}
              className='flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-2'
            >
              <span className='grid'>
                <b className='text-14'>{t('shortForms.view.returnedGoods')}</b>
                <Link
                  to={`${INVOICE_PATH}/${encodeURIComponent(one.invoiceId)}`}
                  className='text-13 text-primary hover:underline'
                >
                  {one.number}
                </Link>
              </span>
              <b className='text-14 tabular-nums'>−{number(one.amount)}</b>
            </div>
          ))}
        </section>
      ) : null}
      <ShortTotals
        cells={[
          { key: 'paid', label: t('shortForms.view.paidInvoices'), value: number(paid) },
          taken > 0 && {
            key: 'returns',
            label: t('shortForms.view.lessReturns'),
            value: `−${number(taken)}`,
          },
          { key: 'owed', label: t('shortForms.view.customerOwes'), value: debt(detail.owed) },
        ]}
        total={{ key: 'amount', label: t('shortForms.view.receivedAmount'), value: money(detail.amount) }}
      />
    </div>
  );
}
