import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { Spinner } from '#components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

/**
 * What one row of a tree table says about itself. The rows of the table are the tree already flattened, in order: the
 * page keeps which branches are open and loaded, and hands the table the rows that show.
 */
export interface DataTableTreeRow {
  /**
   * `node` is a record, `skeleton` a row standing for a branch being read (only the tree column, a bar), `status` a row
   * that is not a record (a failed branch with its retry, a "see more"): only the tree column is drawn, from the
   * column's own cell, and the row is not clickable. A node by default.
   */
  readonly kind?: 'node' | 'skeleton' | 'status';
  /** How many levels below the roots, 0 for a root. */
  readonly depth: number;
  /** The row has children: it shows the open and close arrow. A row without them keeps the arrow's room. */
  readonly hasChildren?: boolean;
  readonly open?: boolean;
  /** Tinted for a moment, such as a search result or a record just added. */
  readonly tinted?: boolean;
  /** The row's name for the arrow's accessible name, such as "1121 Tiền gửi VND". */
  readonly label?: string;
}

/**
 * Tree rows (docs/design/accounting-ui.md, section 1; components.md, "Tree data is a DataTable"). `DataTable`'s
 * `tree` prop turns the table into a tree of rows: the column named `column` draws each row indented by its depth with
 * an arrow on the rows that have children, a row without them keeps the arrow's room so the names line up.
 * That column takes whatever room the other columns leave, so a name opened deep in the tree is not cut by a width
 * measured while only the roots showed.
 */
export interface DataTableTree<TData> {
  /** The id of the column drawn indented, with the arrow: the record's name. */
  readonly column: string;
  /**
   * What a record's row is. Reads only its argument (the table keeps one reading of it for all rows), so everything
   * that changes how a row looks, such as its being open or tinted, is part of the record the page gives the table.
   */
  readonly row: (original: TData) => DataTableTreeRow;
  /** The arrow, or the row itself for a host that makes its click do the same, opens or closes a row. */
  readonly onToggle: (original: TData) => void;
  /** The table's name for assistive technology, such as "Hệ thống tài khoản". */
  readonly label?: string;
  /**
   * A row to bring into view once it is drawn: `id` is its row id (`getRowId`), a new `nonce` scrolls again to the same
   * one.
   */
  readonly scrollTo?: { readonly id: string; readonly nonce: number };
  /** "Open all" and "Close all": two icon buttons on the toolbar when given; `busy` while the first works. */
  readonly onOpenAll?: () => void;
  readonly onCloseAll?: () => void;
  readonly busy?: boolean;
  /** Both buttons wait, such as while the roots are still being read. */
  readonly disabled?: boolean;
}

/** What each body row gets of the tree mode: one object for the table's life, so memoised rows stay still. */
export interface TreeBridge<TData> {
  readonly column: string;
  readonly info: (original: TData) => DataTableTreeRow;
  readonly toggle: (original: TData) => void;
}

/** One level of indent, in rem: the arrow's room and a little more, so a child reads as the arrow's neighbour. */
const LEVEL = 1.25;

/** The tree column's content: indent by depth, the arrow or its room, then the page's cell. */
export function TreeCell({
  info,
  onToggle,
  children,
}: {
  readonly info: DataTableTreeRow;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const name = info.label ?? '';
  return (
    <div data-slot='data-table-tree-cell' className='flex min-w-0 items-center'>
      <span
        aria-hidden
        className='shrink-0'
        style={{ width: `${info.depth * LEVEL}rem` }}
      />
      {info.hasChildren ? (
        <button
          type='button'
          tabIndex={-1}
          data-slot='data-table-tree-toggle'
          aria-label={t(
            info.open ? 'dataTable.tree.collapse' : 'dataTable.tree.expand',
            { name },
          )}
          // No `aria-expanded` here: the row carries it, and the table's row style tints a row that holds one.
          className='-my-0.5 -ml-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:-my-2.5 pointer-coarse:size-11'
          onClick={(event) => {
            event.stopPropagation();
            onToggle();
          }}
        >
          {info.open ? (
            <ChevronDownIcon aria-hidden className='size-4' />
          ) : (
            <ChevronRightIcon aria-hidden className='size-4' />
          )}
        </button>
      ) : (
        <span
          aria-hidden
          className='-my-0.5 -ml-1 size-7 shrink-0 pointer-coarse:my-0 pointer-coarse:size-4'
        />
      )}
      {/* The name wraps (rule 22) instead of running past the column line: a cell's own nowrap is not inherited here. */}
      <div className='min-w-0 flex-1 wrap-anywhere whitespace-normal'>
        {children}
      </div>
    </div>
  );
}

/** The placeholder row of a branch being read: the tree column's indent and a bar. */
export function TreeSkeleton({
  info,
}: {
  readonly info: DataTableTreeRow;
}): ReactElement {
  return (
    <div data-slot='data-table-tree-cell' className='flex items-center'>
      <span
        aria-hidden
        className='shrink-0'
        style={{ width: `${info.depth * LEVEL + 1.5}rem` }}
      />
      <Skeleton className='h-4 w-1/3 max-w-72' />
    </div>
  );
}

/**
 * "Open all" and "Close all" as two icon buttons on the toolbar, after the host's own controls (so after a catalog's
 * "Cây | Bảng" switch). Not in the name column's heading: there they read as a sort arrow and a close mark, and an
 * action does not belong in a heading (owner, 2026-11-28). They are there only while the rows are a tree, where a flat
 * table has its sort box. Same height and border as the buttons beside them; each has a tooltip and an accessible
 * name; under a finger 44px.
 */
export function TreeToolbarButtons<TData>({
  tree,
}: {
  readonly tree: DataTableTree<TData>;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!tree.onOpenAll && !tree.onCloseAll) return null;
  const open = t(
    tree.busy ? 'dataTable.tree.opening' : 'dataTable.tree.openAll',
  );
  const close = t('dataTable.tree.closeAll');
  return (
    <span
      data-slot='data-table-tree-buttons'
      role='group'
      aria-label={tree.label}
      className='inline-flex shrink-0 items-center gap-1.5'
    >
      {tree.onOpenAll ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='secondary'
                size='icon'
                aria-label={open}
                disabled={tree.busy || tree.disabled}
                className='shrink-0 pointer-coarse:size-11'
                onClick={tree.onOpenAll}
              />
            }
          >
            {tree.busy ? <Spinner /> : <ChevronsUpDownIcon aria-hidden />}
          </TooltipTrigger>
          <TooltipContent side='bottom'>{open}</TooltipContent>
        </Tooltip>
      ) : null}
      {tree.onCloseAll ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='secondary'
                size='icon'
                aria-label={close}
                disabled={tree.disabled}
                className='shrink-0 pointer-coarse:size-11'
                onClick={tree.onCloseAll}
              />
            }
          >
            <ChevronsDownUpIcon aria-hidden />
          </TooltipTrigger>
          <TooltipContent side='bottom'>{close}</TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  );
}
