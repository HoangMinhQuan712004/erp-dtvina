import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  SortingState,
} from '@tanstack/react-table';
import {
  ApiClientError,
  resolveListState,
  useApiClient,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ActivityIcon,
  HistoryIcon,
  KeyRoundIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, type ReactElement } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';

import {
  DataTable,
  DataTableFilter,
  DataTableSearch,
  parseConditions,
  rememberChoices,
  serializeConditions,
  toServerConditions,
  type DataTableFilterField,
  type FilterCondition,
  type FilterOptionSource,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { RecordLink } from '#components/record-link';
import { StatStrip, StatTile } from '#components/stat-tile';
import { ToneChipList } from '#components/tone-chip';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';
import { useListLocation } from '#hooks/use-list-location';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { cn } from 'cn';

import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { useActorHref, useAuditLabels, useUnitTone } from './labels.js';
import {
  ActionMark,
  ActionName,
  ActorMark,
  ObjectName,
  ResultLabel,
  Stacked,
} from './parts.js';
import {
  AUDIT_CATEGORIES,
  AUDIT_LINK_FILTERS,
  AUDIT_PAGE_SIZES,
  AUDIT_POSITION_KEYS,
  AUDIT_RESULTS,
  AUDIT_SORTS,
  AUDIT_SOURCES,
  auditActionsFor,
  auditConditionQuery,
  eventsQuery,
  readAuditListState,
  SETTINGS_SUBSYSTEM,
  type AuditEvent,
  type AuditLinkFilter,
  type AuditModule,
  type AuditScope,
  type AuditSort,
} from './model.js';

/** The server counts to this many rows (`AUDIT_TOTAL_CAP`, server/audit/service.ts). */
const TOTAL_CAP = 1000;

type ScopeValue = '' | `sub:${string}` | `mod:${string}`;

const scopeValue = (scope: AuditScope): ScopeValue =>
  scope.module
    ? `mod:${scope.module}`
    : scope.subsystem
      ? `sub:${scope.subsystem}`
      : '';

/** The "Action" filter's codes under a picked scope. */
const actionsOfScope = (value: string): string[] =>
  auditActionsFor(
    value.startsWith('mod:')
      ? { module: value.slice(4) }
      : value.startsWith('sub:')
        ? { subsystem: value.slice(4) }
        : {},
  );

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase();

/**
 * "Subsystem / module" (audit.md, "Theo phân hệ và module"): "All", then each subsystem as the heading of its group,
 * itself a choice that covers every module in it, and its modules under it; searchable without accents. Only the
 * modules that have rows are listed, as `GET /api/audit/modules` answers.
 */
function ModulePicker({
  modules,
  scope,
  onChange,
}: {
  readonly modules: readonly AuditModule[];
  readonly scope: AuditScope;
  readonly onChange: (scope: AuditScope) => void;
}): ReactElement {
  const labels = useAuditLabels();
  const { t } = labels;
  const groups = useMemo(() => {
    const bySubsystem = new Map<string, AuditModule[]>();
    for (const entry of modules)
      bySubsystem.set(entry.subsystem, [
        ...(bySubsystem.get(entry.subsystem) ?? []),
        entry,
      ]);
    // System settings first, as on the settings home; the other subsystems in the server's order.
    const keys = [...bySubsystem.keys()].sort(
      (a, b) =>
        Number(b === SETTINGS_SUBSYSTEM) - Number(a === SETTINGS_SUBSYSTEM),
    );
    return [
      { value: 'all', items: [''] as ScopeValue[] },
      ...keys.map((key) => ({
        value: key,
        items: [
          `sub:${key}` as ScopeValue,
          ...bySubsystem
            .get(key)!
            .map((entry) => `mod:${entry.module}` as const),
        ],
      })),
    ];
  }, [modules]);
  const moduleTitle = useCallback(
    (module: string) => {
      const entry = modules.find((item) => item.module === module);
      return labels.place(
        { subsystem: entry?.subsystem ?? null, module },
        modules,
      ).module;
    },
    [labels, modules],
  );
  const labelOf = useCallback(
    (value: ScopeValue): string => {
      if (!value) return t('audit.scope.all');
      if (value.startsWith('sub:')) return labels.subsystem(value.slice(4));
      return moduleTitle(value.slice(4)) ?? value.slice(4);
    },
    [labels, moduleTitle, t],
  );
  const subsystemOf = (value: ScopeValue) =>
    groups.find((group) => group.items.includes(value))?.value;
  const current = scopeValue(scope);
  const shown = !current
    ? undefined
    : current.startsWith('mod:')
      ? `${labelOf(`sub:${subsystemOf(current) ?? SETTINGS_SUBSYSTEM}`)} › ${labelOf(current)}`
      : labelOf(current);
  const label = t('audit.scope.label');
  return (
    <Combobox
      items={groups}
      value={current}
      itemToStringLabel={labelOf}
      filter={(item: ScopeValue, query: string) => {
        const text = fold(query.trim());
        if (!text) return true;
        if (item.startsWith('sub:')) {
          // A subsystem stays as the heading while any of its modules matches.
          const group = groups.find((entry) => entry.items.includes(item));
          return (
            group?.items.some((entry) => fold(labelOf(entry)).includes(text)) ??
            false
          );
        }
        return fold(labelOf(item)).includes(text);
      }}
      onValueChange={(next) => {
        if (typeof next !== 'string') return;
        const value = next;
        onChange(
          value.startsWith('mod:')
            ? { module: value.slice(4) }
            : value.startsWith('sub:')
              ? { subsystem: value.slice(4) }
              : {},
        );
      }}
    >
      <ComboboxTrigger
        aria-label={shown ? `${label}: ${shown}` : label}
        render={
          <Button
            variant='outline'
            className='h-8 w-full min-w-0 justify-between gap-1.5 rounded-lg border-input bg-transparent px-2.5 font-normal md:w-52'
          />
        }
      >
        <span
          className={cn(
            'min-w-0 truncate',
            shown ? undefined : 'text-muted-foreground',
          )}
          title={shown}
        >
          {shown ?? label}
        </span>
      </ComboboxTrigger>
      <ComboboxContent className='min-w-64'>
        <ComboboxInput
          aria-label={t('audit.scope.search')}
          placeholder={t('audit.scope.search')}
          showTrigger={false}
        />
        <ComboboxEmpty>{t('audit.scope.none')}</ComboboxEmpty>
        <ComboboxList>
          {(group: { value: string; items: ScopeValue[] }) => (
            <ComboboxGroup key={group.value} items={group.items}>
              <ComboboxCollection>
                {(item: ScopeValue) => (
                  <ComboboxItem
                    key={item || 'all'}
                    value={item}
                    className={cn(
                      item.startsWith('sub:') && 'font-medium',
                      item.startsWith('mod:') && 'pl-6',
                    )}
                  >
                    <span className='truncate'>{labelOf(item)}</span>
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** People by name or account, through the Users list (it needs the Users read permission). */
function usePeopleSource(): FilterOptionSource {
  const api = useApiClient();
  return useMemo(
    () => ({
      search: async (text, signal) => {
        const result = await api.request<{
          data: {
            id: string;
            name: string;
            username?: string;
            email: string;
          }[];
        }>({
          path: 'erp/users',
          query: {
            pageSize: '20',
            sort: 'name',
            order: 'asc',
            ...(text ? { q: text } : {}),
          },
          signal,
        });
        return result.data.map((user) => ({
          value: user.id,
          label: user.name || user.username || user.email,
        }));
      },
    }),
    [api],
  );
}

/** Units by title without accents, from the organisation tree (it needs the Organization read permission). */
function useUnitSource(): FilterOptionSource {
  const api = useApiClient();
  return useMemo(() => {
    // The tree is read once per page and searched here; a failed read is tried again on the next search.
    const cache: { units?: Promise<{ id: string; title: string }[]> } = {};
    const load = () => {
      const units = api
        .request<{ data: { id: string; title: string }[] }>({
          path: 'org/units',
        })
        .then((result) => result.data);
      units.catch(() => {
        delete cache.units;
      });
      return units;
    };
    return {
      search: async (text) => {
        cache.units ??= load();
        const words = fold(text.trim());
        return (await cache.units)
          .filter((unit) => fold(unit.title).includes(words))
          .slice(0, 20)
          .map((unit) => ({ value: unit.id, label: unit.title }));
      },
    };
  }, [api]);
}

/** The actor's units when the row was written, the primary one first; rows from before units were recorded have one. */
function ActorUnits({
  event,
  unitTone,
}: {
  readonly event: AuditEvent;
  readonly unitTone: (unitId: string) => Tone;
}): ReactElement | null {
  const { t } = useTranslation();
  const units = event.actorUnits?.length
    ? [...event.actorUnits].sort(
        (a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)),
      )
    : event.actorUnitId && event.actorUnitName
      ? [{ id: event.actorUnitId, name: event.actorUnitName }]
      : [];
  if (!units.length) return null;
  return (
    <ToneChipList
      className='max-w-44'
      label={t('audit.columns.unit')}
      items={units.map((unit) => ({
        key: unit.id,
        label: unit.name,
        tone: unitTone(unit.id),
      }))}
    />
  );
}

type StatKey = 'today' | 'failedSignIn' | 'denied' | 'errors';

interface StatDefinition {
  readonly key: StatKey;
  readonly icon: typeof KeyRoundIcon;
  readonly tone: Tone;
  /** What the tile adds to the scope and time range to count, and to the list when pressed. */
  readonly query: Record<string, string>;
}

/** The start of today in the viewer's time zone, as the API takes it. */
const startOfToday = () => {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).toISOString();
};

const STATS: readonly StatDefinition[] = [
  { key: 'today', icon: ActivityIcon, tone: 'amber', query: {} },
  {
    key: 'failedSignIn',
    icon: KeyRoundIcon,
    tone: 'violet',
    query: { preset: 'failedSignIn' },
  },
  {
    key: 'denied',
    icon: ShieldAlertIcon,
    tone: 'rose',
    query: { preset: 'denied' },
  },
  {
    key: 'errors',
    icon: TriangleAlertIcon,
    tone: 'orange',
    query: { results: 'error' },
  },
];

/** One figure of the strip, counted by the list endpoint itself: one row asked for, `meta.total` read (capped at 1,000). */
function AuditStat({
  definition,
  scope,
  range,
  pressed,
  onPressedChange,
}: {
  readonly definition: StatDefinition;
  readonly scope: AuditScope;
  readonly range: { readonly from?: string; readonly to?: string };
  readonly pressed: boolean;
  readonly onPressedChange: (pressed: boolean) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const query = new URLSearchParams({ pageSize: '1', ...definition.query });
  if (scope.module) query.set('module', scope.module);
  else if (scope.subsystem) query.set('subsystem', scope.subsystem);
  // "Today" counts today whatever range the list shows; the others count within the list's range.
  if (definition.key === 'today') query.set('from', startOfToday());
  else {
    if (range.from) query.set('from', range.from);
    if (range.to) query.set('to', range.to);
  }
  const request = useSettingsData<{
    meta: { total: number; totalCapped: boolean };
  }>(`audit/events?${query}`, { keepPreviousData: true });
  const meta = request.data?.meta;
  const value = meta
    ? meta.totalCapped
      ? t('audit.stats.capped', {
          count: new Intl.NumberFormat(i18n.language).format(meta.total),
        })
      : meta.total
    : request.error
      ? '–'
      : '…';
  const hint =
    definition.key === 'today'
      ? t('audit.stats.todayHint')
      : range.from || range.to
        ? t('audit.stats.inRange')
        : t('audit.stats.allTime');
  return (
    <StatTile
      icon={definition.icon}
      tone={definition.tone}
      label={t(`audit.stats.${definition.key}`)}
      value={value}
      hint={request.error ? t('audit.stats.unavailable') : hint}
      pressed={pressed}
      onPressedChange={onPressedChange}
    />
  );
}

/**
 * The audit trail (docs/design/audit.md, "Giao diện", version 2): the toolbar of every list (subsystem / module,
 * search, time range, actor and the "Filter" popover, plus two shortcuts), every column sorted from its header, and
 * the shared pagination foot driven by the server's cursors, so a deep page costs what the first one does.
 */
export default function AuditEventsPage(): ReactElement {
  const labels = useAuditLabels();
  const { t } = labels;
  const { i18n } = useTranslation();
  const { params, setParams, active } = useListLocation();
  const location = useLocation();
  const navigate = useNavigate();
  const state = readAuditListState(params);
  const actorHref = useActorHref();
  const unitTone = useUnitTone();

  const modulesRequest = useSettingsData<{ data: AuditModule[] }>(
    'audit/modules',
  );
  const modules = useMemo(
    () => modulesRequest.data?.data ?? [],
    [modulesRequest.data],
  );
  const people = usePeopleSource();
  const units = useUnitSource();
  // From the URL itself rather than from `state`, so the memo below depends on plain values (React Compiler).
  const moduleParam = params.get('module')?.trim() ?? '';
  const subsystemParam = params.get('subsystem')?.trim() ?? '';
  const scopeKey = moduleParam
    ? `mod:${moduleParam}`
    : subsystemParam
      ? `sub:${subsystemParam}`
      : '';
  const actionCodes = useMemo(() => actionsOfScope(scopeKey), [scopeKey]);

  const fields = useMemo<DataTableFilterField[]>(() => {
    const choices = (prefix: string, values: readonly string[]) =>
      values.map((value) => ({ value, label: t(`${prefix}.${value}`) }));
    return [
      {
        name: 'occurredAt',
        label: t('audit.filters.time'),
        kind: 'datetime',
        quick: true,
        operators: ['period', 'between'],
        periodGroups: ['past', 'current'],
      },
      {
        name: 'actorIds',
        label: t('audit.filters.actor'),
        kind: 'string',
        quick: true,
        source: people,
        // "Me" is sent as `@me`, which the server reads as the signed-in person, so a saved link means "what I did".
        me: true,
        operators: ['in'],
      },
      {
        name: 'unitIds',
        label: t('audit.filters.unit'),
        kind: 'string',
        source: units,
        hierarchy: true,
        operators: ['in'],
      },
      {
        name: 'actions',
        label: t('audit.filters.action'),
        kind: 'string',
        options: actionCodes
          .map((code) => ({ value: code, label: labels.action(code) }))
          .sort((a, b) => a.label.localeCompare(b.label, i18n.language)),
        operators: ['in'],
      },
      {
        name: 'categories',
        label: t('audit.filters.category'),
        kind: 'string',
        options: choices('audit.categories', AUDIT_CATEGORIES),
        operators: ['in'],
      },
      {
        name: 'result',
        label: t('audit.filters.result'),
        kind: 'string',
        options: choices('audit.results', AUDIT_RESULTS),
        operators: ['in'],
      },
      {
        name: 'source',
        label: t('audit.filters.source'),
        kind: 'string',
        options: choices('audit.sources', AUDIT_SOURCES),
        operators: ['in'],
      },
      {
        name: 'ip',
        label: t('audit.filters.ip'),
        kind: 'string',
        operators: ['eq'],
      },
    ];
  }, [t, people, units, actionCodes, labels, i18n.language]);

  const filter = useTableFilterUrlState({ fields });
  const conditionQuery = auditConditionQuery(
    toServerConditions(filter.conditions, fields),
  );
  const requestPath = `audit/events?${eventsQuery(state, conditionQuery, filter.q)}`;
  const request = useSettingsData<{
    data: readonly AuditEvent[];
    meta: {
      nextCursor: string | null;
      prevCursor: string | null;
      total: number;
      totalCapped: boolean;
    };
  }>(requestPath, { keepPreviousData: true, active });
  const hasCurrentResponse = request.path === requestPath;
  const rows = useMemo(() => request.data?.data ?? [], [request.data]);
  const meta = hasCurrentResponse ? request.data?.meta : undefined;

  /** One change of the list's URL; the position goes unless the change is a move between pages. */
  const update = useCallback(
    (
      change: (next: URLSearchParams) => void,
      { replace = false, keepPosition = false } = {},
    ) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old);
          if (!keepPosition)
            for (const key of AUDIT_POSITION_KEYS) next.delete(key);
          change(next);
          return next;
        },
        { replace },
      ),
    [setParams],
  );

  // A cursor read under another sort or filter (an old link, or the list changed meanwhile): back to the first page.
  const cursorMismatch =
    request.error instanceof ApiClientError &&
    request.error.reason === 'AUDIT_CURSOR_MISMATCH';
  useEffect(() => {
    if (cursorMismatch) update(() => {}, { replace: true });
  }, [cursorMismatch, update]);

  // The names behind the ids a link carries come with the rows: chosen people and units keep their names.
  useEffect(() => {
    const actors = new Map<string, string>();
    const unitNames = new Map<string, string>();
    for (const row of rows) {
      if (row.actorId && row.actorName) actors.set(row.actorId, row.actorName);
      if (row.actorUnitId && row.actorUnitName)
        unitNames.set(row.actorUnitId, row.actorUnitName);
      for (const unit of row.actorUnits ?? [])
        unitNames.set(unit.id, unit.name);
    }
    rememberChoices(
      people,
      [...actors].map(([value, label]) => ({ value, label })),
    );
    rememberChoices(
      units,
      [...unitNames].map(([value, label]) => ({ value, label })),
    );
  }, [rows, people, units]);

  const setScope = (scope: AuditScope) =>
    update((next) => {
      next.delete('module');
      next.delete('subsystem');
      if (scope.module) next.set('module', scope.module);
      else if (scope.subsystem) next.set('subsystem', scope.subsystem);
    });
  /** The applied condition is exactly "Result is Failed", which is what the "Errors" tile sets. */
  const errorsOnly = (condition: FilterCondition) =>
    condition.field === 'result' &&
    condition.op === 'in' &&
    Array.isArray(condition.value) &&
    condition.value.length === 1 &&
    condition.value[0] === 'error';
  const statPressed: Record<StatKey, boolean> = {
    today:
      filter.conditions.filter((item) => item.field === 'occurredAt').length ===
        1 &&
      filter.conditions.some(
        (item) =>
          item.field === 'occurredAt' &&
          item.op === 'period' &&
          item.value === 'today',
      ),
    failedSignIn: state.preset === 'failedSignIn',
    denied: state.preset === 'denied',
    errors:
      !state.preset &&
      filter.conditions.filter((item) => item.field === 'result').length ===
        1 &&
      filter.conditions.some(errorsOnly),
  };
  /**
   * A stat tile filters the list to what it counts, and pressing it again clears that (visual-language.md, "Ô số
   * liệu"). The server takes one prepared filter at a time and both presets are refusals, so the three tiles of results
   * replace each other; "Today" replaces the time range. One URL change, so Back undoes the whole press.
   */
  const pressStat = (key: StatKey, pressed: boolean) =>
    update((next) => {
      let conditions = parseConditions(next.get('filter'), fields);
      if (key === 'today') {
        conditions = conditions.filter((item) => item.field !== 'occurredAt');
        if (pressed)
          conditions = [
            ...conditions,
            { field: 'occurredAt', op: 'period', value: 'today' },
          ];
      } else {
        next.delete('preset');
        conditions = conditions.filter((item) => !errorsOnly(item));
        if (pressed && key === 'errors')
          conditions = [
            ...conditions.filter((item) => item.field !== 'result'),
            { field: 'result', op: 'in', value: ['error'] },
          ];
        else if (pressed) next.set('preset', key);
      }
      const value = serializeConditions(conditions);
      if (value) next.set('filter', value);
      else next.delete('filter');
    });
  const removeLink = (key: AuditLinkFilter) =>
    update((next) => {
      next.delete(key);
      if (key === 'objectType') next.delete('objectId');
    });
  const clearAll = () =>
    update((next) => {
      for (const key of [
        'filter',
        'q',
        'module',
        'subsystem',
        'preset',
        ...AUDIT_LINK_FILTERS,
      ])
        next.delete(key);
    });

  // The time, newest first, is the server's own order; the URL holds a sort only when it differs.
  const sortingState: SortingState = state.sort
    ? [state.sort]
    : [{ id: 'time', desc: true }];
  const onSortingChange: OnChangeFn<SortingState> = (updater) => {
    const next = (
      typeof updater === 'function' ? updater(sortingState) : updater
    )[0];
    // The header cycles ascending, descending, unsorted. Unsorted is newest first, so the time column alternates
    // between its two directions, and descending time is that default.
    const sort =
      !next && !state.sort
        ? { id: 'time', desc: false }
        : next && !(next.id === 'time' && next.desc)
          ? next
          : undefined;
    update(
      (params) => {
        if (sort && AUDIT_SORTS.includes(sort.id as AuditSort)) {
          params.set('sort', sort.id);
          params.set('order', sort.desc ? 'desc' : 'asc');
        } else {
          params.delete('sort');
          params.delete('order');
        }
      },
      { replace: true },
    );
  };

  const page = state.position.page;
  const pageSize = state.pageSize;
  const paginationState: PaginationState = { pageIndex: page - 1, pageSize };
  const onPaginationChange: OnChangeFn<PaginationState> = (updater) => {
    const next =
      typeof updater === 'function' ? updater(paginationState) : updater;
    if (next.pageSize !== pageSize) {
      update((params) => params.set('pageSize', String(next.pageSize)));
      return;
    }
    const target = next.pageIndex + 1;
    if (!meta || target === page) return;
    // The first page needs no cursor, and reading it again also brings rows written since.
    if (target <= 1) update(() => {});
    else if (target === page + 1 && meta.nextCursor)
      update((params) => {
        params.set('page', String(target));
        params.set('cursor', meta.nextCursor!);
        params.set('direction', 'next');
      });
    else if (target === page - 1 && meta.prevCursor)
      update((params) => {
        params.set('page', String(target));
        params.set('cursor', meta.prevCursor!);
        params.set('direction', 'prev');
      });
    else if (!meta.totalCapped)
      update((params) => {
        params.set(
          'page',
          String(Math.max(1, Math.ceil(meta.total / pageSize))),
        );
        params.set('direction', 'last');
      });
  };

  const filtered =
    filter.filtered ||
    Boolean(state.scope.module || state.scope.subsystem || state.preset) ||
    Object.keys(state.links).length > 0;
  const listState = resolveListState(
    {
      data: hasCurrentResponse ? request.data : undefined,
      error: cursorMismatch ? undefined : request.error,
      isPending: request.loading && !hasCurrentResponse,
    },
    hasCurrentResponse ? rows.length : 0,
    filtered,
  );

  const placeOf = useCallback(
    (event: AuditEvent) => labels.place(event, modules),
    [labels, modules],
  );
  const scopedToModule = Boolean(state.scope.module);
  // The unit column only where a row on this page has a unit: an empty column took ~100px that the person's name
  // needed on tablets (owner review 2026-11-21).
  const hasUnits = rows.some(
    (row) => Boolean(row.actorUnits?.length) || Boolean(row.actorUnitName),
  );
  const columns = useMemo<ColumnDef<AuditEvent>[]>(() => {
    const list: ColumnDef<AuditEvent>[] = [
      {
        id: 'time',
        accessorFn: (row) => row.occurredAt,
        header: t('audit.columns.time'),
        enableHiding: false,
        // A log row has no name: the time stays in the ordinary weight (audit.md, "Bảng").
        meta: { plain: true, label: t('audit.columns.time') },
        // The time of day first, the date under it: rows of one day read down the clock (audit.md, "Bảng").
        cell: ({ row }) => {
          const parts = labels.timeParts(row.original.occurredAt);
          return (
            <time
              dateTime={row.original.occurredAt}
              className='flex flex-col whitespace-nowrap tabular-nums'
            >
              <span className='font-medium'>{parts.clock}</span>
              <span className='text-xs text-muted-foreground'>
                {parts.date}
              </span>
            </time>
          );
        },
      },
      {
        id: 'actor',
        accessorFn: (row) => row.actorName,
        header: t('audit.columns.actor'),
        meta: { label: t('audit.columns.actor') },
        cell: ({ row }) => {
          const href = actorHref(row.original);
          const name = labels.actor(row.original);
          return (
            // A very long name ends in an ellipsis (the full name on hover) so the row keeps IP in view at 1440px.
            <span
              className='flex max-w-48 min-w-0 items-center gap-2'
              title={name}
            >
              <ActorMark event={row.original} name={name} />
              <Stacked
                primary={
                  href ? (
                    <RecordLink
                      to={href}
                      className='font-normal'
                      // The row opens its own detail; the name opens the person.
                      onClick={(event) => event.stopPropagation()}
                    >
                      {name}
                    </RecordLink>
                  ) : (
                    name
                  )
                }
                secondary={
                  row.original.onBehalfOfName
                    ? t('audit.onBehalfOf', {
                        name: row.original.onBehalfOfName,
                      })
                    : labels.actorDetail(row.original)
                }
              />
            </span>
          );
        },
      },
    ];
    if (hasUnits)
      list.push({
        // The actor's units at that moment as chips, the primary one first (visual-language.md, "Chip nhận diện").
        id: 'unit',
        accessorFn: (row) => row.actorUnitName,
        header: t('audit.columns.unit'),
        meta: { label: t('audit.columns.unit') },
        cell: ({ row }) => (
          <ActorUnits event={row.original} unitTone={unitTone} />
        ),
      });
    if (!scopedToModule)
      list.push({
        id: 'module',
        accessorFn: (row) => row.module,
        header: t('audit.columns.module'),
        meta: { label: t('audit.columns.module') },
        cell: ({ row }) => {
          const place = placeOf(row.original);
          if (!place.module && !place.subsystem) return null;
          // The module, then the subsystem it belongs to on the line under it.
          return place.module ? (
            <span className='flex min-w-40 flex-col whitespace-normal'>
              <span>{place.module}</span>
              <span className='text-xs text-muted-foreground'>
                {place.subsystem}
              </span>
            </span>
          ) : (
            <span className='block truncate'>{place.subsystem}</span>
          );
        },
      });
    list.push(
      {
        id: 'action',
        accessorFn: (row) => row.action,
        header: t('audit.columns.action'),
        meta: { label: t('audit.columns.action') },
        cell: ({ row }) => (
          <span className='flex min-w-0 items-center gap-2'>
            <ActionMark event={row.original} />
            {/* A long action name may take a second line rather than push IP out of view at 1440px. */}
            <span className='min-w-32 font-medium whitespace-normal'>
              <ActionName code={row.original.action} />
            </span>
          </span>
        ),
      },
      {
        id: 'object',
        accessorFn: (row) => row.objectLabel,
        header: t('audit.columns.object'),
        meta: { label: t('audit.columns.object') },
        cell: ({ row }) => <ObjectName event={row.original} />,
      },
      {
        id: 'result',
        accessorFn: (row) => row.result,
        header: t('audit.columns.result'),
        meta: { label: t('audit.columns.result') },
        cell: ({ row }) => <ResultLabel result={row.original.result} />,
      },
      {
        id: 'ip',
        accessorFn: (row) => row.ip,
        header: t('audit.columns.ip'),
        meta: { label: t('audit.columns.ip') },
        cell: ({ row }) => (
          // An IPv4 address keeps its whole width when the browser first lays the columns out.
          <span className='block min-w-24 font-mono text-xs whitespace-nowrap'>
            {row.original.ip}
          </span>
        ),
      },
      {
        id: 'device',
        accessorFn: (row) => row.deviceType,
        header: t('audit.columns.device'),
        meta: { label: t('audit.columns.device'), defaultHidden: true },
        cell: ({ row }) => {
          const [kind, ...rest] = labels.device(row.original);
          return kind ? (
            <Stacked primary={kind} secondary={rest.join(', ')} />
          ) : null;
        },
      },
      {
        id: 'source',
        accessorFn: (row) => row.source,
        header: t('audit.columns.source'),
        meta: { label: t('audit.columns.source'), defaultHidden: true },
        cell: ({ row }) => t(`audit.sources.${row.original.source}`),
      },
      {
        // The server has no sort key for the group yet (reported with 6k); the header says it does not sort.
        id: 'category',
        accessorFn: (row) => row.category,
        header: t('audit.columns.category'),
        meta: { label: t('audit.columns.category'), defaultHidden: true },
        cell: ({ row }) => t(`audit.categories.${row.original.category}`),
      },
    );
    return list;
  }, [t, labels, actorHref, placeOf, scopedToModule, unitTone, hasUnits]);

  const linkChips = AUDIT_LINK_FILTERS.flatMap((key) => {
    const value = state.links[key];
    if (!value || key === 'objectId') return [];
    const first = rows[0];
    const text =
      key === 'sessionId'
        ? t('audit.linkFilters.session', { id: value.slice(0, 8) })
        : key === 'actorId'
          ? t('audit.linkFilters.actor', {
              name: (first?.actorId === value && first.actorName) || value,
            })
          : t('audit.linkFilters.object', {
              name:
                (first?.objectType === value &&
                  first.objectId === state.links.objectId &&
                  first.objectLabel) ||
                labels.objectType(value),
            });
    return [
      <span
        key={key}
        className='inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-muted pr-1 pl-2.5 text-sm'
      >
        <span className='max-w-56 truncate'>{text}</span>
        <Button
          variant='ghost'
          size='icon-xs'
          className='text-muted-foreground'
          aria-label={t('audit.linkFilters.remove', { name: text })}
          onClick={() => removeLink(key)}
        >
          <XIcon />
        </Button>
      </span>,
    ];
  });

  const count = new Intl.NumberFormat(i18n.language).format(TOTAL_CAP);
  const noResults = filter.q
    ? t('dataTable.noMatch.both', { q: filter.q })
    : t('dataTable.noMatch.filters');
  const openRow = (id: string) =>
    void navigate({
      pathname: encodeURIComponent(id),
      search: location.search,
    });

  return (
    <SettingsModulePage
      title={t('audit.title')}
      description={t('audit.eventsDescription')}
    >
      {/* The strip sits in the Activity tab rather than under the module header: it counts and filters this list
          only, and the Retention tab has nothing for it (visual redo A2). */}
      <StatStrip label={t('audit.stats.label')}>
        {STATS.map((definition) => (
          <AuditStat
            key={definition.key}
            definition={definition}
            scope={state.scope}
            range={{ from: conditionQuery.from, to: conditionQuery.to }}
            pressed={statPressed[definition.key]}
            onPressedChange={(pressed) => pressStat(definition.key, pressed)}
          />
        ))}
      </StatStrip>
      {cursorMismatch ? null : (
        <SettingsError error={request.error} retry={request.reload} />
      )}
      <DataTable<AuditEvent>
        tableId='settings.audit.events'
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        manualPagination
        manualSorting
        rowCount={meta?.total}
        paginationState={paginationState}
        onPaginationChange={onPaginationChange}
        pageSizeOptions={AUDIT_PAGE_SIZES}
        pageBounds={
          meta
            ? {
                hasPrevious: Boolean(meta.prevCursor),
                hasNext: Boolean(meta.nextCursor),
                countCapped: meta.totalCapped,
                rowCountLabel: meta.totalCapped
                  ? t('audit.moreRows', { count })
                  : undefined,
                lastPageHint: t('audit.narrowRange'),
              }
            : undefined
        }
        sortingState={sortingState}
        onSortingChange={onSortingChange}
        sortableColumns={AUDIT_SORTS}
        // Eight columns fit neither tablet orientation beside the sidebar: tablets get the cards too (owner review
        // 2026-11-21, as Users does).
        cardsBelow='xl'
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        showSelectedCount={false}
        loading={active && request.loading}
        loadingIdentity={requestPath}
        listState={listState}
        onRetry={request.reload}
        onClearFilters={clearAll}
        filtered={filtered}
        filterCount={
          (state.scope.module || state.scope.subsystem ? 1 : 0) +
          (state.preset ? 1 : 0)
        }
        emptyState={
          <EmptyState
            icon={HistoryIcon}
            tone='amber'
            title={t('audit.empty.title')}
            description={t('audit.empty.description')}
          />
        }
        noResultsState={
          <EmptyState
            variant='filtered'
            icon={HistoryIcon}
            tone='amber'
            description={noResults}
            onClearFilters={clearAll}
          />
        }
        leadingFilter={
          <DataTableFilter label={t('audit.scope.label')}>
            <ModulePicker
              modules={modules}
              scope={state.scope}
              onChange={setScope}
            />
          </DataTableFilter>
        }
        search={
          <DataTableSearch
            value={filter.q}
            onSearch={filter.setSearch}
            label={t('audit.search')}
            placeholder={t('audit.searchPlaceholder')}
          />
        }
        conditions={{
          fields,
          value: filter.conditions,
          onChange: filter.setConditions,
          mainGroup: t('audit.filters.group'),
        }}
        toolbar={() => <>{linkChips}</>}
        // A phone shows each row as a card that opens the same drawer (mobile.md M3.1).
        renderCard={(row) => {
          const event = row.original;
          const place = placeOf(event);
          const detail = labels.actorDetail(event);
          return (
            <Link
              to={{
                pathname: encodeURIComponent(event.id),
                search: location.search,
              }}
              className='flex flex-col gap-1 rounded-lg border border-border bg-card p-3 text-sm'
            >
              <span className='flex items-start justify-between gap-2'>
                <span className='flex min-w-0 items-center gap-2 font-medium'>
                  <ActionMark event={event} />
                  <ActionName code={event.action} />
                </span>
                {event.result === 'success' ? null : (
                  <ResultLabel result={event.result} size='sm' />
                )}
              </span>
              {/* Who, as on the desktop row: the avatar (or the tile of the system or a key), the name and account, then
                  the unit chips. */}
              <span className='flex min-w-0 items-center gap-2'>
                <ActorMark event={event} name={labels.actor(event)} size={24} />
                <Stacked primary={labels.actor(event)} secondary={detail} />
              </span>
              <ActorUnits event={event} unitTone={unitTone} />
              {event.objectType ? (
                <span className='truncate'>
                  {event.objectLabel ??
                    (event.objectType === 'route'
                      ? event.objectId
                      : labels.objectType(event.objectType))}
                </span>
              ) : null}
              {!scopedToModule && place.module ? (
                <span className='truncate text-xs text-muted-foreground'>
                  {[place.subsystem, place.module].filter(Boolean).join(' › ')}
                </span>
              ) : null}
              <span className='text-xs text-muted-foreground tabular-nums'>
                {labels.time(event.occurredAt)}
              </span>
            </Link>
          );
        }}
        onRowClick={(row) => openRow(row.original.id)}
      />
      <Outlet />
    </SettingsModulePage>
  );
}
