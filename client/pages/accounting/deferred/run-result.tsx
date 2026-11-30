import { useTranslation } from '@nocobase/i18n/client';
import { CalendarCheck, TriangleAlert } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import { useLinkTo } from '#components/record-page/record-page';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { dayText } from '#lib/day-text';

import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import {
  runTone,
  splitPeriod,
  type RunBooking,
  type RunDetail,
  type RunError,
} from './model.js';
import { useErrorText } from './use-runs.js';
import { useRecordTexts } from './use-record-texts.js';

const periodOf = (period: string): string => {
  const [start, end] = splitPeriod(period);
  return start ? `${dayText(start)} – ${dayText(end)}` : '';
};

/**
 * What a run made, under its document's fields: the state and the count of periods it booked, the rows it could not book (the
 * invoice, the period and why) and the periods it booked, each with its invoice and the journal entry it went through. The rows
 * that failed are tried again by the next run (ERPNext returns at the first failure of a row, `deferred_accounting_error`).
 */
export function RunResult({
  run,
  loading,
  failed,
}: {
  readonly run: RunDetail | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const linkTo = useLinkTo();
  const errorText = useErrorText();
  const money = useMemo(() => {
    const format = new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 6,
    });
    return (value: number) => format.format(value);
  }, [i18n.language]);
  const wanted = useMemo(
    () =>
      (run?.bookings ?? [])
        .filter((booking) => booking.journalEntryId)
        .map((booking) => ({
          type: 'journalEntry',
          id: booking.journalEntryId ?? '',
        })),
    [run],
  );
  const texts = useRecordTexts(wanted);

  if (failed)
    return (
      <Alert variant='destructive'>
        <AlertDescription>{t('accounting.deferred.run.failed')}</AlertDescription>
      </Alert>
    );
  if (!run)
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

  const errorColumns: readonly ReadColumn<RunError>[] = [
    {
      id: 'invoice',
      header: t('accounting.deferred.run.invoice'),
      cell: (error) => <span className='font-medium'>{error.voucher}</span>,
      fit: 150,
    },
    {
      id: 'period',
      header: t('accounting.deferred.schedule.period'),
      cell: (error) => (
        <span className='tabular-nums whitespace-normal break-words'>
          {periodOf(error.period)}
        </span>
      ),
      fit: 230,
    },
    {
      id: 'reason',
      header: t('accounting.deferred.run.reason'),
      cell: (error) => <span className='break-words'>{errorText(error)}</span>,
      fit: 320,
    },
  ];

  return (
    <div data-slot='deferred-run-result' className='flex flex-col gap-6'>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
        <StatusBadge tone={runTone(run.status)} size='sm'>
          {t(`accounting.deferred.run.status.${run.status}`)}
        </StatusBadge>
        <span className='text-sm text-muted-foreground'>
          {t('accounting.deferred.run.booked', { count: run.booked })}
        </span>
      </div>
      {run.errors.length > 0 ? (
        <section
          data-slot='deferred-run-errors'
          aria-label={t('accounting.deferred.run.errorsTitle', {
            count: run.errors.length,
          })}
          className='flex flex-col gap-3'
        >
          <Alert variant='destructive'>
            <TriangleAlert aria-hidden />
            <AlertTitle>
              {t('accounting.deferred.run.errorsTitle', {
                count: run.errors.length,
              })}
            </AlertTitle>
            <AlertDescription>
              {t('accounting.deferred.run.errorsNote')}
            </AlertDescription>
          </Alert>
          <ReadTable
            tableId='accounting.deferred.run.errors'
            rows={run.errors}
            columns={errorColumns}
            rowId={(error, index) => `${error.lineId}-${error.period}-${index}`}
            card={(error) => (
              <>
                <span className='font-medium'>{error.voucher}</span>
                <span className='text-muted-foreground tabular-nums'>
                  {periodOf(error.period)}
                </span>
                <span className='break-words'>{errorText(error)}</span>
              </>
            )}
            empty={{ icon: TriangleAlert, title: '', text: '' }}
          />
        </section>
      ) : null}
      <section
        data-slot='deferred-run-bookings'
        aria-label={t('accounting.deferred.run.bookingsTitle')}
        className='flex flex-col gap-3'
      >
        <h3 className='text-base font-semibold'>
          {t('accounting.deferred.run.bookingsTitle')}
        </h3>
        <ReadTable
          tableId='accounting.deferred.run.bookings'
          rows={run.bookings}
          columns={
            // Booked straight to the ledger there is no journal entry: the column would be empty on every row.
            run.bookings.some((booking) => booking.journalEntryId)
              ? bookingColumns
              : bookingColumns.filter((column) => column.id !== 'journal')
          }
          rowId={(booking, index) =>
            `${booking.voucherId}-${booking.periodStart}-${index}`
          }
          card={(booking) => (
            <>
              <span className='flex flex-wrap items-center justify-between gap-2'>
                <span className='font-medium'>{booking.voucherNumber ?? ''}</span>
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
