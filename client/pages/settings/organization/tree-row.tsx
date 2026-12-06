import { useTranslation } from '@nocobase/i18n/client';
import {
  ArchiveIcon,
  Building2Icon,
  ChevronRight,
  TriangleAlertIcon,
} from 'lucide-react';
import type {
  DragEvent,
  KeyboardEvent,
  ReactElement,
  ReactNode,
  Ref,
} from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { SearchHighlight } from '#components/search-highlight';
import type { IdentityTone } from '#components/tone';

import type { DropPosition, TreeLine } from './model.js';

/** Indent per level (organization-ui.md, mục 5 "Cây"): 12px, so a seventh level still has room for a name at 272px. */
export const TREE_INDENT = 12;

/**
 * One line of the unit tree (organization-ui.md, mục 9: `TreeRow`, not the pattern's 40px `ListRow`): 32px high, 44px
 * under touch; the twisty, a 20px identity tile (an archive box for an archived unit), the name on one line cut with
 * "…", ⚠ when a unit in effect has no head, and one figure on the right, the people in the unit and below. The row is
 * an ARIA tree item; its keyboard and drag handlers come from the tree.
 */
export function TreeRow({
  line,
  tone,
  search,
  selected,
  current,
  tabIndex,
  rowRef,
  setSize,
  position,
  total,
  draggable,
  dragging,
  landing,
  onSelect,
  onToggle,
  onKeyDown,
  dragHandlers,
  children,
}: {
  readonly line: TreeLine;
  readonly tone: IdentityTone;
  /** Bolds what the search matched. */
  readonly search: string;
  readonly selected: boolean;
  /** The match ↑ ↓ points at. */
  readonly current: boolean;
  readonly tabIndex: 0 | -1;
  readonly rowRef: Ref<HTMLDivElement>;
  readonly setSize: number;
  readonly position: number;
  /** People in the unit and every unit below it, each once. */
  readonly total: number;
  readonly draggable: boolean;
  readonly dragging: boolean;
  readonly landing?: DropPosition;
  readonly onSelect: () => void;
  readonly onToggle: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  readonly dragHandlers?: {
    readonly onDragStart: (event: DragEvent<HTMLDivElement>) => void;
    readonly onDragEnd: () => void;
    readonly onDragOver: (event: DragEvent<HTMLDivElement>) => void;
    readonly onDrop: (event: DragEvent<HTMLDivElement>) => void;
  };
  /** The drop line, drawn by the tree. */
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { unit, depth } = line;
  const noHead = unit.effective && unit.head === null;
  const dim = line.match === false && search.trim() !== '' && !selected;
  const countLabel = t('org.tree.count', {
    total,
    direct: unit.memberCount,
  });
  return (
    <div
      ref={rowRef}
      role='treeitem'
      aria-level={depth + 1}
      aria-setsize={setSize}
      aria-posinset={position}
      aria-selected={selected}
      aria-expanded={line.hasChildren ? line.open : undefined}
      tabIndex={tabIndex}
      draggable={draggable}
      data-slot='org-tree-row'
      data-selected={selected || undefined}
      data-current={current || undefined}
      data-drop={landing}
      data-dragging={dragging || undefined}
      title={
        unit.active
          ? unit.title
          : t('org.tree.archivedTitle', { name: unit.title })
      }
      className={cn(
        'group/row relative flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-sm outline-none select-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11',
        'data-selected:bg-accent data-selected:font-medium data-selected:text-accent-foreground',
        'data-current:ring-2 data-current:ring-ring/60 data-current:ring-inset',
        'data-[drop=into]:ring-2 data-[drop=into]:ring-ring data-[drop=into]:ring-inset',
        'data-dragging:opacity-50',
      )}
      style={{ paddingLeft: `${4 + depth * TREE_INDENT}px` }}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      {...dragHandlers}
    >
      {children}
      {/* ui-component-exception: the pointer twisty of a tree row; the keyboard opens and closes with ← →. */}
      <span
        aria-hidden
        className='relative flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted pointer-coarse:after:absolute pointer-coarse:after:-inset-3'
        onClick={(event) => {
          if (!line.hasChildren) return;
          event.stopPropagation();
          onToggle();
        }}
      >
        {line.hasChildren ? (
          <ChevronRight
            className={cn(
              'size-4 transition-transform motion-reduce:transition-none',
              line.open && 'rotate-90',
            )}
          />
        ) : null}
      </span>
      <IconTile
        icon={unit.active ? Building2Icon : ArchiveIcon}
        tone={unit.active ? tone : 'slate'}
        size={24}
        className='size-5 [&_svg]:size-3'
      />
      <span
        className={cn(
          'min-w-0 flex-1 leading-snug wrap-anywhere', // a name wraps whole (rule 22, wave 6b), never "…"
          !unit.active && 'text-muted-foreground',
          dim && 'text-muted-foreground',
          line.match && search.trim() !== '' && 'font-medium',
        )}
      >
        <SearchHighlight text={unit.title} query={search} />
      </span>
      {noHead ? (
        <TriangleAlertIcon
          className='size-3.5 shrink-0 text-(--status-warning)'
          aria-label={t('org.status.noHead')}
          role='img'
        />
      ) : null}
      <span
        className='min-w-6 shrink-0 text-right text-xs text-muted-foreground tabular-nums'
        title={countLabel}
      >
        <span aria-hidden>{total || '–'}</span>
        <span className='sr-only'>{countLabel}</span>
      </span>
    </div>
  );
}
