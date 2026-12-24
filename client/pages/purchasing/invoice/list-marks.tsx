import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import type { To } from 'react-router';
import { cn } from 'cn';

import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { dayText } from '#lib/day-text';

import { today } from '../../accounting/invoices/draft.js';
import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import { daysPast, numberOf } from '../model.js';
import { overdueBy } from './overdue.js';

/** The mark of an invoice whose supplier was to correct it and has not. */
export function AwaitingChip({
  record,
}: {
  readonly record: Readonly<Record<string, unknown>>;
}): ReactElement | null {
  const { t } = useTranslation();
  if (record.awaitingAdjustment !== true) return null;
  return (
    <StatusBadge
      size='sm'
      className='border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground'
    >
      {t('purchasingScreens.invoice.status.awaitingAdjustment')}
    </StatusBadge>
  );
}

/** Under the due date of an invoice still owed: how many days late, or how soon. */
export function DueNote({
  record,
}: {
  readonly record: Readonly<Record<string, unknown>>;
}): ReactElement | null {
  const due = typeof record.dueDate === 'string' ? record.dueDate : '';
  if (
    !due ||
    record.status !== 'approved' ||
    numberOf(record.outstandingAmount) <= 0
  )
    return null;
  const past = daysPast(due, today());
  // Further than a week away says nothing the date does not.
  if (past < -7) return null;
  return (
    <span
      className={cn(
        'block text-12 whitespace-nowrap',
        past > 0 ? 'text-destructive' : 'text-tone-amber-foreground',
      )}
    >
      <DueWords past={past} />
    </span>
  );
}

function DueWords({ past }: { readonly past: number }): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {past > 0
        ? t('purchasingScreens.invoice.due.past', { count: past })
        : past === 0
          ? t('purchasingScreens.invoice.due.today')
          : past === -1
            ? t('purchasingScreens.invoice.due.tomorrow')
            : t('purchasingScreens.invoice.due.left', { count: -past })}
    </>
  );
}

type Invoice = Readonly<Record<string, unknown>>;

const textValue = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** The one badge of a purchase invoice's row: waiting for a correction and being held stand in place of the payment. */
export function PurchaseStatus({
  record,
}: {
  readonly record: Invoice;
}): ReactElement {
  const { t } = useTranslation();
  if (record.awaitingAdjustment === true)
    return (<AwaitingChip record={record} />) as ReactElement;
  if (record.onHold === true && record.status === 'approved')
    return (
      <StatusBadge
        size='sm'
        data-slot='hold-mark'
        className='border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground'
      >
        {t('accountingInvoice.holdMark')}
      </StatusBadge>
    );
  return <InvoiceStatusBadge record={record} size='sm' />;
}

/** A purchase invoice on a phone (mock `hoa-don-list-390`): number and badge, supplier and money owed, the due day. */
export function PurchaseCard({
  record,
  name,
  select,
  actions,
  to,
  amount,
}: {
  readonly record: Invoice;
  readonly name: string;
  readonly select?: ReactNode;
  readonly actions?: ReactNode;
  readonly to: To;
  readonly amount: (value: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const total = textValue(record.grandTotal);
  const owed = textValue(record.outstandingAmount);
  const due = textValue(record.dueDate);
  const open = record.status === 'approved' && numberOf(owed) > 0;
  const past = overdueBy(record);
  const soon = open && past >= -7;
  return (
    <div
      data-slot='invoice-card'
      className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-3 pl-3 text-sm'
    >
      <div className='flex min-h-7 items-center gap-2'>
        {select ? <span className='relative z-10 flex'>{select}</span> : null}
        <RecordLink
          to={to}
          className='whitespace-nowrap tabular-nums after:absolute after:inset-0 after:rounded-lg'
        >
          {textValue(record.number)}
        </RecordLink>
        <span className='ml-auto flex min-w-0'>
          <PurchaseStatus record={record} />
        </span>
        {actions ? <span className='relative z-10'>{actions}</span> : null}
      </div>
      <div className='flex items-baseline justify-between gap-3'>
        <span className='min-w-0 flex-1 break-words'>{name}</span>
        {total ? (
          <span className='shrink-0 font-semibold whitespace-nowrap tabular-nums'>
            {amount(open ? owed : total)}
          </span>
        ) : null}
      </div>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3 text-13 text-muted-foreground'>
        <span
          className={cn(
            past > 0 && 'text-destructive',
            soon && past <= 0 && 'text-tone-amber-foreground',
          )}
        >
          {open && due ? (
            <>
              {t('purchasingScreens.invoice.side.dueOn', {
                date: dayText(due),
              })}
              {soon ? ', ' : ''}
              {soon ? (
                past === 0 ? (
                  t('purchasingScreens.invoice.side.todayShort')
                ) : (
                  <DueWords past={past} />
                )
              ) : null}
            </>
          ) : (
            dayText(textValue(record.billDate) || textValue(record.postingDate))
          )}
        </span>
        {open && numberOf(owed) < numberOf(total) ? (
          <span className='tabular-nums'>
            {t('purchasingScreens.invoice.side.ofTotal', {
              amount: amount(total),
            })}
          </span>
        ) : null}
      </div>
    </div>
  );
}
