import { useTranslation } from '@nocobase/i18n/client';
import { Building2Icon, ChevronRight, UsersRoundIcon } from 'lucide-react';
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
import { PersonAvatar } from '#components/person-avatar';
import { SearchHighlight } from '#components/search-highlight';
import { StatusBadge } from '#components/status-badge';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

import {
  canDrop,
  dropPositionAt,
  parentOf,
  totalMembers,
  unitTone,
  type DropPosition,
  type OrgTree,
  type OrgUnitRow,
} from './model.js';
import type { UnitActions } from './unit-actions.js';
import { UnitMenu } from './unit-menu.js';

interface FlatRow {
  readonly unit: OrgUnitRow;
  readonly level: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly setSize: number;
  readonly position: number;
  /** For each level above, whether a line continues past this row (a later sibling exists at that level). */
  readonly rails: readonly boolean[];
  readonly last: boolean;
}

/** The dragged unit travels in this type so a drop of anything else is ignored. */
const DRAG_TYPE = 'application/x-erp2-org-unit';
/** Holding a dragged unit over a folded row this long opens it (Atlassian's tree guidance). */
const OPEN_DELAY_MS = 600;
const INDENT = 18;

/**
 * The unit tree (Organization redo 2026-11-21): an ARIA tree with roving focus, arrow keys, Home, End, Enter, and
 * Shift+F10 or the Menu key for the row's menu (the "⋮" itself stays out of the Tab order, APG tree pattern). Each row
 * shows the block's colour tile, name, code, head or a "No head" status, and the direct member count with the count
 * including sub-units in its description (UX review F13).
 *
 * Dragging (F11): the top quarter of a row places the unit before it, the bottom quarter after it, the middle inside
 * it; a primary line or a ring on all four sides shows which. A drop that would make a cycle is never offered.
 */
export function UnitTree({
  tree,
  visible,
  selected,
  search,
  collapsed,
  onToggle,
  onSelect,
  canMove,
  actions,
  compact = false,
}: {
  readonly tree: OrgTree;
  /** Units to show, or undefined for all. */
  readonly visible?: ReadonlySet<string>;
  readonly selected?: string;
  /** The search, to bold what matched; a search also opens every branch leading to a match. */
  readonly search: string;
  readonly collapsed: ReadonlySet<string>;
  readonly onToggle: (id: string, open: boolean) => void;
  readonly onSelect: (id: string) => void;
  /** Dragging is offered with the edit permission and no search running. */
  readonly canMove: boolean;
  readonly actions: UnitActions;
  /** A phone: shallower indent so a deep tree keeps its names readable (mobile.md M5.4). */
  readonly compact?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState<string>();
  const [target, setTarget] = useState<{
    id: string | null;
    position: DropPosition;
  }>();
  const [menuFor, setMenuFor] = useState<string>();
  const itemsRef = useRef(new Map<string, HTMLDivElement>());
  const openTimerRef = useRef<{ id: string; timer: number }>(undefined);
  const searching = search.trim().length > 0;

  const rows = useMemo(() => {
    const flat: FlatRow[] = [];
    const walk = (parent: string, level: number, rails: boolean[]) => {
      const kids = (tree.children.get(parent) ?? []).filter(
        (unit) => !visible || visible.has(unit.id),
      );
      kids.forEach((unit, index) => {
        const grandKids = (tree.children.get(unit.id) ?? []).filter(
          (child) => !visible || visible.has(child.id),
        );
        const expanded = searching || !collapsed.has(unit.id);
        const last = index === kids.length - 1;
        flat.push({
          unit,
          level,
          hasChildren: grandKids.length > 0,
          expanded,
          setSize: kids.length,
          position: index + 1,
          rails,
          last,
        });
        if (expanded && grandKids.length)
          walk(unit.id, level + 1, [...rails, !last]);
      });
    };
    walk('', 1, []);
    return flat;
  }, [collapsed, searching, tree, visible]);

  const focusable =
    rows.find((row) => row.unit.id === selected)?.unit.id ?? rows[0]?.unit.id;
  // Keep the selected row in view when it changes from elsewhere (a chart card, a link, a created unit).
  useEffect(() => {
    if (selected)
      itemsRef.current.get(selected)?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);

  const focus = (id: string | undefined) => {
    if (id) itemsRef.current.get(id)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const row = rows[index];
    if (!row || event.target !== event.currentTarget) return;
    const move = (to: number) => {
      event.preventDefault();
      focus(rows[Math.max(0, Math.min(rows.length - 1, to))]?.unit.id);
    };
    if (
      event.key === 'ContextMenu' ||
      (event.key === 'F10' && event.shiftKey)
    ) {
      event.preventDefault();
      setMenuFor(row.unit.id);
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        return move(index + 1);
      case 'ArrowUp':
        return move(index - 1);
      case 'Home':
        return move(0);
      case 'End':
        return move(rows.length - 1);
      case 'ArrowRight':
        event.preventDefault();
        if (row.hasChildren && !row.expanded) onToggle(row.unit.id, true);
        else if (row.hasChildren) move(index + 1);
        return;
      case 'ArrowLeft':
        event.preventDefault();
        if (row.hasChildren && row.expanded && !searching)
          onToggle(row.unit.id, false);
        else focus(parentOf(tree, row.unit.id) ?? undefined);
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        onSelect(row.unit.id);
    }
  };

  const clearOpenTimer = () => {
    if (openTimerRef.current) window.clearTimeout(openTimerRef.current.timer);
    openTimerRef.current = undefined;
  };
  const endDrag = () => {
    clearOpenTimer();
    setDragging(undefined);
    setTarget(undefined);
  };
  const over = (event: DragEvent, row: FlatRow | null) => {
    if (!dragging || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
    const id = row?.unit.id ?? null;
    let position: DropPosition = 'into';
    if (row) {
      const box = event.currentTarget.getBoundingClientRect();
      position = dropPositionAt(event.clientY - box.top, box.height);
      // An archived unit takes nothing inside it; a sibling next to it is still fine.
      if (position === 'into' && !row.unit.effective) return;
    }
    if (!canDrop(tree, dragging, id, position)) {
      if (target?.id === id) setTarget(undefined);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (target?.id !== id || target.position !== position)
      setTarget({ id, position });
    // Hovering inside a folded row opens it, so a unit can be dropped deep in the tree.
    if (row && position === 'into' && row.hasChildren && !row.expanded) {
      if (openTimerRef.current?.id !== row.unit.id) {
        clearOpenTimer();
        openTimerRef.current = {
          id: row.unit.id,
          timer: window.setTimeout(
            () => onToggle(row.unit.id, true),
            OPEN_DELAY_MS,
          ),
        };
      }
    } else clearOpenTimer();
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    const unit = event.dataTransfer.getData(DRAG_TYPE);
    const landing = target;
    endDrag();
    if (unit && landing && canDrop(tree, unit, landing.id, landing.position))
      actions.move(unit, landing.id, landing.position);
  };

  const indent = compact ? 12 : INDENT;
  return (
    <div className='flex flex-col gap-1'>
      {/* ui-component-exception: the ARIA tree container; shadcn has no tree primitive. */}
      <div
        role='tree'
        aria-label={t('org.tree.label')}
        className='flex flex-col'
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node))
            setTarget(undefined);
        }}
      >
        {rows.map((row, index) => {
          const { unit } = row;
          const isSelected = unit.id === selected;
          const tone = unitTone(tree, unit.id);
          const total = totalMembers(tree, unit.id);
          const describedBy = `org-tree-${index}-facts`;
          const landing =
            target && target.id === unit.id ? target.position : undefined;
          const menu = actions.menuFor(unit);
          const left = (row.level - 1) * indent;
          return (
            // ui-component-exception: an ARIA tree item; shadcn has no tree primitive and the row carries roving focus.
            <div
              key={unit.id}
              ref={(node) => {
                if (node) itemsRef.current.set(unit.id, node);
                else itemsRef.current.delete(unit.id);
              }}
              role='treeitem'
              aria-level={row.level}
              aria-setsize={row.setSize}
              aria-posinset={row.position}
              aria-selected={isSelected}
              aria-expanded={row.hasChildren ? row.expanded : undefined}
              aria-describedby={describedBy}
              aria-haspopup={menu.length ? 'menu' : undefined}
              aria-keyshortcuts={menu.length ? 'Shift+F10' : undefined}
              tabIndex={unit.id === focusable ? 0 : -1}
              draggable={canMove}
              data-slot='org-tree-item'
              data-selected={isSelected || undefined}
              data-drop={landing}
              data-dragging={dragging === unit.id || undefined}
              className={cn(
                'group/row relative flex min-h-11 cursor-pointer items-center gap-2 rounded-md py-1 pr-1 text-sm outline-none select-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50',
                'data-selected:bg-accent data-selected:text-accent-foreground',
                'data-[drop=into]:ring-2 data-[drop=into]:ring-ring data-[drop=into]:ring-inset',
                'data-dragging:opacity-50',
              )}
              style={{ paddingLeft: `${left + 2}px` }}
              onClick={() => onSelect(unit.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              onDragStart={(event) => {
                event.dataTransfer.setData(DRAG_TYPE, unit.id);
                event.dataTransfer.effectAllowed = 'move';
                setDragging(unit.id);
              }}
              onDragEnd={endDrag}
              onDragOver={(event) => over(event, row)}
              onDrop={drop}
            >
              {/* Guide lines between levels, as ERPNext's tree: layout lines, not a card border. */}
              {row.rails.map((continues, depth) =>
                continues && depth > 0 ? (
                  <span
                    // Rails are positional; the depth is their identity.
                    // eslint-disable-next-line @eslint-react/no-array-index-key
                    key={depth}
                    aria-hidden
                    className='pointer-events-none absolute inset-y-0 w-px bg-border'
                    style={{ left: `${(depth - 1) * indent + 12}px` }}
                  />
                ) : null,
              )}
              {row.level > 1 ? (
                <>
                  <span
                    aria-hidden
                    className={cn(
                      'pointer-events-none absolute top-0 w-px bg-border',
                      row.last ? 'h-1/2' : 'h-full',
                    )}
                    style={{ left: `${(row.level - 2) * indent + 12}px` }}
                  />
                  <span
                    aria-hidden
                    className='pointer-events-none absolute top-1/2 h-px bg-border'
                    style={{
                      left: `${(row.level - 2) * indent + 12}px`,
                      width: `${indent - 8}px`,
                    }}
                  />
                </>
              ) : null}
              {landing === 'before' || landing === 'after' ? (
                <span
                  aria-hidden
                  data-slot='org-drop-line'
                  className={cn(
                    'pointer-events-none absolute right-1 h-0.5 rounded-full bg-primary',
                    landing === 'before' ? '-top-px' : '-bottom-px',
                  )}
                  style={{ left: `${left + 24}px` }}
                >
                  <span className='absolute -top-[3px] -left-1.5 size-2 rounded-full border-2 border-primary bg-card' />
                </span>
              ) : null}
              {/* ui-component-exception: the pointer twisty of a tree row; keyboard users open and close with the arrows. */}
              <span
                aria-hidden
                className='relative z-[1] flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted pointer-coarse:after:absolute pointer-coarse:after:-inset-3'
                onClick={(event) => {
                  if (!row.hasChildren || searching) return;
                  event.stopPropagation();
                  onToggle(unit.id, !row.expanded);
                }}
              >
                {row.hasChildren ? (
                  <ChevronRight
                    className={cn(
                      'size-4 transition-transform motion-reduce:transition-none',
                      row.expanded && 'rotate-90',
                    )}
                  />
                ) : null}
              </span>
              <IconTile
                icon={Building2Icon}
                tone={tone}
                size={24}
                className={cn(!unit.effective && 'opacity-60')}
              />
              <span className='flex min-w-0 flex-1 flex-col'>
                <span
                  className={cn(
                    'line-clamp-2 leading-5 break-words',
                    row.level === 1 ? 'font-semibold' : 'font-medium',
                    !unit.effective &&
                      'text-muted-foreground line-through decoration-muted-foreground/40',
                  )}
                  title={unit.title}
                >
                  <SearchHighlight text={unit.title} query={search} />
                </span>
                <span
                  id={describedBy}
                  className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 text-muted-foreground'
                >
                  <span className='min-w-0 font-mono break-all'>
                    <SearchHighlight text={unit.id} query={search} />
                  </span>
                  {!unit.effective ? (
                    <StatusBadge tone='neutral' size='sm' className='shrink-0'>
                      {t('org.status.archived')}
                    </StatusBadge>
                  ) : unit.head ? (
                    <span className='min-w-0'>
                      {t('org.tree.headName', { name: unit.head.name })}
                    </span>
                  ) : (
                    <StatusBadge tone='warning' size='sm' className='shrink-0'>
                      {t('org.status.noHead')}
                    </StatusBadge>
                  )}
                  <span className='sr-only'>
                    {t('org.tree.facts', { direct: unit.memberCount, total })}
                  </span>
                </span>
              </span>
              {unit.head ? (
                <PersonAvatar
                  id={unit.head.id}
                  name={unit.head.name}
                  size={24}
                  decorative
                />
              ) : null}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <span
                      aria-hidden
                      className='inline-flex min-w-9 shrink-0 items-center justify-end gap-1 text-xs text-muted-foreground tabular-nums'
                    />
                  }
                >
                  <UsersRoundIcon className='size-3.5' />
                  {unit.memberCount}
                </TooltipTrigger>
                <TooltipContent>
                  {t('org.tree.facts', { direct: unit.memberCount, total })}
                </TooltipContent>
              </Tooltip>
              <UnitMenu
                label={t('org.actions.menuFor', { name: unit.title })}
                actions={menu}
                focusable={false}
                open={menuFor === unit.id}
                onOpenChange={(open) => setMenuFor(open ? unit.id : undefined)}
                returnFocus={() => itemsRef.current.get(unit.id) ?? true}
                className={cn(
                  'opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-data-selected/row:opacity-100 pointer-coarse:opacity-100',
                  menuFor === unit.id && 'opacity-100',
                )}
              />
            </div>
          );
        })}
      </div>
      {canMove && dragging ? (
        <div
          data-drop={target?.id === null || undefined}
          className='rounded-md border border-dashed px-3 py-2 text-center text-sm text-muted-foreground data-drop:border-primary data-drop:bg-primary/10 data-drop:text-foreground'
          onDragOver={(event) => over(event, null)}
          onDrop={drop}
        >
          {t('org.tree.dropRoot')}
        </div>
      ) : null}
    </div>
  );
}
