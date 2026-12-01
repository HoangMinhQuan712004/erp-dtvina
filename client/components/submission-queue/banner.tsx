import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { cn } from '#lib/utils';

import {
  QUEUE_ENDED_EVENT,
  QUEUE_QUEUED_EVENT,
  queueDetailPath,
  queueListPath,
  type QueueStatus,
} from './model.js';

interface Latest {
  readonly id: string;
  readonly status: QueueStatus;
  readonly error: string | null;
}

/** How often a waiting request is read again; a request that ends within a minute also arrives by realtime. */
const POLL_MS = 8_000;

/**
 * Frappe's `show_submission_queue_banner` (`public/js/frappe/form/form.js:2730`): the strip on the top of a document whose latest
 * submit or cancel did not finish. Yellow while it waits, red when it failed; the link names the request and its state, then comes
 * the error of a failed one or the link to all the requests of the document. A finished request shows nothing. When a waiting
 * request ends, `onEnded` lets the page read the document again.
 */
export function SubmissionQueueBanner({
  type,
  recordId,
  onEnded,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly onEnded?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const [latest, setLatest] = useState<Latest | null>(null);
  const [tick, setTick] = useState(0);
  const waitingRef = useRef(false);
  const endedRef = useRef(onEnded);
  useEffect(() => {
    endedRef.current = onEnded;
  });

  useEffect(() => {
    let live = true;
    void api
      .request<{ data: { latest: Latest | null } }>({
        path: `documents/${type}/records/${encodeURIComponent(recordId)}/submissionQueue`,
      })
      .then((answer) => {
        if (!live) return;
        const next = answer.data.latest;
        // It was waiting and is not any more: the document changed under the page.
        if (waitingRef.current && next?.status !== 'queued') endedRef.current?.();
        waitingRef.current = next?.status === 'queued';
        setLatest(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, type, recordId, tick]);

  useEffect(() => {
    const read = (): void => setTick((value) => value + 1);
    window.addEventListener(QUEUE_ENDED_EVENT, read);
    window.addEventListener(QUEUE_QUEUED_EVENT, read);
    return () => {
      window.removeEventListener(QUEUE_ENDED_EVENT, read);
      window.removeEventListener(QUEUE_QUEUED_EVENT, read);
    };
  }, []);

  const queued = latest?.status === 'queued';
  useEffect(() => {
    if (!queued) return undefined;
    const timer = window.setInterval(() => {
      if (!document.hidden) setTick((value) => value + 1);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [queued]);

  if (!latest || latest.status === 'finished') return null;
  const failed = latest.status === 'failed';
  return (
    <div
      role='status'
      data-slot='submission-queue-banner'
      data-tone={failed ? 'red' : 'yellow'}
      className={cn(
        'flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm',
        failed
          ? 'border-destructive/30 bg-destructive/8 text-destructive'
          : 'border-(--status-warning)/30 bg-(--status-warning-background) text-(--status-warning)',
      )}
    >
      <Link
        to={queueDetailPath(latest.id)}
        className='font-medium underline underline-offset-4'
      >
        {t('accounting.submissionQueue.banner.previous')} (
        {t(`accounting.submissionQueue.status.${latest.status}`)})
        {latest.error ? ': ' : ''}
      </Link>
      {latest.error ? (
        <span data-slot='submission-queue-error' className='min-w-0 break-words'>
          {latest.error}
        </span>
      ) : (
        <Link
          to={queueListPath(type, recordId)}
          className='underline underline-offset-4'
        >
          {t('accounting.submissionQueue.banner.all')}
        </Link>
      )}
    </div>
  );
}
