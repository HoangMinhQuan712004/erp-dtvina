import { resolveListState, useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { cn } from 'cn';
import { History, Info } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { ChoiceSelect } from '#components/approval/choice-select';
import { DataTable, DataTableFilter } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { PendingButton } from '#components/pending-button';
import { RecordLink } from '#components/record-link';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Switch } from '#components/ui/switch';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { SettingsModulePage } from '../settings-module-page.js';
import { useNotificationCan } from './data.js';
import {
  useDateTime,
  useSourceText,
  type NotificationHistoryOutlet,
} from './history-words.js';
import { RetryDialog, SourceName } from './log-drawer.js';
import {
  CHANNEL_KEYS,
  channelOfDelivery,
  DELIVERY_TONES,
  GROUP_ORDER,
  HISTORY_PATH,
  paths,
  SETTINGS_RESOURCE,
  sourceOf,
  type ChannelKey,
  type DeliveryStatus,
  type NotificationDelivery,
  type NotificationLog,
  type Scenario,
  type SourceLabel,
} from './model.js';
import { TOUCH_LINK, TOUCH_SWITCH } from './touch.js';
import { ChannelName } from './parts.js';

const PAGE_SIZE = 100;
const STATUSES: readonly DeliveryStatus[] = [
  'pending',
  'preparing',
  'submitting',
  'retrying',
  'accepted',
  'failed',
  'unknown',
];

/** One channel delivery of one notification: the history lists these, newest notification first. */
interface HistoryRow {
  readonly id: string;
  readonly log: NotificationLog['log'];
  readonly delivery?: NotificationDelivery['delivery'];
  readonly channel: ChannelKey | null;
  readonly source: SourceLabel;
}

/**
 * The newest pages of `GET /api/notifications/logs` (100 notifications a page, newest first), with "Load more" for
 * the next page by `meta.nextPageToken`. A reload starts again from the first page.
 */
function useLogPages() {
  const api = useApiClient();
  const first = useListData<{
    data: readonly NotificationLog[];
    meta?: { nextPageToken?: string };
  }>(buildListPath(paths.logs, { pageSize: PAGE_SIZE }), true);
  // The pages after the first, kept for the first page they follow: a new first page starts them again.
  const [loaded, setLoaded] = useState<{
    after?: unknown;
    logs: readonly NotificationLog[];
    token?: string;
    error?: unknown;
  }>({ logs: [] });
  const more =
    loaded.after === first.data
      ? loaded
      : { after: first.data, logs: [], token: first.data?.meta?.nextPageToken };
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMore = async () => {
    if (!more.token) return;
    const after = first.data;
    setLoadingMore(true);
    try {
      const page = await api.request<{
        data: readonly NotificationLog[];
        meta?: { nextPageToken?: string };
      }>({
        path: paths.logs,
        query: { pageSize: PAGE_SIZE, pageToken: more.token },
      });
      setLoaded({
        after,
        logs: [...more.logs, ...page.data],
        token: page.meta?.nextPageToken,
      });
    } catch (error) {
      setLoaded({ ...more, after, error });
    } finally {
      setLoadingMore(false);
    }
  };
  const logs = first.data ? [...first.data.data, ...more.logs] : undefined;
  return {
    logs,
    first,
    hasMore: Boolean(more.token),
    loadMore,
    loadingMore,
    moreError: 'error' in more ? more.error : undefined,
  };
}

/**
 * Tab "Lịch sử gửi": every channel delivery the plugin's log keeps, as an application `DataTable` (the plugin's
 * registry block is a card around its own HTML table, which the table rules here do not allow; see
 * storage/ui-workflow/notification-settings/design.md). The log API has no filters, so channel, status, kind and
 * "tests only" filter the pages already loaded, and the toolbar says so. A row opens the notification's drawer.
 */
export default function NotificationHistoryPage(): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const can = useNotificationCan();
  const canRead = useCan({ resource: SETTINGS_RESOURCE, action: 'read' }).can;
  // Names of the kinds; without the settings grant the rows fall back to the raw source.
  const scenarioList = useListData<{ data: readonly Scenario[] }>(
    paths.scenarios,
    { active: canRead },
  );
  const scenarios = useMemo(
    () =>
      new Map((scenarioList.data?.data ?? []).map((item) => [item.id, item])),
    [scenarioList.data],
  );
  const pages = useLogPages();
  const time = useDateTime();
  const sourceText = useSourceText();
  const [channel, setChannel] = useState('all');
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [testsOnly, setTestsOnly] = useState(false);
  const [retrying, setRetrying] = useState<
    NotificationDelivery['delivery'] | null
  >(null);

  const rows = useMemo<HistoryRow[]>(
    () =>
      (pages.logs ?? []).flatMap((entry) => {
        const source = sourceOf(entry.log, scenarios);
        if (!entry.deliveries.length)
          return [
            { id: entry.log.id, log: entry.log, channel: null, source },
          ] satisfies HistoryRow[];
        return entry.deliveries.map(({ delivery }): HistoryRow => ({
          id: delivery.id,
          log: entry.log,
          delivery,
          channel: channelOfDelivery(delivery),
          source,
        }));
      }),
    [pages.logs, scenarios],
  );
  const groupOf = (row: HistoryRow) =>
    row.source.kind === 'group'
      ? row.source.group
      : row.source.kind === 'scenario'
        ? row.source.scenario.group
        : row.source.kind === 'test'
          ? row.source.scenario?.group
          : undefined;
  const filtered =
    channel !== 'all' || status !== 'all' || kind !== 'all' || testsOnly;
  const shown = rows.filter(
    (row) =>
      (channel === 'all' || row.channel === channel) &&
      (status === 'all' || row.delivery?.status === status) &&
      (kind === 'all' || groupOf(row) === kind) &&
      (!testsOnly || row.source.kind === 'test'),
  );
  const clearFilters = () => {
    setChannel('all');
    setStatus('all');
    setKind('all');
    setTestsOnly(false);
  };
  const openPath = (row: HistoryRow) => ({
    pathname: `${HISTORY_PATH}/${encodeURIComponent(row.log.id)}`,
    search: location.search,
  });

  const actions = (row: HistoryRow) => (
    <RowActions
      label={t('notificationSettings.history.actionsFor', {
        name: sourceText(row.source),
      })}
      actions={[
        {
          key: 'open',
          label: t('notificationSettings.history.open'),
          onClick: () => void navigate(openPath(row)),
        },
        can.update && row.delivery?.status === 'failed'
          ? {
              key: 'retry',
              label: t('notificationSettings.retry.open'),
              onClick: () => setRetrying(row.delivery ?? null),
            }
          : null,
      ]}
    />
  );

  const columns: ColumnDef<HistoryRow>[] = [
    {
      id: 'source',
      accessorFn: (row) => sourceText(row.source),
      header: t('notificationSettings.history.type'),
      meta: { label: t('notificationSettings.history.type') },
      enableHiding: false,
      cell: ({ row }) => (
        <RecordLink
          to={openPath(row.original)}
          className={cn('min-w-0', TOUCH_LINK)}
        >
          <SourceName label={row.original.source} />
        </RecordLink>
      ),
    },
    {
      id: 'createdAt',
      accessorFn: (row) => row.log.createdAt,
      header: t('notificationSettings.history.createdAt'),
      meta: { label: t('notificationSettings.history.createdAt') },
      cell: ({ row }) => (
        <span className='whitespace-nowrap tabular-nums'>
          {time(row.original.log.createdAt)}
        </span>
      ),
    },
    {
      id: 'channel',
      accessorFn: (row) =>
        row.channel
          ? t(`notificationSettings.channel.${row.channel}`)
          : (row.delivery?.channelName ?? ''),
      header: t('notificationSettings.history.channel'),
      meta: { label: t('notificationSettings.history.channel') },
      cell: ({ row }) =>
        row.original.channel ? (
          <ChannelName channel={row.original.channel} />
        ) : (
          <span className='text-muted-foreground'>
            {row.original.delivery?.channelName ?? '—'}
          </span>
        ),
    },
    {
      id: 'status',
      accessorFn: (row) => row.delivery?.status ?? '',
      header: t('notificationSettings.history.status'),
      meta: { label: t('notificationSettings.history.status') },
      cell: ({ row }) =>
        row.original.delivery ? (
          <StatusBadge
            tone={DELIVERY_TONES[row.original.delivery.status]}
            size='sm'
          >
            {t(`notificationSettings.delivery.${row.original.delivery.status}`)}
          </StatusBadge>
        ) : (
          <span className='text-muted-foreground'>—</span>
        ),
    },
    {
      id: 'attempts',
      accessorFn: (row) => row.delivery?.attemptCount ?? 0,
      header: t('notificationSettings.history.attempts'),
      meta: { label: t('notificationSettings.history.attempts'), align: 'end' },
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {row.original.delivery?.attemptCount ?? 0}
        </span>
      ),
    },
    {
      id: 'error',
      accessorFn: (row) => row.delivery?.lastError?.message ?? '',
      header: t('notificationSettings.history.error'),
      meta: {
        label: t('notificationSettings.history.error'),
        defaultHidden: true,
      },
      cell: ({ row }) => (
        <span className='line-clamp-2 text-xs break-words text-muted-foreground'>
          {row.original.delivery?.status === 'accepted'
            ? ''
            : (row.original.delivery?.lastError?.message ?? '')}
        </span>
      ),
    },
    {
      id: 'actions',
      header: () => (
        <span className='sr-only'>
          {t('notificationSettings.history.actions')}
        </span>
      ),
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => actions(row.original),
    },
  ];

  const listState = resolveListState(
    {
      data: pages.first.data,
      error: pages.first.error,
      isPending: pages.first.loading && !pages.first.data,
    },
    shown.length,
  );
  const outlet: NotificationHistoryOutlet = {
    scenarios,
    reload: pages.first.reload,
  };
  const choice = (value: string, label: string) => ({ value, label });

  return (
    <SettingsModulePage
      description={t('notificationSettings.history.description')}
    >
      <div className='grid gap-3'>
        <DataTable<HistoryRow>
          tableId='settings.notificationHistory'
          columns={columns}
          data={shown}
          getRowId={(row) => row.id}
          loading={pages.first.loading}
          listState={listState}
          onRetry={pages.first.reload}
          filtered={filtered}
          onClearFilters={clearFilters}
          filterCount={
            [
              channel !== 'all',
              status !== 'all',
              kind !== 'all',
              testsOnly,
            ].filter(Boolean).length
          }
          filters={
            <>
              <DataTableFilter
                label={t('notificationSettings.history.channel')}
              >
                <ChoiceSelect
                  value={channel}
                  onChange={setChannel}
                  ariaLabel={t('notificationSettings.history.channel')}
                  className='w-full'
                  options={[
                    choice(
                      'all',
                      t('notificationSettings.history.allChannels'),
                    ),
                    ...CHANNEL_KEYS.map((key) =>
                      choice(key, t(`notificationSettings.channel.${key}`)),
                    ),
                  ]}
                />
              </DataTableFilter>
              <DataTableFilter label={t('notificationSettings.history.status')}>
                <ChoiceSelect
                  value={status}
                  onChange={setStatus}
                  ariaLabel={t('notificationSettings.history.status')}
                  className='w-full'
                  options={[
                    choice(
                      'all',
                      t('notificationSettings.history.allStatuses'),
                    ),
                    ...STATUSES.map((key) =>
                      choice(key, t(`notificationSettings.delivery.${key}`)),
                    ),
                  ]}
                />
              </DataTableFilter>
              <DataTableFilter label={t('notificationSettings.history.type')}>
                <ChoiceSelect
                  value={kind}
                  onChange={setKind}
                  ariaLabel={t('notificationSettings.history.type')}
                  className='w-full'
                  options={[
                    choice('all', t('notificationSettings.history.allTypes')),
                    ...GROUP_ORDER.map((key) =>
                      choice(key, t(`notificationSettings.group.${key}`)),
                    ),
                  ]}
                />
              </DataTableFilter>
              <DataTableFilter
                label={t('notificationSettings.history.testsOnly')}
              >
                <label className='flex min-h-11 items-center gap-2 text-sm md:min-h-9 pointer-coarse:min-h-11'>
                  <Switch
                    className={TOUCH_SWITCH}
                    checked={testsOnly}
                    onCheckedChange={setTestsOnly}
                  />
                  {t('notificationSettings.history.testsOnly')}
                </label>
              </DataTableFilter>
            </>
          }
          summary={
            <span className='inline-flex items-center gap-1.5 text-sm text-muted-foreground'>
              <Info aria-hidden className='size-3.5 shrink-0' />
              {t('notificationSettings.history.loadedNote', {
                count: pages.logs?.length ?? 0,
              })}
            </span>
          }
          actionsColumnId='actions'
          emptyState={
            <EmptyState
              icon={History}
              tone='green'
              title={t('notificationSettings.history.emptyTitle')}
              description={t('notificationSettings.history.emptyDescription')}
            />
          }
          renderCard={(row, card) => {
            const item = row.original;
            return (
              <div className='grid gap-1.5 rounded-xl border bg-card p-3 text-sm'>
                <span className='flex items-start justify-between gap-2'>
                  <RecordLink
                    to={openPath(item)}
                    className='flex min-h-11 min-w-0 items-center'
                  >
                    <SourceName label={item.source} />
                  </RecordLink>
                  {card.actions}
                </span>
                <span className='flex flex-wrap items-center gap-2'>
                  {item.channel ? <ChannelName channel={item.channel} /> : null}
                  {item.delivery ? (
                    <StatusBadge
                      tone={DELIVERY_TONES[item.delivery.status]}
                      size='sm'
                    >
                      {t(
                        `notificationSettings.delivery.${item.delivery.status}`,
                      )}
                    </StatusBadge>
                  ) : null}
                </span>
                <span className='text-xs text-muted-foreground tabular-nums'>
                  {time(item.log.createdAt)}
                  {item.delivery
                    ? `, ${t('notificationSettings.history.attemptCount', {
                        count: item.delivery.attemptCount,
                      })}`
                    : ''}
                </span>
              </div>
            );
          }}
        />
        {pages.hasMore ? (
          <div className='grid justify-items-center gap-1'>
            <PendingButton
              variant='outline'
              busy={pages.loadingMore}
              onClick={() => void pages.loadMore()}
            >
              {t('notificationSettings.history.loadMore')}
            </PendingButton>
            {pages.moreError !== undefined ? (
              <p role='alert' className='text-sm text-destructive'>
                {t('notificationSettings.history.loadMoreFailed')}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <RetryDialog
        delivery={retrying}
        onOpenChange={() => setRetrying(null)}
        onDone={pages.first.reload}
      />
      <Outlet context={outlet} />
    </SettingsModulePage>
  );
}
