import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRightIcon, CircleCheckIcon, RotateCcwIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useOutletContext, useSearchParams } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { SettingsError } from '../shared.js';
import type { BackgroundJobsOutlet } from './index.js';
import {
  failedPath,
  JOBS_SETTINGS,
  reasonOf,
  retryPath,
  type FailedJob,
} from './model.js';
import { momentText, midSentence } from '#lib/day-text';

const PAGE = 20;
/** The route returns at most 100 a page; the drawer shows the newest ones and says so. */
const MOST = 100;

interface FailedPage {
  readonly data: readonly FailedJob[];
  readonly meta: { readonly total: number };
}

/**
 * The failed jobs of one queue (`failed?backend=&queue=` over System settings → Việc nền), newest first, like
 * ERPNext's failed RQ Job with its exception: the error, the first lines of the stack trace and the attempts made.
 * Payloads are never shown (the server leaves them out). "Retry" moves the job back to waiting; it needs
 * `jobs.backend` › retry, and a job that stopped being failed in the meantime is reported instead of retried.
 */
export default function BackgroundJobsFailedDrawer(): ReactElement {
  const { t } = useTranslation();
  const [search] = useSearchParams();
  const backend = search.get('backend') ?? '';
  const queue = search.get('queue') ?? '';
  const outlet = useOutletContext<BackgroundJobsOutlet | undefined>();
  const scope = outlet?.scopeOf(queue);
  return (
    <RouteDrawer
      title={t('backgroundJobs.failed.title')}
      description={
        queue
          ? t('backgroundJobs.failed.description', { queue: scope ?? queue })
          : undefined
      }
      className='sm:max-w-xl'
    >
      {backend && queue ? (
        <FailedList backend={backend} queue={queue} />
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('backgroundJobs.failed.missingQueue')}
        </p>
      )}
    </RouteDrawer>
  );
}

function FailedList({
  backend,
  queue,
}: {
  readonly backend: string;
  readonly queue: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [limit, setLimit] = useState(PAGE);
  const request = useListData<FailedPage>(
    buildListPath(failedPath(backend), { queue, limit, offset: 0 }),
    { keepPreviousData: true },
  );
  const page = request.data;
  if (request.error)
    return <SettingsError error={request.error} retry={request.reload} />;
  if (!page) return <Loading />;
  if (page.data.length === 0)
    return (
      <EmptyState
        icon={CircleCheckIcon}
        tone='green'
        title={t('backgroundJobs.failed.emptyTitle')}
        description={t('backgroundJobs.failed.emptyDescription')}
      />
    );
  const format = new Intl.NumberFormat(i18n.language);
  return (
    <div className='flex flex-col gap-3'>
      <p className='text-sm text-muted-foreground'>
        {t('backgroundJobs.failed.shown', {
          shown: format.format(page.data.length),
          total: format.format(page.meta.total),
        })}
      </p>
      <ul className='flex flex-col'>
        {page.data.map((job) => (
          <li key={job.id}>
            <FailedJobCard
              backend={backend}
              queue={queue}
              job={job}
              onChanged={request.reload}
            />
          </li>
        ))}
      </ul>
      {page.data.length < page.meta.total ? (
        limit < MOST ? (
          <Button
            variant='outline'
            className='self-start'
            onClick={() =>
              setLimit((current) => Math.min(current + PAGE, MOST))
            }
          >
            {t('backgroundJobs.failed.more')}
          </Button>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('backgroundJobs.failed.newestOnly', { count: MOST })}
          </p>
        )
      ) : null}
    </div>
  );
}

function FailedJobCard({
  backend,
  queue,
  job,
  onChanged,
}: {
  readonly backend: string;
  readonly queue: string;
  readonly job: FailedJob;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const outlet = useOutletContext<BackgroundJobsOutlet | undefined>();
  const canRetry = useCan({ resource: JOBS_SETTINGS, action: 'retry' }).can;
  const [busy, setBusy] = useState(false);
  const failedAt = job.finishedAt ?? job.processedAt ?? job.enqueuedAt;
  const retry = async () => {
    setBusy(true);
    try {
      await api.request({
        path: retryPath(backend, job.id),
        method: 'POST',
        json: { queue },
      });
      toaster.show({
        type: 'success',
        title: t('backgroundJobs.failed.retried', { name: job.jobName }),
      });
    } catch (error) {
      toaster.show({
        type: 'error',
        title:
          reasonOf(error) === 'JOB_NOT_FAILED' ||
          reasonOf(error) === 'JOB_NOT_FOUND'
            ? t('backgroundJobs.failed.notFailed')
            : t('backgroundJobs.failed.retryFailed'),
      });
    } finally {
      setBusy(false);
      onChanged();
      outlet?.refresh();
    }
  };
  return (
    <article className='flex flex-col gap-3 border-b py-3 text-sm'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div className='flex min-w-0 flex-col gap-1'>
          <span className='flex flex-wrap items-center gap-2'>
            <span className='font-semibold break-all'>{job.jobName}</span>
            <StatusBadge dot={false} tone='danger' size='sm'>
              {t('backgroundJobs.schedules.failed')}
            </StatusBadge>
          </span>
          <span className='flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground'>
            <time
              dateTime={failedAt}
              title={momentText(failedAt)}
            >
              {t('backgroundJobs.failed.failedAt', {
                time: midSentence(relativeTime(failedAt, i18n.language)),
              })}
            </time>
            <span>
              {t('backgroundJobs.failed.attempts', {
                count: job.attemptsMade,
              })}
            </span>
            <span className='break-all'>
              {t('backgroundJobs.failed.jobId', { id: job.id })}
            </span>
          </span>
        </div>
        {canRetry ? (
          <PendingButton
            variant='outline'
            busy={busy}
            onClick={() => void retry()}
          >
            <RotateCcwIcon aria-hidden />
            {t('backgroundJobs.failed.retry')}
          </PendingButton>
        ) : null}
      </div>
      <pre className='max-h-40 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words'>
        {job.failedReason}
      </pre>
      {job.stack.length > 0 ? (
        <Collapsible>
          <CollapsibleTrigger className='flex items-center gap-1 self-start rounded-md text-sm font-medium outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&[data-panel-open]>svg]:rotate-90'>
            <ChevronRightIcon
              aria-hidden
              className='size-4 text-muted-foreground transition-transform'
            />
            {t('backgroundJobs.failed.stack')}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className='mt-2 max-h-60 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words'>
              {job.stack.join('\n')}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </article>
  );
}
