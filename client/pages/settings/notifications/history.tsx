import { resolveListState, useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { cn } from 'cn';
import { History } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { ChoiceSelect } from '#components/approval/choice-select';
import { DataTable, DataTableFilter } from '#components/data-table';
import { DatePicker } from '#components/date-picker';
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
  DELIVERY_TONES,
  GROUP_ORDER,
  HISTORY_PATH,
  historyRange,
  paths,
  SETTINGS_RESOURCE,
  sourceOf,
  sourceTypesOf,
  type ChannelKey,
  type DeliveryStatus,
  type HistoryEntry,
  type HistoryQuery,
  type Scenario,
  type ScenarioGroup,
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

/** One channel delivery of one notification, with what it is about. */
interface HistoryRow {
  readonly id: string;
  readonly entry: HistoryEntry;
  readonly source: SourceLabel;
}

interface HistoryPage {
  readonly data: readonly HistoryEntry[];
  readonly meta?: { readonly nextPageToken?: string };
}

/**
 * The deliveries of `GET /api/notificationSettings/history` for the filters (100 a page, newest first, filtered on the
 * server), with "Load more" for the next page by `meta.nextPageToken`. Other filters or a reload start again from the
 * first page.
 */
function useHistoryPages(query: HistoryQuery) {
  const api = useApiClient();
  const params: Record<string, string | number> = { pageSize: PAGE_SIZE };
  for (const [name, value] of Object.entries(query) as [string, string][])
    if (value) params[name] = value;
  const first = useListData<HistoryPage>(
    buildListPath(paths.history, params),
    true,
  );
  // The pages after the first, kept for the first page they follow: a new first page starts them again.
  const [loaded, setLoaded] = useState<{
    after?: unknown;
    entries: readonly HistoryEntry[];
    token?: string;
    error?: unknown;
  }>({ entries: [] });
  const more =
    loaded.after === first.data
      ? loaded
      : {
          after: first.data,
          entries: [],
          token: first.data?.meta?.nextPageToken,
        };
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMore = async () => {
    if (!more.token) return;
    const after = first.data;
    setLoadingMore(true);
    try {
      const page = await api.request<HistoryPage>({
        path: paths.history,
        query: { ...params, pageToken: more.token },
      });
      setLoaded({
        after,
        entries: [...more.entries, ...page.data],
        token: page.meta?.nextPageToken,
      });
    } catch (error) {
      setLoaded({ ...more, after, error });
    } finally {
      setLoadingMore(false);
    }
  };
  const entries = first.data
    ? [...first.data.data, ...more.entries]
    : undefined;
  return {
    entries,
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
 * storage/ui-workflow/notification-settings/design.md). Channel, status, group, "tests only" and the days filter on
 * the server (`GET /api/notificationSettings/history`), so every page holds only matching rows; the order is the
 * server's, newest first. A row opens the notification's drawer, which reads the plugin's log.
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
  const time = useDateTime();
  const sourceText = useSourceText();
  const [channel, setChannel] = useState('all');
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [testsOnly, setTestsOnly] = useState(false);
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [retrying, setRetrying] = useState<HistoryEntry | null>(null);

  // A group filter needs the kinds' names; without the settings grant it is not offered.
  const kindFilter = canRead && scenarioList.data ? kind : 'all';
  const query: HistoryQuery = {
    ...(kindFilter !== 'all'
      ? {
          sourceType: sourceTypesOf(
            kindFilter as ScenarioGroup,
            scenarios.values(),
          ).join(','),
        }
      : {}),
    ...(channel !== 'all' ? { channel: channel as ChannelKey } : {}),
    ...(status !== 'all' ? { status: status as DeliveryStatus } : {}),
    ...(testsOnly ? { tests: 'true' as const } : {}),
    ...historyRange(fromDay, toDay),
  };
  const pages = useHistoryPages(query);

  const rows = useMemo<HistoryRow[]>(
    () =>
      (pages.entries ?? []).map((entry) => ({
        id: entry.id,
        entry,
        source: sourceOf(entry, scenarios),
      })),
    [pages.entries, scenarios],
  );
  const filterCount = [
    channel !== 'all',
    status !== 'all',
    kindFilter !== 'all',
    testsOnly,
    Boolean(fromDay || toDay),
  ].filter(Boolean).length;
  const clearFilters = () => {
    setChannel('all');
    setStatus('all');
    setKind('all');
    setTestsOnly(false);
    setFromDay('');
    setToDay('');
  };
  const openPath = (row: HistoryRow) => ({
    pathname: `${HISTORY_PATH}/${encodeURIComponent(row.entry.notificationId)}`,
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
        can.update && row.entry.status === 'failed'
          ? {
              key: 'retry',
              label: t('notificationSettings.retry.open'),
              onClick: () => setRetrying(row.entry),
            }
          : null,
      ]}
    />
  );

  // The server orders the rows (newest first) and pages them; a header sort would reorder only the loaded pages.
  const columns: ColumnDef<HistoryRow>[] = [
    {
      id: 'source',
      accessorFn: (row) => sourceText(row.source),
      header: t('notificationSettings.history.type'),
      meta: { label: t('notificationSettings.history.type') },
      enableHiding: false,
      enableSorting: false,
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
      accessorFn: (row) => row.entry.createdAt,
      header: t('notificationSettings.history.createdAt'),
      meta: { label: t('notificationSettings.history.createdAt') },
      enableSorting: false,
      cell: ({ row }) => (
        <span className='whitespace-nowrap tabular-nums'>
          {time(row.original.entry.createdAt)}
        </span>
      ),
    },
    {
      id: 'channel',
      accessorFn: (row) =>
        row.entry.channel
          ? t(`notificationSettings.channel.${row.entry.channel}`)
          : row.entry.channelName,
      header: t('notificationSettings.history.channel'),
      meta: { label: t('notificationSettings.history.channel') },
      enableSorting: false,
      cell: ({ row }) =>
        row.original.entry.channel ? (
          <ChannelName channel={row.original.entry.channel} />
        ) : (
          <span className='text-muted-foreground'>
            {row.original.entry.channelName || '—'}
          </span>
        ),
    },
    {
      id: 'status',
      accessorFn: (row) => row.entry.status,
      header: t('notificationSettings.history.status'),
      meta: { label: t('notificationSettings.history.status') },
      enableSorting: false,
      cell: ({ row }) => (
        <StatusBadge tone={DELIVERY_TONES[row.original.entry.status]} size='sm'>
          {t(`notificationSettings.delivery.${row.original.entry.status}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'attempts',
      accessorFn: (row) => row.entry.attemptCount,
      header: t('notificationSettings.history.attempts'),
      meta: { label: t('notificationSettings.history.attempts'), align: 'end' },
      enableSorting: false,
      cell: ({ row }) => (
        <span className='tabular-nums'>{row.original.entry.attemptCount}</span>
      ),
    },
    {
      id: 'error',
      accessorFn: (row) => row.entry.lastError?.message ?? '',
      header: t('notificationSettings.history.error'),
      meta: {
        label: t('notificationSettings.history.error'),
        defaultHidden: true,
      },
      enableSorting: false,
      cell: ({ row }) => (
        <span className='line-clamp-2 text-xs break-words text-muted-foreground'>
          {row.original.entry.status === 'accepted'
            ? ''
            : (row.original.entry.lastError?.message ?? '')}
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
    rows.length,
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
          data={rows}
          getRowId={(row) => row.id}
          loading={pages.first.loading}
          listState={listState}
          onRetry={pages.first.reload}
          filtered={filterCount > 0}
          onClearFilters={clearFilters}
          filterCount={filterCount}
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
              {canRead && scenarioList.data ? (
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
              ) : null}
              <DataTableFilter label={t('notificationSettings.history.from')}>
                <DatePicker
                  className='w-full md:w-40'
                  label={t('notificationSettings.history.from')}
                  value={fromDay}
                  onChange={setFromDay}
                />
              </DataTableFilter>
              <DataTableFilter label={t('notificationSettings.history.to')}>
                <DatePicker
                  className='w-full md:w-40'
                  label={t('notificationSettings.history.to')}
                  value={toDay}
                  onChange={setToDay}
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
                  {item.entry.channel ? (
                    <ChannelName channel={item.entry.channel} />
                  ) : null}
                  <StatusBadge
                    tone={DELIVERY_TONES[item.entry.status]}
                    size='sm'
                  >
                    {t(`notificationSettings.delivery.${item.entry.status}`)}
                  </StatusBadge>
                </span>
                <span className='text-xs text-muted-foreground tabular-nums'>
                  {time(item.entry.createdAt)},{' '}
                  {t('notificationSettings.history.attemptCount', {
                    count: item.entry.attemptCount,
                  })}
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
