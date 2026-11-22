import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangle,
  ChevronRight,
  FileText,
  History,
  Search,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, Outlet } from 'react-router';

import { ChoiceSelect } from '#components/approval/choice-select';
import { documentTypeTone } from '#components/command-palette-model';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { Label } from '#components/ui/label';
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
  const filtered = pending || failed || Boolean(q);
  return (
    <SettingsModulePage description={t('process.admin.runs.description')}>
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
            <div className='grid gap-3 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:items-end'>
              <div className='grid gap-2'>
                <Label htmlFor='process-runs-type'>
                  {t('process.admin.flows.type')}
                </Label>
                <ChoiceSelect
                  id='process-runs-type'
                  value={type.type}
                  onChange={(value) => {
                    const next = new URLSearchParams();
                    next.set('type', value);
                    setLimit(PAGE);
                    setParams(next, { replace: true });
                  }}
                  options={types.data.data.map((item) => ({
                    value: item.type,
                    label: t(item.title, { defaultValue: item.type }),
                  }))}
                />
              </div>
              <InputGroup className='md:max-w-sm'>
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
            </div>
            <div className='flex flex-wrap gap-x-6 gap-y-1'>
              <label className='flex min-h-11 items-center gap-2 text-sm md:pointer-fine:min-h-9'>
                <Switch
                  checked={pending}
                  onCheckedChange={(checked) =>
                    set('pendingApproval', checked ? 'true' : null)
                  }
                />
                {t('process.admin.runs.pendingApproval')}
              </label>
              <label className='flex min-h-11 items-center gap-2 text-sm md:pointer-fine:min-h-9'>
                <Switch
                  checked={failed}
                  onCheckedChange={(checked) =>
                    set('failed', checked ? 'true' : null)
                  }
                />
                {t('process.admin.runs.failed')}
              </label>
            </div>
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
                <ul
                  className='grid gap-2'
                  aria-label={t('process.admin.tabs.runs')}
                >
                  {items.map((item) => (
                    <li key={item.id}>
                      <Link
                        to={{
                          pathname: `${encodeURIComponent(type.type)}/${encodeURIComponent(item.id)}`,
                          search: pageSearch,
                        }}
                        className='flex min-h-16 min-w-0 items-center gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring'
                      >
                        <IconTile
                          icon={FileText}
                          tone={documentTypeTone(type.type)}
                          size={32}
                        />
                        <span className='grid min-w-0 flex-1 gap-1'>
                          <span className='flex min-w-0 flex-wrap items-center gap-2'>
                            <span className='min-w-0 text-sm font-semibold break-words'>
                              {item.number ?? t('process.admin.runs.noNumber')}
                            </span>
                            {isDocumentStatus(item.status) ? (
                              <StatusBadge status={item.status} size='sm'>
                                {t(`docs.statuses.${item.status}`)}
                              </StatusBadge>
                            ) : (
                              <StatusBadge tone='neutral' size='sm'>
                                {item.status}
                              </StatusBadge>
                            )}
                            {item.failedFollowUps ? (
                              <StatusBadge tone='danger' size='sm'>
                                <AlertTriangle aria-hidden />
                                {t('process.admin.runs.failedCount', {
                                  count: item.failedFollowUps,
                                })}
                              </StatusBadge>
                            ) : null}
                          </span>
                          {item.statusChangedAt ? (
                            <span className='text-xs text-muted-foreground'>
                              {t('process.admin.runs.since', {
                                when: relativeTime(
                                  item.statusChangedAt,
                                  i18n.language,
                                ),
                              })}
                            </span>
                          ) : null}
                        </span>
                        <ChevronRight
                          className='size-4 shrink-0 text-muted-foreground'
                          aria-hidden
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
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
