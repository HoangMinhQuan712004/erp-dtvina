/**
 * The view of a customer payment in a project of short forms (`de-bai-man-xem.md`, mock `mau-that/xem-thu-tien`): which
 * invoices it paid and what each still owes. A draft opens the entry form.
 * A refund has the same frame: the returns paid back take the place of the invoices.
 */
import { owedNote } from '#components/short-form/owed-note';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import {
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
  readonly before: number;
  readonly amount: number;
  readonly left: number;
}

const rowsOf = (detail: PaymentDetail): PaidRow[] => [
  // A refund: each row is a return paid back.
  ...(detail.kind === 'refund' ? detail.returns : []).map((one) => ({
    id: one.invoiceId,
    to: `${INVOICE_PATH}/${encodeURIComponent(one.invoiceId)}`,
    number: one.number ?? '',
    date: one.date,
    due: null,
    before: one.before ?? Number.NaN,
    amount: one.amount,
    left: one.before ? one.before - one.amount : Number.NaN,
  })),
  ...detail.invoices
    .filter((one) => one.amount > 0)
    .map((one) => ({
      id: one.id,
      to: `${INVOICE_PATH}/${encodeURIComponent(one.id)}`,
      number: one.number ?? '',
      date: one.invoiceDate,
      due: one.dueDate,
      before: one.before ?? Number.NaN,
      amount: one.amount,
      // What this receipt left owing, so the row adds up; later money shows in the customer's total.
      left: one.before ? one.before - one.amount : one.outstanding,
    })),
  ...detail.orders.map((one) => ({
    id: one.id,
    to: `${ORDER_PATH}/${encodeURIComponent(one.id)}`,
    number: one.number ?? '',
    date: one.orderDate,
    due: one.deliveryDate,
    before: Number.NaN,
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
  const refund = detail.kind === 'refund';
  const source = [detail.source.name, detail.source.accountNo ? `…${detail.source.accountNo.slice(-4)}` : '']
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <ShortParty
        label={t('sales.screens.customer')}
        id={detail.customer.id}
        name={detail.customer.name}
      />
      {/* The label sits inside the box with its figure. */}
      <div data-short-facts data-short-paid className='grid gap-1 px-3.5 py-3'>
        <span data-short-label>
          {t(refund ? 'shortForms.view.refundedAmount' : 'shortForms.view.receivedAmount')}
        </span>
        <b className='text-28 font-bold tabular-nums'>{money(detail.amount)}</b>
      </div>
      <ShortFacts>
        <ViewFact label={t(refund ? 'shortForms.view.refundedOn' : 'shortForms.view.receivedOn')}>
          {detail.date ? dayText(detail.date) : ''}
        </ViewFact>
        <ViewFact label={t('shortForms.view.moneySource')}>
          {source || t(`shortForms.view.${detail.source.kind ?? 'notChosen'}`)}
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
  const netted = owedNote(t, detail, debt);
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value);
  const refund = detail.kind === 'refund';
  // A cancelled paper moved no money: what was entered stands, with nothing taken off any debt.
  const cancelled = detail.status === 'cancelled';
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
    { key: 'invoice', header: t(refund ? 'shortForms.view.creditInvoice' : 'shortForms.view.invoice'), role: 'name' },
    figure('date', t(refund ? 'shortForms.view.returnedOn' : 'shortForms.view.invoiceDate'), 'text', '8rem'),
    ...(refund ? [] : [figure('due', t('shortForms.view.dueDate'), 'text', '9rem')]),
    figure('before', t(refund ? 'shortForms.view.refundBefore' : 'shortForms.view.owedBefore'), 'amount', '10rem'),
    figure('amount', t(refund ? 'shortForms.view.refundNow' : 'shortForms.view.thisTime'), 'amount', '9rem'),
    ...(cancelled ? [] : [figure('left', t('shortForms.view.leftToPay'), 'amount', '9rem')]),
  ];
  const cell = (row: PaidRow, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'invoice':
        return (
          <Link to={row.to} className='font-bold text-primary hover:underline pointer-coarse:py-3'>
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
            <small className={late ? 'text-13 font-semibold text-destructive' : 'text-13 font-semibold text-tone-green-foreground'}>
              {late
                ? t('salesCollect.overdueDays', {
                    count: daysSince(row.due.slice(0, 10), detail.date.slice(0, 10)),
                  })
                : t('shortForms.view.onTime')}
            </small>
          </span>
        );
      }
      case 'before':
        return Number.isNaN(row.before) ? '' : number(row.before);
      case 'amount':
        return <b>{number(row.amount)}</b>;
      case 'left':
        return Number.isNaN(row.left)
          ? ''
          : row.left <= 0 ? (
            <b className='text-tone-green-foreground'>
              {t(refund ? 'shortForms.view.refundedAll' : 'shortForms.view.collectedAll')}
            </b>
          ) : (
            number(row.left)
          );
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
      {!refund && !cancelled && detail.returns.length ? (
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
        cells={cancelled ? [] : [
          { key: 'paid', label: t(refund ? 'shortForms.view.refundedReturns' : 'shortForms.view.paidInvoices'), value: number(paid) },
          !refund && taken > 0 && {
            key: 'returns',
            label: t('shortForms.view.lessReturns'),
            value: `−${number(taken)}`,
          },
          // Today's debt; said when it is not what the table above already leaves, or it has things netted off.
          (Boolean(netted) ||
            Math.round(
              (detail.owed -
                rows.reduce(
                  (sum, row) => sum + (Number.isFinite(row.left) ? row.left : 0),
                  0,
                )) *
                100,
            ) !== 0) && {
            key: 'owed',
            label: netted ? (
              <>
                {t('shortForms.view.customerOwesNow')}
                <span data-slot='owed-netted' className='block text-12 text-muted-foreground'>
                  {netted}
                </span>
              </>
            ) : (
              t('shortForms.view.customerOwesNow')
            ),
            value: debt(detail.owed),
          },
        ]}
        total={{
          key: 'amount',
          label: t(refund ? 'shortForms.view.refundedAmount' : 'shortForms.view.receivedAmount'),
          value: money(detail.amount),
        }}
      />
    </div>
  );
}
