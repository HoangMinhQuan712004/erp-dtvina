import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock, Play } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DocDialog } from '#components/document-form';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { useLinkTo } from '#components/record-page/record-page';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import { PROCESS_DEFERRED_KEY } from './process-config.js';
import { lastEndedMonth, runTone, wholeMonth, type Run } from './model.js';
import { useDeferredRuns, useErrorText } from './use-runs.js';

/** `2026-11-29T18:56:12.066` as "29/11/2026 18:56": the run's own clock, the way every list writes a moment. */
const momentText = (value: string): string =>
  `${dayText(value.slice(0, 10))} ${value.slice(11, 16)}`;

/** `2026-10` as "10/2026". */
const monthLabel = (month: string): string =>
  `${month.slice(5, 7)}/${month.slice(0, 4)}`;

/** Up to this many failed rows are spelled out in a list row; the rest are counted. */
const SHOWN_ERRORS = 2;

/**
 * "Nhật ký phân bổ": the latest runs of the deferral job (ERPNext has no such list, its runs are the Process Deferred Accounting
 * documents): when, which kind and days, how it started, its state, how many periods it booked and the rows it could not book. A
 * run made from a document links to it. "Chạy ngay" does what the hourly job does now, for the months that have ended and are not
 * booked yet, and says so before it runs.
 */
export function DeferredRunsPage(): ReactElement {
  const { t } = useTranslation();
  const linkTo = useLinkTo();
  const errorText = useErrorText();
  const canCreate = useDocumentCan(PROCESS_DEFERRED_KEY, 'create').can;
  const [open, setOpen] = useState(false);
  const read = useDeferredRuns({});

  const how = (run: Run): string => t(`accounting.deferred.runs.source.${run.source}`, {
    defaultValue: run.source,
  });
  const stretch = (run: Run): string => {
    const month = wholeMonth(run.startDate, run.endDate);
    return month
      ? t('accounting.deferred.runs.month', { month: monthLabel(month) })
      : `${dayText(run.startDate)} – ${dayText(run.endDate)}`;
  };
  const state = (run: Run): ReactElement => (
    <StatusBadge tone={runTone(run.status)} size='sm'>
      {t(`accounting.deferred.run.status.${run.status}`)}
    </StatusBadge>
  );
  const failures = (run: Run): ReactElement | null =>
    run.errors.length ? (
      <span className='flex flex-col gap-1 break-words text-destructive'>
        {run.errors.slice(0, SHOWN_ERRORS).map((error) => (
          <span key={`${error.voucher}-${error.lineId}-${error.period}`}>
            {error.voucher}: {errorText(error)}
          </span>
        ))}
        {run.errors.length > SHOWN_ERRORS ? (
          <span className='text-muted-foreground'>
            {t('accounting.deferred.runs.moreErrors', {
              count: run.errors.length - SHOWN_ERRORS,
            })}
          </span>
        ) : null}
      </span>
    ) : null;
  const document = (run: Run): ReactElement | null =>
    run.processId ? (
      <RecordLink
        to={linkTo(
          PROCESS_DEFERRED_KEY,
          run.processId,
          t('accounting.deferred.runs.openRun'),
        )}
      >
        {t('accounting.deferred.runs.openRun')}
      </RecordLink>
    ) : null;

  // The column of unbooked rows is drawn only when some run has one: an empty column squeezes the ones that matter.
  const anyErrors = (read.runs ?? []).some((run) => run.errors.length > 0);
  const allColumns: readonly ReadColumn<Run>[] = [
    {
      id: 'startedAt',
      header: t('accounting.deferred.runs.startedAt'),
      cell: (run) => (
        <span className='tabular-nums'>{momentText(run.startedAt)}</span>
      ),
      fit: 150,
    },
    {
      id: 'type',
      header: t('accounting.deferred.runs.type'),
      cell: (run) => (
        <span className='whitespace-normal break-words'>
          {t(`accounting.processDeferred.options.type.${run.type}`)}
        </span>
      ),
      fit: 185,
    },
    {
      id: 'stretch',
      header: t('accounting.deferred.runs.stretch'),
      cell: (run) => (
        <span className='tabular-nums whitespace-normal break-words'>{stretch(run)}</span>
      ),
      fit: 150,
    },
    {
      id: 'how',
      header: t('accounting.deferred.runs.how'),
      cell: how,
      fit: 100,
      autoHide: 3,
    },
    {
      id: 'status',
      header: t('accounting.deferred.runs.status'),
      cell: state,
      fit: 120,
    },
    {
      id: 'booked',
      header: t('accounting.deferred.runs.booked'),
      align: 'end',
      cell: (run) => <span className='tabular-nums'>{run.booked}</span>,
      fit: 90,
    },
    {
      id: 'errors',
      header: t('accounting.deferred.runs.errors'),
      cell: failures,
      fit: 190,
      autoHide: 1,
    },
    {
      id: 'document',
      header: t('accounting.deferred.runs.document'),
      cell: document,
      fit: 110,
      autoHide: 2,
    },
  ];
  const columns = allColumns.filter(
    (column) => column.id !== 'errors' || anyErrors,
  );

  return (
    <PageContainer data-slot='deferred-runs-page'>
      <PageHeader
        compact
        inlineActions
        title={t('accounting.deferred.runs.title')}
        description={t('accounting.deferred.runs.description')}
        icon={CalendarClock}
        tone='violet'
        actions={
          canCreate ? (
            <Button
              type='button'
              data-action='deferred-run-now'
              className='pointer-coarse:min-h-11'
              onClick={() => setOpen(true)}
            >
              <Play data-icon='inline-start' aria-hidden />
              {t('accounting.deferred.runs.runNow')}
            </Button>
          ) : undefined
        }
      />
      <ReadTable
        tableId='accounting.deferred.runs'
        rows={read.runs}
        columns={columns}
        rowId={(run) => run.id}
        loading={read.loading}
        card={(run) => (
          <>
            <span className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium tabular-nums'>
                {momentText(run.startedAt)}
              </span>
              {state(run)}
            </span>
            <span>
              {t(`accounting.processDeferred.options.type.${run.type}`)}
              {', '}
              {stretch(run)}
            </span>
            <span className='text-muted-foreground'>
              {how(run)}
              {', '}
              {t('accounting.deferred.run.booked', { count: run.booked })}
            </span>
            {failures(run)}
            {document(run)}
          </>
        )}
        empty={{
          icon: CalendarClock,
          title: t('accounting.deferred.runs.emptyTitle'),
          text: t('accounting.deferred.runs.emptyText'),
        }}
      />
      {open ? (
        <RunNowDialog
          onClose={() => setOpen(false)}
          onDone={() => read.reload()}
        />
      ) : null}
    </PageContainer>
  );
}

/**
 * "Chạy ngay": says which months it will book (every month that has ended and is not booked, the oldest first, up to the last one
 * that ended) and that running it twice books nothing twice. The job books nothing while Accounts Settings turn the automatic
 * booking off, so the dialog says that instead of promising a run.
 */
function RunNowDialog({
  onClose,
  onDone,
}: {
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const settings = useListData<{
    data: { automaticallyProcessDeferredAccountingEntry?: boolean };
  }>('accounting/settings', {});
  const automatic =
    settings.data?.data.automaticallyProcessDeferredAccountingEntry !== false;
  const last = monthLabel(lastEndedMonth(companyToday()));
  const current = monthLabel(companyToday().slice(0, 7));

  async function run(): Promise<void> {
    setBusy(true);
    try {
      const { data } = await api.request<{
        data: { claimed: number; booked: number; failed: number };
      }>({
        path: 'accounting/deferredRuns/sweep',
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      toaster.show({
        type: data.failed > 0 ? 'error' : 'success',
        title: data.claimed
          ? t('accounting.deferred.runs.done', {
              runs: data.claimed,
              count: data.booked,
            })
          : t('accounting.deferred.runs.nothing'),
        ...(data.failed > 0
          ? {
              description: t('accounting.deferred.runs.doneFailed', {
                count: data.failed,
              }),
            }
          : {}),
      });
      announceDataChange({
        scopes: [
          'documents/processDeferredAccounting',
          'documents/salesInvoice',
          'documents/purchaseInvoice',
        ],
      });
      onDone();
      onClose();
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: t('accounting.deferred.runs.failed'),
        }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      kind={t('accounting.deferred.runs.title')}
      title={t('accounting.deferred.runs.runNow')}
      busy={busy}
      primary={{
        label: busy ? (
          t('accounting.deferred.runs.running')
        ) : (
          t('accounting.deferred.runs.runNow')
        ),
        disabled: busy || !automatic,
        onSelect: () => void run(),
      }}
    >
      <div className='grid gap-3 text-sm' data-slot='deferred-run-now'>
        {automatic ? (
          <>
            <p>{t('accounting.deferred.runs.explainWhich', { last })}</p>
            <p className='text-muted-foreground'>
              {t('accounting.deferred.runs.explainCurrent', { current })}
            </p>
            <p className='text-muted-foreground'>
              {t('accounting.deferred.runs.explainTwice')}
            </p>
          </>
        ) : (
          <Alert>
            <AlertDescription>
              {t('accounting.deferred.runs.automaticOff')}
            </AlertDescription>
          </Alert>
        )}
        {busy ? <Spinner aria-hidden /> : null}
      </div>
    </DocDialog>
  );
}
