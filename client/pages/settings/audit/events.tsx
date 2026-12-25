import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
  SortingState,
} from '@tanstack/react-table';
import {
  ApiClientError,
  resolveListState,
  useApiClient,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  HistoryIcon,
  XIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { Link, Outlet } from 'react-router';

import {
  DataTable,
  DataTableSearch,
  rememberChoices,
  serializeConditions,
  toServerConditions,
  type DataTableFilterField,
  type FilterCondition,
  type FilterOptionSource,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { SegmentedFilter } from '#components/list-detail';
import { RecordLink } from '#components/record-link';
import { ToneChipList } from '#components/tone-chip';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { useKeptCount, useShownCount } from '#hooks/use-kept-count';
import { useListData } from '#hooks/use-list-data';
import { useListLocation } from '#hooks/use-list-location';
import { usePageNavigate } from '#hooks/use-page-navigate';
import { usePageSearch } from '#hooks/use-page-search';
import { useFeatureOff } from '#lib/features';
import {
  useTableFilterUrlState,
  writeListQuery,
} from '#hooks/use-table-url-state';
import { cn } from 'cn';

import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import {
  paths as notificationPaths,
  textOf,
  type Scenario,
} from '../notifications/model.js';
import { SettingsError } from '../shared.js';
import { groupRows, type GroupInfo } from './grouping.js';
import { useActorHref, useAuditLabels, useUnitTone } from './labels.js';
import { describeEvent, pieceText, type SentenceExtras } from './sentence.js';
import {
  ActionMark,
  ActorMark,
  ActionNameWith,
  ObjectNameWith,
  SentenceWith,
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
  type AuditSort,
} from './model.js';

/** The Filter menu's "Subsystem / module" field, kept on the URL as `subsystem` or `module`. */
const SCOPE_FIELD = 'scope';

/** The "Action" filter's codes under a picked scope. */
const actionsOfScope = (value: string): string[] =>
  auditActionsFor(
    value.startsWith('mod:')
      ? { module: value.slice(4) }
      : value.startsWith('sub:')
        ? { subsystem: value.slice(4) }
        : {},
  );

/**
 * People and units for the filters, from the audit's own lookups (`GET /api/audit/options/people|units`), which need
 * only the audit permission: a viewer without the Users or Organisation read still picks them. Both search without
 * accents or case on the server; disabled people and archived units are offered, because their rows stay.
 */
function useAuditOptionSource(kind: 'people' | 'units'): FilterOptionSource {
  const api = useApiClient();
  return useMemo(
    () => ({
      search: async (text, signal) => {
        const result = await api.request<{
          data: { id: string; name: string }[];
        }>({
          path: `audit/options/${kind}`,
          query: text.trim() ? { search: text.trim().slice(0, 100) } : {},
          signal,
        });
        return result.data.map((item) => ({
          value: item.id,
          label: item.name,
        }));
      },
    }),
    [api, kind],
  );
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

/**
 * What the three result presets of an older link stand for now (the owner dropped presets on 2026-11-22): conditions of
 * the Filter menu, the action and the result being fields of their own.
 */
const LEGACY_PRESETS: Readonly<Record<string, readonly FilterCondition[]>> = {
  failedSignIn: [
    { field: 'actions', op: 'in', value: ['auth.signIn'] },
    { field: 'result', op: 'in', value: ['denied'] },
  ],
  denied: [
    { field: 'actions', op: 'in', value: ['access.denied'] },
    { field: 'result', op: 'in', value: ['denied'] },
  ],
  errors: [{ field: 'result', op: 'in', value: ['error'] }],
};

/**
 * The audit trail (docs/design/audit.md, "Giao diện", version 2): the toolbar of every list (subsystem / module,
 * search, time range, actor and the "Filter" popover; the shortcuts were dropped on 2026-11-22), every column sorted
 * from its header, and the shared pagination foot driven by the server's cursors, so a deep page costs what the first
 * one does.
 */
export default function AuditEventsPage(): ReactElement {
  const labels = useAuditLabels();
  const booksOff = useFeatureOff('accounting');
  const { t } = labels;
  const { i18n } = useTranslation();
  const { params, setParams, active } = useListLocation();
  // Neither `useLocation` nor `useNavigate`: both re-render every row when the event drawer opens (drawer.md).
  const pageSearch = usePageSearch();
  const navigate = usePageNavigate();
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
  const people = useAuditOptionSource('people');
  const units = useAuditOptionSource('units');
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
        operators: ['period', 'between'],
        periodGroups: ['past', 'current'],
      },
      {
        name: 'actorIds',
        label: t('audit.filters.actor'),
        kind: 'string',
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

  const filter = useTableFilterUrlState({
    fields,
    legacyPresets: { conditions: LEGACY_PRESETS },
  });
  // "Subsystem / module" (audit.md, "Theo phân hệ và module") is the first field of the Filter menu since the toolbar
  // lost its own filters (docs/design/table.md, "Lọc nâng cao", 2026-11-22). It stays on the URL as `subsystem` or
  // `module`, which links from other modules use, not in `filter`: one subsystem, itself covering its modules, or
  // one module.
  const scopeField = useMemo<DataTableFilterField>(() => {
    const bySubsystem = new Map<string, string[]>();
    for (const entry of modules)
      bySubsystem.set(entry.subsystem, [
        ...(bySubsystem.get(entry.subsystem) ?? []),
        entry.module,
      ]);
    const keys = [...bySubsystem.keys()].sort(
      (a, b) =>
        Number(b === SETTINGS_SUBSYSTEM) - Number(a === SETTINGS_SUBSYSTEM),
    );
    return {
      name: SCOPE_FIELD,
      label: t('audit.scope.label'),
      kind: 'string',
      operators: ['in'],
      maxChoices: 1,
      options: keys.flatMap((key) => {
        // With Kế toán off its group has no name of its own: each of its types says where it shows.
        const unnamed = booksOff && key === 'accounting';
        return [
          ...(unnamed
            ? []
            : [{ value: `sub:${key}`, label: labels.subsystem(key) }]),
          ...bySubsystem.get(key)!.map((module) => {
            const place = labels.place({ subsystem: key, module }, modules);
            return {
              value: `mod:${module}`,
              label: `${place.subsystem} › ${place.module ?? module}`,
            };
          }),
        ];
      }),
      renderOption: (option) => {
        // Under its group a module drops the group's name; one with no group keeps it.
        const grouped =
          option.value.startsWith('mod:') &&
          !(
            booksOff &&
            modules.find((entry) => `mod:${entry.module}` === option.value)
              ?.subsystem === 'accounting'
          );
        return (
          <span
            className={cn(
              'truncate',
              option.value.startsWith('sub:') ? 'font-medium' : 'pl-4',
            )}
          >
            {grouped
              ? option.label.split(' › ').slice(1).join(' › ')
              : option.label}
          </span>
        );
      },
    };
  }, [booksOff, modules, labels, t]);
  const tableFields = useMemo(
    () => [scopeField, ...fields],
    [scopeField, fields],
  );
  const tableConditions = useMemo<FilterCondition[]>(
    () =>
      scopeKey
        ? [
            { field: SCOPE_FIELD, op: 'in', value: [scopeKey] },
            ...filter.conditions,
          ]
        : filter.conditions,
    [scopeKey, filter.conditions],
  );
  /** The Filter menu's conditions: the scope to its own keys, the rest to `filter`, in one history entry. */
  const setTableConditions = useCallback(
    (next: readonly FilterCondition[]) =>
      writeListQuery(setParams, (query) => {
        for (const key of AUDIT_POSITION_KEYS) query.delete(key);
        const scope = next.find((item) => item.field === SCOPE_FIELD);
        const picked = Array.isArray(scope?.value)
          ? String(scope.value[0] ?? '')
          : '';
        query.delete('module');
        query.delete('subsystem');
        if (picked.startsWith('mod:')) query.set('module', picked.slice(4));
        else if (picked.startsWith('sub:'))
          query.set('subsystem', picked.slice(4));
        const rest = serializeConditions(
          next.filter((item) => item.field !== SCOPE_FIELD),
        );
        if (rest) query.set('filter', rest);
        else query.delete('filter');
      }),
    [setParams],
  );
  const conditionQuery = auditConditionQuery(
    toServerConditions(filter.conditions, fields),
  );
  // "Thay đổi" (the default) leaves out successful sign-ins and sign-outs; any search, filter or link, or "Tất cả", shows
  // every row, so a person who looks for a sign-in finds it (docs/design/soat-phien-truoc-lam.md, Nhật ký).
  const showAll = params.get('view') === 'all';
  const narrowed =
    Boolean(filter.q) ||
    filter.conditions.length > 0 ||
    Object.keys(state.links).length > 0;
  const hideRoutine = !showAll && !narrowed;
  const eventsParams = eventsQuery(
    state,
    conditionQuery,
    filter.q,
    hideRoutine,
  );
  // The server counts on a request without a cursor (the first page); a later page asks only when no total is kept for
  // this filter and sort (perf-database.md 6), such as a link opened on page 3.
  const countKey = new URLSearchParams(eventsParams);
  for (const key of ['cursor', 'direction', 'pageSize']) countKey.delete(key);
  const count = useKeptCount(
    countKey.toString(),
    `${eventsParams.get('direction') ?? ''}:${eventsParams.get('cursor') ?? ''}`,
  );
  if (eventsParams.has('cursor') && count.ask)
    eventsParams.set('count', 'true');
  else if (eventsParams.get('direction') === 'last' && !count.ask)
    eventsParams.set('count', 'false');
  const requestPath = `audit/events?${eventsParams}`;
  const request = useSettingsData<{
    data: readonly AuditEvent[];
    meta: {
      nextCursor: string | null;
      prevCursor: string | null;
      /** Only on a page that counted; the list keeps it while it turns pages. */
      total?: number;
      totalCapped?: boolean;
    };
  }>(requestPath, { keepPreviousData: true, active });
  const hasCurrentResponse = request.path === requestPath;
  const rows = useMemo(() => request.data?.data ?? [], [request.data]);
  const meta = hasCurrentResponse ? request.data?.meta : undefined;
  // The kept total, checked against this page as the document list does. The rows before it are those of the pages
  // before its number, which is what the page label counts.
  const shownCount = useShownCount(
    count,
    meta && !request.error
      ? {
          before: (state.position.page - 1) * state.pageSize,
          rows: rows.length,
          hasMore: Boolean(meta.nextCursor),
          counted:
            meta.total !== undefined
              ? { total: meta.total, capped: meta.totalCapped === true }
              : undefined,
        }
      : undefined,
  );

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
    else if (shownCount && !shownCount.capped)
      update((params) => {
        params.set(
          'page',
          String(Math.max(1, Math.ceil(shownCount.total / pageSize))),
        );
        params.set('direction', 'last');
      });
  };

  const filtered =
    filter.filtered ||
    Boolean(state.scope.module || state.scope.subsystem) ||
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
  // The names of notification types are read only when a row on the page switched one; a viewer who may not read them
  // gets the id in the sentence instead (an unauthorised answer is just no data).
  const needScenarios = rows.some(
    (row) => row.action === 'notification.scenarioSwitch',
  );
  const scenarioList = useListData<{ data: readonly Scenario[] }>(
    notificationPaths.scenarios,
    { active: needScenarios, keepPreviousData: true },
  );
  const extras = useMemo<SentenceExtras>(() => {
    const names = new Map(
      (scenarioList.data?.data ?? []).map((scenario) => [
        scenario.id,
        textOf(t, scenario.name),
      ]),
    );
    return { scenarioName: (id) => names.get(id) ?? null };
  }, [scenarioList.data, t]);
  // Identical rows in a row are one line; the open ones show every row (grouping.ts).
  const [openRuns, setOpenRuns] = useState<ReadonlySet<string>>(new Set());
  const toggleRun = useCallback(
    (id: string) =>
      setOpenRuns((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const groupable = !state.sort || state.sort.id === 'time';
  const grouped = useMemo(
    () =>
      groupable
        ? groupRows(
            rows,
            (event) =>
              pieceText(describeEvent(labels, event, extras) ?? []) ||
              `${labels.action(event.action)} ${labels.objectLabel(event) ?? ''}`,
            openRuns,
          )
        : { shown: rows, info: new Map<string, GroupInfo>() },
    [groupable, rows, labels, extras, openRuns],
  );
  // The unit column only where a row on this page has a unit: an empty column took ~100px that the person's name
  // needed on tablets (owner review 2026-11-21).
  const hasUnits = rows.some(
    (row) => Boolean(row.actorUnits?.length) || Boolean(row.actorUnitName),
  );
  const columns = useMemo<ColumnDef<AuditEvent>[]>(() => {
    const list: ColumnDef<AuditEvent>[] = [
      {
        // The row as a sentence ("Super Admin xoá mẫu in Mẫu thử vòng 2"): the task is to read what happened, so the person,
        // the verb and the object are one line and the old per-field columns are on demand in the column settings (still
        // sortable and filterable). Sorting is by time (the last column) and by those columns.
        id: 'sentence',
        header: t('soatLam.audit.what'),
        enableHiding: false,
        enableSorting: false,
        meta: {
          plain: true,
          label: t('soatLam.audit.what'),
          minWidth: 360,
          fitWidth: 520,
        },
        cell: ({ row }) => {
          const run = grouped.info.get(row.original.id);
          return (
            <span
              className={cn(
                'flex min-w-0 items-start gap-2',
                run && !run.head && 'pl-8',
              )}
            >
              <ActionMark event={row.original} />
              <SentenceWith
                lean
                labels={labels}
                event={row.original}
                extras={extras}
                count={
                  grouped.info.get(row.original.id)?.head
                    ? grouped.info.get(row.original.id)?.count
                    : undefined
                }
                place={[
                  placeOf(row.original).module,
                  placeOf(row.original).subsystem,
                ]
                  .filter(Boolean)
                  .join(' › ')}
              />
              {run?.head ? (
                <button
                  type='button'
                  aria-expanded={openRuns.has(run.headId)}
                  className='mt-0.5 ml-auto inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground'
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleRun(run.headId);
                  }}
                >
                  {openRuns.has(run.headId) ? (
                    <ChevronDownIcon className='size-4' />
                  ) : (
                    <ChevronRightIcon className='size-4' />
                  )}
                  {t(
                    openRuns.has(run.headId)
                      ? 'soatLam.audit.s.collapse'
                      : 'soatLam.audit.s.expand',
                  )}
                </button>
              ) : null}
            </span>
          );
        },
      },
      {
        id: 'actor',
        accessorFn: (row) => row.actorName,
        header: t('audit.columns.actor'),
        meta: { label: t('audit.columns.actor'), defaultHidden: true },
        cell: ({ row }) => {
          const href = actorHref(row.original);
          const name = labels.actor(row.original);
          return (
            // A very long name ends in an ellipsis (the full name on hover) so the row keeps IP in view at 1440px.
            <span
              className='flex max-w-48 min-w-0 items-start gap-2'
              title={name}
            >
              <ActorMark event={row.original} name={name} size={24} />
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
        meta: { label: t('audit.columns.unit'), defaultHidden: true },
        cell: ({ row }) => (
          <ActorUnits event={row.original} unitTone={unitTone} />
        ),
      });
    if (!scopedToModule)
      list.push({
        id: 'module',
        accessorFn: (row) => row.module,
        header: t('audit.columns.module'),
        meta: { label: t('audit.columns.module'), defaultHidden: true },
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
            <span className='block break-words whitespace-normal'>
              {place.subsystem}
            </span>
          );
        },
      });
    list.push(
      {
        id: 'action',
        accessorFn: (row) => row.action,
        header: t('audit.columns.action'),
        meta: { label: t('audit.columns.action'), defaultHidden: true },
        cell: ({ row }) => (
          <span className='flex min-w-0 items-start gap-2'>
            <ActionMark event={row.original} />
            {/* A long action name may take a second line rather than push IP out of view at 1440px. */}
            <span className='min-w-32 font-medium whitespace-normal'>
              <ActionNameWith labels={labels} code={row.original.action} />
            </span>
            {row.original.result !== 'success' ? (
              <ResultLabel result={row.original.result} />
            ) : null}
          </span>
        ),
      },
      {
        id: 'object',
        accessorFn: (row) => row.objectLabel,
        header: t('audit.columns.object'),
        meta: { label: t('audit.columns.object'), defaultHidden: true },
        cell: ({ row }) => (
          <ObjectNameWith labels={labels} event={row.original} />
        ),
      },
      {
        id: 'result',
        accessorFn: (row) => row.result,
        header: t('audit.columns.result'),
        // Hidden by default: nearly every row is a success, so the column said the same word down the page. A failure shows
        // as a red badge beside the action instead; the column stays in the column settings and the filter.
        meta: { label: t('audit.columns.result'), defaultHidden: true },
        cell: ({ row }) => <ResultLabel result={row.original.result} />,
      },
      {
        id: 'ip',
        accessorFn: (row) => row.ip,
        header: t('audit.columns.ip'),
        // The address keeps its whole width (min-w-24 plus the cell's padding): never squeezed under it.
        // The address is in the row's detail; the column was cut to "127.0" beside the others. Shown on demand.
        meta: {
          label: t('audit.columns.ip'),
          minWidth: 140,
          fitWidth: 150,
          defaultHidden: true,
        },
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
    list.push({
      id: 'time',
      accessorFn: (row) => row.occurredAt,
      header: t('audit.columns.time'),
      enableHiding: false,
      // A log row has no name: the time stays in the ordinary weight (audit.md, "Bảng").
      meta: { plain: true, align: 'end', label: t('audit.columns.time') },
      // The time of day first, the date under it: rows of one day read down the clock (audit.md, "Bảng").
      cell: ({ row }) => {
        const parts = labels.timeParts(row.original.occurredAt);
        return (
          <time
            dateTime={row.original.occurredAt}
            className='flex items-baseline justify-end gap-2 whitespace-nowrap tabular-nums'
          >
            <span className='font-medium'>{parts.clock}</span>
            <span className='text-12 text-muted-foreground'>{parts.date}</span>
          </time>
        );
      },
    });
    return list;
  }, [
    t,
    labels,
    actorHref,
    placeOf,
    scopedToModule,
    unitTone,
    hasUnits,
    extras,
    grouped,
    openRuns,
    toggleRun,
  ]);
  // Phone cards are memoised by this function's reference (perf-client.md C1), so it lists what a card reads.
  const renderCard = useCallback(
    (row: Row<AuditEvent>) => {
      const event = row.original;
      const place = placeOf(event);
      const run = grouped.info.get(event.id);
      return (
        <Link
          to={{
            pathname: encodeURIComponent(event.id),
            search: pageSearch,
          }}
          className='flex flex-col gap-1 rounded-lg border border-border bg-card p-3 text-sm'
        >
          <span className='flex min-w-0 items-start gap-2'>
            <ActionMark event={event} />
            <SentenceWith
              labels={labels}
              event={event}
              extras={extras}
              count={run?.head ? run.count : undefined}
              place={
                scopedToModule
                  ? ''
                  : [place.module, place.subsystem].filter(Boolean).join(' › ')
              }
            />
          </span>
          <span className='flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums'>
            {labels.time(event.occurredAt)}
            {run?.head ? (
              <button
                type='button'
                aria-expanded={openRuns.has(run.headId)}
                className='inline-flex min-h-8 items-center gap-1 rounded-md px-2 font-medium hover:bg-muted pointer-coarse:min-h-11'
                onClick={(click) => {
                  click.preventDefault();
                  click.stopPropagation();
                  toggleRun(run.headId);
                }}
              >
                {openRuns.has(run.headId) ? (
                  <ChevronDownIcon className='size-4' />
                ) : (
                  <ChevronRightIcon className='size-4' />
                )}
                {t(
                  openRuns.has(run.headId)
                    ? 'soatLam.audit.s.collapse'
                    : 'soatLam.audit.s.expand',
                )}
              </button>
            ) : null}
          </span>
        </Link>
      );
    },
    [
      placeOf,
      labels,
      scopedToModule,
      pageSearch,
      extras,
      grouped,
      openRuns,
      toggleRun,
      t,
    ],
  );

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
                  labels.objectLabel(first)) ||
                labels.objectType(value),
            });
    return [
      <span
        key={key}
        // The same light chip as the filter's conditions (table.md, 2026-11-22).
        className='inline-flex h-7 items-center gap-0.5 rounded-md bg-accent pr-1 pl-2.25 text-[13px]'
      >
        <span className='max-w-56 truncate font-medium'>{text}</span>
        <Button
          variant='ghost'
          size='icon-xs'
          className='relative size-5 text-muted-foreground hover:bg-primary/15 pointer-coarse:w-11 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3'
          aria-label={t('audit.linkFilters.remove', { name: text })}
          onClick={() => removeLink(key)}
        >
          <XIcon />
        </Button>
      </span>,
    ];
  });

  const noResults = filter.q
    ? t('dataTable.noMatch.both', { q: filter.q })
    : t('dataTable.noMatch.filters');
  const openRow = (id: string) =>
    void navigate({
      pathname: encodeURIComponent(id),
      search: pageSearch,
    });

  return (
    <SettingsModulePage title={t('audit.title')}>
      {cursorMismatch ? null : (
        <SettingsError error={request.error} retry={request.reload} />
      )}
      <DataTable<AuditEvent>
        tableId='settings.audit.events'
        columns={columns}
        data={grouped.shown}
        getRowId={(row) => row.id}
        manualPagination
        manualSorting
        rowCount={shownCount?.total}
        paginationState={paginationState}
        onPaginationChange={onPaginationChange}
        pageSizeOptions={AUDIT_PAGE_SIZES}
        pageBounds={
          meta
            ? {
                hasPrevious: Boolean(meta.prevCursor),
                hasNext: Boolean(meta.nextCursor),
                countCapped: shownCount?.capped ?? true,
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
        search={
          <DataTableSearch
            value={filter.q}
            onSearch={filter.setSearch}
            label={t('audit.search')}
            placeholder={t('audit.searchPlaceholder')}
          />
        }
        conditions={{
          fields: tableFields,
          value: tableConditions,
          onChange: setTableConditions,
          mainGroup: t('audit.filters.group'),
        }}
        toolbar={() => (
          <>
            {narrowed ? null : (
              <SegmentedFilter<'changes' | 'all'>
                label={t('soatLam.audit.view')}
                value={showAll ? 'all' : 'changes'}
                options={[
                  { value: 'changes', label: t('soatLam.audit.changes') },
                  { value: 'all', label: t('soatLam.audit.all') },
                ]}
                onChange={(value) =>
                  update((next) => {
                    if (value === 'all') next.set('view', 'all');
                    else next.delete('view');
                  })
                }
              />
            )}
            {linkChips}
          </>
        )}
        // A phone shows each row as a card that opens the same drawer (mobile.md M3.1).
        renderCard={renderCard}
        onRowClick={(row) => openRow(row.original.id)}
      />
      <Outlet />
    </SettingsModulePage>
  );
}
