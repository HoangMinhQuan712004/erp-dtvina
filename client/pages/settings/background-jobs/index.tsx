import { useTranslation } from '@nocobase/i18n/client';
import { CpuIcon, ServerCogIcon } from 'lucide-react';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Outlet } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import {
  OVERVIEW_PATH,
  pickBackend,
  type JobsOverview,
  type JobsQueue,
} from './model.js';
import { BackendView } from './overview.js';

/** What the failed-jobs drawer reads from the page through the outlet. */
export interface BackgroundJobsOutlet {
  /** Reads the backend again, after a retry. */
  readonly refresh: () => void;
  /** The scope a queue serves, for the drawer's description; undefined until the backend is read. */
  readonly scopeOf: (queue: string) => string | undefined;
}

/**
 * System settings → Việc nền (docs/design/redis-plugins.md, "Trang Việc nền"). Modelled on ERPNext's RQ Job, RQ Worker
 * and Scheduled Job Type pages and on Sidekiq, Horizon, Bull Board and Hangfire dashboards, in this application's
 * visual language: the backend's state and four figures under the header, then queues, schedules and worker
 * processes. Read-only apart from retrying a failed job in the drawer. It reads the backend again every 15 seconds
 * while the tab is visible. On the memory backend it says that work runs in one process, with nothing to watch or retry.
 */
export default function BackgroundJobsPage(): ReactElement {
  const { t } = useTranslation();
  const overview = useListData<{ data: JobsOverview }>(OVERVIEW_PATH);
  // Not `useSearchParams`: it re-renders the page whenever the failed-jobs drawer opens (drawer.md).
  const [search, setSearch] = usePageSearchParams();
  const data = overview.data?.data;
  const backend = data ? pickBackend(data, search.get('backend')) : undefined;
  // One outlet for the whole page, so the drawer does not remount while the overview and the backend load.
  const reloadRef = useRef<() => void>(undefined);
  const [queues, setQueues] = useState<readonly JobsQueue[]>([]);
  const { reload: reloadOverview } = overview;
  const refresh = useCallback(() => {
    if (reloadRef.current) reloadRef.current();
    else reloadOverview();
  }, [reloadOverview]);
  const outlet = useMemo<BackgroundJobsOutlet>(
    () => ({
      refresh,
      scopeOf: (name) => queues.find((queue) => queue.name === name)?.scope,
    }),
    [refresh, queues],
  );
  return (
    <SettingsModulePage title={t('backgroundJobs.title')} icon={ServerCogIcon}>
      <SettingsError error={overview.error} retry={overview.reload} />
      {!data && !overview.error ? <Loading /> : null}
      {data && !backend ? <NoRedisBackend overview={data} /> : null}
      {data && backend ? (
        <BackendView
          key={backend.name}
          overview={data}
          backend={backend}
          reloadRef={reloadRef}
          onQueues={setQueues}
          onPick={(name) =>
            setSearch(
              (current) => {
                const next = new URLSearchParams(current);
                next.set('backend', name);
                return next;
              },
              { replace: true },
            )
          }
        />
      ) : null}
      <Outlet context={outlet} />
    </SettingsModulePage>
  );
}

/** The memory case: one process, no queue, nothing to retry; or a backend whose adapter offers no view. */
function NoRedisBackend({
  overview,
}: {
  readonly overview: JobsOverview;
}): ReactElement {
  const { t } = useTranslation();
  const memory = overview.defaultAdapter === 'memory';
  return (
    <div className='flex flex-col gap-4'>
      <FactsRow
        items={[
          {
            key: 'status',
            value: (
              <StatusBadge dot={false} tone='neutral'>
                {memory
                  ? t('backgroundJobs.facts.memory')
                  : overview.defaultAdapter}
              </StatusBadge>
            ),
          },
          {
            key: 'default',
            label: t('backgroundJobs.facts.default'),
            value: overview.defaultName ?? overview.defaultAdapter,
          },
        ]}
      />
      {memory ? (
        <EmptyState
          icon={CpuIcon}
          tone='violet'
          title={t('backgroundJobs.memory.title')}
          description={t('backgroundJobs.memory.description')}
          action={
            <p className='max-w-md text-sm text-pretty text-muted-foreground'>
              <MemoryHint />
            </p>
          }
        />
      ) : (
        <EmptyState
          icon={ServerCogIcon}
          tone='violet'
          title={t('backgroundJobs.notInspectable.title')}
          description={t('backgroundJobs.notInspectable.description', {
            adapter: overview.defaultAdapter,
          })}
        />
      )}
    </div>
  );
}

/** "… select a redis backend with `jobs.default: redis` in the configuration": the setting set in code type. */
function MemoryHint(): ReactElement {
  const { t } = useTranslation();
  const marker = '\u0000';
  const [before, after = ''] = t('backgroundJobs.memory.hint', {
    setting: marker,
  }).split(marker);
  return (
    <>
      {before}
      <code className='rounded-sm bg-muted px-1 py-0.5 font-mono text-xs text-foreground'>
        jobs.default: redis
      </code>
      {after}
    </>
  );
}

interface Fact {
  readonly key: string;
  readonly label?: string;
  readonly value: ReactNode;
}

/** The backend's state and settings as label and value pairs; wraps on a phone, never separated by dots. */
function FactsRow({
  items,
}: {
  readonly items: readonly Fact[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <dl
      aria-label={t('backgroundJobs.facts.label')}
      className='flex flex-wrap items-center gap-x-6 gap-y-2 text-sm'
    >
      {items.map((item) => (
        <div key={item.key} className='flex min-w-0 items-baseline gap-2'>
          {item.label ? (
            <dt className='shrink-0 whitespace-nowrap text-muted-foreground'>
              {item.label}
            </dt>
          ) : (
            <dt className='sr-only'>{t('backgroundJobs.facts.label')}</dt>
          )}
          <dd className='min-w-0 font-medium break-all'>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
