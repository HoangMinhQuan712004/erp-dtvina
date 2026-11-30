import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import { useLinkTo } from '#components/record-page/record-page';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { dayText } from '#lib/day-text';

import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import {
  PROCESS_DEFERRED_TYPE,
  periodLines,
  type PeriodLine,
  type Schedule,
  type ScheduleRow,
} from './model.js';
import { useRecordTexts } from './use-schedule.js';

/**
 * The "Lịch phân bổ" tab of an invoice (U-B19; ERPNext shows the deferred entries in the invoice's General Ledger): for each deferred
 * row, the service's dates and holding account, what the row has booked and what is left, and one line for each period, booked (with
 * the day, the run that booked it and the journal entry when it went through one) or still to come. A period to come is what the next
 * run will book, worked out by the server as the run does. A cancelled invoice shows what was booked and nothing to come.
 */
export function DeferredScheduleTab({
  schedule,
  loading,
  failed,
  cancelled,
}: {
  readonly schedule: Schedule | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly cancelled: boolean;
}): ReactElement {
  const { t } = useTranslation();
  if (failed)
    return (
      <Alert variant='destructive'>
        <AlertDescription>{t('accounting.deferred.schedule.failed')}</AlertDescription>
      </Alert>
    );
  if (!schedule)
    return (
      <div
        className='flex flex-col gap-3 px-3 pb-4 @xl/record:px-6'
        aria-busy={loading}
      >
        <Skeleton className='h-6 w-48' />
        <Skeleton className='h-32 w-full' />
      </div>
    );
  return (
    <div
      data-slot='deferred-schedule'
      className='flex min-w-0 flex-col gap-8 px-3 pb-4 @xl/record:px-6'
    >
      {schedule.rows.map((row, index) => (
        <ScheduleSection
          key={row.lineId}
          row={row}
          index={index}
          cancelled={cancelled}
        />
      ))}
    </div>
  );
}

function ScheduleSection({
  row,
  index,
  cancelled,
}: {
  readonly row: ScheduleRow;
  readonly index: number;
  readonly cancelled: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const linkTo = useLinkTo();
  const money = useMemo(() => {
    const format = new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 6,
    });
    return (value: number) => format.format(value);
  }, [i18n.language]);
  const lines = useMemo(
    () =>
      periodLines(cancelled ? { ...row, planned: [] } : row),
    [row, cancelled],
  );
  const wanted = useMemo(
    () => [
      ...(row.holdingAccount
        ? [{ type: 'account', id: row.holdingAccount }]
        : []),
      ...lines.flatMap((line) => [
        ...(line.processId
          ? [{ type: PROCESS_DEFERRED_TYPE, id: line.processId }]
          : []),
        ...(line.journalEntryId
          ? [{ type: 'journalEntry', id: line.journalEntryId }]
          : []),
      ]),
    ],
    [row.holdingAccount, lines],
  );
  const texts = useRecordTexts(wanted);
  const textOf = (type: string, id: string | null): string =>
    id ? (texts.get(`${type}:${id}`) ?? '') : '';

  const allColumns: readonly ReadColumn<PeriodLine>[] = [
    {
      id: 'period',
      header: t('accounting.deferred.schedule.period'),
      cell: (line) => (
        <span className='tabular-nums'>{periodText(line)}</span>
      ),
      fit: 200,
    },
    {
      id: 'amount',
      header: t('accounting.deferred.schedule.amount'),
      align: 'end',
      cell: (line) => (
        <span className='tabular-nums whitespace-nowrap'>
          {money(line.amount)}
        </span>
      ),
      fit: 130,
    },
    {
      id: 'state',
      header: t('accounting.deferred.schedule.state'),
      cell: (line) => <PeriodBadge line={line} />,
      fit: 110,
    },
    {
      id: 'bookedOn',
      header: t('accounting.deferred.schedule.bookedOn'),
      cell: (line) => (
        <span className='tabular-nums'>
          {line.bookedOn ? dayText(line.bookedOn) : ''}
        </span>
      ),
      fit: 110,
      autoHide: 2,
    },
    {
      id: 'run',
      header: t('accounting.deferred.schedule.run'),
      cell: (line) => {
        const text = textOf(PROCESS_DEFERRED_TYPE, line.processId);
        return line.processId && text ? (
          <RecordLink to={linkTo(PROCESS_DEFERRED_TYPE, line.processId, text)}>
            {text}
          </RecordLink>
        ) : null;
      },
      fit: 130,
      autoHide: 1,
    },
    {
      id: 'journal',
      header: t('accounting.deferred.schedule.journal'),
      cell: (line) => {
        const text = textOf('journalEntry', line.journalEntryId);
        return line.journalEntryId && text ? (
          <RecordLink to={linkTo('journalEntry', line.journalEntryId, text)}>
            {text}
          </RecordLink>
        ) : null;
      },
      fit: 130,
      autoHide: 3,
    },
  ];
  // A period booked straight to the ledger has no journal entry: when no period has one the column would be empty on every row.
  const columns = lines.some((line) => line.journalEntryId)
    ? allColumns
    : allColumns.filter((column) => column.id !== 'journal');
  const account = textOf('account', row.holdingAccount);
  const heading = row.itemName || t('accounting.deferred.schedule.row', { number: index + 1 });
  const stopped = Boolean(row.serviceStopDate);

  return (
    <section
      data-slot='deferred-schedule-row'
      aria-label={heading}
      className='flex flex-col gap-4'
    >
      <header className='flex flex-col gap-1'>
        <h3 className='text-base font-semibold break-words'>{heading}</h3>
        <p className='text-sm text-muted-foreground'>
          {t('accounting.deferred.schedule.service', {
            start: row.serviceStartDate ? dayText(row.serviceStartDate) : '',
            end: row.serviceEndDate ? dayText(row.serviceEndDate) : '',
          })}
          {stopped
            ? ` ${t('accounting.deferred.schedule.stopped', { date: dayText(row.serviceStopDate ?? '') })}`
            : ''}
        </p>
        {account ? (
          <p className='text-sm text-muted-foreground'>
            {t('accounting.deferred.schedule.holding', { account })}
          </p>
        ) : null}
      </header>
      <dl className='grid grid-cols-3 gap-x-4 gap-y-1 text-sm'>
        <Figure
          label={t('accounting.deferred.schedule.total')}
          value={money(row.total)}
        />
        <Figure
          label={t('accounting.deferred.schedule.booked')}
          value={money(row.booked)}
        />
        <Figure
          label={t('accounting.deferred.schedule.remaining')}
          value={money(row.remaining)}
        />
      </dl>
      <ReadTable
        tableId={`accounting.deferred.schedule.${index}`}
        rows={lines}
        columns={columns}
        rowId={(line) => line.key}
        card={(line) => (
          <>
            <span className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium tabular-nums'>{periodText(line)}</span>
              <PeriodBadge line={line} />
            </span>
            <span className='tabular-nums'>{money(line.amount)}</span>
            {line.bookedOn ? (
              <span className='text-muted-foreground tabular-nums'>
                {t('accounting.deferred.schedule.bookedOnShort', {
                  date: dayText(line.bookedOn),
                })}
              </span>
            ) : null}
            {textOf(PROCESS_DEFERRED_TYPE, line.processId) ? (
              <RecordLink
                to={linkTo(
                  PROCESS_DEFERRED_TYPE,
                  line.processId ?? '',
                  textOf(PROCESS_DEFERRED_TYPE, line.processId),
                )}
              >
                {textOf(PROCESS_DEFERRED_TYPE, line.processId)}
              </RecordLink>
            ) : null}
          </>
        )}
        empty={{
          icon: CalendarClock,
          title: t('accounting.deferred.schedule.emptyTitle'),
          text: t('accounting.deferred.schedule.emptyText'),
        }}
      />
    </section>
  );
}

const periodText = (line: PeriodLine): string =>
  `${dayText(line.start)} – ${dayText(line.end)}`;

function Figure({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}): ReactElement {
  return (
    <div className='flex min-w-0 flex-col'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='font-medium tabular-nums whitespace-nowrap'>{value}</dd>
    </div>
  );
}

function PeriodBadge({ line }: { readonly line: PeriodLine }): ReactElement {
  const { t } = useTranslation();
  return line.state === 'booked' ? (
    <StatusBadge tone='success' size='sm'>
      {t('accounting.deferred.schedule.stateBooked')}
    </StatusBadge>
  ) : (
    <StatusBadge tone='warning' size='sm'>
      {t('accounting.deferred.schedule.statePlanned')}
    </StatusBadge>
  );
}
