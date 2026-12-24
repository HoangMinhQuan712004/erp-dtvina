/**
 * The tree on the left of Tổ chức (mocks `mau-to-chuc-5/tc-*`): a search that opens the branches with a hit, "open all"
 * and "fold all", the people in no unit as the first line, one line per unit (arrow, picture and colour of its own,
 * name, who heads it, how many people the branch holds) and the archived units last behind a fold. A person dragged
 * from the screen lands on a line; a unit dragged by a mouse lands before, after or into another (the old tree's way).
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  SearchIcon,
  TriangleAlertIcon,
  UserRoundXIcon,
  UsersIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import {
  ancestorsOf,
  canDrop,
  dropPositionAt,
  type DropPosition,
  type OrgTree,
  type OrgUnitRow,
} from '../model.js';
import { fold, unitsUnder, type GridUnit } from './data.js';
import { iconOfUnit, toneOfUnit, useOrgScreen } from './model.js';
import { DRAG_TYPE } from './drag.js';

/** A dragged unit travels in this type, so a drop of anything else on a line is ignored by the unit handlers. */
const UNIT_DRAG = 'application/x-erp-org-unit';
const OPEN_KEY = 'org.tree.open';
const ARCHIVED_KEY = 'org.tree.archived';

const read = (key: string): string[] | null => {
  try {
    const stored = window.localStorage.getItem(key);
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* A browser without storage forgets the folds. */
  }
};

export interface OrgTreeProps {
  readonly selectedId: string | null;
  readonly noUnitSelected: boolean;
  readonly onSelect: (unitId: string) => void;
  readonly onNoUnit: () => void;
  readonly search: string;
  readonly onSearch: (value: string) => void;
  /** The stored tree: archived units, and the rules of dropping a unit. */
  readonly tree: OrgTree;
  readonly archived: readonly OrgUnitRow[];
  readonly canMove: boolean;
  readonly onMove: (
    unitId: string,
    target: string | null,
    position: DropPosition,
  ) => void;
  /** A phone: bigger rows, no mouse hints. */
  readonly phone: boolean;
}

export function OrgTreePane({
  selectedId,
  noUnitSelected,
  onSelect,
  onNoUnit,
  search,
  onSearch,
  tree,
  archived,
  canMove,
  onMove,
  phone,
}: OrgTreeProps): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, push } = useOrgScreen();
  const needle = fold(search.trim());
  const roots = useMemo(() => unitsUnder(grid.units, null), [grid.units]);

  // Everyone in a unit and under it, each once; the line's number.
  const branch = useMemo(() => {
    const sets = new Map<string, Set<string>>();
    const walk = (unit: GridUnit): Set<string> => {
      const found = new Set<string>(draft.units.get(unit.id)?.members ?? []);
      for (const child of unitsUnder(grid.units, unit.id))
        for (const id of walk(child)) found.add(id);
      sets.set(unit.id, found);
      return found;
    };
    for (const unit of roots) walk(unit);
    return sets;
  }, [draft, grid.units, roots]);

  // The people in no unit.
  const free = useMemo(() => {
    const inUnits = new Set(
      [...draft.units.values()].flatMap((unit) => [...unit.members]),
    );
    return [...users.values()].filter(
      (user) => !user.disabled && !inUnits.has(user.id),
    ).length;
  }, [draft, users]);

  // A search keeps the units that match by name, or hold a person who does, and what stands above them.
  const hit = useMemo(() => {
    const own = new Map<string, string[]>();
    const below = new Set<string>();
    const shown = new Set<string>();
    if (!needle) return { own, below, shown, active: false };
    const byId = new Map(grid.units.map((unit) => [unit.id, unit]));
    for (const unit of grid.units) {
      const people = [...(draft.units.get(unit.id)?.members ?? [])]
        .map((id) => users.get(id)?.name ?? '')
        .filter((name) => name && fold(name).includes(needle));
      const named = fold(unit.title).includes(needle);
      if (!named && !people.length) continue;
      own.set(unit.id, named ? [] : people);
      shown.add(unit.id);
      const seen = new Set<string>([unit.id]);
      for (
        let parent = byId.get(unit.id)?.parentId;
        parent && byId.has(parent) && !seen.has(parent);
        parent = byId.get(parent)?.parentId
      ) {
        seen.add(parent);
        below.add(parent);
        shown.add(parent);
      }
    }
    return { own, below, shown, active: true };
  }, [needle, grid.units, draft, users]);

  // Which branches are open: remembered in the browser. The line of a unit that gets chosen (from the chart, a link or
  // the address) is made reachable by opening what stands above it, once, as the choice changes: folding a branch by
  // hand afterwards is not undone. With nothing remembered yet, the chosen unit's own branch is open too.
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(read(OPEN_KEY) ?? []),
  );
  const fresh = useMemo(() => read(OPEN_KEY) === null, []);
  const [seen, setSeen] = useState<string | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(
    () => read(ARCHIVED_KEY)?.[0] === '1',
  );
  // The key changes with the choice and with where the chosen unit stands (a move written to the server).
  const place = selectedId
    ? `${selectedId}|${ancestorsOf(tree, selectedId).join('/')}`
    : null;
  if (selectedId && place !== seen) {
    setSeen(place);
    const chain = [
      ...ancestorsOf(tree, selectedId),
      ...(fresh && seen === null ? [selectedId] : []),
    ];
    if (chain.some((id) => !open.has(id)))
      setOpen(new Set([...open, ...chain]));
  }
  const remember = useCallback((next: ReadonlySet<string>) => {
    setOpen(next);
    write(OPEN_KEY, [...next]);
  }, []);

  // The chosen line stays in view when the choice comes from elsewhere (a link, the chart, a team in the overview).
  useEffect(() => {
    if (!selectedId) return;
    const line = document.querySelector<HTMLElement>(
      `[data-unit="${CSS.escape(selectedId)}"]`,
    );
    line?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, place]);

  const parents = grid.units.filter(
    (unit) => unitsUnder(grid.units, unit.id).length,
  );
  const isOpen = (unit: GridUnit) =>
    hit.active ? hit.below.has(unit.id) : open.has(unit.id);
  const toggle = (unitId: string) => {
    const next = new Set(open);
    if (!next.delete(unitId)) next.add(unitId);
    remember(next);
  };

  const [over, setOver] = useState<{
    readonly id: string;
    readonly position: DropPosition | 'person';
  } | null>(null);
  const dragging = useRef<string | null>(null);

  const row = (unit: GridUnit, depth: number): ReactElement[] => {
    if (hit.active && !hit.shown.has(unit.id)) return [];
    const children = unitsUnder(grid.units, unit.id);
    const own = draft.units.get(unit.id);
    const headName = own?.head ? users.get(own.head)?.name : undefined;
    const names = hit.own.get(unit.id) ?? [];
    const selected = !noUnitSelected && selectedId === unit.id;
    const landing = over?.id === unit.id ? over.position : undefined;
    const lines = children.length ? isOpen(unit) : false;
    const top = depth === 0;
    const lineProps = {
      onDragOver: (event: DragEvent<HTMLDivElement>) => {
        const types = event.dataTransfer.types;
        if (grid.can.edit && types.includes(DRAG_TYPE)) {
          event.preventDefault();
          event.stopPropagation();
          setOver({ id: unit.id, position: 'person' });
          return;
        }
        if (canMove && types.includes(UNIT_DRAG) && dragging.current) {
          const box = event.currentTarget.getBoundingClientRect();
          const position = dropPositionAt(event.clientY - box.top, box.height);
          if (!canDrop(tree, dragging.current, unit.id, position)) {
            setOver(null);
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          setOver({ id: unit.id, position });
        }
      },
      onDragLeave: (event: DragEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver((now) => (now?.id === unit.id ? null : now));
      },
      onDrop: (event: DragEvent<HTMLDivElement>) => {
        const person = event.dataTransfer.getData(DRAG_TYPE);
        const moved = dragging.current;
        setOver(null);
        if (person && grid.can.edit) {
          event.preventDefault();
          event.stopPropagation();
          const { userId, from } = JSON.parse(person) as {
            userId: string;
            from: string | null;
          };
          if (from !== unit.id)
            push({ kind: 'move', userId, from, to: unit.id });
          return;
        }
        if (canMove && moved && event.dataTransfer.types.includes(UNIT_DRAG)) {
          event.preventDefault();
          event.stopPropagation();
          const box = event.currentTarget.getBoundingClientRect();
          const position = dropPositionAt(event.clientY - box.top, box.height);
          if (canDrop(tree, moved, unit.id, position))
            onMove(moved, unit.id, position);
        }
      },
    };
    const self = (
      <div
        key={unit.id}
        data-unit={unit.id}
        data-selected={selected || undefined}
        data-drop={landing}
        draggable={canMove && !hit.active}
        onDragStart={(event) => {
          dragging.current = unit.id;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData(UNIT_DRAG, unit.id);
        }}
        onDragEnd={() => {
          dragging.current = null;
          setOver(null);
        }}
        {...lineProps}
        className={cn(
          'group relative flex shrink-0 items-center gap-2.5 rounded-[10px] pr-3 pl-1',
          top ? 'min-h-[49px]' : 'min-h-[44px]',
          phone && (top ? 'min-h-14' : 'min-h-[52px]'),
          'hover:bg-muted/60 data-selected:bg-primary/10',
          'data-[drop=person]:bg-(--status-success-background) data-[drop=person]:outline-2 data-[drop=person]:-outline-offset-2 data-[drop=person]:outline-dashed data-[drop=person]:outline-(--status-success)',
          'data-[drop=into]:bg-(--status-success-background) data-[drop=into]:outline-2 data-[drop=into]:-outline-offset-2 data-[drop=into]:outline-dashed data-[drop=into]:outline-(--status-success)',
          'data-[drop=before]:before:absolute data-[drop=before]:before:inset-x-1 data-[drop=before]:before:-top-px data-[drop=before]:before:h-0.5 data-[drop=before]:before:rounded data-[drop=before]:before:bg-primary',
          'data-[drop=after]:after:absolute data-[drop=after]:after:inset-x-1 data-[drop=after]:after:-bottom-px data-[drop=after]:after:h-0.5 data-[drop=after]:after:rounded data-[drop=after]:after:bg-primary',
        )}
      >
        {Array.from({ length: depth }, (_, level) => (
          <span
            key={level}
            aria-hidden
            className='-my-0.5 mr-0.5 w-[18px] shrink-0 self-stretch border-r-[1.5px] border-border'
          />
        ))}
        {children.length ? (
          <button
            type='button'
            aria-label={t(lines ? 'orgGrid.tree.fold' : 'orgGrid.tree.unfold', {
              unit: unit.title,
            })}
            aria-expanded={lines}
            className='grid size-[22px] shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:-mx-[11px] pointer-coarse:size-11'
            onClick={() => toggle(unit.id)}
          >
            {lines ? (
              <ChevronDownIcon aria-hidden className='size-4' />
            ) : (
              <ChevronRightIcon aria-hidden className='size-4' />
            )}
          </button>
        ) : (
          <span
            aria-hidden
            className={cn('shrink-0', top ? 'w-[22px]' : 'w-1')}
          />
        )}
        <button
          type='button'
          aria-current={selected ? 'true' : undefined}
          className='flex min-h-9 min-w-0 flex-1 items-center gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
          onClick={() => onSelect(unit.id)}
        >
          <IconTile
            icon={iconOfUnit(grid.units, unit.id)}
            tone={toneOfUnit(grid.units, unit.id)}
            size={top ? 32 : 24}
            className={
              top ? 'size-[34px] [&_svg]:size-[18px]' : 'size-7 [&_svg]:size-4'
            }
          />
          <span className='flex min-w-0 flex-1 flex-col leading-[1.28]'>
            <b
              className={cn(
                'truncate text-[15px] font-semibold max-lg:whitespace-normal',
                !top && 'font-medium',
                selected && 'text-primary',
              )}
            >
              {unit.title}
            </b>
            <span className='truncate text-[13px] text-muted-foreground'>
              {names.length ? (
                <span className='font-medium text-primary'>
                  {names.slice(0, 2).join(', ')}
                </span>
              ) : headName ? (
                headName
              ) : (
                <span className='inline-flex items-center gap-1 font-semibold text-(--status-warning)'>
                  <TriangleAlertIcon aria-hidden className='size-3.5' />
                  {t('orgGrid.tree.noHead')}
                </span>
              )}
            </span>
          </span>
          <span className='flex items-center gap-1 text-[14px] text-muted-foreground tabular-nums'>
            <UsersIcon aria-hidden className='size-3.5' />
            {branch.get(unit.id)?.size ?? 0}
          </span>
        </button>
      </div>
    );
    return [
      self,
      ...(lines ? children.flatMap((child) => row(child, depth + 1)) : []),
    ];
  };

  const rows = roots.flatMap((unit) => row(unit, 0));
  const noUnitOver = over?.id === 'none';
  const rowsArchived = archived.filter(
    (unit) => !needle || fold(unit.title).includes(needle),
  );

  return (
    <aside
      aria-label={t('org.tree.label')}
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
        phone ? 'bg-transparent' : 'rounded-[14px] border bg-card',
      )}
    >
      <div
        className={cn(
          'flex shrink-0 items-center gap-1.5',
          phone ? 'pb-0.5' : 'border-b p-3',
        )}
      >
        <label className='relative block min-w-0 flex-1'>
          <SearchIcon
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            className={cn('h-9 pl-9 pointer-coarse:h-11', phone && 'h-11')}
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={t('orgGrid.tree.search')}
            aria-label={t('orgGrid.tree.search')}
          />
        </label>
        <Button
          variant='outline'
          size='icon'
          className={cn(
            'size-9 shrink-0 !border-border !text-foreground pointer-coarse:size-11',
            phone && 'size-11',
          )}
          aria-label={t('orgGrid.tree.openAll')}
          title={t('orgGrid.tree.openAll')}
          onClick={() => remember(new Set(parents.map((unit) => unit.id)))}
        >
          <ChevronsUpDownIcon aria-hidden />
        </Button>
        <Button
          variant='outline'
          size='icon'
          className={cn(
            'size-9 shrink-0 !border-border !text-foreground pointer-coarse:size-11',
            phone && 'size-11',
          )}
          aria-label={t('orgGrid.tree.foldAll')}
          title={t('orgGrid.tree.foldAll')}
          onClick={() => remember(new Set())}
        >
          <ChevronsDownUpIcon aria-hidden />
        </Button>
      </div>
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain',
          phone ? 'pt-3 pb-3' : 'p-2.5',
        )}
      >
        {free ? (
          <div
            data-drop={noUnitOver ? 'person' : undefined}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
              event.preventDefault();
              setOver({ id: 'none', position: 'person' });
            }}
            onDragLeave={() => setOver(null)}
            onDrop={() => setOver(null)}
            className='mb-0.5 shrink-0'
          >
            <button
              type='button'
              aria-current={noUnitSelected ? 'true' : undefined}
              className={cn(
                'flex min-h-[49px] w-full items-center gap-2.5 rounded-[10px] bg-(--status-warning-background) pr-3 pl-[26px] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-14 max-lg:pl-3.5',
                noUnitSelected && 'ring-2 ring-(--status-warning)/60',
              )}
              onClick={onNoUnit}
            >
              <span className='grid size-[34px] shrink-0 place-items-center rounded-md bg-(--status-warning)/20 text-(--status-warning)'>
                <UserRoundXIcon aria-hidden className='size-[18px]' />
              </span>
              <span className='flex min-w-0 flex-1 flex-col leading-[1.28]'>
                <b className='truncate text-[15px] font-semibold'>
                  {t('orgGrid.noUnitTitle')}
                </b>
                <span className='truncate text-[13px] text-(--status-warning)'>
                  {t(
                    phone
                      ? 'orgGrid.tree.noUnitHintPhone'
                      : 'orgGrid.tree.noUnitHint',
                  )}
                </span>
              </span>
              <span className='grid h-5 min-w-5 place-items-center rounded-md bg-(--tone-orange) px-1 text-[13px] font-bold text-white tabular-nums'>
                {free}
              </span>
            </button>
          </div>
        ) : null}
        {rows}
        {!rows.length ? (
          <p className='px-3 py-4 text-sm text-muted-foreground'>
            {t('orgGrid.none')}
          </p>
        ) : null}
        {rowsArchived.length ? (
          <div className='mt-2 shrink-0 border-t pt-2'>
            <button
              type='button'
              aria-expanded={archivedOpen}
              className='flex min-h-9 w-full items-center gap-1.5 rounded-lg px-2 text-left text-sm font-medium text-muted-foreground hover:bg-muted/60 pointer-coarse:min-h-11'
              onClick={() => {
                write(ARCHIVED_KEY, [archivedOpen ? '0' : '1']);
                setArchivedOpen(!archivedOpen);
              }}
            >
              {archivedOpen ? (
                <ChevronDownIcon aria-hidden className='size-4' />
              ) : (
                <ChevronRightIcon aria-hidden className='size-4' />
              )}
              {t('orgGrid.tree.archived', { count: rowsArchived.length })}
            </button>
            {archivedOpen
              ? rowsArchived.map((unit) => (
                  <button
                    key={unit.id}
                    type='button'
                    data-unit={unit.id}
                    aria-current={selectedId === unit.id ? 'true' : undefined}
                    className={cn(
                      'flex min-h-10 w-full items-center gap-2 rounded-[10px] pr-3 pl-7 text-left text-[15px] text-muted-foreground hover:bg-muted/60 pointer-coarse:min-h-11',
                      !noUnitSelected &&
                        selectedId === unit.id &&
                        'bg-primary/10 text-primary',
                    )}
                    onClick={() => onSelect(unit.id)}
                  >
                    <span className='truncate'>{unit.title}</span>
                  </button>
                ))
              : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
