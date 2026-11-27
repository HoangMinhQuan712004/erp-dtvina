import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
} from 'lucide-react';
import {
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

import { DataTableSearch } from '#components/data-table/search';
import type { DocumentTypeDescription } from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { useMediaQuery } from '#components/list-detail/layout';
import { SegmentedFilter } from '#components/list-detail/tab-parts';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { StatusBadge } from '#components/status-badge';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Skeleton } from '#components/ui/skeleton';
import { Spinner } from '#components/ui/spinner';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';

import { useCatalogPermissions } from '../actions.js';
import type { CatalogConfig } from '../config.js';
import { useCatalogLinks } from '../links.js';
import { catalogModule, type CatalogPlace } from '../modules.js';
import { useCatalogNoun } from '../noun.js';
import {
  ROOT,
  flatten,
  levelOf,
  type RowFilter,
  type TreeItem,
  type TreeRow,
} from './model.js';
import { useTreeActions } from './tree-actions.js';
import { useCatalogTree, type CatalogTree } from './use-tree.js';
import { OPEN_ALL_CAP } from './model.js';

export type TreeConfig = CatalogConfig & {
  readonly tree: NonNullable<CatalogConfig['tree']>;
};

/** The five root types in the order of a chart of accounts; the chips show the ones the description lists. */
const ROOT_ORDER = ['asset', 'liability', 'equity', 'income', 'expense'];
/** Below this width the tree goes a level at a time and nothing is indented (390 px). */
const PHONE = '(max-width: 639px)';
/** The value of the "Tất cả" segment of the root types. */
const ALL = 'all';
/** The search lists at most this many results. */
const RESULTS = 8;

/** A search of the catalog's records by number and name; the answer is a short list to pick from. */
interface Hit {
  readonly id: string;
  readonly name: string;
  readonly number: string;
  /** Names of the nodes above it, the root first (a phone's second line). */
  readonly path?: readonly string[];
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
              limit: RESULTS,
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
          const base: Hit[] = data.items.map((row) => ({
            id: String(row.id),
            name: typeof row.name === 'string' ? row.name : '',
            number:
              config.tree.number && typeof row[config.tree.number] === 'string'
                ? (row[config.tree.number] as string)
                : '',
          }));
          const withPath = phone
            ? await Promise.all(
                base.map(async (hit) => {
                  try {
                    const { data: above } = await api.request<{
                      data: TreeItem[];
                    }>({
                      path: `documents/${config.key}/records/${encodeURIComponent(hit.id)}/ancestors`,
                      signal: controller.signal,
                    });
                    return {
                      ...hit,
                      path: above.map((node) => node.number ?? node.name),
                    };
                  } catch {
                    return hit;
                  }
                }),
              )
            : base;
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

/** The view of one tree catalog: its toolbar, the rows, the empty and error states, and the drawer routes below it. */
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
  const phone = useMediaQuery(PHONE);
  const search = usePageSearch();
  const links = useCatalogLinks(place.module);
  const permissions = useCatalogPermissions(config.key);
  const tone = catalogModule(place.module).tone;
  const listPath = links.listPath(config.key) ?? '';
  const tree = useCatalogTree(config.key);
  const { state } = tree;
  const actions = useTreeActions(place, config);
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${config.key}`,
  );
  const description = described.data?.data;
  const options = useMemo(() => {
    const byValue = new Map<string, string>();
    for (const field of description?.fields ?? [])
      for (const option of field.options ?? [])
        byValue.set(`${field.name}.${option.value}`, option.title);
    return byValue;
  }, [description]);

  const [inactive, setInactive] = useState(false);
  const [rootType, setRootType] = useState<string>();
  const [q, setQ] = useState('');
  const [trail, setTrail] = useState<readonly string[]>([]);
  const [digit, setDigit] = useState<string>();
  const filter = useMemo<RowFilter>(
    () => ({
      inactive,
      rootType,
      rootOrder: config.tree.rootChips ? ROOT_ORDER : undefined,
    }),
    [inactive, rootType, config.tree.rootChips],
  );
  const rows = useMemo(() => flatten(state, filter), [state, filter]);
  const { hits, failed } = useSearchHits(config, q, inactive, phone);
  const searching = q.trim().length > 0;

  // A record opened from outside the loaded rows (a new one, a link) is found, its branches opened and the row tinted.
  const { pathname } = useLocation();
  const tried = useRef(new Set<string>());
  const rootsReady = state.branches.get(ROOT)?.status === 'ready';
  const { reveal } = tree;
  useEffect(() => {
    if (!rootsReady || !listPath || !pathname.startsWith(`${listPath}/`))
      return;
    const id = decodeURIComponent(
      pathname.slice(listPath.length + 1).split('/')[0] ?? '',
    );
    if (!id || id === 'new' || state.items.has(id) || tried.current.has(id))
      return;
    tried.current.add(id);
    void reveal(id).then((above) => {
      // A phone shows the level the node is on.
      if (above && phone) setTrail(above);
    });
  }, [pathname, listPath, rootsReady, state.items, reveal, phone]);

  // Scroll to a row found by a search once it is drawn.
  const target = tree.target;
  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector(`[data-tree-row="${CSS.escape(target.id)}"]`)
        ?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [target, rows.length]);

  async function choose(hit: Hit): Promise<void> {
    setQ('');
    const above = await reveal(hit.id);
    if (above && phone) setTrail(above);
  }

  function enter(id: string): void {
    setDigit(undefined);
    setTrail((before) => [...before, id]);
    const branch = tree.state.branches.get(id);
    if (!branch || branch.status === 'error') void tree.load(id);
  }

  const chips = useMemo(
    () =>
      config.tree.rootChips
        ? ROOT_ORDER.filter((value) => options.has(`rootType.${value}`))
        : [],
    [config.tree.rootChips, options],
  );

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

  const header = (
    <PageHeader
      title={t(`catalogs.${config.key}.title`)}
      description={t(`catalogs.${config.key}.description`)}
      icon={config.icon}
      tone={tone}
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

  return (
    <PageContainer data-slot='catalog-tree'>
      {header}
      <div
        data-slot='tree-toolbar'
        className='sticky top-0 z-20 -mx-4 flex flex-col gap-1.5 bg-background/95 px-4 py-1.5 backdrop-blur sm:-mx-6 sm:px-6 md:-mx-8 md:px-8'
      >
        <div className='flex flex-wrap items-center gap-1.5'>
          <div className='relative w-60 max-w-full min-w-0 max-sm:w-full'>
            <DataTableSearch
              value={q}
              onSearch={setQ}
              debounceMs={250}
              label={t('catalogs.tree.searchLabel', { noun })}
              placeholder={t(
                config.tree.number
                  ? 'catalogs.tree.searchNumbered'
                  : 'catalogs.tree.searchNamed',
              )}
            />
            {searching && !phone ? (
              <HitList
                config={config}
                hits={hits}
                failed={failed}
                q={q.trim()}
                noun={noun}
                onChoose={(hit) => void choose(hit)}
                floating
              />
            ) : null}
          </div>
          {phone ? null : (
            <>
              <Button
                variant='outline'
                className='pointer-coarse:min-h-11'
                disabled={tree.busy || !rootsReady}
                onClick={() => void tree.openAll()}
              >
                {tree.busy ? <Spinner /> : <ChevronsUpDown aria-hidden />}
                {tree.busy
                  ? t('catalogs.tree.opening')
                  : t('catalogs.tree.openAll')}
              </Button>
              <Button
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={tree.closeAll}
              >
                <ChevronsDownUp aria-hidden />
                {t('catalogs.tree.closeAll')}
              </Button>
            </>
          )}
          {chips.length && !phone ? (
            <SegmentedFilter
              label={t('catalogs.tree.rootChips')}
              value={rootType ?? ALL}
              options={[
                { value: ALL, label: t('catalogs.tree.allRoots') },
                ...chips.map((value) => ({
                  value,
                  label: t(options.get(`rootType.${value}`) ?? value),
                })),
              ]}
              onChange={(next) => setRootType(next === ALL ? undefined : next)}
            />
          ) : null}
          <div className='ml-auto flex items-center gap-3'>
            <label className='flex min-h-9 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11'>
              <Checkbox
                checked={inactive}
                onCheckedChange={(next) => setInactive(next === true)}
              />
              {t('catalogs.tree.showInactive', { noun })}
            </label>
            {switcher}
          </div>
        </div>
        {tree.limited ? (
          <p role='status' className='text-sm text-muted-foreground'>
            {t('catalogs.tree.limited', { cap: OPEN_ALL_CAP })}
          </p>
        ) : null}
      </div>

      {roots?.status === 'error' ? (
        <BranchError onRetry={() => void tree.load(ROOT)} />
      ) : empty ? (
        <EmptyTree config={config} tone={tone} />
      ) : nothingShown ? (
        <EmptyState
          variant='filtered'
          icon={config.icon}
          tone={tone}
          description={t('catalogs.tree.nothingShown', { noun })}
          actionLabel={t('catalogs.tree.showAll')}
          onClearFilters={() => {
            setRootType(undefined);
            setInactive(true);
          }}
        />
      ) : phone ? (
        searching ? (
          <HitList
            config={config}
            hits={hits}
            failed={failed}
            q={q.trim()}
            noun={noun}
            onChoose={(hit) => void choose(hit)}
          />
        ) : (
          <Drill
            config={config}
            tree={tree}
            filter={filter}
            trail={trail}
            digit={digit}
            options={options}
            listPath={listPath}
            search={search}
            onTrail={(next) => {
              setDigit(undefined);
              setTrail(next);
            }}
            onDigit={setDigit}
            onEnter={enter}
            menu={actions.menu}
          />
        )
      ) : (
        <TreeTable
          config={config}
          tree={tree}
          rows={rows}
          options={options}
          listPath={listPath}
          search={search}
          menu={actions.menu}
        />
      )}
      {actions.dialogs}
      <Outlet />
    </PageContainer>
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
        'flex flex-wrap items-center gap-3 text-sm text-destructive',
        compact ? 'py-2' : 'rounded-lg border border-destructive/30 p-4',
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
          <Button render={<Link to='/accounting/chart' />}>
            {t('catalogs.tree.loadChart')}
          </Button>
        ) : undefined
      }
    />
  );
}

/** The results of a search: a number column and the name, one line each; a phone adds the way down from the root. */
function HitList({
  config,
  hits,
  failed,
  q,
  noun,
  onChoose,
  floating = false,
}: {
  readonly config: TreeConfig;
  readonly hits: readonly Hit[] | undefined;
  readonly failed: boolean;
  readonly q: string;
  readonly noun: string;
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
        hits?.map((hit) => (
          <li key={hit.id} role='option' aria-selected={false}>
            <button
              type='button'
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
function Marks({ item }: { readonly item: TreeItem }): ReactElement | null {
  const { t } = useTranslation();
  if (item.active && item.values.freezeAccount !== 'yes') return null;
  return (
    <span className='flex shrink-0 items-center gap-1'>
      {item.active ? null : (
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

/** The way down to a row: one faint line for each level above it, so a row is read against its branch. */
function Guides({ depth }: { readonly depth: number }): ReactElement {
  return (
    <span aria-hidden className='flex shrink-0 self-stretch'>
      {Array.from({ length: depth }, (_, index) => (
        <span
          key={index}
          className='w-5 self-stretch border-l border-border/70'
        />
      ))}
    </span>
  );
}

/** From 640px: the rows of the open tree, indented, with the arrow on groups. */
function TreeTable({
  config,
  tree,
  rows,
  options,
  listPath,
  search,
  menu,
}: {
  readonly config: TreeConfig;
  readonly tree: CatalogTree;
  readonly rows: readonly TreeRow[];
  readonly options: ReadonlyMap<string, string>;
  readonly listPath: string;
  readonly search: string;
  readonly menu: (item: TreeItem) => ReactElement | null;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const numbered = Boolean(config.tree.number);
  const used = config.key === 'account';
  // The columns by what the place can hold: the use column leaves first, from the container's width, not the screen's.
  const grid = numbered
    ? used
      ? 'grid-cols-[5rem_minmax(0,1fr)_minmax(9rem,13rem)_2.5rem] @max-2xl/tree:grid-cols-[4.5rem_minmax(0,1fr)_2.5rem]'
      : 'grid-cols-[5rem_minmax(0,1fr)_2.5rem]'
    : 'grid-cols-[minmax(0,1fr)_2.5rem]';
  const hideUse = used ? '@max-2xl/tree:hidden' : '';

  /** A group's row opens and closes it; a row with nothing below it opens its record. */
  function activate(item: TreeItem): void {
    if (item.hasChildren) tree.toggle(item.id);
    else
      void navigate({
        pathname: `${listPath}/${encodeURIComponent(item.id)}`,
        search,
      });
  }

  function onKeyDown(
    event: KeyboardEvent<HTMLDivElement>,
    item: TreeItem,
    open: boolean,
  ): void {
    if (event.target !== event.currentTarget) return;
    const rowsNow = [
      ...(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
        '[data-tree-row]',
      ) ?? []),
    ];
    const at = rowsNow.indexOf(event.currentTarget);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate(item);
    } else if (event.key === 'ArrowRight' && item.hasChildren && !open)
      tree.toggle(item.id);
    else if (event.key === 'ArrowLeft' && item.hasChildren && open)
      tree.toggle(item.id);
    else if (event.key === 'ArrowDown') {
      event.preventDefault();
      rowsNow[at + 1]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      rowsNow[at - 1]?.focus();
    }
  }

  return (
    <div
      data-slot='tree-table'
      role='treegrid'
      aria-label={t(`catalogs.${config.key}.title`)}
      // `clip`, not `hidden`: nothing inside may become a scroller.
      className='@container/tree overflow-clip rounded-lg border bg-card text-sm'
    >
      <div
        role='row'
        className={cn(
          'grid items-center border-b bg-muted/60 text-xs font-medium text-muted-foreground',
          grid,
        )}
      >
        {numbered ? (
          <span role='columnheader' className='px-3 py-2'>
            {t('catalogs.tree.number')}
          </span>
        ) : null}
        <span role='columnheader' className='px-3 py-2'>
          {t('catalogs.tree.name')}
        </span>
        {used ? (
          <span role='columnheader' className={cn('px-3 py-2', hideUse)}>
            {t('catalogs.tree.use')}
          </span>
        ) : null}
        <span role='columnheader' className='sr-only'>
          {t('catalogs.common.actions')}
        </span>
      </div>
      {rows.map((row) => {
        if (row.kind === 'skeleton')
          return (
            <div
              key={row.key}
              role='row'
              aria-busy
              className='flex min-h-9 items-center border-b px-3 last:border-b-0'
            >
              <span
                className='shrink-0'
                style={{ width: `${row.depth * 1.25 + 5.5}rem` }}
              />
              <Skeleton className='h-4 w-1/3 max-w-72' />
            </div>
          );
        if (row.kind === 'error')
          return (
            <div
              key={row.key}
              role='row'
              className='border-b px-3 last:border-b-0'
            >
              <div
                className='flex'
                style={{ paddingLeft: `${row.depth * 1.25 + 5}rem` }}
              >
                <BranchError
                  compact
                  onRetry={() => void tree.load(row.parent)}
                />
              </div>
            </div>
          );
        if (row.kind === 'more')
          return (
            <div
              key={row.key}
              role='row'
              className='flex min-h-9 items-center border-b px-3 text-sm text-muted-foreground last:border-b-0'
            >
              <span
                className='shrink-0'
                style={{ width: `${row.depth * 1.25 + 5.5}rem` }}
              />
              {t('catalogs.tree.more', { count: 500 })}
            </div>
          );
        const { item } = row;
        const record = {
          pathname: `${listPath}/${encodeURIComponent(item.id)}`,
          search,
        };
        const tinted = tree.fresh.has(item.id);
        const name = labelOf(item.number, item.name);
        const top = row.depth === 0 && item.hasChildren;
        return (
          <div
            key={row.key}
            role='row'
            tabIndex={0}
            data-tree-row={item.id}
            aria-level={row.depth + 1}
            aria-expanded={item.hasChildren ? row.open : undefined}
            data-fresh={tinted || undefined}
            onClick={(event) => {
              // The record's own link, the arrow and the row's menu do their own work.
              if (
                (event.target as HTMLElement).closest(
                  'a, button, [role="menuitem"]',
                )
              )
                return;
              activate(item);
            }}
            onKeyDown={(event) => onKeyDown(event, item, row.open)}
            className={cn(
              'relative grid min-h-9 cursor-pointer items-center border-b outline-none transition-colors last:border-b-0 hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 pointer-coarse:min-h-11',
              grid,
              top && 'bg-muted/40',
              tinted && 'bg-accent',
              !item.active && 'text-muted-foreground',
            )}
          >
            {numbered ? (
              <span
                role='gridcell'
                className={cn(
                  'truncate px-3 tabular-nums',
                  item.isGroup ? 'font-medium' : 'text-muted-foreground',
                )}
              >
                {item.number}
              </span>
            ) : null}
            <span
              role='gridcell'
              className='flex min-w-0 items-center self-stretch pr-3 pl-1'
            >
              <Guides depth={row.depth} />
              {item.hasChildren ? (
                <button
                  type='button'
                  tabIndex={-1}
                  aria-label={t(
                    row.open
                      ? 'catalogs.tree.collapse'
                      : 'catalogs.tree.expand',
                    { name },
                  )}
                  aria-expanded={row.open}
                  className='grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:size-11'
                  onClick={() => tree.toggle(item.id)}
                >
                  {row.open ? (
                    <ChevronDown aria-hidden className='size-4' />
                  ) : (
                    <ChevronRight aria-hidden className='size-4' />
                  )}
                </button>
              ) : (
                <span
                  aria-hidden
                  className='size-7 shrink-0 pointer-coarse:size-4'
                />
              )}
              {item.hasChildren ? (
                <span
                  title={name}
                  className={cn(
                    'min-w-0 truncate py-1.5',
                    item.isGroup && 'font-medium',
                    top && 'font-semibold',
                  )}
                >
                  {item.name}
                </span>
              ) : (
                <Link
                  to={record}
                  title={name}
                  className={cn(
                    'min-w-0 truncate py-1.5 hover:underline',
                    item.isGroup && 'font-medium',
                  )}
                >
                  {item.name}
                </Link>
              )}
              <span className='ml-2'>
                <Marks item={item} />
              </span>
            </span>
            {used ? (
              <span role='gridcell' className={cn('min-w-0 px-3', hideUse)}>
                <UseCell item={item} options={options} />
              </span>
            ) : null}
            <span role='gridcell' className='pr-1'>
              {menu(item)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** At 390 px: the children of one node, no indent; a group is entered, a leaf opens its drawer. */
function Drill({
  config,
  tree,
  filter,
  trail,
  digit,
  options,
  listPath,
  search,
  onTrail,
  onDigit,
  onEnter,
  menu,
}: {
  readonly config: TreeConfig;
  readonly tree: CatalogTree;
  readonly filter: RowFilter;
  readonly trail: readonly string[];
  readonly digit: string | undefined;
  readonly options: ReadonlyMap<string, string>;
  readonly listPath: string;
  readonly search: string;
  readonly onTrail: (next: readonly string[]) => void;
  readonly onDigit: (digit: string | undefined) => void;
  readonly onEnter: (id: string) => void;
  readonly menu: (item: TreeItem) => ReactElement | null;
}): ReactElement {
  const { t } = useTranslation();
  const parent = trail.at(-1) ?? ROOT;
  const { state } = tree;
  const { items, branch } = levelOf(state, parent, filter, digit);
  const all = levelOf(state, parent, filter).items;
  const digits =
    config.tree.number && all.length > 12
      ? [
          ...new Set(
            all.flatMap((item) => (item.number ? [item.number.charAt(0)] : [])),
          ),
        ].sort()
      : [];
  const used = config.key === 'account';
  return (
    <div data-slot='tree-drill' className='flex flex-col gap-3'>
      {trail.length ? (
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
            <li>
              <button
                type='button'
                className='min-h-11 rounded-md px-2 text-muted-foreground hover:bg-muted'
                onClick={() => onTrail([])}
              >
                {t('catalogs.tree.top')}
              </button>
            </li>
            {trail.map((id, index) => {
              const node = state.items.get(id);
              const last = index === trail.length - 1;
              return (
                <li key={id} className='flex items-center gap-1'>
                  <ChevronRight
                    aria-hidden
                    className='size-3.5 text-muted-foreground'
                  />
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
      ) : null}
      {digits.length ? (
        <div
          role='group'
          aria-label={t('catalogs.tree.digits')}
          className='flex flex-wrap gap-2'
        >
          {digits.map((value) => (
            <FilterChip
              key={value}
              pressed={digit === value}
              onClick={() => onDigit(digit === value ? undefined : value)}
            >
              {value}
            </FilterChip>
          ))}
        </div>
      ) : null}
      {branch?.status === 'error' ? (
        <BranchError onRetry={() => void tree.load(parent)} />
      ) : !branch || (branch.status === 'loading' && !branch.ids.length) ? (
        <div className='flex flex-col gap-2' aria-busy>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className='h-14 w-full' />
          ))}
        </div>
      ) : (
        <ul className='flex flex-col overflow-hidden rounded-lg border bg-card'>
          {items.map((item) => {
            const record = {
              pathname: `${listPath}/${encodeURIComponent(item.id)}`,
              search,
            };
            const enters = item.isGroup && item.hasChildren;
            const tinted = tree.fresh.has(item.id);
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
                    <Marks item={item} />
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
              <li
                key={item.id}
                data-tree-row={item.id}
                data-fresh={tinted || undefined}
                className={cn(
                  'flex items-stretch border-b last:border-b-0',
                  tinted && 'bg-accent',
                  !item.active && 'text-muted-foreground',
                )}
              >
                {enters ? (
                  <button
                    type='button'
                    aria-label={t('catalogs.tree.enter', {
                      name: labelOf(item.number, item.name),
                    })}
                    className='flex min-h-14 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm'
                    onClick={() => onEnter(item.id)}
                  >
                    {body}
                  </button>
                ) : (
                  <Link
                    to={record}
                    className='flex min-h-14 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-sm'
                  >
                    {body}
                  </Link>
                )}
                <span className='flex items-center pr-1'>{menu(item)}</span>
              </li>
            );
          })}
          {!items.length ? (
            <li className='p-4 text-sm text-muted-foreground'>
              {t('catalogs.tree.levelEmpty')}
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
