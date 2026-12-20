import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { cn } from 'cn';
import { BookMarked, FileText, PlusIcon, SearchX } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import {
  DataTable,
  DataTableSearch,
  matchesConditions,
  type DataTableFilterField,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { RowActions, type RowAction } from '#components/row-actions';
import { SegmentedButtons } from '#components/segmented-buttons';
import { toneOf } from '#components/tone';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '#components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Switch } from '#components/ui/switch';
import { forgetManualNumber } from '#hooks/use-erp-settings';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { matchesSearch } from '#lib/search-text';

import { ConfirmAction } from '../shared.js';
import {
  NUMBERING_TONE,
  useConditionFields,
  useNumberingAccess,
  useKnownText,
  useTypeTitle,
  useValueLabels,
} from './data.js';
import {
  countsPerUnit,
  filterFactsOf,
  NUMBERING_RESET_ORDER,
  NUMBERING_STATUS_ORDER,
  PARAM,
  samplePattern,
  seriesPath,
  today,
  TYPE_ALIASES,
  typePath,
  type NumberingSeries,
  type NumberingTypeState,
} from './model.js';
import { ConditionSummary } from './parts.js';
import { toType, useChange } from './use-change.js';

/** "Thêm mẫu": the type first, picked from a searchable list, then the drawer. */
function AddPattern({
  types,
  pathname,
}: {
  readonly types: readonly NumberingTypeState[];
  readonly pathname: string;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const titleOf = useTypeTitle();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const shown = types.filter(
    (item) =>
      !query.trim() ||
      matchesSearch(
        [titleOf(item), item.type, ...(TYPE_ALIASES[item.type] ?? [])].join(
          ' ',
        ),
        query,
      ),
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button className='ml-auto'>
            <PlusIcon aria-hidden />
            {t('numbering.admin.addSeries')}
          </Button>
        }
      />
      <PopoverContent align='end' className='w-80 max-w-[calc(100vw-2rem)] p-0'>
        <Command shouldFilter={false} label={t('numberingV2.pickType')}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={t('numberingV2.pickType')}
          />
          <CommandList className='max-h-72'>
            <CommandEmpty>{t('numbering.admin.noResults')}</CommandEmpty>
            {shown.map((item) => (
              <CommandItem
                key={item.type}
                value={item.type}
                className='pointer-coarse:min-h-11'
                onSelect={() => {
                  setOpen(false);
                  void navigate(toType(`${pathname}/new`, item.type));
                }}
              >
                {titleOf(item)}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Patterns tried first come first; the default pattern, which has no condition, is always last. */
const tried = (series: readonly NumberingSeries[]): NumberingSeries[] => [
  ...series.filter((item) => !item.isDefault),
  ...series.filter((item) => item.isDefault),
];

/**
 * Numbers a type issued in the current period, summed over its patterns. A pattern that counts per unit has no figure
 * without a unit, so a type with one shows none rather than a false zero.
 */
const usedOf = (series: readonly NumberingSeries[]): string =>
  series.some((item) => countsPerUnit(item.pattern))
    ? ''
    : series
        .reduce((total, item) => total + item.usedInPeriod, 0)
        .toLocaleString();

/** The number a pattern issues next, big and in a fixed-width font; a pattern never used shows today's first number. */
function NextNumber({
  series,
}: {
  readonly series: NumberingSeries;
}): ReactElement {
  const { t } = useTranslation();
  const example = series.next ?? samplePattern(series.pattern, today());
  return (
    <span className='flex min-w-0 flex-wrap items-center gap-2'>
      <span
        className={cn(
          'font-mono text-[13px] leading-tight font-semibold break-all',
          !series.active && 'text-muted-foreground',
        )}
      >
        {example}
      </span>
      {series.active ? null : (
        <StatusBadge tone='warning' size='sm'>
          {t('numbering.admin.status.inactive')}
        </StatusBadge>
      )}
      {series.nearlyFull ? (
        <StatusBadge
          tone='danger'
          size='sm'
          data-testid='numbering-nearly-full'
        >
          {t('numberingRedo.nearlyFull')}
        </StatusBadge>
      ) : null}
    </span>
  );
}

type Change = ReturnType<typeof useChange>;

/**
 * A row of the table: a document type or catalog (its own pattern when it has one) or, under a type with several, one of
 * its patterns saying when it applies. The list is the application's `DataTable` (docs/design/vong-3-day-dan.md,
 * principle 20): column settings, widths, sticky head and phone cards. It is not sortable because the patterns of a
 * type must stay under it, in the order they are tried.
 */
type NumberingRow =
  | {
      readonly id: string;
      readonly kind: 'type';
      readonly state: NumberingTypeState;
      readonly ordered: readonly NumberingSeries[];
      readonly live: Live;
    }
  | {
      readonly id: string;
      readonly kind: 'series';
      readonly state: NumberingTypeState;
      readonly ordered: readonly NumberingSeries[];
      readonly series: NumberingSeries;
      readonly live: Live;
    };

/**
 * What changes while the page is open (the viewer's rights, a change being saved). It is part of each row's record, because
 * the table draws a row again only when its record changes: a cell that read these from the columns' closure kept the
 * values of its first draw (a switch locked as "no right yet" for good).
 */
interface Live {
  readonly canUpdate: boolean;
  readonly canReadAudit: boolean;
  readonly busy: boolean;
}

/** Says when a pattern applies, in words. Only a type with several patterns reads its fields. */
function PatternWhen({
  state,
  series,
  ordered,
}: {
  readonly state: NumberingTypeState;
  readonly series: NumberingSeries;
  readonly ordered: readonly NumberingSeries[];
}): ReactElement {
  const { t } = useTranslation();
  const { fields, loading } = useConditionFields(state.type, state.kind);
  const valueLabel = useValueLabels(
    state.type,
    fields,
    ordered.flatMap((item) => item.conditions),
  );
  return (
    <span className='break-words'>
      {series.isDefault ? (
        t('numberingV2.otherCases')
      ) : (
        <ConditionSummary
          conditions={series.conditions}
          isDefault={false}
          kind={state.kind}
          fields={fields}
          valueLabel={valueLabel}
          loading={loading}
        />
      )}
    </span>
  );
}

/** The ⋯ menu of a row: what is done to its pattern, and for a type's own row what is done to the whole type. */
function RowMenu({
  row,
  pathname,
  canUpdate,
  canReadAudit,
  change,
  onRemove,
}: {
  readonly row: NumberingRow;
  readonly pathname: string;
  readonly canUpdate: boolean;
  readonly canReadAudit: boolean;
  readonly change: Change;
  readonly onRemove: (series: NumberingSeries) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const titleOf = useTypeTitle();
  const { state, ordered } = row;
  const several = ordered.length > 1;
  const pattern =
    row.kind === 'series' ? row.series : several ? undefined : ordered[0];
  const typeRow = row.kind === 'type';
  const label = typeRow ? titleOf(state) : (pattern?.pattern ?? '');
  const go = (path: string, extra?: Record<string, string>) =>
    void navigate(toType(`${pathname}/${path}`, state.type, extra));
  const movable = ordered.filter((item) => !item.isDefault);
  const at = pattern ? movable.findIndex((item) => item.id === pattern.id) : -1;
  const move = (by: -1 | 1) => {
    const to = at + by;
    if (at < 0 || to < 0 || to >= movable.length) return;
    const ids = movable.map((item) => item.id);
    [ids[at], ids[to]] = [ids[to], ids[at]];
    void change.run(
      () =>
        api.request({
          path: `${typePath(state.type)}/order`,
          method: 'PUT',
          json: { ids },
        }),
      t('numbering.admin.orderSaved'),
    );
  };
  const hasType = typeRow && (canReadAudit || canUpdate);
  const movableHere = canUpdate && pattern && !pattern.isDefault;
  const actions: (RowAction | false | undefined)[] = [
    canUpdate &&
      pattern && {
        key: 'edit',
        label: t('numbering.admin.menu.edit'),
        onClick: () => go(`edit/${pattern.id}`),
      },
    canUpdate &&
      pattern && {
        key: 'next',
        label: t('numbering.admin.menu.next'),
        onClick: () => go(`next/${pattern.id}`),
      },
    canUpdate &&
      pattern &&
      pattern.used &&
      !pattern.isDefault && {
        key: 'replace',
        label: t('chungTu.numbering.replace'),
        onClick: () => go('new', { [PARAM.replace]: pattern.id }),
      },
    hasType &&
      canUpdate && {
        key: 'add',
        label: t('numbering.admin.addSeries'),
        onClick: () => go('new'),
      },
    hasType &&
      canReadAudit && {
        key: 'history',
        label: t('numbering.admin.history'),
        onClick: () => go('history'),
      },
    Boolean(movableHere) &&
      pattern && {
        key: 'up',
        label: t('numbering.admin.menu.up'),
        disabled: at <= 0,
        onClick: () => move(-1),
      },
    Boolean(movableHere) &&
      pattern && {
        key: 'down',
        label: t('numbering.admin.menu.down'),
        disabled: at < 0 || at >= movable.length - 1,
        onClick: () => move(1),
      },
    Boolean(movableHere) &&
      pattern && {
        key: 'active',
        label: t(
          pattern.active
            ? 'numbering.admin.menu.stop'
            : 'numbering.admin.menu.resume',
        ),
        onClick: () =>
          void change.run(
            () =>
              api.request({
                path: seriesPath(pattern.id),
                method: 'PATCH',
                json: { active: !pattern.active },
              }),
            t('numbering.admin.saved'),
          ),
      },
    Boolean(movableHere) &&
      pattern &&
      !pattern.used && {
        key: 'delete',
        label: t('numbering.admin.menu.delete'),
        destructive: true,
        onClick: () => onRemove(pattern),
      },
  ];
  return (
    <RowActions
      label={t('numbering.admin.menu.label', { pattern: label })}
      actions={actions.map((action) =>
        action && change.busy ? { ...action, disabled: true } : action,
      )}
    />
  );
}

export function NumberingTable({
  types,
  query,
  onQuery,
  reload,
  pathname,
}: {
  readonly types: readonly NumberingTypeState[];
  readonly query: string;
  readonly onQuery: (value: string) => void;
  readonly reload: () => void;
  readonly pathname: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const titleOf = useTypeTitle();
  const known = useKnownText();
  const { canUpdate } = useNumberingAccess();
  const canReadAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  const change = useChange(reload);
  const [urlParams, setUrlParams] = useSearchParams();
  // "Chứng từ / Danh mục" stays on the address (`?kind=catalog`) with the filter, so Back and a shared link keep it.
  const kind: 'document' | 'catalog' =
    urlParams.get(PARAM.kind) === 'catalog' ? 'catalog' : 'document';
  const setKind = (next: 'document' | 'catalog') =>
    setUrlParams(
      (old) => {
        const result = new URLSearchParams(old);
        if (next === 'catalog') result.set(PARAM.kind, next);
        else result.delete(PARAM.kind);
        return result;
      },
      { replace: true },
    );
  const [removing, setRemoving] = useState<NumberingSeries>();
  const needle = query.trim();
  const searching = Boolean(needle);
  const counts = {
    document: types.filter((item) => item.kind === 'document').length,
    catalog: types.filter((item) => item.kind === 'catalog').length,
  };
  const scoped = useMemo(
    () =>
      types.filter(
        (item) =>
          (searching || item.kind === kind) &&
          (!needle ||
            matchesSearch(
              [
                titleOf(item),
                item.type,
                ...(TYPE_ALIASES[item.type] ?? []),
              ].join(' '),
              needle,
            )),
      ),
    [types, searching, kind, needle, titleOf],
  );
  // The filter (docs/design/vong-3-day-dan.md; the standard `DataTable` conditions, kept on the address as `?filter=`):
  // it runs here on the 81 types of the overview, never as a request. Each choice shows how many types of the list
  // before the filter (the chosen kind and search) carry it.
  const facts = useMemo(
    () => new Map(scoped.map((item) => [item.type, filterFactsOf(item)])),
    [scoped],
  );
  const fields = useMemo<DataTableFilterField[]>(() => {
    const count = (
      pick: (fact: ReturnType<typeof filterFactsOf>) => readonly string[],
    ) => {
      const amounts = new Map<string, number>();
      for (const fact of facts.values())
        for (const value of new Set(pick(fact)))
          amounts.set(value, (amounts.get(value) ?? 0) + 1);
      return amounts;
    };
    const withCount = (amounts: Map<string, number>) =>
      function renderOption(option: { value: string; label: string }) {
        return (
          <span className='flex w-full min-w-0 items-baseline justify-between gap-3'>
            <span className='truncate'>{option.label}</span>
            <span className='text-muted-foreground tabular-nums'>
              {amounts.get(option.value) ?? 0}
            </span>
          </span>
        );
      };
    const modules = count((fact) => [fact.module]);
    const resets = count((fact) => fact.resets);
    const manual = count((fact) => [fact.manual]);
    const statuses = count((fact) => fact.status);
    const subsystems = [...new Set(types.map((item) => item.subsystem))];
    return [
      {
        name: 'module',
        label: t('numberingRedo.filters.module'),
        kind: 'string',
        common: 1,
        options: subsystems.map((key) => ({
          value: key,
          label: known(`docs.subsystems.${key}`, key),
        })),
        renderOption: withCount(modules),
      },
      {
        name: 'status',
        label: t('numberingRedo.filters.status'),
        kind: 'string',
        common: 2,
        options: NUMBERING_STATUS_ORDER.filter(
          (key) => key !== 'inactive' || (statuses.get(key) ?? 0) > 0,
        ).map((key) => ({
          value: key,
          label: t(`numberingRedo.filters.${key}`),
        })),
        renderOption: withCount(statuses),
      },
      {
        name: 'reset',
        label: t('numberingRedo.filters.reset'),
        kind: 'string',
        common: 3,
        options: NUMBERING_RESET_ORDER.map((key) => ({
          value: key,
          label: t(`numberingV2.reset.${key}`),
        })),
        renderOption: withCount(resets),
      },
      {
        name: 'manual',
        label: t('numberingRedo.filters.manual'),
        kind: 'string',
        common: 4,
        operators: ['in'],
        options: [
          { value: 'on', label: t('numberingRedo.filters.manualOn') },
          { value: 'off', label: t('numberingRedo.filters.manualOff') },
        ],
        renderOption: withCount(manual),
      },
    ];
  }, [facts, types, known, t]);
  const filter = useTableFilterUrlState({ fields });
  const matched = useMemo(
    () =>
      filter.conditions.length === 0
        ? scoped
        : scoped.filter((item) => {
            const fact = facts.get(item.type);
            return (
              !fact ||
              matchesConditions(filter.conditions, fields, (name) =>
                name === 'module'
                  ? fact.module
                  : name === 'reset'
                    ? fact.resets
                    : name === 'manual'
                      ? fact.manual
                      : fact.status,
              )
            );
          }),
    [scoped, facts, fields, filter.conditions],
  );
  // Grouped by subsystem in the order the registry lists them; a type with several patterns is followed by them.
  const live = useMemo<Live>(
    () => ({ canUpdate, canReadAudit, busy: change.busy }),
    [canUpdate, canReadAudit, change.busy],
  );
  const rows = useMemo<NumberingRow[]>(() => {
    const bySubsystem = new Map<string, NumberingTypeState[]>();
    for (const item of matched)
      bySubsystem.set(item.subsystem, [
        ...(bySubsystem.get(item.subsystem) ?? []),
        item,
      ]);
    return [...bySubsystem.values()].flatMap((items) =>
      items.flatMap((state): NumberingRow[] => {
        const ordered = tried(state.series);
        return [
          { id: state.type, kind: 'type', state, ordered, live },
          ...(ordered.length > 1
            ? ordered.map((series): NumberingRow => ({
                id: `${state.type}:${series.id}`,
                kind: 'series',
                state,
                ordered,
                series,
                live,
              }))
            : []),
        ];
      }),
    );
  }, [matched, live]);

  const patternOf = (row: NumberingRow): NumberingSeries | undefined =>
    row.kind === 'series'
      ? row.series
      : row.ordered.length === 1
        ? row.ordered[0]
        : undefined;
  const openSeries = (row: NumberingRow) => {
    const series = patternOf(row);
    if (canUpdate && series)
      void navigate(toType(`${pathname}/edit/${series.id}`, row.state.type));
  };
  const setManual = (state: NumberingTypeState, on: boolean) =>
    void change.run(
      async () => {
        await api.request({
          path: `${typePath(state.type)}/settings`,
          method: 'PUT',
          json: { manualNumber: on },
        });
        // The create forms of this tab read the switch again (`useManualNumber`).
        forgetManualNumber();
      },
      t('numbering.admin.saved'),
    );

  const columns = useMemo<ColumnDef<NumberingRow>[]>(
    () => [
      {
        id: 'name',
        header: t('numberingV2.columns.type'),
        meta: {
          label: t('numberingV2.columns.type'),
          wrap: true,
          minWidth: 200,
        },
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) =>
          row.original.kind === 'type' ? (
            <span className='font-medium wrap-anywhere whitespace-normal'>
              {titleOf(row.original.state)}
            </span>
          ) : (
            <span className='pl-6 whitespace-normal'>
              <PatternWhen
                state={row.original.state}
                series={row.original.series}
                ordered={row.original.ordered}
              />
            </span>
          ),
      },
      {
        id: 'next',
        header: t('numbering.admin.columns.next'),
        meta: {
          label: t('numbering.admin.columns.next'),
          wrap: true,
          minWidth: 200,
          fitWidth: 240,
        },
        enableSorting: false,
        cell: ({ row }) => {
          const original = row.original;
          if (original.kind === 'series')
            return <NextNumber series={original.series} />;
          if (original.ordered.length > 1)
            return (
              <span className='text-muted-foreground whitespace-nowrap'>
                {t('numberingV2.patterns', { count: original.ordered.length })}
              </span>
            );
          const single = original.ordered[0];
          return single ? <NextNumber series={single} /> : null;
        },
      },
      {
        id: 'used',
        header: t('numberingRedo.columns.used'),
        meta: {
          label: t('numberingRedo.columns.used'),
          align: 'end',
          fitWidth: 90,
        },
        enableSorting: false,
        cell: ({ row }) => (
          <span data-testid='numbering-used' className='tabular-nums'>
            {row.original.kind === 'series'
              ? countsPerUnit(row.original.series.pattern)
                ? ''
                : row.original.series.usedInPeriod.toLocaleString()
              : usedOf(row.original.ordered)}
          </span>
        ),
      },
      {
        id: 'reset',
        header: t('numberingRedo.columns.reset'),
        meta: { label: t('numberingRedo.columns.reset'), fitWidth: 130 },
        enableSorting: false,
        cell: ({ row }) => {
          const series = patternOf(row.original);
          return series ? (
            <span className='whitespace-nowrap'>
              {t(`numberingV2.reset.${series.reset}`)}
            </span>
          ) : null;
        },
      },
      {
        id: 'manual',
        header: t('numberingV2.columns.manual'),
        meta: { label: t('numberingV2.columns.manual'), fitWidth: 120 },
        enableSorting: false,
        cell: ({ row }) =>
          row.original.kind === 'type' ? (
            <Switch
              checked={row.original.state.manualNumber}
              disabled={!row.original.live.canUpdate || row.original.live.busy}
              onCheckedChange={(on) => setManual(row.original.state, on)}
              aria-label={`${t('numbering.admin.manual.label')}: ${titleOf(row.original.state)}`}
              className='pointer-coarse:after:-inset-y-[13px]'
            />
          ) : null,
      },
      {
        id: 'actions',
        header: '',
        enableHiding: false,
        enableSorting: false,
        meta: { label: '' },
        cell: ({ row }) => (
          <RowMenu
            row={row.original}
            pathname={pathname}
            canUpdate={row.original.live.canUpdate}
            canReadAudit={row.original.live.canReadAudit}
            change={{ ...change, busy: row.original.live.busy }}
            onRemove={setRemoving}
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `patternOf`, `setManual` only close over `canUpdate`, `api` and `change`.
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- `setManual` and `patternOf` only close over `change` and `canUpdate`, already listed.
    [t, titleOf, canUpdate, canReadAudit, change, pathname],
  );

  const toolbarKind = (
    <SegmentedButtons
      value={kind}
      ariaLabel={t('chungTu.numbering.kindFilter')}
      disabled={searching}
      options={(['document', 'catalog'] as const).map((item) => ({
        value: item,
        label: (
          <span className='inline-flex items-baseline gap-1.5'>
            {t(`numbering.admin.kind.${item}`)}
            <span className='tabular-nums opacity-70'>{counts[item]}</span>
          </span>
        ),
      }))}
      onChange={setKind}
    />
  );

  // The drawer's code is loaded once the pointer or the keyboard reaches a pattern row, so the click opens it at once
  // (brief-2, Lỗi 2). The row's own handlers stay as they are.
  const preloadOnReach = (target: EventTarget) => {
    if (target instanceof Element && target.closest('tr[data-series]'))
      void import('./series-drawer.js');
  };

  return (
    <div
      className='flex min-w-0 flex-col gap-3'
      onPointerOver={(event) => preloadOnReach(event.target)}
      onFocus={(event) => preloadOnReach(event.target)}
    >
      <DataTable<NumberingRow>
        tableId='settings.numbering'
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        pagination={false}
        sortableColumns={[]}
        rowData={(row) => ({
          type: row.kind === 'type' ? row.state.type : undefined,
          series: row.kind === 'series' ? row.series.id : undefined,
        })}
        rowClickable={(row) =>
          row.original.live.canUpdate && Boolean(patternOf(row.original))
        }
        onRowClick={(row) => openSeries(row.original)}
        search={
          <div className='w-full sm:w-72'>
            <DataTableSearch
              value={query}
              onSearch={onQuery}
              label={t('numbering.admin.searchTypes')}
              placeholder={t('numbering.admin.searchTypes')}
            />
          </div>
        }
        toolbar={() => (
          <>
            {toolbarKind}
            {canUpdate ? (
              <AddPattern
                types={matched.length ? matched : types}
                pathname={pathname}
              />
            ) : null}
          </>
        )}
        groups={{
          by: (row) => row.state.subsystem,
          head: (key, list) => {
            const label = (
              <span className='flex items-center gap-2'>
                <IconTile
                  icon={
                    kind === 'catalog' && !searching ? BookMarked : FileText
                  }
                  tone={toneOf(key)}
                  size={24}
                />
                {known(`docs.subsystems.${key}`, key)}
                <span className='text-muted-foreground font-normal tabular-nums'>
                  {list.filter((row) => row.kind === 'type').length}
                </span>
              </span>
            );
            return [
              {
                key: `group-${key}`,
                tone: 'group',
                label,
                card: (
                  <span className='flex items-center gap-2 px-1 pt-2 text-sm font-semibold'>
                    {label}
                  </span>
                ),
              },
            ];
          },
        }}
        conditions={{
          fields,
          value: filter.conditions,
          onChange: filter.setConditions,
        }}
        filtered={filter.conditions.length > 0 || searching}
        onClearFilters={filter.clear}
        // Rows the filter or the search took away: the table is told so, or it would call an empty list "empty".
        listState={
          rows.length === 0 && (filter.conditions.length > 0 || searching)
            ? 'no-results'
            : undefined
        }
        noResultsState={
          <EmptyState
            icon={SearchX}
            tone={NUMBERING_TONE}
            title={t(
              filter.conditions.length > 0
                ? 'numberingRedo.filters.none'
                : 'numbering.admin.noResults',
            )}
            action={
              <Button variant='outline' onClick={filter.clear}>
                {t(
                  filter.conditions.length > 0
                    ? 'numberingRedo.filters.clear'
                    : 'numbering.admin.clearSearch',
                )}
              </Button>
            }
          />
        }
        renderCard={(row, card) => {
          const original = row.original;
          const series = patternOf(original);
          return (
            <div
              role={series && canUpdate ? 'button' : undefined}
              tabIndex={series && canUpdate ? 0 : undefined}
              onClick={() => openSeries(original)}
              onKeyDown={(event) =>
                event.key === 'Enter' ? openSeries(original) : undefined
              }
              className={cn(
                'bg-card flex min-h-8 pointer-coarse:min-h-11 flex-col gap-1 rounded-lg border px-3 py-2 text-[13px]',
                original.kind === 'series' && 'ml-4',
              )}
            >
              <span className='flex items-start justify-between gap-2'>
                <span className='font-medium wrap-anywhere'>
                  {original.kind === 'type' ? (
                    titleOf(original.state)
                  ) : (
                    <PatternWhen
                      state={original.state}
                      series={original.series}
                      ordered={original.ordered}
                    />
                  )}
                </span>
                {card.actions}
              </span>
              {series ? <NextNumber series={series} /> : null}
              {series ? (
                <span className='text-muted-foreground'>
                  {t(`numberingV2.reset.${series.reset}`)}
                  {series.usedInPeriod > 0
                    ? `, ${t('numberingRedo.usedShort', { count: series.usedInPeriod })}`
                    : ''}
                </span>
              ) : (
                <span className='text-muted-foreground'>
                  {t('numberingV2.patterns', {
                    count: original.ordered.length,
                  })}
                </span>
              )}
              {original.kind === 'type' ? (
                <span className='text-muted-foreground flex items-center gap-2'>
                  <Switch
                    checked={original.state.manualNumber}
                    disabled={!canUpdate || change.busy}
                    onCheckedChange={(on) => setManual(original.state, on)}
                    aria-label={`${t('numbering.admin.manual.label')}: ${titleOf(original.state)}`}
                    className='pointer-coarse:after:-inset-y-[13px]'
                  />
                  {t('numberingV2.manualShort')}
                </span>
              ) : null}
            </div>
          );
        }}
      />
      <ConfirmAction
        open={removing !== undefined}
        title={t('numbering.admin.deleteTitle', {
          pattern: removing?.pattern ?? '',
        })}
        description={t('numbering.admin.deleteDescription')}
        confirmLabel={t('numbering.admin.menu.delete')}
        busy={change.busy}
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => {
          const target = removing;
          if (!target) return;
          void change
            .run(
              () =>
                api.request({ path: seriesPath(target.id), method: 'DELETE' }),
              t('numbering.admin.deleted'),
            )
            .then(() => setRemoving(undefined));
        }}
      />
    </div>
  );
}
