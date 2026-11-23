import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronUpIcon,
  ListIcon,
  NetworkIcon,
  PanelLeftIcon,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { DataTableSearch } from '#components/data-table';
import {
  PHONE_QUERY,
  TWO_PANES_QUERY,
  useMediaQuery,
} from '#components/list-detail';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Skeleton } from '#components/ui/skeleton';
import { Toggle } from '#components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

import {
  buildTree,
  totalMembers,
  unitTone,
  type OrgTree,
  type OrgUnitRow,
} from '../model.js';
import type { BoxData, CenterRequest, KeepStill } from './chart-canvas.js';
import { DrillList } from './drill-list.js';
import { chainAbove, chartLayout, openToLevel } from './layout.js';
import {
  chartTargets,
  isChartMark,
  markCounts,
  searchIndex,
  shownUnits,
  targetsInside,
  treeOrder,
  type ChartMark,
} from './model.js';
import { UnitCard } from './unit-card.js';
import { useSharedMap } from './use-shared.js';

export interface OrgChartProps {
  /** `GET /api/org/units`, as the page loaded it. */
  readonly units: readonly OrgUnitRow[];
  readonly selectedId: string | null;
  /** `q` (search) and `hl` (`noHead` | `empty`, the highlight). */
  readonly params: URLSearchParams;
  /** Changes URL parameters; `null` removes one. */
  readonly go: (patch: Record<string, string | null>) => void;
  /** The tree filter's "show archived units". */
  readonly showArchived: boolean;
  /** True while the tree shows beside the chart. */
  readonly listShown: boolean;
  /** The ▥ button: show or hide the tree. */
  readonly onToggleList: () => void;
  /** A box was picked: select the unit, staying on the chart. */
  readonly onSelect: (unitId: string) => void;
  /** Open the unit's detail on a tab, leaving the chart. */
  readonly onOpen: (
    unitId: string,
    tab: 'overview' | 'members' | 'children',
  ) => void;
  /** "‹ Về đơn vị". */
  readonly onClose: () => void;
}

/** Levels the chart opens by default: the root, its blocks and the blocks' children (mục 5). */
const DEFAULT_LEVELS = 2;
/** The floating unit card's width, kept clear when centring a box. */
const CARD_WIDTH = 340;

const ChartCanvas = lazy(() => import('./chart-canvas.js'));

/**
 * Sơ đồ toàn cây (organization-ui.md, mục 5): the whole organisation as a chart in place of the unit's detail. A
 * toolbar (back, search, the two highlights with ↑ ↓, open levels, ▥), the drawn chart with its minimap and zoom, and
 * a floating card for the picked unit. On a phone it opens as a list read level by level, with a switch to the drawing.
 */
export function OrgChart({
  units,
  selectedId,
  params,
  go,
  showArchived,
  listShown,
  onToggleList,
  onSelect,
  onOpen,
  onClose,
}: OrgChartProps): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery(PHONE_QUERY);
  const wide = useMediaQuery(TWO_PANES_QUERY);
  const shown = useMemo(
    () => shownUnits(units, showArchived),
    [showArchived, units],
  );
  // Tones, paths and child counts come from every unit, so an archived unit shown keeps its block's colour.
  const all = useMemo(() => buildTree(units), [units]);
  const tree = useMemo(() => buildTree(shown), [shown]);
  const order = useMemo(() => treeOrder(tree), [tree]);
  const index = useMemo(() => searchIndex(shown), [shown]);
  const counts = useMemo(() => markCounts(shown), [shown]);
  // The chart searches what was typed at once and writes it to the URL beside: waiting for the URL would add a
  // router navigation before the first result moves into view. A search typed in the tree arrives through the URL;
  // a value this chart wrote itself does not undo what was typed since.
  const urlSearch = params.get('q') ?? '';
  const [searchState, setSearchState] = useState({
    value: urlSearch,
    url: urlSearch,
    pushed: [] as readonly string[],
  });
  let syncedSearch = searchState;
  if (searchState.url !== urlSearch) {
    const at = searchState.pushed.indexOf(urlSearch);
    syncedSearch =
      at >= 0
        ? {
            ...searchState,
            url: urlSearch,
            pushed: searchState.pushed.slice(at + 1),
          }
        : { value: urlSearch, url: urlSearch, pushed: [] };
    setSearchState(syncedSearch);
  }
  const search = syncedSearch.value;
  // The highlight too answers at once and follows the URL when something else changes it.
  const hl = params.get('hl');
  const urlMark: ChartMark | null = isChartMark(hl) ? hl : null;
  const [markState, setMarkState] = useState({ mark: urlMark, url: urlMark });
  const syncedMark =
    markState.url === urlMark ? markState : { mark: urlMark, url: urlMark };
  if (syncedMark !== markState) setMarkState(syncedMark);
  const mark = syncedMark.mark;
  const targets = useMemo(
    () => chartTargets(order, tree.byId, index, search, mark),
    [index, mark, order, search, tree],
  );
  const inside = useMemo(
    () => targetsInside(targets.ids, tree.byId),
    [targets, tree],
  );
  const firstRoot = order[0] ?? null;
  const focusId =
    selectedId && tree.byId.has(selectedId) ? selectedId : firstRoot;

  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    const start = openToLevel(shown, DEFAULT_LEVELS);
    if (focusId) for (const id of chainAbove(tree.byId, focusId)) start.add(id);
    return start;
  });
  const layout = useMemo(() => chartLayout(shown, open), [open, shown]);
  const [center, setCenter] = useState<CenterRequest | null>(() =>
    focusId ? { id: focusId, nonce: 0 } : null,
  );
  const [keepStill, setKeepStill] = useState<KeepStill | null>(null);
  const [cardOpen, setCardOpen] = useState(Boolean(selectedId));
  // ↑ ↓ position, kept per search or highlight: a new one starts at its first result.
  const targetKey = `${targets.kind ?? ''}:${targets.kind === 'search' ? search : ''}`;
  const [hitState, setHitState] = useState({ key: targetKey, at: 0 });
  const hit = hitState.key === targetKey ? hitState.at : 0;
  // Phone: the list read level by level (default) or the drawing, and the unit the list stands on.
  const [picture, setPicture] = useState(false);
  const [drillAt, setDrillAt] = useState<string | null>(focusId);
  const asList = phone && !picture;
  const [selection, setSelection] = useState({
    seen: selectedId,
    pending: null as string | null,
  });

  const centerOn = useCallback(
    (id: string) =>
      setCenter((before) => ({ id, nonce: (before?.nonce ?? 0) + 1 })),
    [],
  );
  const openChain = useCallback(
    (id: string) => setOpen((current) => withChain(current, tree, id)),
    [tree],
  );

  /** Bring a unit into view without selecting it: open the way to it and move there (the list goes to its level). */
  const reveal = useCallback(
    (id: string) => {
      if (asList) {
        setDrillAt(tree.byId.get(id)?.parentId ?? id);
        return;
      }
      openChain(id);
      centerOn(id);
    },
    [asList, centerOn, openChain, tree],
  );

  /** Go to a unit on the chart: open the way to it, select it, show its card and bring it into view. */
  const goTo = useCallback(
    (id: string) => {
      if (asList) {
        setDrillAt(tree.byId.get(id)?.parentId ?? id);
        return;
      }
      openChain(id);
      setCardOpen(true);
      centerOn(id);
      if (id !== selectedId) {
        setSelection((state) => ({ ...state, pending: id }));
        onSelect(id);
      }
    },
    [asList, centerOn, onSelect, openChain, selectedId, tree],
  );

  // A unit picked elsewhere (the tree beside the chart) is brought into view; a box picked here is already in view.
  if (selection.seen !== selectedId) {
    const own = selection.pending === selectedId;
    setSelection({ seen: selectedId, pending: null });
    if (!own && selectedId && tree.byId.has(selectedId)) {
      const id = selectedId;
      setOpen((current) => withChain(current, tree, id));
      setCardOpen(true);
      setCenter((before) => ({ id, nonce: (before?.nonce ?? 0) + 1 }));
      setDrillAt(id);
    }
  }

  // A new search or highlight goes to its first result: it opens the way and moves the view there, outlining it. It
  // never selects it: the unit picked before stays selected (and "back to the selected unit" returns to it) until a
  // box is tapped or Enter is pressed in the search box.
  const [focusedKey, setFocusedKey] = useState(() =>
    targets.kind ? '' : targetKey,
  );
  if (focusedKey !== targetKey) {
    setFocusedKey(targetKey);
    const first = targets.ids[0];
    if (targets.kind && first) {
      if (asList) setDrillAt(tree.byId.get(first)?.parentId ?? first);
      else {
        setOpen((current) => withChain(current, tree, first));
        setCenter((before) => ({ id: first, nonce: (before?.nonce ?? 0) + 1 }));
      }
    }
  }
  /**
   * A search typed here or a highlight pressed here: search at once, move to the first result, and write `q` and `hl`
   * to the URL in one `go` (two URL writes in one event would lose the first). The selection does not change.
   */
  const lead = (
    value: string,
    nextMark: ChartMark | null,
    patch: Record<string, string | null> = {},
  ) => {
    const typed = value.trim() ? value : '';
    setSearchState((state) => ({
      ...state,
      value: typed,
      pushed: [...state.pushed, typed],
    }));
    const next = chartTargets(order, tree.byId, index, typed, nextMark);
    setFocusedKey(`${next.kind ?? ''}:${next.kind === 'search' ? typed : ''}`);
    const urlPatch: Record<string, string | null> = {
      ...patch,
      q: typed || null,
    };
    const first = next.kind ? next.ids[0] : undefined;
    if (first) reveal(first);
    go(urlPatch);
  };

  const step = useCallback(
    (by: number) => {
      const total = targets.ids.length;
      if (!total) return;
      const next = (hit + by + total) % total;
      setHitState({ key: targetKey, at: next });
      const id = targets.ids[next];
      if (id) reveal(id);
    },
    [hit, reveal, targetKey, targets],
  );

  const toggle = useCallback(
    (id: string) => {
      const box = layout.byId.get(id);
      if (box) setKeepStill({ id, x: box.x, y: box.y });
      setOpen((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [layout],
  );

  const openLevels = (levels: number) => {
    // The unit the view last went to (a search or highlight result, else the selected unit) stays in view.
    const anchor = center && tree.byId.has(center.id) ? center.id : focusId;
    const next = openToLevel(shown, levels);
    if (anchor) for (const id of chainAbove(tree.byId, anchor)) next.add(id);
    setOpen(next);
    if (!anchor) return;
    // It stays where it is on screen, as when one branch folds: sliding to it through a wide-open chart mounts every
    // box the view passes, the slowest part of "open everything" on a slow device.
    const box = layout.byId.get(anchor);
    if (box) setKeepStill({ id: anchor, x: box.x, y: box.y });
    else centerOn(anchor);
  };

  const pick = useCallback(
    (id: string) => {
      setCardOpen(true);
      if (id !== selectedId) {
        setSelection((state) => ({ ...state, pending: id }));
        onSelect(id);
      }
    },
    [onSelect, selectedId],
  );

  const current = targets.ids[hit] ?? null;
  const marked = useMemo(() => new Set(targets.ids), [targets]);
  const freshData = useMemo(() => {
    const next = new Map<string, BoxData>();
    for (const box of layout.boxes) {
      const unit = tree.byId.get(box.id);
      if (!unit) continue;
      next.set(box.id, {
        unit,
        tone: unitTone(all, box.id),
        total: totalMembers(tree, box.id),
        childCount: box.childCount,
        open: box.open,
        selected: box.id === selectedId,
        marked: marked.has(box.id),
        current: box.id === current,
        dim: targets.kind !== null,
        inside: box.open ? 0 : (inside.get(box.id) ?? 0),
        insideWarns: targets.kind !== 'search',
      });
    }
    return next;
  }, [all, current, inside, layout, marked, selectedId, targets.kind, tree]);
  // A box keeps its data object while nothing it shows changed, so React Flow redraws only the boxes that did.
  const boxData = useSharedMap(freshData, sameBox);

  const selectedUnit =
    selectedId && cardOpen ? (all.byId.get(selectedId) ?? null) : null;
  const what = targets.kind ? t(`orgChart.chart.what.${targets.kind}`) : '';

  // ↓ ↑ move between the results; Enter selects the one in view.
  const onSearchKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      // Pressed before the search box's debounce ran: select the first match of what is typed now.
      const typed =
        event.target instanceof HTMLInputElement ? event.target.value : search;
      const id =
        typed.trim() && typed !== search
          ? chartTargets(order, tree.byId, index, typed, mark).ids[0]
          : targets.ids[hit];
      if (id) goTo(id);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      step(-1);
    }
  };

  const searchBox =
    !listShown || phone ? (
      <div
        onKeyDown={onSearchKeys}
        className={cn('min-w-44 basis-60', phone ? 'grow basis-full' : '')}
      >
        <DataTableSearch
          value={search}
          onSearch={(value) => lead(value, mark)}
          label={t('orgChart.chart.search')}
          debounceMs={150}
          shortcut={false}
        />
      </div>
    ) : null;

  const chip = (key: ChartMark) => (
    <Toggle
      key={key}
      variant='outline'
      pressed={mark === key}
      onPressedChange={(pressed) => {
        const next = pressed ? key : null;
        setMarkState({ mark: next, url: syncedMark.url });
        lead('', next, { hl: next });
      }}
      className='h-8 gap-1.5 px-2.5 font-normal data-pressed:border-tone-amber data-pressed:bg-tone-amber-surface data-pressed:text-tone-amber-foreground'
    >
      {t(`orgChart.chart.marks.${key}`)}
      <span className='text-xs tabular-nums opacity-80'>{counts[key]}</span>
    </Toggle>
  );

  const nav = targets.kind ? (
    <span
      role='status'
      className='inline-flex items-center gap-1 text-xs text-muted-foreground'
    >
      {targets.ids.length
        ? t('orgChart.chart.position', {
            at: hit + 1,
            count: targets.ids.length,
            what,
          })
        : t('orgChart.chart.none', { what })}
      {targets.ids.length > 1 ? (
        <>
          <Button
            variant='outline'
            size='icon-sm'
            aria-label={t('orgChart.chart.previous')}
            onClick={() => step(-1)}
          >
            <ChevronUpIcon />
          </Button>
          <Button
            variant='outline'
            size='icon-sm'
            aria-label={t('orgChart.chart.next')}
            onClick={() => step(1)}
          >
            <ChevronDownIcon />
          </Button>
        </>
      ) : null}
    </span>
  ) : null;

  const levels = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant='outline' size='sm' className='h-8' />}
      >
        {t('orgChart.chart.levels.label')}
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onClick={() => openLevels(0)}>
          {t('orgChart.chart.levels.top')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openLevels(2)}>
          {t('orgChart.chart.levels.two')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openLevels(3)}>
          {t('orgChart.chart.levels.three')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openLevels(Infinity)}>
          {t('orgChart.chart.levels.all')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const viewSwitch = phone ? (
    <ToggleGroup
      aria-label={t('orgChart.chart.view')}
      variant='outline'
      spacing={0}
      value={[picture ? 'picture' : 'list']}
      onValueChange={(next) => {
        const value = next[0];
        if (value === undefined) return;
        const toPicture = value === 'picture';
        setPicture(toPicture);
        const id = toPicture ? (drillAt ?? focusId) : focusId;
        if (toPicture && id) {
          openChain(id);
          setOpen((currentOpen) => new Set(currentOpen).add(id));
          centerOn(id);
          setCardOpen(false);
        } else setDrillAt(id);
      }}
      className='shrink-0'
    >
      <ToggleGroupItem value='list' className='rounded-none'>
        <ListIcon />
        {t('orgChart.chart.asList')}
      </ToggleGroupItem>
      <ToggleGroupItem value='picture' className='rounded-none'>
        <NetworkIcon />
        {t('orgChart.chart.asPicture')}
      </ToggleGroupItem>
    </ToggleGroup>
  ) : null;

  return (
    <section
      aria-label={t('orgChart.chart.label')}
      className='flex h-full min-h-0 flex-1 flex-col bg-background'
    >
      <div className='flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2'>
        {phone ? (
          <>
            <Button
              variant='ghost'
              size='icon'
              aria-label={t('orgChart.chart.back')}
              onClick={onClose}
            >
              <ChevronLeftIcon />
            </Button>
            <h2 className='min-w-0 flex-1 truncate text-base font-semibold'>
              {t('orgChart.chart.title')}
            </h2>
            {viewSwitch}
          </>
        ) : (
          <Button variant='outline' size='sm' className='h-8' onClick={onClose}>
            <ChevronLeftIcon />
            {t('orgChart.chart.back')}
          </Button>
        )}
        {searchBox}
        <div className='flex flex-wrap items-center gap-2'>
          {chip('noHead')}
          {chip('empty')}
        </div>
        {nav}
        {asList ? null : (
          <div className='ml-auto flex items-center gap-2'>
            {levels}
            {wide ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Toggle
                      variant='outline'
                      pressed={listShown}
                      onPressedChange={onToggleList}
                      aria-label={
                        listShown
                          ? t('orgChart.chart.hideTree')
                          : t('orgChart.chart.showTree')
                      }
                      className='size-8'
                    />
                  }
                >
                  <PanelLeftIcon />
                </TooltipTrigger>
                <TooltipContent>
                  {listShown
                    ? t('orgChart.chart.hideTree')
                    : t('orgChart.chart.showTree')}
                </TooltipContent>
              </Tooltip>
            ) : null}
          </div>
        )}
      </div>
      {asList ? (
        <DrillList
          all={all}
          tree={tree}
          at={drillAt ?? firstRoot}
          targets={targets}
          marked={marked}
          inside={inside}
          onDrill={(id) => {
            setDrillAt(id);
            if (search) lead('', mark);
          }}
          onOpen={onOpen}
        />
      ) : (
        <div className='relative min-h-0 flex-1'>
          <Suspense fallback={<Skeleton className='size-full rounded-none' />}>
            <ChartCanvas
              layout={layout}
              data={boxData}
              centerRequest={center}
              keepStill={keepStill}
              cardWidth={selectedUnit ? CARD_WIDTH : 0}
              minimap={!phone}
              large={phone}
              onPick={pick}
              onToggle={toggle}
              onHome={() => {
                if (!focusId) return;
                openChain(focusId);
                setCardOpen(true);
                centerOn(focusId);
              }}
              label={t('orgChart.chart.canvas')}
            />
          </Suspense>
          {selectedUnit ? (
            <UnitCard
              unit={selectedUnit}
              tree={all}
              sheet={phone}
              onClose={() => setCardOpen(false)}
              onOpen={onOpen}
            />
          ) : null}
        </div>
      )}
    </section>
  );
}

/** The open set with every unit above `id` added; the same set when nothing was missing. */
function withChain(
  current: ReadonlySet<string>,
  tree: OrgTree,
  id: string,
): ReadonlySet<string> {
  const chain = chainAbove(tree.byId, id);
  if (chain.every((up) => current.has(up))) return current;
  const next = new Set(current);
  for (const up of chain) next.add(up);
  return next;
}

function sameBox(a: BoxData, b: BoxData): boolean {
  return (
    a.unit === b.unit &&
    a.tone === b.tone &&
    a.total === b.total &&
    a.childCount === b.childCount &&
    a.open === b.open &&
    a.selected === b.selected &&
    a.marked === b.marked &&
    a.current === b.current &&
    a.dim === b.dim &&
    a.inside === b.inside &&
    a.insideWarns === b.insideWarns
  );
}
