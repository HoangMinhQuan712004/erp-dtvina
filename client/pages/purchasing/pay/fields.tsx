import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import {
  DocumentFrame,
  DocView,
  type DocMetaItem,
} from '#components/document-form';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { ORDER_PATH, PAYMENT_PATH } from '../config.js';
import { returnPath } from '../return/model.js';
import { useMoney } from '../shared-hooks.js';
import { SupplierLink } from '../order/fields.js';
import { CashNote } from './cash-note.js';
import { PayLines, type PayLine } from './lines.js';
import { sourceLabel, useAmountText, type PaymentDetail } from './model.js';

export interface PayFieldsProps {
  readonly detail: PaymentDetail;
  readonly companyCurrency: string;
}

/** What a payment that is no longer filled says, only read. */
export function PayFields({
  detail,
  companyCurrency,
}: PayFieldsProps): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const currency = detail.debtCurrency;
  const money = useMoney(currency, companyCurrency);
  const sourceMoney = useMoney(detail.currency, companyCurrency);
  const cash = detail.source.kind === 'cash';
  const cashText = t('purchasingPay.cash');
  const noAccounting = useFeatureOff('accounting');
  const foreign = currency !== companyCurrency;
  // A debt in another currency is never a bare number.
  const debt = (value: number): string =>
    foreign ? `${amount(value)} ${currency}` : amount(value);

  // ---- The head -----------------------------------------------------------------------------------------------------
  const top = (
    <div data-slot='pay-head' className='min-w-0'>
      <DocView
        facts
        meta={
          [
            {
              key: 'supplier',
              label: t('purchasingPay.supplier'),
              value: (
                <SupplierLink
                  id={detail.supplier.id}
                  name={detail.supplier.name}
                />
              ),
              strong: true,
            },
            {
              key: 'source',
              label: t('purchasingPay.source'),
              value: sourceLabel(
                {
                  id: cash ? 'cash' : null,
                  name: detail.source.name,
                  accountNo: detail.source.accountNo,
                },
                cashText,
              ),
            },
            {
              key: 'amount',
              label: t('purchasingPay.amount'),
              value: sourceMoney(detail.amount),
              strong: true,
            },
            {
              key: 'date',
              label: t('purchasingPay.date'),
              value: detail.date ? dayText(detail.date) : '',
            },
          ] satisfies DocMetaItem[]
        }
      />
    </div>
  );

  // ---- The lines ----------------------------------------------------------------------------------------------------
  const invoiceRows: PayLine[] = detail.invoices
    .filter((one) => one.amount > 0)
    .map((one) => ({
      id: one.id,
      type: one.type,
      number: one.number,
      billNo: one.billNo,
      date: one.invoiceDate,
      dueDate: one.dueDate,
      overdueDays: one.overdueDays,
      daysLeft: one.daysLeft,
      figure: one.outstanding,
    }));
  const orderRows: PayLine[] = detail.orders.map((one) => ({
    id: one.id,
    number: one.number,
    date: one.orderDate,
    dueDate: one.scheduleDate,
    figure: one.total,
  }));
  const paidInvoices = Object.fromEntries(
    detail.invoices.map((one) => [one.id, String(one.amount)]),
  );
  const paidOrders = Object.fromEntries(
    detail.orders.map((one) => [one.id, String(one.amount)]),
  );
  const ordersOnly = Boolean(detail.orders.length) && !detail.invoices.length;

  const lines: ReactNode = (
    <div data-slot='pay-body' className='grid min-w-0 content-start gap-3'>
      {detail.status === 'draft' && detail.cashWarning ? (
        <CashNote
          warning={detail.cashWarning}
          invoices={invoiceRows}
          money={money}
        />
      ) : null}
      {detail.invoices.length ? (
        <PayLines
          kind='invoices'
          {...(foreign ? { currency } : {})}
          rows={invoiceRows}
          paid={paidInvoices}
        />
      ) : null}
      {orderRows.length ? (
        <PayLines
          kind='orders'
          {...(foreign ? { currency } : {})}
          rows={orderRows}
          paid={paidOrders}
        />
      ) : null}
    </div>
  );

  // ---- The column beside --------------------------------------------------------------------------------------------
  const discount = detail.discount ?? 0;
  const totals: ReactNode = ordersOnly ? null : (
    <PropertyGroup title={t('purchasingPay.debt')}>
      <FigureRow
        name='owed'
        label={t('purchasingPay.owedByInvoice')}
        value={debt(detail.owed)}
      />
      <FigureRow
        big
        name='remaining'
        label={t(
          detail.status !== 'draft'
            ? 'purchasingPay.remainingAfterDone'
            : 'purchasingPay.remainingAfter',
        )}
        value={money(detail.remaining)}
      />
      {discount > 0 ? (
        <ReadRow label={t('purchasingPay.discount')}>{money(discount)}</ReadRow>
      ) : null}
    </PropertyGroup>
  );

  const paymentBox = cash ? (
    <PropertyGroup
      title={t('purchasingPay.cashVoucher')}
      empty={!detail.payeeName}
    >
      <ReadRow label={t('purchasingPay.payeeName')}>{detail.payeeName}</ReadRow>
    </PropertyGroup>
  ) : (
    <PropertyGroup
      title={t('purchasingPay.bankTransfer')}
      empty={!detail.referenceNo && !detail.referenceDate}
    >
      {detail.referenceNo ? (
        <ReadRow label={t('purchasingPay.referenceNo')}>
          {detail.referenceNo}
        </ReadRow>
      ) : null}
      {detail.referenceDate ? (
        <ReadRow label={t('purchasingPay.referenceDate')}>
          {dayText(detail.referenceDate)}
        </ReadRow>
      ) : null}
    </PropertyGroup>
  );

  const creditBox =
    detail.credits.length && !ordersOnly ? (
      <PropertyGroup title={t('purchasingPay.credits')}>
        <div className='grid gap-1.5' data-slot='pay-credits'>
          {detail.credits.map((one) => (
            <div
              key={one.invoiceId}
              className='flex min-h-8 items-center justify-between gap-2 text-13 pointer-coarse:min-h-11'
            >
              <Link
                to={returnPath('purchaseInvoice', one.invoiceId)}
                className='truncate font-medium text-primary hover:underline'
              >
                {one.number}
              </Link>
              <span className='tabular-nums'>{debt(one.amount)}</span>
            </div>
          ))}
        </div>
        <FigureRow
          label={t('purchasingPay.creditsTaken')}
          value={`−${debt(detail.credits.reduce((sum, one) => sum + one.amount, 0))}`}
        />
      </PropertyGroup>
    ) : null;
  const after = (
    <>
      {creditBox}
      {paymentBox}
      {!noAccounting && detail.status === 'draft' && detail.ledger?.length ? (
        <PropertyGroup title={t('purchasingPay.ledgerOnConfirm')}>
          {detail.ledger.map((row, index) => (
            <FigureRow
              key={index}
              label={t(
                row.debit > 0 ? 'purchasingPay.dr' : 'purchasingPay.cr',
                { account: row.account, name: row.name },
              )}
              value={amount(row.debit || row.credit)}
            />
          ))}
        </PropertyGroup>
      ) : null}
      {detail.advances.length && !ordersOnly ? (
        <PropertyGroup title={t('purchasingPay.paidAhead')}>
          {detail.advances.map((one) => (
            <FigureRow
              key={one.paymentId}
              label={
                <Link
                  to={
                    one.order
                      ? `${ORDER_PATH}/${encodeURIComponent(one.order.id)}`
                      : `${PAYMENT_PATH}/${encodeURIComponent(one.paymentId)}`
                  }
                  className='font-medium text-primary hover:underline'
                >
                  {one.order?.number ??
                    one.number ??
                    t('purchasingPay.paidAhead')}
                </Link>
              }
              value={debt(one.amount)}
            />
          ))}
          {detail.advances.some((one) => one.order) ? (
            <p className='text-12 text-muted-foreground'>
              {t('purchasingPay.paidAheadNote')}
            </p>
          ) : null}
        </PropertyGroup>
      ) : null}
    </>
  );

  return (
    <DocumentFrame
      summary={[
        detail.supplier.name,
        detail.date ? dayText(detail.date) : '',
        detail.amount ? sourceMoney(detail.amount) : '',
      ].filter(Boolean)}
      strip={null}
      top={top}
      totals={totals}
      after={after}
      lines={lines}
      totalsWide
      placement='page'
    />
  );
}
