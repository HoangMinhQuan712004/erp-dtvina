import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock, Play } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { DocDialog } from '#components/document-form';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { useLinkTo } from '#components/record-page/record-page';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useRecordTexts } from '../deferred/use-schedule.js';
import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import {
  reasonOf,
  useAssetWrites,
  useDepreciationRuns,
  type DepreciationRun,
} from './depreciation.js';
import { NumberPager } from './number-pager.js';

/** Runs on a page: the list is read by number, newest first. */
const PAGE_SIZE = 20;

const STATUSES = ['', 'failed', 'skipped', 'done'] as const;

const TONES: Record<
  DepreciationRun['status'],
  'success' | 'warning' | 'danger' | 'neutral'
> = {
  done: 'success',
  failed: 'danger',
  skipped: 'warning',
  running: 'neutral',
  pending: 'neutral',
};

/** `2026-11-29T18:56:12.066Z` as "29/11/2026 18:56" in the person's own clock. */
function momentText(value: string, language: string): string {
  const at = new Date(value);
  return Number.isNaN(at.getTime())
    ? ''
    : new Intl.DateTimeFormat(language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(at);
}

/**
 * "Lần chạy khấu hao": the rows the daily depreciation job (and the "Ghi khấu hao" button) took, newest first, by page: the card, the
 * date of the schedule row, who took it (the job or a person), the state (a failed row says why, a skipped one fell in a closed or
 * frozen period), the tries and the entry it made. "Quét ngay" does what the job does now for every row due today. ERPNext has no such
 * list (its job only fails the asset's `depr_entry_posting_status`); this is the place the failure notice leads to.
 */
export function DepreciationRunsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const linkTo = useLinkTo();
  const [params, setParams] = useSearchParams();
  const status = STATUSES.includes(params.get('status') as never)
    ? (params.get('status') ?? '')
    : '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const canUpdate = useDocumentCan('asset', 'update').can;
  const [open, setOpen] = useState(false);
  const read = useDepreciationRuns(page, PAGE_SIZE, status || undefined);
  const hasNext = (read.runs?.length ?? 0) > PAGE_SIZE;
  const rows = useMemo(
    () => (read.runs ?? []).slice(0, PAGE_SIZE),
    [read.runs],
  );
  const wanted = useMemo(
    () => [
      ...rows.map((run) => ({ type: 'asset', id: run.asset })),
      ...rows.flatMap((run) =>
        run.journalEntry
          ? [{ type: 'journalEntry', id: run.journalEntry }]
          : [],
      ),
    ],
    [rows],
  );
  const texts = useRecordTexts(wanted);
  const textOf = (type: string, id: string | null): string =>
    id ? (texts.get(`${type}:${id}`) ?? '') : '';
  const change = (next: { status?: string; page?: number }): void => {
    const query = new URLSearchParams(params);
    const nextStatus = next.status ?? status;
    if (nextStatus) query.set('status', nextStatus);
    else query.delete('status');
    if ((next.page ?? 1) > 1) query.set('page', String(next.page));
    else query.delete('page');
    setParams(query, { replace: true });
  };

  const card = (run: DepreciationRun): ReactElement | null => {
    const text = textOf('asset', run.asset);
    return text ? (
      <RecordLink to={linkTo('asset', run.asset, text)}>{text}</RecordLink>
    ) : null;
  };
  const entry = (run: DepreciationRun): ReactElement | null => {
    const text = textOf('journalEntry', run.journalEntry);
    return run.journalEntry && text ? (
      <RecordLink to={linkTo('journalEntry', run.journalEntry, text)}>
        {text}
      </RecordLink>
    ) : null;
  };
  const why = (run: DepreciationRun): string => {
    if (!run.error) return '';
    const key = `docs.errors.${run.error}`;
    const said = t(key);
    // A message that is not a reason code is the server's own English text: the person reads a Vietnamese sentence instead.
    return said !== key ? said : t('accounting.assetRuns.errorGeneric');
  };
  const badge = (run: DepreciationRun): ReactElement => (
    <StatusBadge
      tone={TONES[run.status]}
      size='sm'
      data-run-status={run.status}
    >
      {t(`accounting.assetRuns.status.${run.status}`)}
    </StatusBadge>
  );
  const source = (run: DepreciationRun): string =>
    t(`accounting.assetRuns.source.${run.source}`, {
      defaultValue: run.source,
    });

  const columns: readonly ReadColumn<DepreciationRun>[] = [
    {
      id: 'scheduleDate',
      header: t('accounting.assetRuns.scheduleDate'),
      cell: (run) => (
        <span className='tabular-nums whitespace-nowrap'>
          {dayText(run.scheduleDate)}
        </span>
      ),
      fit: 110,
    },
    {
      id: 'asset',
      header: t('accounting.assetRuns.asset'),
      cell: card,
      fit: 150,
    },
    {
      id: 'status',
      header: t('accounting.assetRuns.statusHeader'),
      cell: badge,
      fit: 120,
    },
    {
      id: 'source',
      header: t('accounting.assetRuns.sourceHeader'),
      cell: source,
      fit: 110,
      autoHide: 3,
    },
    {
      id: 'attempts',
      header: t('accounting.assetRuns.attempts'),
      align: 'end',
      cell: (run) => <span className='tabular-nums'>{run.attempts}</span>,
      fit: 80,
      autoHide: 4,
    },
    {
      id: 'entry',
      header: t('accounting.assetRuns.entry'),
      cell: entry,
      fit: 150,
      autoHide: 2,
    },
    {
      id: 'error',
      header: t('accounting.assetRuns.error'),
      cell: (run) => (
        <span className='block min-w-0 whitespace-normal break-words text-destructive'>
          {why(run)}
        </span>
      ),
      fit: 260,
      autoHide: 1,
    },
    {
      id: 'createdAt',
      header: t('accounting.assetRuns.createdAt'),
      cell: (run) => (
        <span className='tabular-nums whitespace-nowrap'>
          {momentText(run.createdAt, i18n.language)}
        </span>
      ),
      fit: 150,
      autoHide: 5,
    },
  ];

  return (
    <PageContainer data-slot='asset-runs-page'>
      <PageHeader
        compact
        inlineActions
        title={t('accounting.assetRuns.title')}
        description={t('accounting.assetRuns.description')}
        icon={CalendarClock}
        tone='violet'
        actions={
          canUpdate ? (
            <Button
              type='button'
              data-action='asset-runs-sweep'
              className='pointer-coarse:min-h-11'
              onClick={() => setOpen(true)}
            >
              <Play data-icon='inline-start' aria-hidden />
              {t('accounting.assetRuns.sweep')}
            </Button>
          ) : undefined
        }
      />
      <div
        role='group'
        aria-label={t('accounting.assetRuns.filter')}
        className='flex flex-wrap gap-2'
      >
        {STATUSES.map((item) => (
          <Button
            key={item || 'all'}
            type='button'
            size='sm'
            variant={status === item ? 'default' : 'outline'}
            className='pointer-coarse:min-h-11'
            aria-pressed={status === item}
            onClick={() => change({ status: item })}
          >
            {item
              ? t(`accounting.assetRuns.status.${item}`)
              : t('accounting.assetRuns.all')}
          </Button>
        ))}
      </div>
      {read.failed ? (
        <Alert variant='destructive'>
          <AlertDescription>
            {t('accounting.assetRuns.loadFailed')}
          </AlertDescription>
        </Alert>
      ) : null}
      <ReadTable<DepreciationRun>
        tableId='accounting.assetRuns'
        rows={read.runs ? rows : undefined}
        columns={columns}
        rowId={(run) => run.id}
        loading={read.loading}
        card={(run) => (
          <>
            <span className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium tabular-nums'>
                {dayText(run.scheduleDate)}
              </span>
              {badge(run)}
            </span>
            {card(run)}
            <span className='text-muted-foreground'>
              {source(run)},{' '}
              {t('accounting.assetRuns.tries', { count: run.attempts })}
            </span>
            {entry(run)}
            {run.error ? (
              <span className='break-words text-destructive'>{why(run)}</span>
            ) : null}
          </>
        )}
        empty={{
          icon: CalendarClock,
          title: t('accounting.assetRuns.emptyTitle'),
          text: t('accounting.assetRuns.emptyText'),
        }}
      />
      <NumberPager
        page={page}
        hasNext={hasNext}
        onPage={(next) => change({ page: next })}
        label={t('accounting.assetRuns.pages')}
      />
      {open ? (
        <SweepDialog onClose={() => setOpen(false)} onDone={read.reload} />
      ) : null}
    </PageContainer>
  );
}

/**
 * "Quét ngay": says what it does (books every schedule row due today, one entry for each, the others go on when one fails, twice
 * books nothing twice) before it runs, then reports how many were booked, skipped and failed.
 */
function SweepDialog({
  onClose,
  onDone,
}: {
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const writes = useAssetWrites();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function run(): Promise<void> {
    setBusy(true);
    setProblem(null);
    try {
      const done = await writes.sweep();
      toaster.show({
        type: done.failed > 0 ? 'error' : 'success',
        title: done.due
          ? t('accounting.assetRuns.swept', { count: done.booked })
          : t('accounting.assetRuns.nothingDue'),
        ...(done.failed > 0 || done.skipped > 0
          ? {
              description: t('accounting.assetRuns.sweptOthers', {
                failed: done.failed,
                skipped: done.skipped,
              }),
            }
          : {}),
      });
      onDone();
      onClose();
    } catch (error) {
      const reason = reasonOf(error);
      const key = `docs.errors.${reason}`;
      const said = reason ? t(key) : '';
      setProblem(
        said && said !== key ? said : t('accounting.assetRuns.sweepFailed'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      busy={busy}
      kind={t('accounting.assetRuns.title')}
      title={t('accounting.assetRuns.sweep')}
      primary={{
        label: t('accounting.assetRuns.sweepConfirm'),
        disabled: busy,
        onSelect: () => void run(),
      }}
    >
      <div
        className='grid gap-3 p-4 text-sm sm:px-(--overlay-pad)'
        data-slot='asset-sweep-dialog'
      >
        <p>{t('accounting.assetRuns.sweepWhich')}</p>
        <p className='text-muted-foreground'>
          {t('accounting.assetRuns.sweepTwice')}
        </p>
        {problem ? (
          <Alert variant='destructive' role='alert'>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
        {busy ? <Spinner aria-hidden /> : null}
      </div>
    </DocDialog>
  );
}
