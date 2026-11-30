import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock, CircleAlert, History } from 'lucide-react';
import type { ReactElement } from 'react';

import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageContextValue } from '#components/record-page/context';
import type { RecordTab } from '#components/record-page/record-page';
import type { RecordPageBundle } from '#components/record-page/model';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { useCatalogLinks } from '../../catalogs/links.js';
import { ReadTable, type ReadColumn } from './read-table.js';

const str = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** The tone of an auto repeat's status (`update_status`): running, switched off, finished. */
// eslint-disable-next-line react-refresh/only-export-components -- shared with the catalog parts, one module per screen.
export const REPEAT_TONES: Readonly<
  Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'>
> = { active: 'success', disabled: 'neutral', completed: 'info' };

/** The tone of one run of the job: made a document, failed, or still being worked on. */
const RUN_TONES: Readonly<
  Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'>
> = {
  created: 'success',
  failed: 'danger',
  claimed: 'info',
  skipped: 'warning',
};

/** Whether the person can see an auto repeat's own tabs: the record's status says whether a run can still happen. */
const runnable = (record: Readonly<Record<string, unknown>>): boolean =>
  str(record.repeatStatus) === 'active' && record.disabled !== true;

/**
 * What the auto repeat says about itself above its fields: why it was switched off (the server's `lastError`), which is the
 * one thing a person who opens the record from the failure notice must read first.
 */
export function AutoRepeatLead({
  record,
}: {
  readonly recordId: string;
  readonly name: string;
  readonly record?: Readonly<Record<string, unknown>>;
}): ReactElement | null {
  const { t } = useTranslation();
  const error = str(record?.lastError).trim();
  if (!error) return null;
  return (
    <Alert variant='destructive' data-slot='auto-repeat-error'>
      <CircleAlert />
      <AlertDescription>
        <span className='block font-medium'>
          {t('accounting.recurring.autoRepeat.failedTitle')}
        </span>
        <span className='block break-words whitespace-pre-wrap'>{error}</span>
      </AlertDescription>
    </Alert>
  );
}

/** The few figures of "Tóm tắt": the status and the next day the job will make a copy. */
// eslint-disable-next-line react-refresh/only-export-components -- shared with the catalog parts, one module per screen.
export function useAutoRepeatSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t } = useTranslation();
  if (!bundle) return [];
  const record = bundle.record;
  const status = str(record.repeatStatus) || 'active';
  const next = str(record.nextScheduleDate);
  return [
    {
      label: t('accounting.autoRepeat.fields.repeatStatus'),
      value: (
        <StatusBadge tone={REPEAT_TONES[status] ?? 'neutral'} size='sm'>
          {t(`accounting.autoRepeat.options.repeatStatus.${status}`)}
        </StatusBadge>
      ),
      text: t(`accounting.autoRepeat.options.repeatStatus.${status}`),
    },
    ...(next && status === 'active'
      ? [
          {
            label: t('accounting.autoRepeat.fields.nextScheduleDate'),
            value: <span className='tabular-nums'>{dayText(next)}</span>,
            text: dayText(next),
          },
        ]
      : []),
  ];
}

/** A day with its weekday ("Thứ ba, 01/12/2026"): what a schedule is read by. */
function useDayWithWeekday(): (value: string) => string {
  const { i18n } = useTranslation();
  return (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value);
    if (!match) return value;
    const weekday = new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${match[0]}T00:00:00Z`));
    return `${weekday}, ${dayText(value)}`;
  };
}

interface ScheduleRow {
  readonly scheduledDate: string;
}

/** "Lịch dự kiến" (`get_auto_repeat_schedule`): every day a copy will be made, or only the next one when there is no end. */
function ScheduleTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const day = useDayWithWeekday();
  const record = page.bundle.record;
  const stopped = !runnable(record);
  const read = useListData<{ data: ScheduleRow[] }>(
    `accounting/autoRepeats/${encodeURIComponent(String(record.id))}/schedule`,
    { active: !stopped, scopes: ['documents/autoRepeat'] },
  );
  const rows = stopped ? [] : read.data?.data;
  const columns: readonly ReadColumn<ScheduleRow & { readonly at: number }>[] =
    [
      {
        id: 'at',
        header: t('accounting.recurring.autoRepeat.scheduleNumber'),
        cell: (row) => <span className='tabular-nums'>{row.at}</span>,
        fit: 80,
      },
      {
        id: 'date',
        header: t('accounting.recurring.autoRepeat.scheduleDate'),
        cell: (row) => <span>{day(row.scheduledDate)}</span>,
        fit: 260,
      },
    ];
  const withEnd = Boolean(str(record.endDate));
  return (
    <div
      className='flex min-w-0 flex-col gap-3'
      data-slot='auto-repeat-schedule'
    >
      {rows && rows.length > 0 && !withEnd ? (
        <p className='text-[13px] text-muted-foreground'>
          {t('accounting.recurring.autoRepeat.scheduleNoEnd')}
        </p>
      ) : null}
      <ReadTable
        tableId='accounting.autoRepeat.schedule'
        rows={rows?.map((row, index) => ({ ...row, at: index + 1 }))}
        columns={columns}
        rowId={(row) => row.scheduledDate}
        loading={!stopped && read.loading}
        empty={{
          icon: CalendarClock,
          title: t(
            stopped
              ? 'accounting.recurring.autoRepeat.scheduleStopped'
              : 'accounting.recurring.autoRepeat.scheduleEmpty',
          ),
          text: t(
            stopped
              ? 'accounting.recurring.autoRepeat.scheduleStoppedText'
              : 'accounting.recurring.autoRepeat.scheduleEmptyText',
          ),
        }}
      />
    </div>
  );
}

interface RunRow {
  readonly scheduleDate: string;
  readonly runStatus: string;
  readonly documentId: string | null;
  readonly documentNumber?: string | null;
  readonly documentType?: string | null;
  readonly error: string | null;
  readonly createdAt: string;
}

/** "Các lần chạy": a row for each day the job worked on, with the document it made or why it did not. */
function RunsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const links = useCatalogLinks('accounting');
  const search = usePageSearch();
  const record = page.bundle.record;
  const read = useListData<{ data: RunRow[] }>(
    `accounting/autoRepeats/${encodeURIComponent(String(record.id))}/runs`,
    { scopes: ['documents/autoRepeat'] },
  );
  const rows = read.data?.data;
  const status = (row: RunRow): ReactElement => (
    <StatusBadge tone={RUN_TONES[row.runStatus] ?? 'neutral'} size='sm'>
      {t(`accounting.recurring.autoRepeat.runStatus.${row.runStatus}`, {
        defaultValue: row.runStatus,
      })}
    </StatusBadge>
  );
  const document = (row: RunRow): ReactElement => {
    if (!row.documentId)
      return <span className='text-muted-foreground'>–</span>;
    const text =
      row.documentNumber || t('accounting.recurring.autoRepeat.runDocument');
    const to = row.documentType
      ? links.recordPath(row.documentType, row.documentId)
      : undefined;
    return to ? (
      <RecordLink to={{ pathname: to, search }}>{text}</RecordLink>
    ) : (
      <span>{text}</span>
    );
  };
  const columns: readonly ReadColumn<RunRow>[] = [
    {
      id: 'date',
      header: t('accounting.recurring.autoRepeat.runDate'),
      cell: (row) => (
        <span className='tabular-nums'>{dayText(row.scheduleDate)}</span>
      ),
      fit: 120,
    },
    {
      id: 'status',
      header: t('accounting.recurring.autoRepeat.runResult'),
      cell: status,
      fit: 130,
    },
    {
      id: 'document',
      header: t('accounting.recurring.autoRepeat.runDocumentColumn'),
      cell: document,
      fit: 170,
    },
    {
      id: 'error',
      header: t('accounting.recurring.autoRepeat.runReason'),
      cell: (row) => (
        <span className='break-words text-muted-foreground'>
          {row.error ?? ''}
        </span>
      ),
      fit: 280,
      autoHide: 1,
    },
  ];
  return (
    <div data-slot='auto-repeat-runs'>
      <ReadTable
        tableId='accounting.autoRepeat.runs'
        rows={rows}
        columns={columns}
        rowId={(row) => `${row.scheduleDate}-${row.createdAt}`}
        loading={read.loading}
        card={(row) => (
          <>
            <span className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium tabular-nums'>
                {dayText(row.scheduleDate)}
              </span>
              {status(row)}
            </span>
            {row.documentId ? document(row) : null}
            {row.error ? (
              <span className='break-words text-muted-foreground'>
                {row.error}
              </span>
            ) : null}
          </>
        )}
        empty={{
          icon: History,
          title: t('accounting.recurring.autoRepeat.runsEmpty'),
          text: t('accounting.recurring.autoRepeat.runsEmptyText'),
        }}
      />
    </div>
  );
}

/** The auto repeat's own tabs, between "Thông tin" and "Nhật ký": its schedule and its runs. */
export const AUTO_REPEAT_TABS = (
  t: (key: string) => string,
): readonly RecordTab[] => [
  {
    value: 'schedule',
    label: t('accounting.recurring.autoRepeat.scheduleTab'),
    content: (page) => <ScheduleTab page={page} />,
  },
  {
    value: 'runs',
    label: t('accounting.recurring.autoRepeat.runsTab'),
    content: (page) => <RunsTab page={page} />,
  },
];
