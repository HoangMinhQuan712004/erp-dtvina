import { useTranslation } from '@nocobase/i18n/client';
import { CalendarCheck } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import { useLinkTo } from '#components/record-page/use-link-to';
import { RecordLink } from '#components/record-link';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { dayText } from '#lib/day-text';

import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import type { RunBooking } from './model.js';
import { useRecordTexts } from './use-record-texts.js';

/**
 * What a document booked, under its fields: the periods, each with its invoice and the journal entry it went through. A row that
 * could not be booked is not listed here: ERPNext logs it and mails the person (`deferred_accounting_error`), and the next run tries
 * the row again.
 */
export function RunResult({
  bookings,
  loading,
  failed,
}: {
  readonly bookings: readonly RunBooking[] | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const linkTo = useLinkTo();
  const money = useMemo(() => {
    const format = new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 6,
    });
    return (value: number) => format.format(value);
  }, [i18n.language]);
  const wanted = useMemo(
    () =>
      (bookings ?? [])
        .filter((booking) => booking.journalEntryId)
        .map((booking) => ({
          type: 'journalEntry',
          id: booking.journalEntryId ?? '',
        })),
    [bookings],
  );
  const texts = useRecordTexts(wanted);

  if (failed)
    return (
      <Alert variant='destructive'>
        <AlertDescription>
          {t('accounting.deferred.run.failed')}
        </AlertDescription>
      </Alert>
    );
  if (!bookings)
    return (
      <div className='flex flex-col gap-3' aria-busy={loading}>
        <Skeleton className='h-6 w-48' />
        <Skeleton className='h-24 w-full' />
      </div>
    );

  const bookingColumns: readonly ReadColumn<RunBooking>[] = [
    {
      id: 'invoice',
      header: t('accounting.deferred.run.invoice'),
      cell: (booking) =>
        booking.voucherNumber ? (
          <RecordLink
            to={linkTo(
              booking.voucherType,
              booking.voucherId,
              booking.voucherNumber,
            )}
          >
            {booking.voucherNumber}
          </RecordLink>
        ) : null,
      fit: 150,
    },
    {
      id: 'item',
      header: t('accounting.deferred.run.item'),
      cell: (booking) => (
        <span className='break-words'>{booking.itemName ?? ''}</span>
      ),
      fit: 180,
      autoHide: 2,
    },
    {
      id: 'period',
      header: t('accounting.deferred.schedule.period'),
      cell: (booking) => (
        <span className='tabular-nums whitespace-normal break-words'>
          {dayText(booking.periodStart)} – {dayText(booking.periodEnd)}
        </span>
      ),
      fit: 230,
    },
    {
      id: 'amount',
      header: t('accounting.deferred.schedule.amount'),
      align: 'end',
      cell: (booking) => (
        <span className='tabular-nums whitespace-nowrap'>
          {money(booking.amount)}
        </span>
      ),
      fit: 130,
    },
    {
      id: 'journal',
      header: t('accounting.deferred.schedule.journal'),
      cell: (booking) => {
        const text = booking.journalEntryId
          ? (texts.get(`journalEntry:${booking.journalEntryId}`) ?? '')
          : '';
        return booking.journalEntryId && text ? (
          <RecordLink to={linkTo('journalEntry', booking.journalEntryId, text)}>
            {text}
          </RecordLink>
        ) : null;
      },
      fit: 130,
      autoHide: 1,
    },
  ];

  return (
    <div data-slot='deferred-run-result' className='flex flex-col gap-6'>
      <section
        data-slot='deferred-run-bookings'
        aria-label={t('accounting.deferred.run.bookingsTitle')}
        className='flex flex-col gap-3'
      >
        <h3 className='text-[16px] font-semibold'>
          {t('accounting.deferred.run.bookingsTitle')}
        </h3>
        <ReadTable
          tableId='accounting.deferred.run.bookings'
          rows={bookings}
          columns={
            // Booked straight to the ledger there is no journal entry: the column would be empty on every row.
            bookings.some((booking) => booking.journalEntryId)
              ? bookingColumns
              : bookingColumns.filter((column) => column.id !== 'journal')
          }
          rowId={(booking, index) =>
            `${booking.voucherId}-${booking.periodStart}-${index}`
          }
          card={(booking) => (
            <>
              <span className='flex flex-wrap items-center justify-between gap-2'>
                <span className='font-medium'>
                  {booking.voucherNumber ?? ''}
                </span>
                <span className='tabular-nums'>{money(booking.amount)}</span>
              </span>
              <span className='text-muted-foreground'>
                {booking.itemName ?? ''}
              </span>
              <span className='text-muted-foreground tabular-nums'>
                {dayText(booking.periodStart)} – {dayText(booking.periodEnd)}
              </span>
            </>
          )}
          empty={{
            icon: CalendarCheck,
            title: t('accounting.deferred.run.emptyTitle'),
            text: t('accounting.deferred.run.emptyText'),
          }}
        />
      </section>
    </div>
  );
}
