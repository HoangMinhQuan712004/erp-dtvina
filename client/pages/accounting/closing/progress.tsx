import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Play } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { operationKey } from '#lib/server-clock';
import { announceDataChange } from '#hooks/use-data-changes';
import { StatusBadge } from '#components/status-badge';
import { TaskProgress } from '#components/task-progress';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';

import {
  canResume,
  closingState,
  dayText,
  DAYS_SHOWN,
  pollDelay,
  taskStatus,
  unfinishedDays,
  type ClosingProgress,
  type ClosingState,
  type DayRow,
} from './progress-model.js';

const DAY_TONE: Readonly<
  Record<string, 'neutral' | 'info' | 'warning' | 'success' | 'danger'>
> = {
  queued: 'neutral',
  running: 'info',
  paused: 'danger',
  completed: 'success',
  cancelled: 'neutral',
};

/** The lines of one day, the ones with the same state said once: "Lãi lỗ / Bảng cân đối: Chờ". */
function partsOf(row: DayRow): readonly { status: string; names: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const part of row.parts)
    groups.set(part.status, [
      ...(groups.get(part.status) ?? []),
      part.parentField === 'zOpeningBalances'
        ? 'accountingClosing.progress.opening'
        : `accountingClosing.progress.reportType.${part.reportType}`,
    ]);
  return [...groups].map(([status, names]) => ({ status, names }));
}

/**
 * The progress of an approved period closing voucher (docs/design/accounting-fields/gd2-so-ky-chieu.md 1.4): a bar of the days
 * computed over all of them, what is running, and, when a day failed, the reason and "Chạy tiếp" (`resume_pcv_processing`).
 * The page re-reads the job every few seconds only while it runs and the tab is visible (the server has no topic for it: the
 * realtime of the closing job is not built), and tells the page when the voucher's own state moves so the status badge follows.
 */
export function ClosingProgressPanel({
  id,
  voucherStatus,
  errorMessage,
  canChange,
  onChanged,
  onState,
}: {
  readonly id: string;
  /** `gleProcessingStatus` of the voucher: `inProgress`, `completed` or `failed`. */
  readonly voucherStatus: string;
  readonly errorMessage: string;
  /** The person may change vouchers: "Chạy tiếp" shows. */
  readonly canChange: boolean;
  /** The voucher's state moved: read the record again. */
  readonly onChanged: () => void;
  /** What the days say the job is, for the badge in the head of the drawer to say the same. */
  readonly onState?: (state: ClosingState) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [progress, setProgress] = useState<ClosingProgress | undefined>();
  const [state, setState] = useState<'loading' | 'ready' | 'none' | 'failed'>(
    'loading',
  );
  const [resuming, setResuming] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const lastRef = useRef(voucherStatus);

  const read = useCallback(async (): Promise<ClosingProgress | undefined> => {
    try {
      const { data } = await api.request<{ data: ClosingProgress }>({
        path: `accounting/periodClosing/${encodeURIComponent(id)}/progress`,
      });
      setProgress(data);
      setState('ready');
      return data;
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      setState(
        reason === 'ACCOUNTING_PCV_PROCESS_NOT_FOUND' ? 'none' : 'failed',
      );
      return undefined;
    }
  }, [api, id]);

  const status = taskStatus(voucherStatus, progress);
  const jobState = closingState(voucherStatus, progress);
  useEffect(() => {
    if (progress) onState?.(jobState);
    // `onState` is a setter of the page; the state is what moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobState, progress]);

  // One read when the panel opens or the voucher's state moves, then a read every few seconds while the job runs.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const loop = async (): Promise<void> => {
      const data = await read();
      if (cancelled) return;
      const next = taskStatus(voucherStatus, data);
      const delay = pollDelay(next);
      if (data && next === 'completed' && voucherStatus === 'inProgress') {
        // The days are all done: the voucher is about to say so itself.
        onChanged();
      }
      if (delay !== null)
        timer = setTimeout(() => {
          if (typeof document !== 'undefined' && document.hidden) {
            timer = setTimeout(() => void loop(), delay);
            return;
          }
          void loop();
        }, delay);
    };
    void loop();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // `onChanged` is the page's reload and changes with it; the loop must not restart for that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, voucherStatus]);

  useEffect(() => {
    if (lastRef.current !== voucherStatus) {
      lastRef.current = voucherStatus;
      void read();
    }
  }, [voucherStatus, read]);

  async function resume(): Promise<void> {
    setResuming(true);
    try {
      const { data } = await api.request<{ data: { resumed: boolean } }>({
        path: `accounting/periodClosing/${encodeURIComponent(id)}/resume`,
        method: 'POST',
        json: {},
        headers: {
          'Idempotency-Key': operationKey(),
        },
      });
      toaster.show({
        type: data.resumed ? 'success' : 'info',
        title: t(
          data.resumed
            ? 'accountingClosing.progress.resumed'
            : 'accountingClosing.progress.nothingToResume',
        ),
      });
      announceDataChange({ scopes: ['documents/periodClosingVoucher'] });
      onChanged();
      await read();
    } catch {
      toaster.show({
        type: 'error',
        title: t('accountingClosing.progress.resumeFailed'),
      });
    } finally {
      setResuming(false);
    }
  }

  if (state === 'loading')
    return (
      <div
        data-slot='closing-progress'
        className='flex items-center gap-2 text-sm text-muted-foreground'
      >
        <Spinner />
        {t('accountingClosing.progress.title')}
      </div>
    );
  if (state === 'none')
    return (
      <p data-slot='closing-progress' className='text-sm text-muted-foreground'>
        {t('accountingClosing.progress.noJob')}
      </p>
    );
  if (state === 'failed')
    return (
      <div
        data-slot='closing-progress'
        className='flex flex-wrap items-center gap-3 text-sm'
      >
        <span>{t('accountingClosing.progress.loadFailed')}</span>
        <Button
          variant='outline'
          size='sm'
          className='pointer-coarse:min-h-11'
          onClick={() => void read()}
        >
          {t('accountingClosing.progress.retry')}
        </Button>
      </div>
    );

  const open = progress ? unfinishedDays(progress.days) : [];
  const listed = showAll ? open : open.slice(0, DAYS_SHOWN);
  const resumable = canResume(voucherStatus, progress);
  const statusLabel = t(
    {
      queued: 'accountingClosing.progress.waiting',
      running: 'accountingClosing.progress.running',
      completed: 'accountingClosing.progress.completed',
      failed: 'accountingClosing.progress.failed',
      paused: 'accountingClosing.progress.paused',
      canceled: 'accountingClosing.progress.canceled',
    }[jobState],
  );
  return (
    <div
      data-slot='closing-progress'
      data-status={status}
      className='grid min-w-0 gap-3'
    >
      <TaskProgress
        status={status}
        label={t('accountingClosing.progress.title')}
        statusLabel={statusLabel}
        statusAction={
          resumable && canChange ? (
            <Button
              size='sm'
              className='pointer-coarse:min-h-11'
              disabled={resuming}
              onClick={() => void resume()}
              data-action='resume-closing'
            >
              {resuming ? (
                <Spinner data-icon='inline-start' />
              ) : (
                <Play aria-hidden data-icon='inline-start' />
              )}
              {t('accountingClosing.progress.resume')}
            </Button>
          ) : undefined
        }

        processed={progress?.done ?? 0}
        total={progress?.total ?? null}
        continuesInBackground={status === 'queued' || status === 'running'}
        message={
          jobState === 'paused' ? (
            <span>{t('accountingClosing.progress.pausedHelp')}</span>
          ) : status === 'failed' ? (
            <span className='grid gap-1'>
              <b className='font-semibold'>
                {t('accountingClosing.progress.errorTitle')}
              </b>
              {errorMessage ? (
                <span className='break-words'>{errorMessage}</span>
              ) : null}
              <span>{t('accountingClosing.progress.errorHelp')}</span>
            </span>
          ) : undefined
        }
      />
      {open.length > 0 ? (
        <div className='grid gap-1.5' data-slot='closing-days'>
          <p className='text-[13px] font-medium text-muted-foreground'>
            {t('accountingClosing.progress.onlyProblems')}
          </p>
          <ul className='grid gap-1'>
            {listed.map((row) => (
              <li
                key={row.date}
                data-slot='closing-day'
                className='flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 text-sm'
              >
                <span className='w-24 shrink-0 tabular-nums'>
                  {dayText(row.date)}
                </span>
                <span className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1'>
                  {partsOf(row).map((part) => (
                    <span
                      key={part.status}
                      className='flex items-center gap-1.5'
                    >
                      <span className='text-muted-foreground'>
                        {part.names.map((name) => t(name)).join(' / ')}
                      </span>
                      <StatusBadge
                        size='sm'
                        tone={DAY_TONE[part.status] ?? 'neutral'}
                      >
                        {t(
                          `accountingClosing.progress.dayStatus.${part.status}`,
                          {
                            defaultValue: part.status,
                          },
                        )}
                      </StatusBadge>
                    </span>
                  ))}
                  {row.attempts > 1 ? (
                    <span className='text-[13px] text-muted-foreground'>
                      {t('accountingClosing.progress.attempts', {
                        count: row.attempts,
                      })}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {open.length > DAYS_SHOWN ? (
            <Button
              variant='ghost'
              size='sm'
              className='w-fit pointer-coarse:min-h-11'
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll
                ? t('accountingClosing.progress.hideDays')
                : t('accountingClosing.progress.showDays', {
                    count: open.length,
                  })}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
