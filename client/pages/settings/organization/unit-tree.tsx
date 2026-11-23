import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EllipsisIcon,
  ListFilterIcon,
  UserRoundIcon,
  WorkflowIcon,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import {
  ListNoMatch,
  ListPane,
  ListRow,
  useListDetail,
} from '#components/list-detail';
import { PersonAvatar } from '#components/person-avatar';
import { SearchHighlight } from '#components/search-highlight';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { searchWords } from '#lib/search-text';

import {
  canDrop,
  dropPositionAt,
  lacksHead,
  lacksPeople,
  openToDepth,
  parentOf,
  totalMembers,
  treeView,
  unitTone,
  type DropPosition,
  type OrgTree,
  type PeoplePage,
  type PersonHit,
  type TreeFilters,
  type TreeLine,
} from './model.js';
import { TREE_INDENT, TreeRow } from './tree-row.js';

/** The dragged unit travels in this type, so a drop of anything else is ignored. */
const DRAG_TYPE = 'application/x-erp2-org-unit';
/** Holding a dragged unit over a folded row this long opens it. */
const OPEN_DELAY_MS = 600;
/** People are searched from the second character (organization-ui.md, mục 6: 20 results). */
const PEOPLE_FROM = 2;
const PEOPLE_SHOWN = 5;

/**
 * The tree side of Tổ chức (organization-ui.md, mục 5 "Cây"): one search for units and people, a filter (archived
 * shown, only units with no head, only units with nobody), the ⋯ that opens levels or the whole chart, + for a
 * sub-unit of the selected unit; then "3/12 đơn vị khớp" with ↑ ↓ while searching or filtering, the tree, the people
 * who matched, and "Người chưa có đơn vị" after a rule. In the search box ↑ ↓ move between the matches and Enter
 * opens the current one. With a mouse a unit drags onto another (into it, or before or after it); every device has
 * ⋯ › Chuyển cấp trên… in the unit's header.
 */
export function UnitTreePane({
  tree,
  selectedId,
  search,
  onSearch,
  filters,
  onFilters,
  open,
  onOpen,
  canEdit,
  canDrag,
  onSelect,
  onCreate,
  onChart,
  onPerson,
  onMove,
  noUnitSelected,
  onNoUnit,
}: {
  readonly tree: OrgTree;
  readonly selectedId: string | null;
  readonly search: string;
  readonly onSearch: (value: string) => void;
  readonly filters: TreeFilters;
  readonly onFilters: (filters: TreeFilters) => void;
  readonly open: ReadonlySet<string>;
  readonly onOpen: (open: Set<string>) => void;
  readonly canEdit: boolean;
  /** A mouse and the edit permission: rows drag. */
  readonly canDrag: boolean;
  readonly onSelect: (unitId: string) => void;
  readonly onCreate: () => void;
  readonly onChart: () => void;
  readonly onPerson: (person: PersonHit) => void;
  readonly onMove: (
    unitId: string,
    target: string | null,
    position: DropPosition,
  ) => void;
  readonly noUnitSelected: boolean;
  readonly onNoUnit: () => void;
}): ReactElement {
  const { t } = useTranslation();
  // In the tablet's sheet a pick closes the tree, as a ListRow does.
  const { closeList } = useListDetail();
  const pick = (unitId: string) => {
    onSelect(unitId);
    closeList();
  };
  const view = useMemo(
    () => treeView(tree, { search, filters, open }),
    [tree, search, filters, open],
  );
  // The match ↑ ↓ points at, and whether every person found shows, each kept for the search it was set under.
  const hitKey = `${search}|${filters.archived}|${filters.noHead}|${filters.empty}`;
  const [hitAt, setHitAt] = useState({ key: hitKey, at: 0 });
  const hit = hitAt.key === hitKey ? hitAt.at : 0;
  const [allPeopleFor, setAllPeopleFor] = useState<string>();
  const rowsRef = useRef(new Map<string, HTMLDivElement>());
  const [dragging, setDragging] = useState<string>();
  const [target, setTarget] = useState<{
    id: string | null;
    position: DropPosition;
  }>();
  const openTimerRef = useRef<{ id: string; timer: number }>(undefined);

  const words = searchWords(search);
  const peopleQuery =
    words.join(' ').length >= PEOPLE_FROM ? search.trim() : '';
  const people = useListData<PeoplePage>(
    buildListPath('org/people', { q: peopleQuery, limit: 20 }),
    { active: peopleQuery !== '' },
  );
  const noUnit = useListData<PeoplePage>(
    buildListPath('org/people', { noUnit: 'true', limit: 50 }),
  );

  const current = view.hits.length ? view.hits[hit % view.hits.length] : null;
  const morePeople = allPeopleFor === peopleQuery;
  useEffect(() => {
    const id = current ?? selectedId;
    if (id) rowsRef.current.get(id)?.scrollIntoView?.({ block: 'nearest' });
  }, [current, selectedId]);

  const step = (by: number, pick: boolean) => {
    if (!view.hits.length) return;
    const next = (hit + by + view.hits.length) % view.hits.length;
    setHitAt({ key: hitKey, at: next });
    if (pick) onSelect(view.hits[next]);
  };
  const filterCount =
    Number(filters.archived) + Number(filters.noHead) + Number(filters.empty);
  const counts = useMemo(() => {
    let archived = 0;
    let noHead = 0;
    let empty = 0;
    for (const unit of tree.byId.values()) {
      if (!unit.active) archived += 1;
      if (lacksHead(unit)) noHead += 1;
      if (lacksPeople(tree, unit)) empty += 1;
    }
    return { archived, noHead, empty };
  }, [tree]);

  const lines = view.lines;
  const focusable =
    lines.find((line) => line.unit.id === selectedId)?.unit.id ??
    lines[0]?.unit.id;
  const setSizes = useMemo(() => {
    const sizes = new Map<string, { size: number; position: number }>();
    const byParent = new Map<string, string[]>();
    for (const line of lines) {
      const parent = parentOf(tree, line.unit.id) ?? '';
      byParent.set(parent, [...(byParent.get(parent) ?? []), line.unit.id]);
    }
    for (const ids of byParent.values())
      ids.forEach((id, index) =>
        sizes.set(id, { size: ids.length, position: index + 1 }),
      );
    return sizes;
  }, [lines, tree]);

  const toggle = (id: string, next: boolean) => {
    const copy = new Set(open);
    if (next) copy.add(id);
    else copy.delete(id);
    onOpen(copy);
  };
  const focusRow = (id: string | undefined | null) => {
    if (id) rowsRef.current.get(id)?.focus();
  };
  const onRowKey = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    const line = lines[index];
    if (!line || event.target !== event.currentTarget) return;
    const move = (to: number) => {
      event.preventDefault();
      focusRow(lines[Math.max(0, Math.min(lines.length - 1, to))]?.unit.id);
    };
    switch (event.key) {
      case 'ArrowDown':
        return move(index + 1);
      case 'ArrowUp':
        return move(index - 1);
      case 'Home':
        return move(0);
      case 'End':
        return move(lines.length - 1);
      case 'ArrowRight':
        event.preventDefault();
        if (line.hasChildren && !line.open) toggle(line.unit.id, true);
        else if (line.hasChildren) move(index + 1);
        return;
      case 'ArrowLeft':
        event.preventDefault();
        if (line.hasChildren && line.open && view.mode === 'browse')
          toggle(line.unit.id, false);
        else focusRow(parentOf(tree, line.unit.id));
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        pick(line.unit.id);
    }
  };

  // Dragging with a mouse: the top quarter of a row places the unit before it, the bottom quarter after it, the
  // middle inside it; a drop that would make a cycle is never offered.
  const clearTimer = () => {
    if (openTimerRef.current) window.clearTimeout(openTimerRef.current.timer);
    openTimerRef.current = undefined;
  };
  const endDrag = () => {
    clearTimer();
    setDragging(undefined);
    setTarget(undefined);
  };
  const over = (event: DragEvent<HTMLElement>, line: TreeLine | null) => {
    if (!dragging || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
    const id = line?.unit.id ?? null;
    let position: DropPosition = 'into';
    if (line) {
      const box = event.currentTarget.getBoundingClientRect();
      position = dropPositionAt(event.clientY - box.top, box.height);
      if (position === 'into' && !line.unit.effective) return;
    }
    if (!canDrop(tree, dragging, id, position)) {
      if (target?.id === id) setTarget(undefined);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (target?.id !== id || target.position !== position)
      setTarget({ id, position });
    if (line && position === 'into' && line.hasChildren && !line.open) {
      if (openTimerRef.current?.id !== line.unit.id) {
        clearTimer();
        openTimerRef.current = {
          id: line.unit.id,
          timer: window.setTimeout(
            () => toggle(line.unit.id, true),
            OPEN_DELAY_MS,
          ),
        };
      }
    } else clearTimer();
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const unit = event.dataTransfer.getData(DRAG_TYPE);
    const landing = target;
    endDrag();
    if (unit && landing && canDrop(tree, unit, landing.id, landing.position))
      onMove(unit, landing.id, landing.position);
  };
  const draggable = canDrag && view.mode === 'browse';

  const hits = people.data?.data ?? [];
  const peopleShown = morePeople ? hits : hits.slice(0, PEOPLE_SHOWN);
  const noUnitCount = noUnit.data?.data.length;

  const what =
    view.mode === 'search'
      ? 'match'
      : filters.noHead && filters.empty
        ? 'noHeadOrEmpty'
        : filters.noHead
          ? 'noHead'
          : 'empty';
  const hitBar =
    view.mode === 'browse' ? undefined : (
      <div
        className='flex h-7 items-center gap-1 text-xs text-muted-foreground'
        aria-live='polite'
      >
        <span className='min-w-0 flex-1 truncate tabular-nums'>
          {view.hits.length
            ? t(`org.tree.hits.${what}`, {
                at: (hit % view.hits.length) + 1,
                count: view.hits.length,
              })
            : t(`org.tree.noHits.${what}`)}
        </span>
        {view.hits.length > 1 ? (
          <>
            <Button
              variant='ghost'
              size='icon-xs'
              aria-label={t('org.tree.previousHit')}
              title={t('org.tree.previousHit')}
              onClick={() => step(-1, true)}
            >
              <ChevronUpIcon />
            </Button>
            <Button
              variant='ghost'
              size='icon-xs'
              aria-label={t('org.tree.nextHit')}
              title={t('org.tree.nextHit')}
              onClick={() => step(1, true)}
            >
              <ChevronDownIcon />
            </Button>
          </>
        ) : null}
        {view.mode === 'filter' ? (
          <Button
            variant='ghost'
            size='xs'
            onClick={() =>
              onFilters({ ...filters, noHead: false, empty: false })
            }
          >
            {t('org.tree.clearFilters')}
          </Button>
        ) : null}
      </div>
    );

  return (
    // ↑ ↓ and Enter in the search box move between the matches; the box is the pattern's, so they are caught here.
    <div
      className='flex min-h-0 flex-1 flex-col'
      onKeyDown={(event) => {
        const box = (event.target as HTMLElement).closest?.(
          '[data-list-pane] [data-list-detail-search]',
        );
        if (!box || view.mode === 'browse' || !view.hits.length) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          step(event.key === 'ArrowDown' ? 1 : -1, false);
        } else if (event.key === 'Enter' && current) {
          event.preventDefault();
          pick(current);
        }
      }}
    >
      <ListPane
        label={t('org.tree.label')}
        search={{
          value: search,
          onSearch,
          label: t('org.tree.search'),
          // The tree's head holds three buttons beside the box; the full label fits nowhere near its 240px floor.
          placeholder: t('org.tree.searchShort'),
          debounceMs: 150,
        }}
        filter={
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant={filterCount ? 'secondary' : 'ghost'}
                  size='icon-sm'
                  className='relative size-8'
                  aria-label={
                    filterCount
                      ? t('org.tree.filterOn', { count: filterCount })
                      : t('org.tree.filter')
                  }
                  title={t('org.tree.filter')}
                />
              }
            >
              <ListFilterIcon />
              {filterCount ? (
                <span
                  aria-hidden
                  className='absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground tabular-nums'
                >
                  {filterCount}
                </span>
              ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-64'>
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('org.tree.showGroup')}</DropdownMenuLabel>
                <DropdownMenuCheckboxItem
                  checked={filters.archived}
                  onCheckedChange={(checked) =>
                    onFilters({ ...filters, archived: checked === true })
                  }
                >
                  <span className='flex-1'>{t('org.tree.filterArchived')}</span>
                  <span className='text-xs text-muted-foreground tabular-nums'>
                    {counts.archived}
                  </span>
                </DropdownMenuCheckboxItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('org.tree.onlyGroup')}</DropdownMenuLabel>
                <DropdownMenuCheckboxItem
                  checked={filters.noHead}
                  onCheckedChange={(checked) =>
                    onFilters({ ...filters, noHead: checked === true })
                  }
                >
                  <span className='flex-1'>{t('org.tree.filterNoHead')}</span>
                  <span className='text-xs text-muted-foreground tabular-nums'>
                    {counts.noHead}
                  </span>
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={filters.empty}
                  onCheckedChange={(checked) =>
                    onFilters({ ...filters, empty: checked === true })
                  }
                >
                  <span className='flex-1'>{t('org.tree.filterEmpty')}</span>
                  <span className='text-xs text-muted-foreground tabular-nums'>
                    {counts.empty}
                  </span>
                </DropdownMenuCheckboxItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon-sm'
                  className='size-8'
                  aria-label={t('org.tree.menu')}
                  title={t('org.tree.menu')}
                />
              }
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-56'>
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => onOpen(openToDepth(tree, 1))}>
                  {t('org.tree.openLevel1')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onOpen(openToDepth(tree, 2))}>
                  {t('org.tree.openLevel2')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onOpen(openToDepth(tree, Infinity))}
                >
                  {t('org.tree.expandAll')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onOpen(new Set())}>
                  {t('org.tree.collapseAll')}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  onChart();
                  closeList();
                }}
              >
                <WorkflowIcon />
                {t('org.tree.wholeChart')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        create={{
          label: t('org.tree.create'),
          onClick: onCreate,
          disabled: !canEdit,
          disabledReason: t('org.readOnly.hint'),
        }}
        below={hitBar}
        footer={
          <ListRow
            asItem={false}
            tile={
              <IconTile
                icon={UserRoundIcon}
                tone='slate'
                size={24}
                className='size-5 [&_svg]:size-3'
              />
            }
            label={t('org.noUnit.title')}
            count={noUnitCount}
            countLabel={
              noUnitCount === undefined
                ? undefined
                : noUnit.data?.meta?.hasMore
                  ? t('org.noUnit.countMore', { count: noUnitCount })
                  : t('org.noUnit.count', { count: noUnitCount })
            }
            active={noUnitSelected}
            onSelect={onNoUnit}
          />
        }
      >
        {lines.length ? (
          <li className='list-none'>
            {/* ui-component-exception: the ARIA tree; shadcn has no tree primitive. */}
            <div
              role='tree'
              aria-label={t('org.tree.label')}
              className='flex flex-col'
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node))
                  setTarget(undefined);
              }}
            >
              {lines.map((line, index) => {
                const { unit } = line;
                const landing =
                  target && target.id === unit.id ? target.position : undefined;
                const place = setSizes.get(unit.id);
                return (
                  <TreeRow
                    key={unit.id}
                    line={line}
                    tone={unitTone(tree, unit.id)}
                    search={view.mode === 'search' ? search : ''}
                    selected={unit.id === selectedId}
                    current={unit.id === current}
                    tabIndex={unit.id === focusable ? 0 : -1}
                    rowRef={(node) => {
                      if (node) rowsRef.current.set(unit.id, node);
                      else rowsRef.current.delete(unit.id);
                    }}
                    setSize={place?.size ?? 1}
                    position={place?.position ?? 1}
                    total={totalMembers(tree, unit.id)}
                    draggable={draggable}
                    dragging={dragging === unit.id}
                    landing={landing}
                    onSelect={() => pick(unit.id)}
                    onToggle={() => toggle(unit.id, !line.open)}
                    onKeyDown={(event) => onRowKey(event, index)}
                    dragHandlers={
                      draggable
                        ? {
                            onDragStart: (event) => {
                              event.dataTransfer.setData(DRAG_TYPE, unit.id);
                              event.dataTransfer.effectAllowed = 'move';
                              setDragging(unit.id);
                            },
                            onDragEnd: endDrag,
                            onDragOver: (event) => over(event, line),
                            onDrop: drop,
                          }
                        : undefined
                    }
                  >
                    {landing === 'before' || landing === 'after' ? (
                      <span
                        aria-hidden
                        data-slot='org-drop-line'
                        className={cn(
                          'pointer-events-none absolute right-1 h-0.5 bg-primary',
                          landing === 'before' ? '-top-px' : '-bottom-px',
                        )}
                        style={{ left: `${line.depth * TREE_INDENT + 24}px` }}
                      />
                    ) : null}
                  </TreeRow>
                );
              })}
            </div>
            {draggable && dragging ? (
              <div
                data-drop={target?.id === null || undefined}
                className='mt-1 rounded-md border border-dashed px-3 py-2 text-center text-xs text-muted-foreground data-drop:border-primary data-drop:bg-accent data-drop:text-foreground'
                onDragOver={(event) => over(event, null)}
                onDrop={drop}
              >
                {t('org.tree.dropRoot')}
              </div>
            ) : null}
          </li>
        ) : (
          <ListNoMatch
            action={
              <Button
                variant='outline'
                size='sm'
                onClick={() => {
                  onSearch('');
                  onFilters({ ...filters, noHead: false, empty: false });
                }}
              >
                {t('org.tree.clearFilters')}
              </Button>
            }
          >
            {t('org.tree.noMatch')}
          </ListNoMatch>
        )}
        {peopleQuery ? (
          <li className='mt-3 list-none'>
            <h3 className='px-2 pb-1 text-xs font-medium text-muted-foreground'>
              {people.data
                ? t('org.tree.peopleGroup', {
                    count: hits.length,
                    more: people.data.meta?.hasMore ? '+' : '',
                  })
                : t('org.tree.peopleGroupLoading')}
            </h3>
            {!people.data && !people.error ? (
              <div className='flex flex-col gap-1 px-2'>
                <Skeleton className='h-8 w-full' />
                <Skeleton className='h-8 w-full' />
              </div>
            ) : hits.length ? (
              <ul className='flex flex-col gap-0.5'>
                {peopleShown.map((person) => (
                  <li key={person.id}>
                    <PersonLine
                      person={person}
                      search={peopleQuery}
                      onOpen={() => {
                        onPerson(person);
                        closeList();
                      }}
                    />
                  </li>
                ))}
                {hits.length > peopleShown.length ? (
                  <li>
                    <Button
                      variant='link'
                      size='sm'
                      className='px-2'
                      onClick={() => setAllPeopleFor(peopleQuery)}
                    >
                      {t('org.tree.morePeople', {
                        count: hits.length - peopleShown.length,
                      })}
                    </Button>
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className='px-2 text-xs text-muted-foreground'>
                {people.error ? t('org.picker.failed') : t('org.tree.noPeople')}
              </p>
            )}
          </li>
        ) : null}
      </ListPane>
    </div>
  );
}

/** A person found by the tree's search: name, primary unit and the first two seats they hold. */
function PersonLine({
  person,
  search,
  onOpen,
}: {
  readonly person: PersonHit;
  readonly search: string;
  readonly onOpen: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const seats = person.positions.filter((seat) => seat.effective).slice(0, 2);
  return (
    <button
      type='button'
      data-list-row=''
      onClick={onOpen}
      className='flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
    >
      <PersonAvatar id={person.id} name={person.name} size={24} decorative />
      <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
        <span className='truncate'>
          <SearchHighlight text={person.name} query={search} />
          {person.disabled ? (
            <StatusBadge tone='danger' size='sm' className='ml-1.5'>
              {t('org.members.disabled')}
            </StatusBadge>
          ) : null}
        </span>
        <span className='flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground'>
          <span className='truncate'>
            {person.primaryUnit?.title ?? t('org.tree.personNoUnit')}
          </span>
          {seats.map((seat) => (
            <StatusBadge
              key={`${seat.unitId}:${seat.position}`}
              tone={seat.position === 'dispatcher' ? 'warning' : 'info'}
              size='sm'
              title={t('org.tree.seatAt', {
                position: t(`org.positions.names.${seat.position}`),
                unit: seat.unitTitle,
              })}
            >
              {seat.unitId === person.primaryUnit?.id
                ? t(`org.positions.names.${seat.position}`)
                : t('org.tree.seatShort', {
                    position: t(`org.positions.names.${seat.position}`),
                    unit: seat.unitTitle,
                  })}
            </StatusBadge>
          ))}
          {person.units.length > 1 ? (
            <span>
              {t('org.tree.moreUnits', { count: person.units.length - 1 })}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}
