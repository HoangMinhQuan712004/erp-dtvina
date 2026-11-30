import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock, Pencil, Plus, Trash2, Play } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { RecordLink } from '#components/record-link';
import { useLinkTo } from '#components/record-page/record-page';
import type { RecordPageContextValue } from '#components/record-page/context';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useRecordTexts } from '../deferred/use-record-texts.js';
import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import {
  canBookRow,
  reasonOf,
  rowState,
  scheduleTotals,
  useAssetSchedules,
  useAssetWrites,
  type RowState,
  type ScheduleRowView,
  type ScheduleView,
} from './depreciation.js';
import { NumberPager } from './number-pager.js';

/** Rows of a schedule shown at once: 60 monthly rows are five pages, read by number. */
const PAGE_SIZE = 12;

/** The words of a refused write: the reason's own sentence when the app has one, else a general line. */
function useReasonText(): (error: unknown, fallback: string) => string {
  const { t } = useTranslation();
  return (error, fallback) => {
    const reason = reasonOf(error);
    if (!reason) return fallback;
    const key = `docs.errors.${reason}`;
    const said = t(key);
    return said !== key ? said : fallback;
  };
}

function useMoney(): (value: number) => string {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const format = new Intl.NumberFormat(i18n.language, {
      maximumFractionDigits: 6,
    });
    return (value: number) => format.format(value);
  }, [i18n.language]);
}

/**
 * The "Lịch khấu hao" tab of a card (asset.js `render_depreciation_schedule_view`, asset_depreciation_schedule.json): one table for
 * each depreciation book with the date, the amount, the accumulated amount, the value left and the journal entry that booked the
 * row. A row that is due and has no entry has the "Ghi khấu hao" button (`make_depreciation_entry` of the row's own date). The rows of
 * a Manual book are typed while the card is a draft (the table is editable only for the Manual method, asset_depreciation_schedule.js
 * `make_schedules_editable`). A draft card that has not been saved since it was made shows the schedule it would get, so the person
 * sees the rows before approving.
 */
export function ScheduleTab({
  page,
  canEdit,
}: {
  readonly page: RecordPageContextValue;
  readonly canEdit: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const record = page.bundle.record;
  const id = String(record.id);
  const calculates =
    record.calculateDepreciation !== false &&
    record.calculateDepreciation !== 'false';
  const read = useAssetSchedules(id, calculates);
  if (!calculates)
    return (
      <div className='px-3 pt-4 pb-4 @xl/record:px-6'>
        <Alert data-slot='asset-schedule-none'>
          <AlertDescription>
            {t('accounting.assetSchedule.notCalculated')}
          </AlertDescription>
        </Alert>
      </div>
    );
  if (read.failed)
    return (
      <div className='px-3 pt-4 pb-4 @xl/record:px-6'>
        <Alert variant='destructive'>
          <AlertDescription>
            {t('accounting.assetSchedule.failed')}
          </AlertDescription>
        </Alert>
      </div>
    );
  if (!read.schedules)
    return (
      <div
        className='flex flex-col gap-3 px-3 pt-4 pb-4 @xl/record:px-6'
        aria-busy={read.loading}
      >
        <Skeleton className='h-6 w-48' />
        <Skeleton className='h-32 w-full' />
      </div>
    );
  if (!read.schedules.length)
    return (
      <div className='px-3 pt-4 pb-4 @xl/record:px-6'>
        <ReadTable<ScheduleRowView>
          tableId='asset-schedule-empty'
          rows={[]}
          columns={[]}
          rowId={(row) => row.scheduleDate}
          empty={{
            icon: CalendarClock,
            title: t('accounting.assetSchedule.emptyTitle'),
            text: t('accounting.assetSchedule.emptyText'),
          }}
        />
      </div>
    );
  const netPurchase = Number(record.netPurchaseAmount ?? 0);
  return (
    <div
      data-slot='asset-schedule'
      className='flex min-w-0 flex-col gap-8 px-3 pt-4 pb-4 @xl/record:px-6'
    >
      {read.schedules.map((schedule) => (
        <ScheduleSection
          key={`${schedule.financeBookId}-${schedule.id ?? 'preview'}`}
          assetId={id}
          schedule={schedule}
          netPurchase={netPurchase}
          canEdit={canEdit}
          onChanged={() => {
            read.reload();
            page.reload();
          }}
        />
      ))}
    </div>
  );
}

function StateBadge({ state }: { readonly state: RowState }): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge
      tone={
        state === 'booked' ? 'success' : state === 'due' ? 'warning' : 'neutral'
      }
      size='sm'
      data-row-state={state}
    >
      {t(`accounting.assetSchedule.state.${state}`)}
    </StatusBadge>
  );
}

function ScheduleSection({
  assetId,
  schedule,
  netPurchase,
  canEdit,
  onChanged,
}: {
  readonly assetId: string;
  readonly schedule: ScheduleView;
  readonly netPurchase: number;
  readonly canEdit: boolean;
  readonly onChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const linkTo = useLinkTo();
  const money = useMoney();
  const toaster = useToaster();
  const writes = useAssetWrites();
  const reasonText = useReasonText();
  const canUpdate = useDocumentCan('asset', 'update').can;
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const today = companyToday();
  const totals = scheduleTotals(schedule.rows);
  const wanted = useMemo(
    () => [
      ...(schedule.financeBook
        ? [{ type: 'financeBook', id: schedule.financeBook }]
        : []),
      ...schedule.rows.flatMap((row) => [
        ...(row.journalEntry
          ? [{ type: 'journalEntry', id: row.journalEntry }]
          : []),
        ...(row.shift ? [{ type: 'assetShiftFactor', id: row.shift }] : []),
      ]),
    ],
    [schedule],
  );
  const texts = useRecordTexts(wanted);
  const textOf = (type: string, key: string | null): string =>
    key ? (texts.get(`${type}:${key}`) ?? '') : '';
  const heading =
    textOf('financeBook', schedule.financeBook) ||
    t('accounting.assetUi.defaultBook');
  const method = schedule.depreciationMethod
    ? t(
        `accounting.assetFinanceBook.options.depreciationMethod.${schedule.depreciationMethod}`,
        {
          defaultValue: '',
        },
      )
    : '';
  const pages = Math.max(1, Math.ceil(schedule.rows.length / PAGE_SIZE));
  const shown = schedule.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const offset = (page - 1) * PAGE_SIZE;
  const manualDraft =
    schedule.status === 'draft' &&
    !schedule.preview &&
    schedule.depreciationMethod === 'manual' &&
    canEdit;

  async function book(row: ScheduleRowView): Promise<void> {
    if (!row.id) return;
    setBusy(row.id);
    setProblem(null);
    try {
      const done = await writes.bookRow(assetId, {
        rowId: row.id,
        financeBook: schedule.financeBook,
      });
      toaster.show({
        type: done.booked.length ? 'success' : 'info',
        title: done.booked.length
          ? t('accounting.assetSchedule.booked', {
              date: dayText(row.scheduleDate),
            })
          : t('accounting.assetSchedule.nothingBooked'),
      });
      onChanged();
    } catch (error) {
      setProblem(reasonText(error, t('accounting.assetSchedule.bookFailed')));
    } finally {
      setBusy(null);
    }
  }

  const bookButton = (row: ScheduleRowView): ReactElement | null =>
    canUpdate && canBookRow(schedule, row, today) ? (
      <Button
        type='button'
        size='sm'
        variant='outline'
        className='pointer-coarse:min-h-11'
        disabled={busy !== null}
        data-action='asset-book-depreciation'
        onClick={() => void book(row)}
      >
        <Play data-icon='inline-start' aria-hidden />
        {t('accounting.assetSchedule.book')}
      </Button>
    ) : null;
  const journal = (row: ScheduleRowView): ReactElement | null => {
    const text = textOf('journalEntry', row.journalEntry);
    return row.journalEntry && text ? (
      <RecordLink to={linkTo('journalEntry', row.journalEntry, text)}>
        {text}
      </RecordLink>
    ) : null;
  };
  const left = (row: ScheduleRowView): number =>
    Math.round((netPurchase - row.accumulatedDepreciationAmount) * 1e6) / 1e6;

  const columns: readonly ReadColumn<ScheduleRowView>[] = [
    {
      id: 'no',
      header: t('accounting.assetSchedule.no'),
      cell: (row) => (
        <span className='tabular-nums'>{offset + shown.indexOf(row) + 1}</span>
      ),
      fit: 60,
    },
    {
      id: 'date',
      header: t('accounting.assetSchedule.date'),
      cell: (row) => (
        <span className='tabular-nums whitespace-nowrap'>
          {dayText(row.scheduleDate)}
        </span>
      ),
      fit: 110,
    },
    {
      id: 'amount',
      header: t('accounting.assetSchedule.amount'),
      align: 'end',
      cell: (row) => (
        <span className='tabular-nums whitespace-nowrap'>
          {money(row.depreciationAmount)}
        </span>
      ),
      fit: 130,
    },
    {
      id: 'accumulated',
      header: t('accounting.assetSchedule.accumulated'),
      align: 'end',
      cell: (row) => (
        <span className='tabular-nums whitespace-nowrap'>
          {money(row.accumulatedDepreciationAmount)}
        </span>
      ),
      fit: 130,
      autoHide: 2,
    },
    {
      id: 'left',
      header: t('accounting.assetSchedule.left'),
      align: 'end',
      cell: (row) => (
        <span className='tabular-nums whitespace-nowrap'>
          {money(left(row))}
        </span>
      ),
      fit: 130,
      autoHide: 3,
    },
    ...(schedule.shiftBased
      ? [
          {
            id: 'shift',
            header: t('accounting.assetSchedule.shift'),
            cell: (row: ScheduleRowView) =>
              textOf('assetShiftFactor', row.shift),
            fit: 90,
            autoHide: 4,
          },
        ]
      : []),
    {
      id: 'state',
      header: t('accounting.assetSchedule.stateHeader'),
      cell: (row) => <StateBadge state={rowState(row, today)} />,
      fit: 120,
    },
    {
      id: 'journal',
      header: t('accounting.assetSchedule.journal'),
      cell: journal,
      fit: 150,
      autoHide: 1,
    },
    {
      id: 'action',
      header: '',
      align: 'end',
      cell: bookButton,
      fit: 150,
      min: 150,
    },
  ];

  return (
    <section
      data-slot='asset-schedule-book'
      aria-label={heading}
      className='flex flex-col gap-4'
    >
      <header className='flex flex-wrap items-start justify-between gap-2'>
        <div className='flex min-w-0 flex-col gap-1'>
          <h3 className='text-base font-semibold break-words'>{heading}</h3>
          <p className='text-sm text-muted-foreground'>
            {[
              method,
              t('accounting.assetUi.bookSummary', {
                count: schedule.totalNumberOfDepreciations,
                months: schedule.frequencyOfDepreciation,
              }),
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
        {manualDraft && !editing ? (
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            data-action='asset-schedule-edit'
            onClick={() => setEditing(true)}
          >
            <Pencil data-icon='inline-start' aria-hidden />
            {t('accounting.assetSchedule.edit')}
          </Button>
        ) : null}
      </header>
      {schedule.preview ? (
        <Alert data-slot='asset-schedule-preview'>
          <AlertDescription>
            {t('accounting.assetSchedule.preview')}
          </AlertDescription>
        </Alert>
      ) : null}
      <dl className='grid grid-cols-3 gap-x-4 gap-y-1 text-sm'>
        <Figure
          label={t('accounting.assetSchedule.total')}
          value={money(totals.total)}
        />
        <Figure
          label={t('accounting.assetSchedule.bookedTotal')}
          value={money(totals.booked)}
        />
        <Figure
          label={t('accounting.assetSchedule.remaining')}
          value={money(totals.remaining)}
        />
      </dl>
      {problem ? (
        <Alert
          variant='destructive'
          data-slot='asset-schedule-error'
          role='alert'
        >
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      {editing && schedule.id ? (
        <ManualRows
          scheduleId={schedule.id}
          rows={schedule.rows}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      ) : (
        <>
          <ReadTable<ScheduleRowView>
            tableId={`asset-schedule-${schedule.financeBookId}`}
            rows={shown}
            columns={columns}
            rowId={(row) => row.id ?? row.scheduleDate}
            card={(row) => (
              <>
                <span className='flex flex-wrap items-center justify-between gap-2'>
                  <span className='font-medium tabular-nums'>
                    {dayText(row.scheduleDate)}
                  </span>
                  <StateBadge state={rowState(row, today)} />
                </span>
                <span className='tabular-nums'>
                  {money(row.depreciationAmount)}
                </span>
                <span className='text-muted-foreground tabular-nums'>
                  {t('accounting.assetSchedule.leftShort', {
                    value: money(left(row)),
                  })}
                </span>
                {journal(row)}
                {bookButton(row)}
              </>
            )}
            empty={{
              icon: CalendarClock,
              title: t('accounting.assetSchedule.emptyTitle'),
              text: t('accounting.assetSchedule.emptyText'),
            }}
          />
          <NumberPager
            page={page}
            pages={pages}
            onPage={setPage}
            label={t('accounting.assetSchedule.pages')}
          />
        </>
      )}
    </section>
  );
}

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

interface EditRow {
  readonly key: string;
  readonly scheduleDate: string;
  readonly amount: string;
}

/**
 * The rows of a Manual book while the card is a draft: the date and the amount of each, the accumulated amount beside it worked out
 * as `set_accumulated_depreciation` does. The server holds the rules (each amount above zero, no date before the available date, the
 * rows add up to the value to depreciate) and says which one is broken; the sentence shows above the rows.
 */
function ManualRows({
  scheduleId,
  rows,
  onClose,
  onSaved,
}: {
  readonly scheduleId: string;
  readonly rows: readonly ScheduleRowView[];
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const writes = useAssetWrites();
  const reasonText = useReasonText();
  const money = useMoney();
  const [items, setItems] = useState<readonly EditRow[]>(() =>
    rows.map((row, index) => ({
      key: `r${index}`,
      scheduleDate: row.scheduleDate,
      amount: String(row.depreciationAmount),
    })),
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const first = rows[0];
  const opening = first
    ? first.accumulatedDepreciationAmount - first.depreciationAmount
    : 0;
  const accumulated = items.map(
    (_item, index) =>
      opening +
      items
        .slice(0, index + 1)
        .reduce((all, item) => all + (Number(item.amount) || 0), 0),
  );
  const change = (key: string, patch: Partial<EditRow>): void =>
    setItems((held) =>
      held.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  async function save(): Promise<void> {
    setBusy(true);
    setProblem(null);
    try {
      await writes.saveRows(
        scheduleId,
        items.map((item) => ({
          scheduleDate: item.scheduleDate,
          depreciationAmount: Number(item.amount) || 0,
        })),
      );
      onSaved();
    } catch (error) {
      setProblem(reasonText(error, t('accounting.assetSchedule.saveFailed')));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div data-slot='asset-schedule-edit' className='flex flex-col gap-3'>
      {problem ? (
        <Alert variant='destructive' role='alert'>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      <ul className='flex flex-col gap-2'>
        {items.map((item, index) => (
          <li
            key={item.key}
            className='grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 rounded-lg border p-3 @xl/record:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'
          >
            <span className='hidden pb-2 text-sm tabular-nums text-muted-foreground @xl/record:block'>
              {index + 1}
            </span>
            <DatePicker
              id={`asset-schedule-date-${item.key}`}
              label={t('accounting.assetSchedule.date')}
              value={item.scheduleDate}
              clearable={false}
              onChange={(value) => change(item.key, { scheduleDate: value })}
            />
            <Input
              inputMode='decimal'
              aria-label={t('accounting.assetSchedule.amount')}
              className='h-10 text-right tabular-nums pointer-coarse:h-11'
              value={item.amount}
              onChange={(event) =>
                change(item.key, { amount: event.target.value })
              }
            />
            <span className='col-span-2 text-right text-sm tabular-nums whitespace-nowrap text-muted-foreground @xl/record:col-span-1 @xl/record:pb-2'>
              {t('accounting.assetSchedule.accumulatedShort', {
                value: money(accumulated[index] ?? 0),
              })}
            </span>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              className='pointer-coarse:size-11'
              aria-label={t('accounting.assetSchedule.removeRow', {
                row: index + 1,
              })}
              disabled={items.length <= 1}
              onClick={() =>
                setItems((held) =>
                  held.filter((other) => other.key !== item.key),
                )
              }
            >
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Button
          type='button'
          variant='outline'
          className='pointer-coarse:min-h-11'
          onClick={() =>
            setItems((held) => [
              ...held,
              {
                key: `n${held.length}-${Date.now()}`,
                scheduleDate: held.at(-1)?.scheduleDate ?? '',
                amount: '0',
              },
            ])
          }
        >
          <Plus data-icon='inline-start' aria-hidden />
          {t('accounting.assetSchedule.addRow')}
        </Button>
        <div className='flex flex-wrap gap-2'>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={busy}
            onClick={onClose}
          >
            {t('accounting.assetSchedule.cancelEdit')}
          </Button>
          <Button
            type='button'
            className='pointer-coarse:min-h-11'
            disabled={busy}
            data-action='asset-schedule-save'
            onClick={() => void save()}
          >
            {t('accounting.assetSchedule.save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
