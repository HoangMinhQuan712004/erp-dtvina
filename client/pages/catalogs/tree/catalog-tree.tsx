import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, FileSpreadsheet, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';

import {
  DataTable,
  type DataTableFilterField,
  type DataTableTree,
} from '#components/data-table';
import { DataTableSearch } from '#components/data-table/search';
import type { DocumentTypeDescription } from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { useToolbarUrlState } from '#components/list-toolbar';
import { useMediaQuery, PHONE_QUERY } from '#components/list-detail/layout';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { StatusBadge } from '#components/status-badge';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { hidesCode } from '#hooks/use-erp-settings';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';

import { useCatalogPermissions } from '../actions.js';
import type { CatalogConfig } from '../config.js';
import { rememberSequence } from '#components/record-page/model';
import { StateChip } from '../list-controls.js';
import { useCatalogLinks } from '../links.js';
import { catalogModule, type CatalogPlace } from '../modules.js';
import { useCatalogNoun } from '../noun.js';
import {
  OPEN_ALL_CAP,
  ROOT,
  flatten,
  levelOf,
  matchRange,
  type RowFilter,
  type TreeItem,
  type TreeRow,
} from './model.js';
import { useTreeActions } from './tree-actions.js';
import { useCatalogTree } from './use-tree.js';
import { useVisibleDescription } from '#lib/visible-type';

export type TreeConfig = CatalogConfig & {
  readonly tree: NonNullable<CatalogConfig['tree']>;
};

/** The five root types in the order of a chart of accounts; the chips show the ones the description lists. */
const ROOT_ORDER = ['asset', 'liability', 'equity', 'income', 'expense'];
/** The search lists at most this many results: a phone's list of picks, and the matches a desktop tree opens its branches to. */
const RESULTS = 8;
const TREE_RESULTS = 20;

/** A search of the catalog's records by number and name; the answer is a short list to pick from. */
interface Hit {
  readonly id: string;
  readonly name: string;
  readonly number: string;
  /** Names of the nodes above it, the root first (a phone's second line). */
  readonly path?: readonly string[];
  /** Ids of the nodes above it, the root's child first: the branches a search of the tree opens. */
  readonly chain: readonly string[];
}

function useSearchHits(
  config: TreeConfig,
  q: string,
  inactive: boolean,
  phone: boolean,
): { readonly hits: readonly Hit[] | undefined; readonly failed: boolean } {
  const api = useApiClient();
  const [found, setFound] = useState<{
    readonly q: string;
    readonly hits: readonly Hit[];
    readonly failed: boolean;
  }>();
  useEffect(() => {
    const text = q.trim();
    if (!text) return;
    const controller = new AbortController();
    const wait = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await api.request<{
            data: { items: Record<string, unknown>[] };
          }>({
            path: `documents/${config.key}/records`,
            query: {
              q: text,
              limit: phone ? RESULTS : TREE_RESULTS,
              ...(config.tree.number ? { sort: config.tree.number } : {}),
              ...(inactive
                ? {}
                : {
                    filter: JSON.stringify([
                      { field: 'active', op: 'eq', value: true },
                    ]),
                  }),
            },
            signal: controller.signal,
          });
          const base: Omit<Hit, 'chain'>[] = data.items.map((row) => ({
            id: String(row.id),
            name: typeof row.name === 'string' ? row.name : '',
            number:
              config.tree.number && typeof row[config.tree.number] === 'string'
                ? (row[config.tree.number] as string)
                : '',
          }));
          // Where each match stands: a phone names the way down, a desktop tree opens the branches above it.
          const withPath: Hit[] = await Promise.all(
            base.map(async (hit): Promise<Hit> => {
              try {
                const { data: above } = await api.request<{
                  data: TreeItem[];
                }>({
                  path: `documents/${config.key}/records/${encodeURIComponent(hit.id)}/ancestors`,
                  signal: controller.signal,
                });
                return {
                  ...hit,
                  chain: above.map((node) => node.id),
                  path: phone
                    ? above.map((node) => node.number ?? node.name)
                    : undefined,
                };
              } catch {
                return { ...hit, chain: [] };
              }
            }),
          );
          setFound({ q: text, hits: withPath, failed: false });
        } catch {
          if (!controller.signal.aborted)
            setFound({ q: text, hits: [], failed: true });
        }
      })();
    }, 250);
    return () => {
      clearTimeout(wait);
      controller.abort();
    };
  }, [api, config, q, inactive, phone]);
  const text = q.trim();
  return {
    hits: found && found.q === text && text ? found.hits : undefined,
    failed: Boolean(found?.failed && found.q === text),
  };
}

/** The number, then the name, as a hit or a row reads aloud. */
const labelOf = (number: string | null, name: string): string =>
  number ? `${number} ${name}` : name;

/**
 * What a row of the table is. The tree is flattened into rows (`flatten`); everything a row looks like is part of the
 * record, which is what `DataTable` needs to keep unchanged rows from drawing again.
 */
interface TreeTableRow {
  readonly id: string;
  readonly kind: 'node' | 'skeleton' | 'status';
  readonly depth: number;
  readonly item?: TreeItem;
  readonly open: boolean;
  readonly tinted: boolean;
  /** A `status` row: a branch that failed to read (with its retry) or that has more nodes than were read. */
  readonly status?: 'error' | 'more';
  /** The node whose branch a `status` row speaks of. */
  readonly parent?: string;
}

function tableRowsOf(
  rows: readonly TreeRow[],
  fresh: ReadonlySet<string>,
): TreeTableRow[] {
  return rows.map((row): TreeTableRow => {
    if (row.kind === 'node')
      return {
        id: row.key,
        kind: 'node',
        depth: row.depth,
        item: row.item,
        open: row.open,
        tinted: fresh.has(row.item.id),
      };
    if (row.kind === 'skeleton')
      return {
        id: row.key,
        kind: 'skeleton',
        depth: row.depth,
        open: false,
        tinted: false,
      };
    return {
      id: row.key,
      kind: 'status',
      depth: row.depth,
      open: false,
      tinted: false,
      status: row.kind,
      parent: row.parent,
    };
  });
}

/** The view of one tree catalog: the tree as a `DataTable` with rows that open, and a level at a time on a phone. */
export function CatalogTreeView({
  place,
  config,
  switcher,
}: {
  readonly place: CatalogPlace;
  readonly config: TreeConfig;
  /** The "Cây | Bảng" switch, which the list page owns because it remembers the choice. */
  readonly switcher: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const noun = useCatalogNoun()(config.key);
  // The table's own breakpoint for cards: below it the tree goes a level at a time and nothing is indented.
  const phone = useMediaQuery(PHONE_QUERY);
  const search = usePageSearch();
  const navigate = useNavigate();
  const links = useCatalogLinks(place.module);
  const permissions = useCatalogPermissions(config.key);
  const tone = catalogModule(place.module).tone;
  const listPath = links.listPath(config.key) ?? '';
  const tree = useCatalogTree(config.key);
  const { state, toggle, load, ensure } = tree;
  const actions = useTreeActions(place, config);
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${config.key}`,
  );
  const description = useVisibleDescription(config.key, described.data?.data);
  const options = useMemo(() => {
    const byValue = new Map<string, string>();
    for (const field of description?.fields ?? [])
      for (const option of field.options ?? [])
        byValue.set(`${field.name}.${option.value}`, option.title);
    return byValue;
  }, [description]);

  // The filter is the table's own "Lọc" (components.md: a toolbar holds no filter control of its own), the same button
  // and place as the flat table's: "Trạng thái" and, on the chart of accounts, "Loại gốc".
  const chips = useMemo(
    () =>
      config.tree.rootChips
        ? ROOT_ORDER.filter((value) => options.has(`rootType.${value}`))
        : [],
    [config.tree.rootChips, options],
  );

  // What "Lọc" offers, as on the flat table: the state, and on the chart of accounts the root type.
  const filterFields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'active',
        label: t('catalogs.common.status'),
        kind: 'string',
        operators: ['in'],
        options: [
          { value: 'true', label: t('catalogs.common.active') },
          { value: 'false', label: t('catalogs.common.inactive') },
        ],
      },
      ...(chips.length
        ? [
            {
              name: 'rootType',
              label: t(
                description?.fields.find((field) => field.name === 'rootType')
                  ?.title ?? 'catalogs.tree.rootChips',
              ),
              kind: 'string' as const,
              operators: ['in' as const],
              options: chips.map((value) => ({
                value,
                label: t(options.get(`rootType.${value}`) ?? value),
              })),
            },
          ]
        : []),
    ],
    [t, chips, options, description],
  );

  // The search text and the filter live in the address, as the flat table's do, so the Cây | Bảng switch keeps both
  // (owner, 2026-11-28: UX of the switch).
  const urlFilter = useTableFilterUrlState({ fields: filterFields });
  const { conditions, setConditions, q, setSearch: setQ } = urlFilter;
  const [active, setActive] = useState(-1);
  const [trail, setTrail] = useState<readonly string[]>([]);
  const [digit, setDigit] = useState<string>();
  // The "Ngừng dùng" chip, as on the flat table: records out of use stay hidden until it is on (it also shows the status
  // column). The Filter's own "Trạng thái" still works and wins.
  const inactiveToggle = useMemo(
    () => [
      {
        key: 'inactive',
        param: 'inactive',
        label: t('listToolbar.toggles.inactiveLabel'),
        title: t('listToolbar.toggles.inactiveTitle'),
      },
    ],
    [t],
  );
  const bar = useToolbarUrlState({
    toggles: inactiveToggle,
    fields: filterFields,
  });
  const showInactive = bar.toggles[0]?.on === true;
  const baseFilter = useMemo<RowFilter>(() => {
    const valuesOf = (field: string): readonly string[] =>
      conditions.flatMap((condition) =>
        condition.field === field && Array.isArray(condition.value)
          ? (condition.value as readonly string[])
          : [],
      );
    return {
      inactive: valuesOf('active').includes('false') || showInactive,
      rootTypes: new Set(valuesOf('rootType')),
      rootOrder: config.tree.rootChips ? ROOT_ORDER : undefined,
    };
  }, [conditions, config.tree.rootChips, showInactive]);
  const inactive = baseFilter.inactive;
  const { hits, failed } = useSearchHits(config, q, inactive, phone);
  const searching = q.trim().length > 0;
  // A desktop tree answers a search by showing the matches and the nodes above them, those branches open; the phone lists
  // the matches to pick from. The tree's own open set is left alone, so clearing the text gives the tree back as it was.
  const match = useMemo<RowFilter['match']>(
    () =>
      !phone && searching && hits
        ? {
            visible: new Set(hits.flatMap((hit) => [hit.id, ...hit.chain])),
            open: new Set(hits.flatMap((hit) => hit.chain)),
          }
        : undefined,
    [phone, searching, hits],
  );
  const filter = useMemo<RowFilter>(
    () => ({ ...baseFilter, match }),
    [baseFilter, match],
  );
  const { ensure: ensureBranch } = tree;
  useEffect(() => {
    if (match) for (const id of match.open) ensureBranch(id);
  }, [match, ensureBranch]);
  const hitIds = useMemo(
    () => new Set(match ? (hits ?? []).map((hit) => hit.id) : []),
    [match, hits],
  );
  const highlight = match ? q.trim() : '';
  // The match the arrow keys are on is tinted as a result just found is.
  const lit = useMemo(() => {
    const current = match && active >= 0 ? hits?.[active]?.id : undefined;
    return current ? new Set([...tree.fresh, current]) : tree.fresh;
  }, [match, active, hits, tree.fresh]);
  const rows = useMemo(() => flatten(state, filter), [state, filter]);
  // ‹ › in a record's head walk the rows the tree shows, as they do from a list.
  useEffect(() => {
    const ids = rows.flatMap((row) => (row.kind === 'node' ? [row.key] : []));
    if (ids.length) rememberSequence(config.key, ids);
  }, [config.key, rows]);
  const tableRows = useMemo(() => tableRowsOf(rows, lit), [rows, lit]);

  // A record opened from outside the loaded rows (a new one, a link) is found, its branches opened and the row tinted.
  const { pathname } = useLocation();
  const triedRef = useRef(new Set<string>());
  const rootsReady = state.branches.get(ROOT)?.status === 'ready';
  const { reveal } = tree;
  useEffect(() => {
    if (!rootsReady || !listPath || !pathname.startsWith(`${listPath}/`))
      return;
    const id = decodeURIComponent(
      pathname.slice(listPath.length + 1).split('/')[0] ?? '',
    );
    if (!id || id === 'new' || state.items.has(id) || triedRef.current.has(id))
      return;
    triedRef.current.add(id);
    void reveal(id).then((above) => {
      // A phone shows the level the node is on.
      if (above && phone) setTrail(above);
    });
  }, [pathname, listPath, rootsReady, state.items, reveal, phone]);

  // A tree opens on its first level: one closed line ("Tất cả kho") says nothing (ban-cuoi S5, V7). Once, when the
  // roots arrive; a phone, which shows one level, starts inside a single root.
  const unfoldedRef = useRef(false);
  const { toggle: toggleBranch } = tree;
  useEffect(() => {
    // The chart of accounts stays closed: many roots, and its own "Mở hết".
    if (!rootsReady || unfoldedRef.current || config.key === 'account') return;
    unfoldedRef.current = true;
    const roots = state.branches.get(ROOT)?.ids ?? [];
    const groups = roots.filter((id) => {
      const item = state.items.get(id);
      return Boolean(item?.isGroup && item.hasChildren);
    });
    for (const id of groups) if (!state.open.has(id)) toggleBranch(id);
    if (phone && roots.length === 1 && groups.length === 1)
      void Promise.resolve().then(() => setTrail(groups));
  }, [rootsReady, state, phone, toggleBranch, config.key]);

  async function choose(hit: Hit): Promise<void> {
    setQ('');
    setActive(-1);
    const above = await reveal(hit.id);
    if (above && phone) setTrail(above);
  }

  const roots = state.branches.get(ROOT);
  const empty =
    roots?.status === 'ready' && !roots.ids.length
      ? true
      : roots?.status === 'ready' &&
        flatten(state, { inactive: true }).every((row) => row.kind !== 'node');
  const nothingShown =
    roots?.status === 'ready' &&
    !empty &&
    !rows.some((row) => row.kind === 'node');

  // The rows of a phone: the children of the node the trail ends on, as cards.
  const parent = trail.at(-1) ?? ROOT;
  // One top group ("Tất cả nhóm khách hàng"): it is the top. A crumb above it said the same words again and led to a
  // level holding only that group.
  const single = roots?.status === 'ready' && roots.ids.length === 1;
  const level = useMemo(
    () => levelOf(state, parent, filter, digit),
    [state, parent, filter, digit],
  );
  const levelAll = useMemo(
    () => levelOf(state, parent, filter).items,
    [state, parent, filter],
  );
  const digits =
    config.tree.number && levelAll.length > 12
      ? [
          ...new Set(
            levelAll.flatMap((item) =>
              item.number ? [item.number.charAt(0)] : [],
            ),
          ),
        ].sort()
      : [];
  const cardRows = useMemo<TreeTableRow[]>(
    () =>
      level.items.map((item) => ({
        id: item.id,
        kind: 'node',
        depth: 0,
        item,
        open: false,
        tinted: tree.fresh.has(item.id),
      })),
    [level.items, tree.fresh],
  );

  const used = config.key === 'account';
  const title = t(`catalogs.${config.key}.title`);
  const { menu } = actions;

  // The headings are the flat table's own (the field's title), so a catalog's two views read the same.
  const titleOf = useCallback(
    (name: string, fallback: string): string => {
      const field = description?.fields.find((item) => item.name === name);
      return t(field?.title ?? fallback);
    },
    [t, description],
  );
  const hideCode = hidesCode(config);

  const columns = useMemo<ColumnDef<TreeTableRow>[]>(
    () => [
      {
        id: 'name',
        header: titleOf('name', 'catalogs.tree.name'),
        enableSorting: false,
        enableHiding: false,
        // Takes the room the other columns leave (`DataTable`'s tree mode); this is the least it is squeezed to.
        meta: {
          label: titleOf('name', 'catalogs.tree.name'),
          plain: true,
          wrap: true,
          fitWidth: 320,
          minWidth: 220,
        },
        cell: ({ row }) => {
          const record = row.original;
          if (record.kind === 'status')
            return record.status === 'error' ? (
              <BranchError
                compact
                onRetry={() => void load(record.parent ?? ROOT)}
              />
            ) : (
              <span className='text-sm whitespace-normal text-muted-foreground'>
                {t('catalogs.tree.more', { count: 500 })}
              </span>
            );
          const item = record.item;
          if (!item) return null;
          const prefix = item.number ?? (hideCode ? null : item.code);
          const name = labelOf(prefix, item.name);
          // A search of the tree marks what it matched, in the number and in the name.
          const marked = hitIds.has(item.id) ? highlight : '';
          const top = record.depth === 0 && item.hasChildren;
          return (
            <span
              className={cn(
                'flex min-w-0 items-center gap-2',
                !item.active && 'text-muted-foreground',
              )}
            >
              {prefix ? (
                <span className='shrink-0 tabular-nums text-muted-foreground'>
                  <Marked text={prefix} query={marked} />
                </span>
              ) : null}
              {item.hasChildren ? (
                <span
                  title={name}
                  className={cn(
                    'min-w-0 truncate',
                    item.isGroup && 'font-medium',
                    top && 'font-semibold',
                  )}
                >
                  <Marked text={item.name} query={marked} />
                </span>
              ) : (
                <Link
                  to={{
                    pathname: `${listPath}/${encodeURIComponent(item.id)}`,
                    search,
                  }}
                  title={name}
                  className={cn(
                    'min-w-0 truncate hover:underline',
                    item.isGroup && 'font-medium',
                  )}
                >
                  <Marked text={item.name} query={marked} />
                </Link>
              )}
              <Marks item={item} />
            </span>
          );
        },
      } satisfies ColumnDef<TreeTableRow>,
      // "Loại": what an account is for, and "Nhóm" (faint) for a group instead of an empty cell; a catalog with no such
      // field says "Nhóm" or "Chi tiết" (ERPNext's `is_group`). Leaves first when the place is narrow (768): the
      // record's own screen shows it.
      {
        id: 'use',
        header: used
          ? titleOf('accountType', 'catalogs.tree.use')
          : t('catalogList.tree.kind'),
        enableSorting: false,
        meta: {
          label: used
            ? titleOf('accountType', 'catalogs.tree.use')
            : t('catalogList.tree.kind'),
          plain: true,
          autoHide: 1,
          wrap: true,
          fitWidth: used ? 170 : 110,
          minWidth: used ? 150 : 96,
        },
        cell: ({ row }) =>
          row.original.item ? (
            <KindCell item={row.original.item} options={options} typed={used} />
          ) : null,
      } satisfies ColumnDef<TreeTableRow>,
      // Out of use is told by the "Ngừng dùng" chip, which brings this column with it: otherwise every row says "Đang dùng".
      ...(showInactive
        ? [
            {
              id: 'active',
              header: t('catalogs.common.status'),
              enableSorting: false,
              meta: {
                label: t('catalogs.common.status'),
                fitWidth: 112,
                minWidth: 112,
              },
              cell: ({ row }) =>
                row.original.item ? (
                  <StateChip record={{ active: row.original.item.active }} />
                ) : null,
            } satisfies ColumnDef<TreeTableRow>,
          ]
        : []),
      {
        id: 'actions',
        enableHiding: false,
        enableSorting: false,
        meta: { label: t('catalogs.common.actions') },
        header: () => (
          <span className='sr-only'>{t('catalogs.common.actions')}</span>
        ),
        cell: ({ row }) => (row.original.item ? menu(row.original.item) : null),
      } satisfies ColumnDef<TreeTableRow>,
    ],
    [
      t,
      titleOf,
      hideCode,
      used,
      options,
      menu,
      load,
      listPath,
      search,
      showInactive,
      hitIds,
      highlight,
    ],
  );

  const treeProps = useMemo<DataTableTree<TreeTableRow>>(
    () => ({
      column: 'name',
      row: (record) => ({
        kind: record.kind,
        depth: record.depth,
        hasChildren: record.item?.hasChildren,
        open: record.open,
        tinted: record.tinted,
        label: record.item
          ? labelOf(
              record.item.number ?? (hideCode ? null : record.item.code),
              record.item.name,
            )
          : undefined,
      }),
      onToggle: (record) => {
        if (record.item) toggle(record.item.id);
      },
      label: title,
      scrollTo: tree.target,
      onOpenAll: () => void tree.openAll(),
      onCloseAll: tree.closeAll,
      busy: tree.busy,
      disabled: !rootsReady,
    }),
    [toggle, title, tree, rootsReady, hideCode],
  );

  // The row's own click: a group opens or closes, a record opens its drawer. A link, the arrow and the row's menu do
  // their own work, so the click is read from the event the table's wrapper saw first.
  const lastClickRef = useRef<Event | null>(null);
  const onRowClick = useCallback(
    (row: { readonly original: TreeTableRow }) => {
      const event = lastClickRef.current;
      lastClickRef.current = null;
      const target = event?.target;
      if (
        target instanceof HTMLElement &&
        target.closest('a, button, [role="menuitem"]')
      )
        return;
      const item = row.original.item;
      if (!item) return;
      if (item.hasChildren) toggle(item.id);
      else
        void navigate({
          pathname: `${listPath}/${encodeURIComponent(item.id)}`,
          search,
        });
    },
    [toggle, navigate, listPath, search],
  );

  const renderCard = useCallback(
    (
      row: { readonly original: TreeTableRow },
      card: { readonly actions: ReactNode },
    ): ReactNode => {
      const item = row.original.item;
      if (!item) return null;
      const enters = item.isGroup && item.hasChildren;
      const body = (
        <>
          <span className='flex min-w-0 flex-1 flex-col'>
            {item.number ? (
              <span className='text-xs text-muted-foreground tabular-nums'>
                {item.number}
              </span>
            ) : null}
            <span
              className={cn(
                'flex min-w-0 flex-wrap items-center gap-x-2',
                item.isGroup && 'font-medium',
              )}
            >
              <span className='break-words'>{item.name}</span>
              <Marks item={item} inactive />
            </span>
            {used && item.values.accountType ? (
              <span className='mt-0.5 flex'>
                <UseCell item={item} options={options} />
              </span>
            ) : null}
          </span>
          {enters ? (
            <ChevronRight
              aria-hidden
              className='size-5 shrink-0 text-muted-foreground'
            />
          ) : null}
        </>
      );
      return (
        <div
          data-tree-row={item.id}
          data-fresh={row.original.tinted || undefined}
          className={cn(
            'flex items-stretch rounded-lg border bg-card text-sm',
            row.original.tinted && 'bg-accent',
            !item.active && 'text-muted-foreground',
          )}
        >
          {enters ? (
            <button
              type='button'
              aria-label={t('catalogs.tree.enter', {
                name: labelOf(item.number, item.name),
              })}
              className='flex min-h-14 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left'
              onClick={() => {
                // Into the group: the level below, from its first digit onward.
                setDigit(undefined);
                setTrail((before) => [...before, item.id]);
                ensure(item.id);
              }}
            >
              {body}
            </button>
          ) : (
            <Link
              to={{
                pathname: `${listPath}/${encodeURIComponent(item.id)}`,
                search,
              }}
              className='flex min-h-14 min-w-0 flex-1 items-center gap-2 px-3 py-2'
            >
              {body}
            </Link>
          )}
          <span className='flex items-center pr-1'>{card.actions}</span>
        </div>
      );
    },
    [t, used, options, listPath, search, ensure, setDigit, setTrail],
  );

  const showHits =
    searching && hits !== undefined && !failed && hits.length > 0;
  const hitId = (index: number): string => `tree-hit-${index}`;
  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (!searching || !hits?.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((before) => (before + 1) % hits.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((before) => (before <= 0 ? hits.length - 1 : before - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void choose(hits[Math.max(active, 0)]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setQ('');
      setActive(-1);
    }
  };

  const searchBox = (
    <div className='relative flex min-w-0 flex-1'>
      <DataTableSearch
        value={q}
        onSearch={(next) => {
          setActive(-1);
          setQ(next);
        }}
        debounceMs={250}
        label={t('catalogs.tree.searchLabel', { noun })}
        placeholder={t(
          config.tree.number
            ? 'catalogs.tree.searchNumbered'
            : 'catalogs.tree.searchNamed',
        )}
        combobox={{
          expanded: searching,
          // The phone's list of picks, or the tree itself, which a desktop search narrows to its matches.
          controls: phone ? 'tree-hits' : 'catalog-tree-rows',
          activeId:
            phone && showHits && active >= 0 ? hitId(active) : undefined,
          onKeyDown: onSearchKey,
        }}
      />
    </div>
  );

  // The chart of accounts is loaded from here (docs/design/cai-dat-gon.md, "Kế toán"), by whoever may open the loader.
  const readsAccounting = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'read',
  }).can;
  const header = (
    <PageHeader
      title={title}
      description={t(`catalogs.${config.key}.description`)}
      icon={config.icon}
      tone={tone}
      actions={
        config.key === 'account' && readsAccounting ? (
          <Button
            variant='secondary'
            className='pointer-coarse:min-h-11'
            nativeButton={false}
            render={<Link to='/settings/accounting/chart' />}
          >
            <FileSpreadsheet aria-hidden />
            {t('moduleMap.entries.loadChart')}
          </Button>
        ) : undefined
      }
      primaryAction={
        permissions.create
          ? {
              label: t(`catalogs.${config.key}.new`),
              icon: Plus,
              render: <Link to={{ pathname: `${listPath}/new`, search }} />,
            }
          : undefined
      }
    />
  );

  const branch = level.branch;
  const listState = phone
    ? searching
      ? 'empty'
      : branch?.status === 'error'
        ? 'failed'
        : !branch || (branch.status === 'loading' && !branch.ids.length)
          ? 'loading'
          : cardRows.length
            ? 'ready'
            : nothingShown && parent === ROOT
              ? 'no-results'
              : 'empty'
    : roots?.status === 'error' || (searching && failed)
      ? 'failed'
      : !roots ||
          (roots.status === 'loading' && !roots.ids.length) ||
          (searching && hits === undefined)
        ? 'loading'
        : empty
          ? 'empty'
          : nothingShown
            ? 'no-results'
            : 'ready';

  return (
    <PageContainer data-slot='catalog-tree'>
      {header}
      {phone && trail.length > (single ? 1 : 0) && !searching ? (
        <Trail
          single={single}
          trail={trail}
          state={state}
          onTrail={(next) => {
            setDigit(undefined);
            setTrail(next);
          }}
        />
      ) : null}
      {tree.limited ? (
        <p role='status' className='text-sm text-muted-foreground'>
          {t('catalogs.tree.limited', { cap: OPEN_ALL_CAP })}
        </p>
      ) : null}
      <div
        id='catalog-tree-rows'
        className='contents'
        onClickCapture={(event) => {
          lastClickRef.current = event.nativeEvent;
        }}
      >
        <DataTable<TreeTableRow>
          tableId={`catalogs.${config.key}.tree`}
          columns={columns}
          data={phone ? (searching ? [] : cardRows) : tableRows}
          getRowId={(record) => record.id}
          pagination={false}
          sortableColumns={[]}
          tree={phone ? undefined : treeProps}
          renderCard={renderCard}
          onRowClick={phone ? undefined : onRowClick}
          listState={listState}
          onRetry={() => void load(phone ? parent : ROOT)}
          search={searchBox}
          emptyState={
            phone && searching ? (
              <HitList
                config={config}
                hits={hits}
                failed={failed}
                q={q.trim()}
                noun={noun}
                active={active}
                hitId={hitId}
                onChoose={(hit) => void choose(hit)}
              />
            ) : phone && !empty ? (
              <p className='p-4 text-sm text-muted-foreground'>
                {t('catalogs.tree.levelEmpty')}
              </p>
            ) : (
              <EmptyTree config={config} tone={tone} />
            )
          }
          noResultsState={
            searching ? (
              <EmptyState
                variant='filtered'
                icon={config.icon}
                tone={tone}
                description={t('catalogs.tree.noMatch', {
                  noun,
                  q: q.trim(),
                })}
                actionLabel={t('dataTable.clearSearchAndFilters')}
                onClearFilters={() => setQ('')}
              />
            ) : (
              <EmptyState
                variant='filtered'
                icon={config.icon}
                tone={tone}
                description={t('catalogs.tree.nothingShown', { noun })}
                actionLabel={t('catalogs.tree.showAll')}
                onClearFilters={bar.toggles[0]?.onChange.bind(null, true)}
              />
            )
          }
          toggles={bar.toggles}
          savedViews={bar.savedViews}
          conditions={{
            fields: filterFields,
            value: conditions,
            onChange: setConditions,
            mainGroup: t('documents.list.catalogFields'),
          }}
          // The same place for the view switch as on the flat table: right after "Lọc".
          toolbar={() => (
            <>
              {switcher}
              {phone && digits.length && !searching ? (
                <div
                  role='group'
                  aria-label={t('catalogs.tree.digits')}
                  className='flex w-full flex-wrap gap-2'
                >
                  {digits.map((value) => (
                    <FilterChip
                      key={value}
                      pressed={digit === value}
                      onClick={() =>
                        setDigit(digit === value ? undefined : value)
                      }
                    >
                      {value}
                    </FilterChip>
                  ))}
                </div>
              ) : null}
            </>
          )}
        />
      </div>
      {actions.dialogs}
      <Outlet />
    </PageContainer>
  );
}

/** At 390 px: the way down to the level on show, a step back and a chip for each node above. */
function Trail({
  trail,
  state,
  onTrail,
  single,
}: {
  /** The tree has one top group: the crumbs start at it. */
  readonly single: boolean;
  readonly trail: readonly string[];
  readonly state: ReturnType<typeof useCatalogTree>['state'];
  readonly onTrail: (next: readonly string[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('catalogs.tree.trail')}
      className='flex items-center gap-1 text-sm'
    >
      <button
        type='button'
        aria-label={t('catalogs.tree.up')}
        className='grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted'
        onClick={() => onTrail(trail.slice(0, -1))}
      >
        <ChevronLeft aria-hidden className='size-5' />
      </button>
      <ol className='flex min-w-0 flex-1 flex-wrap items-center gap-x-1'>
        {single ? null : (
          <li>
            <button
              type='button'
              className='min-h-11 rounded-md px-2 text-muted-foreground hover:bg-muted'
              onClick={() => onTrail([])}
            >
              {t('catalogs.tree.top')}
            </button>
          </li>
        )}
        {trail.map((id, index) => {
          const node = state.items.get(id);
          const last = index === trail.length - 1;
          return (
            <li key={id} className='flex items-center gap-1'>
              {single && index === 0 ? null : (
                <ChevronRight
                  aria-hidden
                  className='size-3.5 text-muted-foreground'
                />
              )}
              <button
                type='button'
                aria-current={last ? 'location' : undefined}
                className={cn(
                  'min-h-11 rounded-md px-2 hover:bg-muted',
                  last ? 'font-medium' : 'text-muted-foreground',
                )}
                onClick={() => onTrail(trail.slice(0, index + 1))}
              >
                {node ? (node.number ?? node.name) : id}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function FilterChip({
  pressed,
  onClick,
  children,
}: {
  readonly pressed: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type='button'
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center rounded-md border px-3 text-sm transition-colors pointer-coarse:h-11',
        pressed
          ? 'border-transparent bg-accent text-accent-foreground'
          : 'border-border bg-background text-foreground hover:bg-muted',
      )}
    >
      {children}
    </button>
  );
}

function BranchError({
  onRetry,
  compact = false,
}: {
  readonly onRetry: () => void;
  readonly compact?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='alert'
      className={cn(
        'flex flex-wrap items-center gap-3 text-sm whitespace-normal text-destructive',
        compact ? 'py-1' : 'rounded-lg border border-destructive/30 p-4',
      )}
    >
      <span>{t('catalogs.tree.loadFailed')}</span>
      <Button variant='outline' size='sm' onClick={onRetry}>
        {t('catalogs.tree.retry')}
      </Button>
    </div>
  );
}

function EmptyTree({
  config,
  tone,
}: {
  readonly config: TreeConfig;
  readonly tone: ReturnType<typeof catalogModule>['tone'];
}): ReactElement {
  const { t } = useTranslation();
  const permissions = useCatalogPermissions(config.key);
  const account = config.key === 'account';
  return (
    <EmptyState
      icon={config.icon}
      tone={tone}
      title={t(`catalogs.${config.key}.emptyTitle`)}
      description={
        account
          ? t('catalogs.tree.emptyAccount')
          : permissions.create
            ? t(`catalogs.${config.key}.emptyText`)
            : t('catalogs.common.noCreate', { noun: config.key })
      }
      action={
        account ? (
          <Button
            render={<Link to='/settings/accounting/chart' />}
            nativeButton={false}
          >
            {t('catalogs.tree.loadChart')}
          </Button>
        ) : undefined
      }
    />
  );
}

/**
 * The results of a search: a number column and the name, one line each; a phone adds the way down from the root. The
 * list is the search box's listbox: the arrow keys move `active`, Enter picks it.
 */
function HitList({
  config,
  hits,
  failed,
  q,
  noun,
  active,
  hitId,
  onChoose,
  floating = false,
}: {
  readonly config: TreeConfig;
  readonly hits: readonly Hit[] | undefined;
  readonly failed: boolean;
  readonly q: string;
  readonly noun: string;
  readonly active: number;
  readonly hitId: (index: number) => string;
  readonly onChoose: (hit: Hit) => void;
  readonly floating?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const numbered = Boolean(config.tree.number);
  return (
    <ul
      id='tree-hits'
      role='listbox'
      aria-label={t('catalogs.tree.results')}
      className={cn(
        'z-30 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md',
        floating
          ? 'absolute top-full left-0 mt-1 max-h-80 w-[min(30rem,calc(100vw-2rem))] overflow-y-auto'
          : 'w-full',
      )}
    >
      {hits === undefined && !failed ? (
        <li className='p-3'>
          <Skeleton className='h-5 w-3/4' />
        </li>
      ) : failed ? (
        <li className='p-3 text-sm text-destructive'>
          {t('catalogs.tree.searchFailed')}
        </li>
      ) : hits?.length === 0 ? (
        <li className='p-3 text-sm text-muted-foreground'>
          {t('catalogs.tree.noMatch', { noun, q })}
        </li>
      ) : (
        hits?.map((hit, index) => (
          <li
            key={hit.id}
            id={hitId(index)}
            role='option'
            aria-selected={index === active}
            className={cn(index === active && 'bg-accent')}
          >
            <button
              type='button'
              tabIndex={-1}
              title={labelOf(hit.number, hit.name)}
              className='flex min-h-11 w-full min-w-0 flex-col justify-center px-3 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none'
              onClick={() => onChoose(hit)}
            >
              <span className='flex min-w-0 items-baseline gap-3'>
                {numbered ? (
                  <span className='w-14 shrink-0 text-muted-foreground tabular-nums'>
                    {hit.number}
                  </span>
                ) : null}
                <span className='min-w-0 truncate'>{hit.name}</span>
              </span>
              {hit.path?.length ? (
                <span
                  className={cn(
                    'truncate text-xs text-muted-foreground',
                    numbered && 'pl-17',
                  )}
                >
                  {hit.path.join(' › ')}
                </span>
              ) : null}
            </button>
          </li>
        ))
      )}
    </ul>
  );
}

/** What the "Công dụng" cell says: the use as a neutral chip, a tax account with its rate. */
function UseCell({
  item,
  options,
}: {
  readonly item: TreeItem;
  readonly options: ReadonlyMap<string, string>;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const use = item.values.accountType;
  if (!use) return null;
  const title = options.get(`accountType.${use}`);
  const text = title ? t(title) : use;
  const rate = item.values.taxRate;
  const label =
    use === 'tax' && rate
      ? t('catalogs.tree.taxRate', {
          label: text,
          rate: new Intl.NumberFormat(i18n.language, {
            maximumFractionDigits: 4,
          }).format(Number(rate)),
        })
      : text;
  return (
    <span className='flex min-w-0' title={label}>
      <ToneChip tone='slate' className='max-w-full'>
        <span className='truncate'>{label}</span>
      </ToneChip>
    </span>
  );
}

/** The marks after a node's name: out of use, frozen. */
function Marks({
  item,
  inactive = false,
}: {
  readonly item: TreeItem;
  /** Say "out of use" too: a phone's card has no "Trạng thái" column to say it. */
  readonly inactive?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const out = inactive && !item.active;
  if (!out && item.values.freezeAccount !== 'yes') return null;
  return (
    <span className='flex shrink-0 items-center gap-1'>
      {!out ? null : (
        <StatusBadge tone='neutral' size='sm'>
          {t('catalogs.state.inactive')}
        </StatusBadge>
      )}
      {item.values.freezeAccount === 'yes' ? (
        <StatusBadge tone='warning' size='sm'>
          {t('catalogs.tree.frozen')}
        </StatusBadge>
      ) : null}
    </span>
  );
}

/** A label with the part a search matched marked, ignoring case and accents. */
function Marked({
  text,
  query,
}: {
  readonly text: string;
  readonly query: string;
}): ReactElement {
  const range = query ? matchRange(text, query) : undefined;
  if (!range) return <>{text}</>;
  const [from, to] = range;
  return (
    <>
      {text.slice(0, from)}
      <mark className='rounded-sm bg-accent px-0.5 text-accent-foreground'>
        {text.slice(from, to)}
      </mark>
      {text.slice(to)}
    </>
  );
}

/** The "Loại" cell: the use of an account, or "Nhóm" in faint text for a group, or "Chi tiết" for any other node. */
function KindCell({
  item,
  options,
  typed,
}: {
  readonly item: TreeItem;
  readonly options: ReadonlyMap<string, string>;
  /** The catalog has a typed field (the account's use). */
  readonly typed: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (typed && item.values.accountType)
    return <UseCell item={item} options={options} />;
  return (
    <span className='text-muted-foreground'>
      {item.isGroup ? t('catalogList.tree.group') : t('catalogList.tree.leaf')}
    </span>
  );
}
