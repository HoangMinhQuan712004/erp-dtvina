import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ExternalLink, LockOpen } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { ConfirmDialog } from '#components/overlay/confirm-dialog';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import {
  QUEUE_ENDED_EVENT,
  QUEUE_ROOT,
  QUEUE_TONE,
  failureText,
  type QueueRow,
} from '#components/submission-queue/model';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';


type State =
  | { readonly phase: 'loading' }
  | { readonly phase: 'failed' }
  | {
      readonly phase: 'ready';
      readonly row: QueueRow;
      readonly canUnlock: boolean;
    };

const stamp = (value: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
};

/**
 * One request of the submission queue, in a drawer over the list: the document and its state, when it was queued and ended, who
 * asked and, for a failure, the error. While it is `queued`, whoever manages the accounting settings has Frappe's "Unlock Reference
 * Document" (`submission_queue.js`), after the question Frappe asks.
 */
export default function SubmissionQueueDrawer(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { queueId = '' } = useParams();
  const [search] = useSearchParams();
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [version, setVersion] = useState(0);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void api
      .request<{ data: QueueRow; canUnlock: boolean }>({
        path: `${QUEUE_ROOT}/${encodeURIComponent(queueId)}`,
      })
      .then((answer) => {
        if (live)
          setState({
            phase: 'ready',
            row: answer.data,
            canUnlock: answer.canUnlock,
          });
      })
      .catch(() => {
        if (live) setState({ phase: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [api, queueId, version]);

  // A request that was waiting ends while the drawer is open: read it again.
  useEffect(() => {
    const read = (): void => setVersion((value) => value + 1);
    window.addEventListener(QUEUE_ENDED_EVENT, read);
    return () => window.removeEventListener(QUEUE_ENDED_EVENT, read);
  }, []);

  async function unlock(): Promise<void> {
    setBusy(true);
    try {
      const answer = await api.request<{ data: { unlocked: boolean } }>({
        path: `${QUEUE_ROOT}/${encodeURIComponent(queueId)}/unlockDocument`,
        method: 'POST',
        json: {},
      });
      toaster.show({
        type: answer.data.unlocked ? 'success' : 'info',
        title: t(
          answer.data.unlocked
            ? 'accounting.submissionQueue.unlockDone'
            : 'accounting.submissionQueue.unlockNothing',
        ),
      });
      setAsking(false);
      setVersion((value) => value + 1);
    } catch {
      toaster.show({
        type: 'error',
        title: t('accounting.submissionQueue.unlockFailed'),
      });
    } finally {
      setBusy(false);
    }
  }

  const row = state.phase === 'ready' ? state.row : undefined;
  return (
    <RouteDrawer
      title={t('accounting.submissionQueue.title')}
      description={row ? (row.refLabel ?? row.refId) : undefined}
      className='sm:max-w-xl'
      closeTo={{ pathname: '..', search: search.toString() }}
    >
      {state.phase === 'loading' ? <Skeleton className='h-40 w-full' /> : null}
      {state.phase === 'failed' ? (
        <p className='text-sm text-destructive'>
          {t('accounting.submissionQueue.loadFailed')}
        </p>
      ) : null}
      {row && state.phase === 'ready' ? (
        <div
          className='flex flex-col gap-4'
          data-slot='submission-queue-detail'
          data-status={row.status}
        >
          <div className='flex flex-wrap items-center gap-2'>
            <StatusBadge tone={QUEUE_TONE[row.status]}>
              {t(`accounting.submissionQueue.status.${row.status}`)}
            </StatusBadge>
            <span className='font-medium'>
              {t(`accounting.submissionQueue.actions.${row.action}`)}
            </span>
            <span className='text-sm text-muted-foreground'>
              {t(row.typeTitle)} {row.refLabel ?? ''}
            </span>
          </div>
          <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm'>
            <dt className='text-muted-foreground'>
              {t('accounting.submissionQueue.columns.created')}
            </dt>
            <dd>{stamp(row.createdAt)}</dd>
            <dt className='text-muted-foreground'>
              {t('accounting.submissionQueue.columns.ended')}
            </dt>
            <dd>
              {row.endedAt
                ? stamp(row.endedAt)
                : t('accounting.submissionQueue.endedNone')}
            </dd>
          </dl>
          {row.locked ? (
            <p
              data-slot='submission-queue-locked'
              className='rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2 text-sm text-(--status-warning)'
            >
              {t('accounting.submissionQueue.lockedNow')}
            </p>
          ) : null}
          {row.unlockedAt ? (
            <p className='text-sm text-muted-foreground'>
              {t('accounting.submissionQueue.unlockedAt', {
                date: stamp(row.unlockedAt),
              })}
            </p>
          ) : null}
          {row.exception ? (
            <div className='flex flex-col gap-1'>
              <span className='text-sm font-medium'>
                {t('accounting.submissionQueue.error')}
              </span>
              <pre
                data-slot='submission-queue-exception'
                className='max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-destructive/30 bg-destructive/8 p-3 text-xs text-destructive'
              >
                {failureText(row.exception, t)}
              </pre>
            </div>
          ) : null}
          <div className='flex flex-wrap gap-2'>
            <Button
              variant='secondary'
              className='pointer-coarse:min-h-11'
              nativeButton={false}
              render={<Link to={row.path} />}
              data-slot='submission-queue-open'
            >
              <ExternalLink aria-hidden />
              {t('accounting.submissionQueue.open')}
            </Button>
            {row.status === 'queued' && state.canUnlock ? (
              <Button
                type='button'
                variant='outline'
                className='pointer-coarse:min-h-11'
                data-slot='submission-queue-unlock'
                onClick={() => setAsking(true)}
              >
                <LockOpen aria-hidden />
                {t('accounting.submissionQueue.unlock')}
              </Button>
            ) : null}
          </div>
          <ConfirmDialog
            open={asking}
            onClose={() => setAsking(false)}
            title={t('accounting.submissionQueue.unlockTitle')}
            description={t('accounting.submissionQueue.unlockBody')}
            confirmLabel={t('accounting.submissionQueue.unlockConfirm')}
            busy={busy}
            onConfirm={() => void unlock()}
          />
        </div>
      ) : null}
    </RouteDrawer>
  );
}
