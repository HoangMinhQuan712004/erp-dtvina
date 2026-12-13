import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangle, History, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Outlet, useNavigate } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';

import { ChoiceSelect } from '#components/approval/choice-select';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch, usePageSearchParams } from '#hooks/use-page-search';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import {
  isDocumentStatus,
  pickType,
  PROCESS_TONE,
  typePath,
  useProcessTypes,
} from './data.js';

interface RunItem {
  readonly id: string;
  readonly number?: string | null;
  readonly status: string;
  readonly statusChangedAt?: string | null;
  readonly createdAt?: string | null;
  readonly failedFollowUps: number;
}

interface RunPage {
  readonly items: readonly RunItem[];
  readonly total: number;
  readonly totalCapped: boolean;
}

const PAGE = 50;

/**
 * Tab Lịch sử chạy (process.md, "Lịch sử chạy"): pick a type, then its documents newest first with the step each is
 * at, filtered to those in Đang duyệt or with a follow-up action that failed, or searched by number. A row opens the
 * document's run in a drawer: the diagram with the steps it took, every step, the follow-up actions and the approval
 * progress. Only documents the viewer may see are listed (the server applies the type's scopes).
 */
export default function ProcessRunsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  // Page-scoped, not `useSearchParams`/`useLocation`: those re-render this list whenever its drawer opens (drawer.md).
  const [params, setParams] = usePageSearchParams();
  const pageSearch = usePageSearch();
  const navigate = useNavigate();
  const types = useProcessTypes();
  const type = pickType(types.data?.data, params.get('type'));
  const pending = params.get('pendingApproval') === 'true';
  const failed = params.get('failed') === 'true';
  const q = params.get('q') ?? '';
  const [query, setQuery] = useState(q);
  const [limit, setLimit] = useState(PAGE);
  // Searching waits for a pause in typing, then writes `?q=` so the list can be shared and comes back on Back.
  useEffect(() => {
    if (query === q) return;
    const timer = setTimeout(() => set('q', query.trim() || null), 300);
    return () => clearTimeout(timer);
  });
  const search = new URLSearchParams({
    ...(pending ? { pendingApproval: 'true' } : {}),
    ...(failed ? { failed: 'true' } : {}),
    ...(q ? { q } : {}),
    limit: String(limit),
  });
  const runs = useListData<{ data: RunPage }>(
    `${typePath(type?.type ?? '-')}/runs?${search.toString()}`,
    {
      active: Boolean(type),
      keepPreviousData: true,
    },
  );

  function set(name: string, value: string | null): void {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(name);
    else next.set(name, value);
    setLimit(PAGE);
    setParams(next, { replace: true });
  }

  const items = runs.data?.data.items ?? [];
  const columns = useMemo<ColumnDef<RunItem>[]>(
    () => [
      {
        id: 'number',
        accessorFn: (item) => item.number ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('process.admin.runs.column.number')}
          />
        ),
        meta: {
          label: t('process.admin.runs.column.number'),
          wrap: true,
          minWidth: 160,
        },
        enableHiding: false,
        cell: ({ row }) => (
          <span className='font-medium wrap-anywhere'>
            {row.original.number ?? t('process.admin.runs.noNumber')}
          </span>
        ),
      },
      {
        id: 'status',
        accessorFn: (item) => item.status,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('process.admin.runs.column.status')}
          />
        ),
        meta: { label: t('process.admin.runs.column.status'), fitWidth: 130 },
        cell: ({ row }) => (
          <span className='flex flex-wrap items-center gap-1.5'>
            {isDocumentStatus(row.original.status) ? (
              <StatusBadge status={row.original.status} size='sm'>
                {t(`docs.statuses.${row.original.status}`)}
              </StatusBadge>
            ) : (
              <StatusBadge tone='neutral' size='sm'>
                {row.original.status}
              </StatusBadge>
            )}
            {row.original.failedFollowUps ? (
              <StatusBadge tone='danger' size='sm'>
                <AlertTriangle aria-hidden />
                {t('process.admin.runs.failedCount', {
                  count: row.original.failedFollowUps,
                })}
              </StatusBadge>
            ) : null}
          </span>
        ),
      },
      {
        id: 'since',
        accessorFn: (item) => item.statusChangedAt ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('process.admin.runs.column.since')}
          />
        ),
        meta: { label: t('process.admin.runs.column.since'), fitWidth: 150 },
        cell: ({ row }) =>
          row.original.statusChangedAt ? (
            <span className='text-muted-foreground'>
              {t('process.admin.runs.since', {
                when: relativeTime(row.original.statusChangedAt, i18n.language),
              })}
            </span>
          ) : null,
      },
    ],
    [t, i18n.language],
  );
  const filtered = pending || failed || Boolean(q);
  return (
    <SettingsModulePage
      toolbar={
        type ? (
          <>
            <div className='w-full sm:w-64'>
              <ChoiceSelect
                id='process-runs-type'
                value={type.type}
                ariaLabel={t('process.admin.flows.type')}
                onChange={(value) => {
                  const next = new URLSearchParams();
                  next.set('type', value);
                  setLimit(PAGE);
                  setParams(next, { replace: true });
                }}
                options={(types.data?.data ?? []).map((item) => ({
                  value: item.type,
                  label: t(item.title, { defaultValue: item.type }),
                }))}
              />
            </div>
            <InputGroup className='w-full sm:w-64'>
              <InputGroupAddon>
                <Search aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('process.admin.runs.search')}
                aria-label={t('process.admin.runs.search')}
                className='pointer-coarse:min-h-11'
              />
            </InputGroup>
            <label className='flex min-h-9 items-center gap-2 text-sm pointer-coarse:min-h-11'>
              <Switch
                checked={pending}
                onCheckedChange={(checked) =>
                  set('pendingApproval', checked ? 'true' : null)
                }
              />
              {t('process.admin.runs.pendingApproval')}
            </label>
            <label className='flex min-h-9 items-center gap-2 text-sm pointer-coarse:min-h-11'>
              <Switch
                checked={failed}
                onCheckedChange={(checked) =>
                  set('failed', checked ? 'true' : null)
                }
              />
              {t('quyTrinh5.runs.failed')}
            </label>
          </>
        ) : undefined
      }
    >
      <div className='grid gap-4'>
        {types.error && !types.data ? (
          <SettingsError error={types.error} retry={types.reload} />
        ) : !types.data ? (
          <Skeleton className='h-11 w-full max-w-sm' />
        ) : !type ? (
          <EmptyState
            icon={History}
            tone={PROCESS_TONE}
            title={t('process.admin.definitions.emptyTitle')}
            description={t('process.admin.definitions.emptyDescription')}
          />
        ) : (
          <>
            {runs.error && !runs.data ? (
              <SettingsError error={runs.error} retry={runs.reload} />
            ) : !runs.data ? (
              <div className='grid gap-2' aria-busy='true'>
                <Skeleton className='h-16 w-full' />
                <Skeleton className='h-16 w-full' />
                <Skeleton className='h-16 w-full' />
              </div>
            ) : items.length === 0 ? (
              filtered ? (
                <EmptyState
                  variant='filtered'
                  icon={History}
                  tone={PROCESS_TONE}
                  description={t('process.admin.runs.noneFiltered')}
                  onClearFilters={() => {
                    setQuery('');
                    setParams(new URLSearchParams({ type: type.type }), {
                      replace: true,
                    });
                  }}
                />
              ) : (
                <EmptyState
                  icon={History}
                  tone={PROCESS_TONE}
                  title={t('process.admin.runs.emptyTitle')}
                  description={t('process.admin.runs.emptyDescription')}
                />
              )
            ) : (
              <>
                <p className='text-sm text-muted-foreground' aria-live='polite'>
                  {t(
                    runs.data.data.totalCapped
                      ? 'process.admin.runs.countCapped'
                      : 'process.admin.runs.count',
                    {
                      count: runs.data.data.total,
                    },
                  )}
                </p>
                <DataTable<RunItem>
                  tableId='settings.process.runs'
                  columns={columns}
                  data={items}
                  getRowId={(item) => item.id}
                  pagination={false}
                  onRowClick={(row) =>
                    void navigate({
                      pathname: `${encodeURIComponent(type.type)}/${encodeURIComponent(row.original.id)}`,
                      search: pageSearch,
                    })
                  }
                  renderCard={(row) => (
                    <div
                      role='button'
                      tabIndex={0}
                      onClick={() =>
                        void navigate({
                          pathname: `${encodeURIComponent(type.type)}/${encodeURIComponent(row.original.id)}`,
                          search: pageSearch,
                        })
                      }
                      className='bg-card flex min-h-11 flex-col gap-1 rounded-lg border px-3 py-2 text-[13px]'
                    >
                      <span className='flex flex-wrap items-center gap-2'>
                        <span className='font-medium wrap-anywhere'>
                          {row.original.number ??
                            t('process.admin.runs.noNumber')}
                        </span>
                        <StatusBadge tone='neutral' size='sm'>
                          {isDocumentStatus(row.original.status)
                            ? t(`docs.statuses.${row.original.status}`)
                            : row.original.status}
                        </StatusBadge>
                      </span>
                      {row.original.statusChangedAt ? (
                        <span className='text-muted-foreground'>
                          {t('process.admin.runs.since', {
                            when: relativeTime(
                              row.original.statusChangedAt,
                              i18n.language,
                            ),
                          })}
                        </span>
                      ) : null}
                    </div>
                  )}
                />
                {items.length < runs.data.data.total && limit < 200 ? (
                  <Button
                    variant='outline'
                    className='justify-self-start pointer-coarse:min-h-11'
                    onClick={() =>
                      setLimit((value) => Math.min(200, value + PAGE))
                    }
                  >
                    {t('process.admin.runs.more')}
                  </Button>
                ) : null}
              </>
            )}
          </>
        )}
      </div>
      <Outlet />
    </SettingsModulePage>
  );
}
