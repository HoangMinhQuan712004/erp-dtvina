import { useTranslation } from '@nocobase/i18n/client';
import { History, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Outlet, useNavigate } from 'react-router';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
} from '@tanstack/react-table';

import { ChoiceSelect } from '#components/approval/choice-select';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { PersonAvatar } from '#components/person-avatar';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { runStatusKey } from '#components/approval/model';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch, usePageSearchParams } from '#hooks/use-page-search';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { HintBar } from './hint-bar.js';
import { PROCESS_TONE, useProcessTypes } from './data.js';
import {
  RUN_VIEWS,
  spanWords,
  stuckReason,
  whereWords,
  type RunCounts,
  type RunRow,
  type RunsPage,
  type RunView,
} from './runs-model.js';
import { useNow } from './use-now.js';

const PAGE_SIZE = 50;

/** Time of sending as "09:14 12/12/26", the way the drawer's head writes it. */
function sentAt(value: string, language: string): string {
  return new Date(value).toLocaleString(language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

/**
 * Tab Lượt chạy (docs/design/luong-duyet-dag.md, 5.8; mock-v2 20, 21): every approval run of every type, the ones
 * waiting first. The filters carry the only operating numbers of the module (waiting, stuck, follow-up errors); the
 * page has at most one suggestion, shown on "Kẹt" when several stuck runs share a reason. A row opens the run in a
 * drawer (`run-detail.tsx`). Paged by cursor: the server keeps the keyset, the foot knows only "previous" and "next".
 */
export default function ProcessRunsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  // Page-scoped, not `useSearchParams`/`useLocation`: those re-render this list whenever its drawer opens (drawer.md).
  const [params, setParams] = usePageSearchParams();
  const pageSearch = usePageSearch();
  const navigate = useNavigate();
  const types = useProcessTypes();
  const view: RunView = RUN_VIEWS.includes(params.get('view') as RunView)
    ? (params.get('view') as RunView)
    : 'waiting';
  const type = params.get('type') ?? '';
  const q = params.get('q') ?? '';
  const [query, setQuery] = useState(q);
  // The cursors of the pages already passed, so "previous" is one pop; a new filter starts again.
  const [stack, setStack] = useState<readonly string[]>([]);
  const cursor = stack.at(-1);
  useEffect(() => {
    if (query === q) return;
    const timer = setTimeout(() => set('q', query.trim() || null), 300);
    return () => clearTimeout(timer);
  });
  const search = new URLSearchParams({
    view,
    limit: String(PAGE_SIZE),
    ...(type ? { type } : {}),
    ...(q ? { search: q } : {}),
    ...(cursor ? { cursor } : {}),
  });
  const runs = useListData<{ data: RunsPage }>(`process/runs?${search}`, {
    keepPreviousData: true,
  });
  const counts = useListData<{ data: RunCounts }>('process/runs/counts', {
    keepPreviousData: true,
    // The numbers come back with the list, so a decision elsewhere shows after the next visit; nothing polls.
    remember: false,
  });

  function set(name: string, value: string | null): void {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(name);
    else next.set(name, value);
    setStack([]);
    setParams(next, { replace: true });
  }

  const now = useNow();
  const typeTitle = useMemo(
    () =>
      new Map(
        (types.data?.data ?? []).map((item) => [
          item.type,
          t(item.title, { defaultValue: item.type }),
        ]),
      ),
    [types.data, t],
  );
  const items = runs.data?.data.items ?? [];
  const open = (id: string) =>
    void navigate({ pathname: encodeURIComponent(id), search: pageSearch });

  const columns = useMemo<ColumnDef<RunRow>[]>(
    () => [
      {
        id: 'number',
        accessorFn: (row) => row.number ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('luotChay.column.document')}
          />
        ),
        meta: {
          label: t('luotChay.column.document'),
          wrap: true,
          minWidth: 170,
        },
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <span className='grid min-w-0'>
            <span className='font-medium text-primary wrap-anywhere'>
              {row.original.number ?? t('process.admin.runs.noNumber')}
            </span>
            <span className='text-12 text-muted-foreground wrap-anywhere'>
              {typeTitle.get(row.original.type) ?? row.original.type}
            </span>
          </span>
        ),
      },
      {
        id: 'submitter',
        accessorFn: (row) => row.submitter.name ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('luotChay.column.submitter')}
          />
        ),
        meta: { label: t('luotChay.column.submitter'), minWidth: 160 },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='flex min-w-0 items-center gap-2'>
            <PersonAvatar
              id={row.original.submitter.id}
              name={row.original.submitter.name}
              size={24}
              decorative
            />
            <span className='min-w-0 wrap-anywhere'>
              {row.original.submitter.name ?? t('approval.progress.someone')}
            </span>
          </span>
        ),
      },
      {
        id: 'where',
        accessorFn: (row) => whereWords(row, t),
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('luotChay.column.where')}
          />
        ),
        meta: { label: t('luotChay.column.where'), wrap: true, minWidth: 240 },
        enableSorting: false,
        cell: ({ row }) =>
          row.original.status === 'running' ? (
            <span className='block whitespace-normal wrap-anywhere'>
              {whereWords(row.original, t)}
            </span>
          ) : (
            <StatusBadge tone='neutral' size='sm'>
              {t(runStatusKey(row.original.status))}
            </StatusBadge>
          ),
      },
      {
        id: 'wait',
        accessorFn: (row) => row.waitingSince ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('luotChay.column.wait')}
          />
        ),
        meta: { label: t('luotChay.column.wait'), fitWidth: 190 },
        enableSorting: false,
        cell: ({ row }) => <WaitCell row={row.original} now={now} />,
      },
      {
        id: 'sent',
        accessorFn: (row) => row.submittedAt,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('luotChay.column.sent')}
          />
        ),
        meta: { label: t('luotChay.column.sent'), fitWidth: 120 },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-nowrap'>
            {sentAt(row.original.submittedAt, i18n.language)}
          </span>
        ),
      },
    ],
    [t, i18n.language, typeTitle, now],
  );

  const paginationState: PaginationState = {
    pageIndex: stack.length,
    pageSize: PAGE_SIZE,
  };
  const onPaginationChange: OnChangeFn<PaginationState> = (updater) => {
    const next =
      typeof updater === 'function' ? updater(paginationState) : updater;
    if (next.pageIndex === 0) setStack([]);
    else if (next.pageIndex > stack.length && runs.data?.data.nextCursor)
      setStack([...stack, runs.data.data.nextCursor]);
    else if (next.pageIndex < stack.length)
      setStack(stack.slice(0, next.pageIndex));
  };

  const figures = counts.data?.data;
  const withCount = (key: RunView, count: number | undefined) =>
    count === undefined
      ? t(`luotChay.view.${key}`)
      : `${t(`luotChay.view.${key}`)} ${count}`;
  // Five short choices (segmented-buttons.tsx: more than four is a select, so the joined buttons only where they fit).
  const viewOptions: { value: RunView; label: string }[] = [
    { value: 'waiting', label: withCount('waiting', figures?.waiting) },
    { value: 'stuck', label: withCount('stuck', figures?.stuck) },
    { value: 'failed', label: withCount('failed', figures?.failed) },
    { value: 'done', label: t('luotChay.view.done') },
    { value: 'all', label: t('luotChay.view.all') },
  ];
  const hint = view === 'stuck' ? figures?.hint : null;
  const filtered = Boolean(q || type);

  return (
    <SettingsModulePage>
      <div className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3'>
        {hint ? (
          <HintBar
            label={t('luotChay.hint.label')}
            action={
              <Button
                variant='outline'
                onClick={() =>
                  void navigate(
                    hint.code === 'overdue'
                      ? `/settings/process/definitions/${encodeURIComponent(hint.type)}`
                      : '/settings/roles',
                  )
                }
              >
                {t(
                  hint.code === 'overdue'
                    ? 'luotChay.hint.editStep'
                    : 'luotChay.hint.pickHolder',
                )}
              </Button>
            }
          >
            <strong className='font-semibold'>
              {t('luotChay.hint.shared', {
                count: hint.count,
                of: hint.of,
              })}
            </strong>{' '}
            {t(`luotChay.hint.reason.${hint.code}`, { step: hint.title })}
          </HintBar>
        ) : null}
        {types.error && !types.data ? (
          <SettingsError error={types.error} retry={types.reload} />
        ) : runs.error && !runs.data ? (
          <SettingsError error={runs.error} retry={runs.reload} />
        ) : (
          <DataTable<RunRow>
            tableId='settings.process.runs'
            tableLabel={t('process.admin.tabs.runs')}
            columns={columns}
            data={items}
            getRowId={(row) => row.id}
            loading={!runs.data}
            loadingIdentity={search.toString()}
            manualPagination
            paginationState={paginationState}
            onPaginationChange={onPaginationChange}
            pageBounds={{
              hasPrevious: stack.length > 0,
              hasNext: Boolean(runs.data?.data.nextCursor),
              countCapped: true,
            }}
            onRowClick={(row) => open(row.original.id)}
            filtered={filtered}
            onClearFilters={() => {
              setQuery('');
              setStack([]);
              setParams(new URLSearchParams({ view }), { replace: true });
            }}
            search={
              <InputGroup className='w-full'>
                <InputGroupAddon>
                  <Search aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('luotChay.search')}
                  aria-label={t('luotChay.search')}
                  className='pointer-coarse:min-h-11'
                />
              </InputGroup>
            }
            toolbar={() => (
              <>
                {/* Five short choices: a select below 1024px (the buttons do not fit beside the search), joined buttons above. */}
                <div className='w-full lg:hidden'>
                  <ChoiceSelect
                    id='runs-view'
                    value={view}
                    ariaLabel={t('luotChay.view.label')}
                    onChange={(next) =>
                      set('view', next === 'waiting' ? null : next)
                    }
                    options={viewOptions}
                  />
                </div>
                <div className='hidden max-w-full overflow-x-auto lg:block'>
                  <SegmentedButtons
                    value={view}
                    ariaLabel={t('luotChay.view.label')}
                    className='[&_label]:whitespace-nowrap'
                    options={viewOptions}
                    onChange={(next) =>
                      set('view', next === 'waiting' ? null : next)
                    }
                  />
                </div>
                <div className='w-full sm:w-56'>
                  <ChoiceSelect
                    id='runs-type'
                    value={type}
                    ariaLabel={t('luotChay.allTypes')}
                    onChange={(value) => set('type', value || null)}
                    options={[
                      { value: '', label: t('luotChay.allTypes') },
                      ...(types.data?.data ?? []).map((item) => ({
                        value: item.type,
                        label: t(item.title, { defaultValue: item.type }),
                      })),
                    ]}
                  />
                </div>
              </>
            )}
            emptyState={
              <EmptyState
                icon={History}
                tone={PROCESS_TONE}
                title={t(`luotChay.empty.${view}.title`)}
                description={t(`luotChay.empty.${view}.description`)}
              />
            }
            renderCard={(row) => (
              <RunCard
                row={row.original}
                now={now}
                typeTitle={
                  typeTitle.get(row.original.type) ?? row.original.type
                }
                onOpen={() => open(row.original.id)}
              />
            )}
          />
        )}
      </div>
      <Outlet />
    </SettingsModulePage>
  );
}

/** "Chờ": how long the run has waited, then, in words and colour, that it is past its deadline or stuck. */
function WaitCell({
  row,
  now,
}: {
  readonly row: RunRow;
  readonly now: number;
}): ReactElement | null {
  const { t } = useTranslation();
  if (row.status !== 'running') return null;
  return (
    <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
      <span>{spanWords(row.waitingSince ?? row.submittedAt, now, t)}</span>
      {row.stuck ? (
        <StatusBadge tone='danger' size='sm'>
          {t('luotChay.stuck.badge')}
        </StatusBadge>
      ) : row.overdueSince ? (
        <span className='text-12 font-medium text-destructive'>
          {t('luotChay.overdue', { span: spanWords(row.overdueSince, now, t) })}
        </span>
      ) : null}
    </span>
  );
}

/** A run on a phone: number and wait on the first line, type and sender, then where it is. */
function RunCard({
  row,
  now,
  typeTitle,
  onOpen,
}: {
  readonly row: RunRow;
  readonly now: number;
  readonly typeTitle: string;
  readonly onOpen: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='button'
      data-run-card=''
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => event.key === 'Enter' && onOpen()}
      className='flex min-h-11 flex-col gap-1 rounded-lg border bg-card px-3 py-2 text-[13px]'
    >
      <span className='flex items-start justify-between gap-2'>
        <span className='font-medium text-primary wrap-anywhere'>
          {row.number ?? t('process.admin.runs.noNumber')}
        </span>
        <WaitCell row={row} now={now} />
      </span>
      <span className='text-12 text-muted-foreground wrap-anywhere'>
        {typeTitle}, {row.submitter.name ?? t('approval.progress.someone')}
      </span>
      <span className='wrap-anywhere'>
        {row.status === 'running'
          ? whereWords(row, t)
          : t(runStatusKey(row.status))}
      </span>
      {row.stuck ? (
        <span className='text-12 text-destructive'>
          {stuckReason(row.stuck, t, now)}
        </span>
      ) : null}
    </div>
  );
}
