/**
 * The view of a confirmed payment to a supplier in a project of short forms (`de-bai-man-xem.md`, mock
 * `mau-that/xem-tra-tien`): which invoices it paid and what each still owes, and the returns taken off. A draft opens the
 * entry form.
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

import { formatAmount } from '../../catalogs/form-model.js';
import { PartyDebtCard } from '../../catalogs/party-debt-card.js';
import { daysSince } from '../../sales/selling/days.js';
import { ORDER_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods-model.js';
import { useMoney } from '../shared-hooks.js';
import type { PaymentDetail } from './model.js';

interface PaidRow {
  readonly id: string;
  readonly to: string;
  readonly number: string;
  readonly billNo: string | null;
  readonly date: string | null;
  readonly due: string | null;
  readonly amount: number;
  readonly left: number;
  readonly before: number | null;
}

const rowsOf = (detail: PaymentDetail): PaidRow[] => [
  ...detail.invoices
    .filter((one) => one.amount > 0)
    .map((one) => ({
      id: one.id,
      to: `${INVOICE_PATH}/${encodeURIComponent(one.id)}`,
      number: one.number ?? '',
      billNo: one.billNo,
      date: one.invoiceDate,
      due: one.dueDate,
      amount: one.amount,
      // Once in force the three figures add up as of that day; before that they are about today's debt.
      left:
        one.before === null || one.before === undefined
          ? one.outstanding
          : one.before - one.amount,
      before: one.before ?? null,
    })),
  ...detail.orders.map((one) => ({
    id: one.id,
    to: `${ORDER_PATH}/${encodeURIComponent(one.id)}`,
    number: one.number ?? '',
    billNo: null,
    date: one.orderDate,
    due: one.scheduleDate,
    amount: one.amount,
    left: Number.NaN,
    before: null,
  })),
];

export function PayViewLeft({
  detail,
  companyCurrency,
}: {
  readonly detail: PaymentDetail;
  readonly companyCurrency: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const source = [
    detail.source.name,
    detail.source.accountNo ? `…${detail.source.accountNo.slice(-4)}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <ShortParty
        label={t('homeBoard.columns.supplier')}
        id={detail.supplier.id}
        name={detail.supplier.name}
      />
      <PartyDebtCard
        label={t('shortForms.purchaseView.paidAmount')}
        value={formatAmount(
          String(Math.round(detail.amount * 100) / 100),
          i18n.language,
        )}
        unit={
          detail.currency && detail.currency !== companyCurrency
            ? detail.currency
            : t('purchasingScreens.currency')
        }
      />
      <ShortFacts>
        <ViewFact label={t('shortForms.purchaseView.paidOn')}>
          {detail.date ? dayText(detail.date) : ''}
        </ViewFact>
        <ViewFact label={t('shortForms.view.moneySource')}>
          {source || t(`shortForms.view.${detail.source.kind ?? 'notChosen'}`)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.referenceNo')}>
          {detail.referenceNo}
        </ViewFact>
        <ViewFact label={t('shortForms.view.referenceDate')}>
          {detail.referenceDate ? dayText(detail.referenceDate) : ''}
        </ViewFact>
        <ViewFact label={t('shortForms.view.remarks')} secondary>
          {detail.remarks ? (
            <span className='line-clamp-3' title={detail.remarks}>
              {detail.remarks}
            </span>
          ) : (
            ''
          )}
        </ViewFact>
        <ShortMore />
      </ShortFacts>
    </>
  );
}

export function PayViewMain({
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
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      value,
    );
  const rows = rowsOf(detail);
  const paid = rows.reduce((sum, row) => sum + row.amount, 0);
  const leftShown = rows.reduce(
    (sum, row) => sum + (Number.isFinite(row.left) ? row.left : 0),
    0,
  );
  const taken = detail.credits.reduce((sum, one) => sum + one.amount, 0);
  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const columns: DocLineColumn[] = [
    { key: 'invoice', header: t('shortForms.view.invoice'), role: 'name' },
    figure('date', t('shortForms.view.invoiceDate'), 'text', '8rem'),
    figure('due', t('homeBoard.columns.payBy'), 'text', '9rem'),
    ...(rows.some((row) => row.before !== null)
      ? [
          figure(
            'before',
            t('shortForms.purchaseView.owedBefore'),
            'amount' as const,
            '9rem',
          ),
        ]
      : []),
    figure('amount', t('shortForms.purchaseView.thisTime'), 'amount', '9rem'),
    figure('left', t('shortForms.view.leftToPay'), 'amount', '9rem'),
  ];
  const cell = (row: PaidRow, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'invoice':
        return (
          <span className='grid'>
            <Link
              to={row.to}
              className='font-bold text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
            >
              {row.number || row.id}
            </Link>
            {row.billNo ? (
              <small className='text-13 text-muted-foreground'>
                {t('shortForms.purchaseView.billNumber', {
                  number: row.billNo,
                })}
              </small>
            ) : null}
          </span>
        );
      case 'date':
        return row.date ? dayText(row.date) : '';
      case 'due': {
        if (!row.due) return '';
        const late =
          detail.date && row.due.slice(0, 10) < detail.date.slice(0, 10);
        return (
          <span className='grid'>
            {dayText(row.due)}
            <small
              className={
                late
                  ? 'text-13 font-semibold text-destructive'
                  : 'text-13 font-semibold text-(--status-success)'
              }
            >
              {late
                ? t('salesCollect.overdueDays', {
                    count: daysSince(
                      row.due.slice(0, 10),
                      detail.date.slice(0, 10),
                    ),
                  })
                : t('shortForms.view.onTime')}
            </small>
          </span>
        );
      }
      case 'before':
        return row.before === null ? '' : number(row.before);
      case 'amount':
        return number(row.amount);
      case 'left':
        return Number.isNaN(row.left)
          ? ''
          : row.left <= 0
            ? (
                <b className='text-(--status-success)'>
                  {t('shortForms.purchaseView.paidFull')}
                </b>
              )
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
            tableId='purchasePayment.view'
            rows={rows}
            columns={columns}
            renderCell={(row, column) => cell(row, column)}
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={(row) => row.number}
          />
        </ShortTable>
      ) : (
        <p data-view-empty className='flex-1'>
          {t('shortForms.view.noInvoiceYetPaid')}
        </p>
      )}
      {detail.credits.length ? (
        <section className='grid max-w-[30rem] gap-2'>
          <h3 className='text-14 font-bold'>{t('shortForms.view.deducted')}</h3>
          {detail.credits.map((one) => (
            <div
              key={one.invoiceId}
              className='flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-2'
            >
              <span className='grid'>
                <b className='text-14'>
                  {t('shortForms.purchaseView.returnedGoods')}
                </b>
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
          {
            key: 'paid',
            label: t('shortForms.purchaseView.paidInvoices'),
            value: number(paid),
          },
          taken > 0 && {
            key: 'returns',
            label: t('shortForms.view.lessReturns'),
            value: `−${number(taken)}`,
          },
          // Today's debt; said only when it is not what the table above already leaves.
          (Boolean(netted) || Math.round((detail.owed - leftShown) * 100) !== 0) && {
            key: 'owed',
            label: netted ? (
              <>
                {t('shortForms.view.owesNow')}
                <span data-slot='owed-netted' className='block text-12 text-muted-foreground'>
                  {netted}
                </span>
              </>
            ) : (
              t('shortForms.view.owesNow')
            ),
            value: debt(detail.owed),
          },
        ]}
        total={{
          key: 'amount',
          label: t('shortForms.purchaseView.paidAmount'),
          value: money(detail.amount),
        }}
      />
    </div>
  );
}
