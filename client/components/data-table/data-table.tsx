import { perFrame } from '#lib/per-frame';
import { cssZoom } from '#lib/css-zoom';
import type { ListState } from '@nocobase/app-client';
import { ConfirmDialog } from '#components/overlay';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  Settings2Icon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { ListFeedback, ListFeedbackActions } from '#components/list-feedback';
import { RefreshIndicator } from '#components/loading';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { useTableSettings } from '#hooks/use-table-settings';
import {
  type Cell,
  type Column,
  type ColumnDef,
  type PaginationState,
  type OnChangeFn,
  type ColumnMeta,
  type RowData,
  type ColumnFiltersState,
  type Header,
  type Row,
  type RowSelectionState,
  type SortingState,
  type Table as TableInstance,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  Fragment,
  memo,
  useEffect,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { SortIndicator } from './column-header.js';
import { TablePlaceContext, settlePlace } from './table-place.js';
import {
  ListToolbarApplied,
  ListToolbarReset,
  ListToolbarTop,
} from '../list-toolbar/list-toolbar.js';
import { ToggleChips } from '../list-toolbar/quick-tabs.js';
import { useNarrow } from '../list-toolbar/use-phone.js';
import { ToolbarMoreMenu } from './more-menu.js';
import type {
  DataTableQuickTabs,
  DataTableSavedViews,
  DataTableToggle,
  SavedView,
} from '../list-toolbar/model.js';
import {
  SavedViewsMenu,
  type SavedViewsStore,
} from '../list-toolbar/saved-views.js';
import { MAX_SAVED_VIEWS } from '../list-toolbar/model.js';
import { ColumnSettingsDialog } from './column-settings-dialog.js';
import {
  clampWidth,
  columnsLeftOut,
  fitColumns,
  growColumns,
  isCompactPlace,
  RESERVED_CELLS_WIDTH,
  DEFAULT_FIT_WIDTH,
  resolveColumns,
  selectionRange,
  toSettings,
  type TableSettings,
  type ResolvedColumns,
} from './column-settings.js';
import {
  DataTableFilterButton,
  DataTableFilterChips,
} from './filter-popover.js';
import {
  useConditionController,
  type DataTableConditions,
} from './use-condition-controller.js';
import { DataTablePagination, type DataTablePageBounds } from './pagination.js';
import { DataTableSortMenu } from './sort-menu.js';
import { SortSlotContext } from './sort-slot.js';
import { useFontEpoch, useIsPhone } from './viewport.js';
import { useStickyHead } from './sticky-head.js';
import { moveFocus } from './tree-focus.js';
import {
  keepMeasure,
  recallMeasure,
  type KeptTable,
  type KeptWidths,
} from './kept-measure.js';
import { useKeptScroll } from './kept-scroll.js';
import { useRowWindow, WINDOW_AFTER_ROWS } from './row-window.js';
import { sampleRows } from './sample-rows.js';
import {
  TreeCell,
  TreeSkeleton,
  TreeToolbarButtons,
  type DataTableTree,
  type TreeBridge,
} from './tree-mode.js';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import {
  labelSpan,
  partitionByGroup,
  type DataTableGroups,
  type DataTableLine,
} from './report-lines.js';
import { cn } from 'cn';

/**
 * The row and header checkboxes of a table with bulk actions. With a mouse they are the primitive's 16px box. Under a
 * finger the element itself is a 44px square (a touch target an audit can measure, not an invisible `::after`), its
 * drawn box stays 20px (a `::before`), and a negative margin leaves the layout box at 16px so no row or card grows.
 * The unlayered `inset: -0.875rem` of the touch block in styles.css would make the `::after` 100px wide here: `!`
 * resets it. Application change (2026-11-29, R4 step 0).
 */
/** The tick column's width in px: 40 with a mouse, 44 under a finger. */
const selectColumnWidth = (): number =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(pointer: coarse)').matches
    ? 44
    : 40;
const SELECT_BOX_CLASS = [
  'pointer-coarse:-m-3.5 pointer-coarse:size-11 pointer-coarse:border-transparent pointer-coarse:bg-transparent',
  'pointer-coarse:after:inset-0!',
  'pointer-coarse:before:absolute pointer-coarse:before:top-1/2 pointer-coarse:before:left-1/2 pointer-coarse:before:size-5',
  'pointer-coarse:before:-translate-x-1/2 pointer-coarse:before:-translate-y-1/2 pointer-coarse:before:rounded-[4px]',
  'pointer-coarse:before:border pointer-coarse:before:border-input dark:pointer-coarse:before:bg-input/30',
  'pointer-coarse:data-checked:border-transparent pointer-coarse:data-checked:bg-transparent',
  // The primitive's `dark:bg-input/30` and `dark:data-checked:bg-primary` outrank the lines above in the dark theme and filled the whole
  // 44px hit square (a dark patch behind every card's checkbox, 2026-12-01 audit): the square stays clear in dark too.
  'dark:pointer-coarse:bg-transparent dark:pointer-coarse:data-checked:bg-transparent dark:pointer-coarse:data-indeterminate:bg-transparent',
  'pointer-coarse:data-checked:before:border-primary pointer-coarse:data-checked:before:bg-primary',
  'pointer-coarse:data-indeterminate:border-transparent pointer-coarse:data-indeterminate:bg-transparent',
  'pointer-coarse:data-indeterminate:before:border-primary pointer-coarse:data-indeterminate:before:bg-primary',
  'pointer-coarse:[&>[data-slot=checkbox-indicator]]:relative',
].join(' ');

/**
 * One action on the selected rows, in the bar that replaces the header row while rows are selected. The first three
 * not marked `menu` are buttons in the bar, in the order given; the others go under its ⋯.
 */
export interface DataTableBulkAction<TData> {
  readonly key: string;
  readonly label: ReactNode;
  /** The button's icon; a narrow bar shows the icon alone, the label kept as its name and tooltip. */
  readonly icon?: LucideIcon;
  /** Kept under ⋯ even when there is room for a button: an action seldom used. */
  readonly menu?: boolean;
  readonly onSelect: (rows: readonly Row<TData>[]) => void | Promise<void>;
  /** Asked about before it runs; in red, and last after a line when it sits under ⋯. */
  readonly destructive?: {
    readonly title: ReactNode;
    readonly description?: ReactNode;
    readonly confirmLabel: ReactNode;
  };
}

export interface DataTableProps<TData, TValue = unknown> {
  /**
   * The table's stable id, such as `settings.users`: each person's column order, widths, hidden and pinned columns are
   * saved under it on the server (docs/design/table.md). `null` keeps them for the current view only, for a table with
   * no lasting identity such as one inside a dialog. Changing an id drops what people saved under the old one.
   */
  readonly tableId: string | null;
  /** The table's accessible name when it has no visible title, such as "Notice types and their channels". */
  readonly tableLabel?: string;
  readonly columns: ColumnDef<TData, TValue>[];
  readonly data: readonly TData[];
  readonly manualPagination?: boolean;
  readonly rowCount?: number;
  readonly paginationState?: PaginationState;
  readonly onPaginationChange?: OnChangeFn<PaginationState>;
  readonly manualSorting?: boolean;
  readonly sortingState?: SortingState;
  readonly onSortingChange?: OnChangeFn<SortingState>;
  readonly showSelectedCount?: boolean;
  /**
   * The current request is in flight. With rows of the current query and permission scope this is a background
   * refresh: rows stay and a delayed refresh indicator appears. Without them the body shows the loading state.
   * Explicit false pauses loading feedback for an unresolved, inactive query; omitting it uses listState.
   */
  readonly loading?: boolean;
  /**
   * The current query's stable identity, such as its request path. When it
   * changes the loading and refresh feedback restart their display delay;
   * the table, its rows' geometry and its controls stay mounted.
   */
  readonly loadingIdentity?: unknown;
  readonly listState?: ListState;
  readonly onRetry?: () => void;
  readonly onClearFilters?: () => void;
  /**
   * The host's own search or filters are applied, such as `hasFilters` for a
   * list that filters through the URL. With `onClearFilters`, the toolbar then
   * shows "Clear filters" beside the page's controls while results are shown,
   * not only when nothing matched (mobile.md M4.2).
   */
  readonly filtered?: boolean;
  readonly emptyAction?: ReactNode;
  readonly className?: string;
  /**
   * The list's search box. It leads the toolbar row and takes its remaining width, on phones as on desktop
   * (mobile.md M4.1).
   */
  readonly search?: ReactNode;
  /**
   * A list paged by cursor rather than by offset: whether a page comes before and after, from the server, and what the
   * foot says when the count is capped (`DataTablePageBounds`). Use with `manualPagination`.
   */
  readonly pageBounds?: DataTablePageBounds;
  /** The foot shows page numbers (`‹‹ ‹ 1 2 3 … 9 › ››`), and nothing at all while there is one page. Off by default. */
  readonly numberedPages?: boolean;
  /**
   * The advanced filter (docs/design/table.md, "Lọc nâng cao"): the fields a person may filter on and the applied
   * conditions. A "Filter" button on the toolbar adds one, and each applied condition is a chip under the toolbar that
   * opens its editor, on every width (redone 2026-11-22, mockups/loc-nang-cao.html, direction A). The toolbar holds no
   * filter controls of its own; since the owner dropped presets the same day, a list's every filter is a field here.
   * Use `useTableFilterUrlState` to keep them on the URL.
   */
  readonly conditions?: DataTableConditions;
  /**
   * Quick tabs (docs/design/accounting-ui.md, "Làm lại 3"): underlined words above the toolbar, one value of one field
   * (Tình trạng thanh toán). The host keeps the chosen tab on the URL (`useToolbarUrlState`); a tab holds its condition,
   * so it never also shows as a condition chip. Off unless given.
   */
  readonly quickTabs?: DataTableQuickTabs;
  /** Toggle chips at the end of the tab row, such as "Đã huỷ" (hidden by default). Off unless given. */
  readonly toggles?: readonly DataTableToggle[];
  /**
   * Saved filters: "Bộ lọc đã lưu" on the toolbar and, while the tab, a toggle or a condition is off its default, "Về mặc
   * định" and "Lưu bộ lọc" after the condition chips. The views are the person's own, kept with the table's column
   * settings under `tableId`. Off unless given; it needs a `tableId`.
   */
  readonly savedViews?: DataTableSavedViews;
  /**
   * What the body says when a search or filter matched nothing, such as naming the search text, in place of the plain
   * "No results"; `noResultsAction` follows it, such as "Clear search and filters" (table.md, "Tìm trong danh sách",
   * item 7).
   */
  readonly noResults?: ReactNode;
  readonly noResultsAction?: ReactNode;
  /**
   * A whole body for an empty list or for a search or filter that matched nothing, such as an `EmptyState`
   * (visual-language.md, "Trạng thái trống"), drawn instead of the one-line "No results" feedback. Application addition
   * (visual redo A2); without them the body is unchanged.
   */
  readonly emptyState?: ReactNode;
  readonly noResultsState?: ReactNode;
  /**
   * A short note about the results, such as "37 repairs". It ends the toolbar row from the `md` breakpoint up and sits
   * above the pagination on a phone, so it never takes a row of its own above the first card (mobile.md M1.1).
   */
  readonly summary?: ReactNode;
  /**
   * The translated label of a sortable column, as its header shows it. With it, phone cards get the icon "Sort"
   * menu on the search row by themselves (`DataTableSortMenu`), offering the columns `sortableColumns` allows; do
   * not render another one in `toolbar`.
   */
  readonly getColumnLabel?: (column: Column<TData, unknown>) => ReactNode;
  /** A phone's card list shows no "Sort" menu by itself: a report whose cards already stand in their order has no toolbar to hold it. */
  readonly noPhoneSort?: boolean;
  /**
   * Rendered on the toolbar row after the search, filters and phone sort, and handed the table instance, for other
   * list controls such as `DataTableViewOptions`, an export, or bulk actions while rows are selected.
   */
  readonly toolbar?: (table: TableInstance<TData>) => ReactNode;
  /**
   * The host's `toolbar` as menu items, for a list with the list toolbar under 640px: there the export and the sort share
   * one "⋯" menu, the toggle chips move into "Lọc", and the row stays search, "Lọc" and "⋯"
   * (docs/design/accounting-ui.md, "Làm lại 3"). With it, `toolbar` is not drawn on a narrow screen.
   */
  readonly moreMenu?: (table: TableInstance<TData>) => ReactNode;
  /**
   * With `bulkActions`, cards carry no checkbox and no "select all" row until a person asks: "Select several" in the
   * toolbar's "⋯" turns selecting on, "Done" turns it off (docs/design/accounting-ui.md, "Làm lại 4", danh sách danh mục:
   * a phone's cards are not a column of 44px boxes nobody ticked). The table keeps its checkbox column.
   */
  readonly selectOnDemand?: boolean;
  /**
   * A control that stays on the toolbar's row on every width, also where `moreMenu` replaces `toolbar` (a tree catalog's
   * "Tree | Table" switch: it is not a menu item).
   */
  readonly viewSwitch?: ReactNode;
  /** Shown in the table body when no row survives filtering. */
  readonly emptyMessage?: ReactNode;
  /** Set to `false` to render every row and hide the pagination footer. */
  readonly pagination?: boolean;
  readonly pageSize?: number;
  readonly pageSizeOptions?: readonly number[];
  readonly getRowId?: (
    row: TData,
    index: number,
    parent?: Row<TData>,
  ) => string;
  readonly onRowClick?: (row: Row<TData>) => void;
  /**
   * Which rows `onRowClick` applies to, such as the report lines whose voucher has a screen. A row it refuses gets no
   * pointer and no click; without it every row is clickable.
   */
  readonly rowClickable?: (row: Row<TData>) => boolean;
  /**
   * `data-*` attributes (without the prefix) a record's row carries, such as a line's own slot name for tests and styling.
   * Read from the record alone, so a row still draws again only when its record changes.
   */
  readonly rowData?: (
    original: TData,
  ) => Readonly<Record<string, string | undefined>>;
  /**
   * A clickable row takes the keyboard too: it is a tab stop, and Enter or Space does what a click does. For a row that
   * has no link of its own to open it by (a document's line, which opens its details).
   */
  readonly rowKeyboard?: boolean;
  /**
   * Renders one row as a compact card. When given, screens narrower than the
   * `md` breakpoint (768px) show the rows as a list of these cards instead of
   * table rows, keeping the same states, selection and pagination. Sorting has
   * no column headers there: pass `getColumnLabel` for the phone "Sort" menu. A
   * card opens its record through its own link or button; `onRowClick` applies
   * to table rows only.
   *
   * The second argument holds the row's actions: the cell of the
   * `actionsColumnId` column, the same "…" menu the desktop row shows
   * (mobile.md M3.1). Place `card.actions` where the card's layout wants it;
   * a card that does not read it gets it in its top-right corner, so a card
   * never silently drops the row's actions.
   *
   * Cards are memoised by this function's reference (perf-client.md C1): keep
   * it with `useCallback` listing everything it reads, such as the page's
   * search for its links. Never hide what it reads behind a ref, or a card
   * keeps showing the old value. A new function on every render is correct
   * but draws every card again with the host.
   */
  readonly renderCard?: (
    row: Row<TData>,
    card: DataTableCardParts,
  ) => ReactNode;
  /**
   * The id of the row actions column, `'actions'` by default, whose cell each
   * phone card shows as well (see `renderCard`). `null` leaves the cards
   * without it, for a list whose cards deliberately carry none (case (a), (b)
   * or (c) of mobile.md M3.1).
   */
  readonly actionsColumnId?: string | null;
  /**
   * Where the cards take over from the table: below `md` (phones, the default), or below `xl` for a list whose
   * columns fit neither tablet orientation beside the sidebar (Users, 2026-11-21: tablet and phone are first-class).
   */
  readonly cardsBelow?: 'md' | 'xl';
  /**
   * The id of the row selection column, `'select'` by default. Cards have no
   * header row, so on phones its header (the "select all on this page"
   * checkbox the page defines, with its own permission, disabled and
   * indeterminate states) renders above the cards with a visible label.
   */
  readonly selectionColumnId?: string;
  /**
   * The column ids the URL and the endpoint accept for sorting, such as the
   * `sortColumns` given to `useTableUrlState`, which passes this on when its
   * result is spread into the table. Every other column then offers no sort,
   * in its header or in `DataTableSortMenu`, so no control writes a sort the
   * list would ignore. Omit it to keep each column's own `enableSorting`.
   */
  readonly sortableColumns?: readonly string[];
  /**
   * The actions a person may run on several rows at once. With it the table gets a checkbox column (each card one
   * too), Shift-click selects a range on the page, and while rows are selected the header row turns into the bulk
   * bar: "N selected", the frequent actions as buttons, the rest under ⋯, and Clear; on cards the bar docks at the
   * bottom of the screen (docs/design/table.md, "Chọn nhiều dòng"). The bar is the one place the count shows. Return
   * only the actions the viewer is allowed; an empty list, or no prop, means no checkboxes.
   */
  readonly bulkActions?: (
    rows: readonly Row<TData>[],
  ) => readonly DataTableBulkAction<TData>[];
  /**
   * Tells the host which records are selected, each time the selection changes (a person ticks, clears, or the rows
   * are replaced and the selection with them). For a table that is a picker, such as the two lists of the debt
   * reconciliation, whose totals follow what is ticked. Use with `bulkActions`, which gives the table its checkboxes.
   */
  readonly onSelectionChange?: (rows: readonly TData[]) => void;
  /** With `bulkActions` for the checkboxes only: no "N selected" bar, in the header or docked under the cards. */
  readonly quietSelection?: boolean;
  /** The table keeps its header while rows are selected; the bar docks at the bottom as on cards. */
  readonly bulkDocked?: boolean;
  /**
   * Draws the rows as a tree: the column the prop names is indented by each row's depth and carries the open and close
   * arrow, a row can be a placeholder for a branch being read, and the toolbar gets "Open all" and "Close all". Every
   * other feature of the table stays as it is. See `DataTableTree`. A tree is not paged or sorted by the table: pass
   * `pagination={false}`, give the columns `enableSorting: false`, and give the name column `meta.wrap` with a
   * `minWidth` (it takes the room the other columns leave).
   */
  readonly tree?: DataTableTree<TData>;
  /**
   * Lines drawn above the records and below them whatever the sort, such as a report's opening balance and its totals
   * (docs/design/table.md, "Dòng cố định, dòng tổng và dòng nhóm"). They are not records: never sorted, selected or
   * opened, and they keep the column lines. On cards they are cards too.
   */
  readonly topLines?: readonly DataTableLine[];
  readonly bottomLines?: readonly DataTableLine[];
  /** Records under heading and subtotal lines of their group; see `DataTableGroups`. */
  readonly groups?: DataTableGroups<TData>;
}

export interface DataTableCardParts {
  /** The row's actions cell, or `null` when the table has no visible actions column. */
  readonly actions: ReactNode;
  /**
   * The row's selection checkbox, or `null` without bulk actions. A card that does not place it gets it at its
   * top-left corner, with room kept for it.
   */
  readonly select: ReactNode;
}

/** The id TanStack Table gives a column definition. */
function columnId<TData, TValue>(
  column: ColumnDef<TData, TValue>,
): string | undefined {
  if (column.id) return column.id;
  if ('accessorKey' in column && typeof column.accessorKey === 'string')
    return column.accessorKey.replaceAll('.', '_');
  return typeof column.header === 'string' ? column.header : undefined;
}

function limitSorting<TData, TValue>(
  columns: readonly ColumnDef<TData, TValue>[],
  sortable: readonly string[],
): ColumnDef<TData, TValue>[] {
  return columns.map((column) => {
    const id = columnId(column);
    const limited = {
      ...column,
      enableSorting:
        column.enableSorting !== false &&
        id !== undefined &&
        sortable.includes(id),
    };
    return 'columns' in column && column.columns
      ? { ...limited, columns: limitSorting(column.columns, sortable) }
      : limited;
  });
}

declare module '@tanstack/react-table' {
  /**
   * What a column definition may tell the table (`meta` of a column): its name in "Column settings" when the header
   * is not plain text, and `align: 'end'` for a number column, which sits on the right (docs/design/table.md, item 3).
   * `plain` keeps a first column that is not the record's name, such as a log's time, in the ordinary cell weight.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- TanStack's declaration takes these parameters.
  interface ColumnMeta<TData extends RowData, TValue> {
    readonly label?: string;
    readonly align?: 'start' | 'end';
    readonly plain?: boolean;
    /** Hidden until a person shows it in "Column settings", such as a log's secondary columns. */
    readonly defaultHidden?: boolean;
    /** Pinned to the left edge until a person chooses otherwise (the name column of a table of many period columns). */
    readonly defaultPinned?: boolean;
    /**
     * Left out while the table's place is too narrow for every column, until a person chooses columns in "Column
     * settings". Lower stays longer; no number means never left out. The shown columns are the ones with the lowest
     * numbers that fit (table.md, "Cột ưu tiên").
     */
    readonly autoHide?: number;
    /** The room the column needs, in px, when deciding what fits; 140 when not given. */
    readonly fitWidth?: number;
    /** The narrowest the column is squeezed to when the table must fit its place. */
    readonly minWidth?: number;
    /** Long text wraps (the host clamps its lines) instead of being cut to one line when the column is squeezed. */
    readonly wrap?: boolean;
    /** Takes none of the table's spare room: as wide as what it holds, such as a voucher's number. */
    readonly tight?: boolean;
    /**
     * The column draws a short form in a compact place (`isCompactPlace`): the cell and the heading read
     * `useTablePlace()`. Its measured width is kept apart for the two forms.
     */
    readonly compact?: boolean;
    /** The heading draws its own controls (a report's column menu): no "cannot be sorted" tooltip over them. */
    readonly ownHead?: boolean;
  }
}

/**
 * What a heading that draws its own menu may ask of the table, as `table.options.meta` (the report pages' column menu,
 * `pages/reports`): the same saved settings the "Column settings" dialog writes.
 */
export interface DataTableColumnActions {
  readonly hideColumn: (id: string) => void;
  readonly togglePin: (id: string) => void;
  readonly isPinned: (id: string) => boolean;
  readonly openSettings: () => void;
}
/** The widest a table's name column grows to with spare room, and the widest another wrapping text column does. */
/** `fillerBefore` of a table without row actions: its filler cell stands after the last column. */
const END_FILLER = '#end';
const NAME_MAX_WIDTH = 480;
const TEXT_MAX_WIDTH = 320;
/**
 * The width a heading needs to read on two lines and no more: its text breaks at the best space (the longest of the two
 * lines as short as it can be, measured in the heading's own font), plus its sort mark and the cell's padding. Half the
 * one-line width is not enough: words do not split in the middle, and a three-line heading is a defect (rule 22).
 */
function twoLineHeadingWidth(sort: HTMLElement): number {
  const label = sort.querySelector<HTMLElement>('span') ?? sort;
  const text = (label.textContent ?? '').trim();
  const mark = Math.max(0, sort.offsetWidth - label.offsetWidth);
  const context = document.createElement('canvas').getContext('2d');
  const words = text.split(/\s+/u);
  if (!context || words.length < 2)
    return sort.offsetWidth + HEADING_PADDING + 2;
  const style = getComputedStyle(label);
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const width = (value: string): number => context.measureText(value).width;
  let best = Infinity;
  for (let at = 1; at < words.length; at += 1)
    best = Math.min(
      best,
      Math.max(
        width(words.slice(0, at).join(' ')),
        width(words.slice(at).join(' ')),
      ),
    );
  return Math.ceil(best) + mark + HEADING_PADDING + 2;
}

/** The cell padding (`px-2` on both sides) and the room of the resize handle, added to a heading's own width. */
const HEADING_PADDING = 20;
/**
 * What the head cell with the column gear holds beyond the usual padding: 40px at its end instead of 10px (the gear is 28px
 * with an 8px backing), 56px under a finger where the gear is 44px (styles.css, `[data-gear]`). The opening tool's created
 * table at 390 showed the last heading cut by the gear when this was 36px for both.
 */
const gearHeadExtra = (): number =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(pointer: coarse)').matches
    ? 46
    : 30;
const HEADING_SLOT = '#heading';
/** Above this many rows, a new set draws STAGED_ROWS of them first (perf-client5). */
const STAGE_AFTER_ROWS = 40;
const STAGED_ROWS = 30;

/** Something a person sees or can press is in the cell. */
function isFilled(cell: HTMLElement): boolean {
  return (
    (cell.textContent ?? '').trim() !== '' ||
    cell.querySelector('svg, img, input, button, [role=checkbox]') !== null
  );
}

const metaOf = (
  column: Column<unknown, unknown>,
): ColumnMeta<unknown, unknown> => column.columnDef.meta ?? {};

/** The header cell's own content under the sort button, for the settings dialog when no label is given. */
function plainHeader(column: Column<unknown, unknown>): string | undefined {
  const header = column.columnDef.header;
  return typeof header === 'string' ? header : undefined;
}

/** Below the `xl` breakpoint: phones and tablets in either orientation. */
const TABLET_QUERY = '(max-width: 1279px)';

function tabletMedia(): MediaQueryList | undefined {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
    ? window.matchMedia(TABLET_QUERY)
    : undefined;
}

/**
 * A table driven by TanStack Table with client-side sorting, filtering, column
 * visibility, row selection and pagination, composed from the shadcn `Table`
 * primitive the way the shadcn Data Table guide describes.
 *
 * Column definitions decide what each feature does: sort through
 * `DataTableColumnHeader`, filter from the `toolbar` with
 * `table.getColumn(id)?.setFilterValue(...)`, and select rows with a display
 * column that renders a `Checkbox`.
 */
/**
 * The width the columns share: the table container's inner width, not the wrapper's. The container has its own 1px frame
 * (styles.css, record layout wave 1a), so the wrapper is 2px wider than the room inside it; sizing the columns to the wrapper
 * made every table 2px too wide, which showed a sideways scrollbar and the ‹ › buttons on a table that fits.
 */
function placeOf(wrapper: HTMLElement): number {
  const box = wrapper.querySelector<HTMLElement>(
    '[data-slot="table-container"]',
  );
  return (box ?? wrapper).clientWidth;
}

export function DataTable<TData, TValue = unknown>({
  tableLabel,
  tableId,
  columns,
  data,
  className,
  toolbar,
  moreMenu,
  selectOnDemand = false,
  viewSwitch,
  emptyMessage,
  pagination = true,
  pageSize = 10,
  pageSizeOptions,
  getRowId,
  onRowClick,
  rowClickable,
  rowData,
  rowKeyboard,
  onSelectionChange,
  quietSelection,
  bulkDocked,
  manualPagination = false,
  rowCount,
  paginationState,
  onPaginationChange,
  manualSorting = false,
  sortingState,
  onSortingChange,
  showSelectedCount = true,
  loading,
  loadingIdentity,
  listState,
  onRetry,
  onClearFilters,
  filtered = false,
  emptyAction,
  search,
  pageBounds,
  numberedPages,
  conditions,
  quickTabs,
  toggles,
  savedViews,
  noResults,
  noResultsAction,
  emptyState,
  noResultsState,
  summary,
  getColumnLabel,
  noPhoneSort,
  renderCard,
  actionsColumnId = 'actions',
  cardsBelow = 'md',
  selectionColumnId = 'select',
  sortableColumns,
  bulkActions,
  tree,
  topLines,
  bottomLines,
  groups,
}: DataTableProps<TData, TValue>): ReactElement {
  const { t, i18n } = useTranslation();
  // What this table measured the last time it was shown (kept-measure.ts).
  const memoryKey =
    tableId === null ? undefined : `${tableId}\u0000${i18n.language}`;
  const [held] = useState(() => recallMeasure<KeptTable>(memoryKey));
  const [heights] = useState(
    () => new Map<string, number>(held?.heights ?? []),
  );
  // The tree mode's reading of a record is handed to the rows as one object. It changes with the `tree` prop (a screen
  // memoises that on what it opens), so a row redraws with the open state of THIS render: reading it from a ref that a
  // layout effect fills left the toggled row one step behind, an "Expand" label on a branch that was already open.
  const treeColumn = tree?.column;
  const treeBridge = useMemo<TreeBridge<TData> | undefined>(
    () =>
      tree === undefined || treeColumn === undefined
        ? undefined
        : {
            column: treeColumn,
            info: (original) => tree.row(original),
            toggle: (original) => tree.onToggle(original),
          },
    [tree, treeColumn],
  );
  const phone = useIsPhone(
    renderCard !== undefined || conditions !== undefined,
  );
  const conditionController = useConditionController(conditions);
  const tablet = useIsPhone(
    renderCard !== undefined && cardsBelow === 'xl',
    tabletMedia,
  );
  const cards = (cardsBelow === 'xl' ? tablet : phone) && renderCard;
  const tableData = useMemo(() => [...data], [data]);
  const selectable = bulkActions !== undefined;
  // Selecting on demand (cards only): the checkboxes and "select all" appear after "Select several" (R4 job 3).
  const [selectMode, setSelectMode] = useState(false);
  const cardsSelectable = !selectOnDemand || selectMode;
  // Compare by content: hosts usually pass a new array literal on every render.
  const sortableKey = sortableColumns?.join('\u0000');
  const tableColumns = useMemo(
    () =>
      sortableKey === undefined
        ? columns
        : limitSorting(columns, sortableKey ? sortableKey.split('\u0000') : []),
    [columns, sortableKey],
  );
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  // A new page or query starts with nothing selected, so no hidden row is ever acted on.
  const [selectionData, setSelectionData] = useState(tableData);
  if (selectionData !== tableData) {
    setSelectionData(tableData);
    if (Object.keys(rowSelection).length) setRowSelection({});
  }
  const anchorRef = useRef<string | undefined>(undefined);

  // The checkbox column of a table with bulk actions, ahead of the host's columns.
  const withSelection = useMemo<ColumnDef<TData, TValue>[]>(
    () =>
      selectable
        ? [
            {
              id: selectionColumnId,
              enableSorting: false,
              enableHiding: false,
              header: ({ table: instance }) => (
                <Checkbox
                  className={SELECT_BOX_CLASS}
                  aria-label={t('dataTable.selectPage')}
                  checked={instance.getIsAllPageRowsSelected()}
                  indeterminate={
                    instance.getIsSomePageRowsSelected() &&
                    !instance.getIsAllPageRowsSelected()
                  }
                  onCheckedChange={(checked) => {
                    anchorRef.current = undefined;
                    instance.toggleAllPageRowsSelected(checked);
                  }}
                />
              ),
              cell: ({ row, table: instance }) => (
                <Checkbox
                  className={SELECT_BOX_CLASS}
                  aria-label={t('dataTable.selectRow')}
                  checked={row.getIsSelected()}
                  // The row's own click opens the record; the checkbox only selects.
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={(checked, details) => {
                    const shift = (details.event as MouseEvent | undefined)
                      ?.shiftKey;
                    if (shift && anchorRef.current !== undefined) {
                      const range = selectionRange(
                        instance.getRowModel().rows.map((item) => item.id),
                        anchorRef.current,
                        row.id,
                      );
                      instance.setRowSelection((old) => {
                        const next = { ...old };
                        for (const id of range)
                          if (checked) next[id] = true;
                          else delete next[id];
                        return next;
                      });
                    } else row.toggleSelected(checked);
                    anchorRef.current = row.id;
                  }}
                />
              ),
            } satisfies ColumnDef<TData, TValue>,
            ...tableColumns,
          ]
        : tableColumns,
    [selectable, selectionColumnId, t, tableColumns],
  );

  // Columns a person may arrange: every leaf except the checkbox and the row actions, which keep their places.
  const declared = useMemo(
    () =>
      withSelection
        .flatMap((column) =>
          'columns' in column && column.columns ? column.columns : [column],
        )
        .map((column) => columnId(column))
        .filter(
          (id): id is string =>
            id !== undefined &&
            id !== selectionColumnId &&
            id !== actionsColumnId,
        ),
    [withSelection, selectionColumnId, actionsColumnId],
  );
  const hasActionsColumn = withSelection.some(
    (column) => columnId(column) === actionsColumnId,
  );
  // Columns the code hides until a person shows them, such as the audit trail's device and source.
  const defaultHiddenKey = withSelection
    .flatMap((column) =>
      'columns' in column && column.columns ? column.columns : [column],
    )
    .filter((column) => column.meta?.defaultHidden)
    .map((column) => columnId(column))
    .filter((id): id is string => id !== undefined)
    .join('\u0000');
  const defaultHidden = useMemo(
    () => (defaultHiddenKey ? defaultHiddenKey.split('\u0000') : []),
    [defaultHiddenKey],
  );
  const defaultPinnedKey = withSelection
    .flatMap((column) =>
      'columns' in column && column.columns ? column.columns : [column],
    )
    .filter((column) => column.meta?.defaultPinned)
    .map((column) => columnId(column))
    .filter((id): id is string => id !== undefined)
    .join('\u0000');
  const defaultPinned = useMemo(
    () => (defaultPinnedKey ? defaultPinnedKey.split('\u0000') : []),
    [defaultPinnedKey],
  );
  const { settings, save } = useTableSettings(tableId);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [placeWidth, setPlaceWidth] = useState(held?.place ?? 0);
  // The width last handed to state: `settlePlace` keeps a history, so it is called outside the state updater (pure there).
  const placeShown = useRef(held?.place ?? 0);
  // Before the paint and before the measure below: the columns are measured once, for the place they will have.
  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || typeof ResizeObserver === 'undefined') return;
    const recent: number[] = [];
    const read = () => {
      const next = Math.round(placeOf(wrapper));
      const value = settlePlace(
        recent,
        performance.now(),
        placeShown.current,
        next,
      );
      if (value === placeShown.current) return;
      placeShown.current = value;
      setPlaceWidth(value);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [cards]);
  const baseResolved = useMemo(
    () => resolveColumns(declared, settings, defaultHidden, defaultPinned),
    [declared, settings, defaultHidden, defaultPinned],
  );
  // Columns that declare `autoHide` leave while the place is too narrow, unless the person chose the columns.
  const fitInfo = useMemo(() => {
    const info = new Map<
      string,
      {
        autoHide?: number;
        fitWidth?: number;
        minWidth?: number;
        wrap?: boolean;
        compact?: boolean;
        end?: boolean;
        tight?: boolean;
      }
    >();
    for (const column of withSelection.flatMap((item) =>
      'columns' in item && item.columns ? item.columns : [item],
    )) {
      const id = columnId(column);
      if (id !== undefined && column.meta)
        info.set(id, {
          autoHide: column.meta.autoHide,
          fitWidth: column.meta.fitWidth,
          minWidth: column.meta.minWidth,
          wrap: column.meta.wrap,
          compact: column.meta.compact,
          end: column.meta.align === 'end',
          tight: column.meta.tight,
        });
    }
    return info;
  }, [withSelection]);
  const place = placeWidth;
  // Measured widths (docs/design/table.md, "Cột ưu tiên"; components.md, "độ rộng cột phải đo"): what each column needs,
  // read from the DOM while every column is drawn (`measureNatural`). A column that has a compact form is kept under
  // two keys. Kept for good, only raised, so a column that left and comes back keeps the width it was measured at.
  const [naturals, setNaturals] = useState<Readonly<Record<string, number>>>(
    held?.naturals ?? {},
  );
  // The measurement found no layout (a test document): the declared `fitWidth`s stand in for it.
  const [unmeasurable, setUnmeasurable] = useState(false);
  const naturalKey = useCallback(
    (id: string): string =>
      fitInfo.get(id)?.compact && isCompactPlace(place) ? `${id}#compact` : id,
    [fitInfo, place],
  );
  const resolved = useMemo<ResolvedColumns>(() => {
    if (settings?.hidden !== undefined || place <= 0) return baseResolved;
    let unknown = false;
    const candidates = baseResolved.order
      .filter((id) => !baseResolved.hidden.has(id))
      .map((id) => {
        const info = fitInfo.get(id);
        const declaredWidth = info?.fitWidth ?? DEFAULT_FIT_WIDTH;
        const squeezes = info?.wrap && !(info.compact && isCompactPlace(place));
        const slot = naturalKey(id);
        // A squeezing column asks for its floor: the declared one, or its heading when that is wider.
        const measuredWidth = squeezes
          ? Math.max(
              info.minWidth ?? declaredWidth,
              naturals[`${slot}${HEADING_SLOT}`] ?? 0,
            )
          : naturals[slot];
        const fitted =
          info !== undefined &&
          (info.fitWidth !== undefined || info.autoHide !== undefined);
        if (
          baseResolved.widths[id] === undefined &&
          fitted &&
          measuredWidth === undefined &&
          !unmeasurable
        )
          unknown = true;
        return {
          id,
          // A column whose width a person set by dragging stays: it is theirs, so the place never leaves it out (the table
          // scrolls sideways if it must, docs/design/table.md "Bề rộng").
          autoHide:
            baseResolved.widths[id] === undefined ? info?.autoHide : undefined,
          width:
            baseResolved.widths[id] ??
            (fitted ? (measuredWidth ?? declaredWidth) : DEFAULT_FIT_WIDTH),
        };
      });
    // Not measured yet: every column is drawn once so each one can be measured; nothing is left out on a guess.
    if (unknown) return baseResolved;
    const reservedIds = [
      ...(selectable ? [selectionColumnId] : []),
      ...(hasActionsColumn && actionsColumnId ? [actionsColumnId] : []),
    ];
    const reserved =
      reservedIds.length > 0 &&
      reservedIds.every((id) => naturals[id] !== undefined)
        ? reservedIds.reduce((sum, id) => sum + naturals[id], 0)
        : RESERVED_CELLS_WIDTH;
    const left = columnsLeftOut(candidates, place, reserved);
    return left.size
      ? { ...baseResolved, hidden: new Set([...baseResolved.hidden, ...left]) }
      : baseResolved;
  }, [
    baseResolved,
    settings?.hidden,
    place,
    fitInfo,
    naturals,
    unmeasurable,
    naturalKey,
    selectable,
    selectionColumnId,
    hasActionsColumn,
    actionsColumnId,
  ]);
  // The saved filters live in the same per-person record as the columns, so every write of either keeps the other.
  const views = settings?.views;
  const saveKeepingViews = useCallback(
    (next: TableSettings | null) =>
      save(views?.length ? { ...(next ?? {}), views } : next),
    [save, views],
  );
  const persist = useCallback(
    (next: ResolvedColumns) => {
      // A hidden set left as the table showed it keeps the width rule at work: only a change saves it.
      const same =
        next.hidden.size === resolved.hidden.size &&
        [...next.hidden].every((id) => resolved.hidden.has(id));
      saveKeepingViews(
        toSettings(
          declared,
          same ? { ...next, hidden: baseResolved.hidden } : next,
          defaultHidden,
          defaultPinned,
        ),
      );
    },
    [
      declared,
      saveKeepingViews,
      defaultHidden,
      defaultPinned,
      resolved.hidden,
      baseResolved.hidden,
    ],
  );
  const viewsStore = useMemo<SavedViewsStore | undefined>(() => {
    if (savedViews === undefined || tableId === null) return undefined;
    const write = (next: readonly SavedView[]) =>
      save({ ...(settings ?? {}), views: next.length ? next : undefined });
    return {
      views: views ?? [],
      add: (name, query) => {
        if ((views?.length ?? 0) >= MAX_SAVED_VIEWS) return false;
        write([
          ...(views ?? []),
          {
            id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            name,
            query,
          },
        ]);
        return true;
      },
      rename: (id, name) =>
        write(
          (views ?? []).map((view) =>
            view.id === id ? { ...view, name } : view,
          ),
        ),
      remove: (id) => write((views ?? []).filter((view) => view.id !== id)),
    };
  }, [savedViews, tableId, views, save, settings]);
  // A width being dragged shows at once and is saved when the drag ends.
  const [dragWidth, setDragWidth] = useState<{ id: string; width: number }>();
  const widths = useMemo(
    () =>
      dragWidth
        ? { ...resolved.widths, [dragWidth.id]: dragWidth.width }
        : resolved.widths,
    [resolved.widths, dragWidth],
  );
  const columnOrder = useMemo(
    () => [
      ...(selectable ? [selectionColumnId] : []),
      // A pinned column keeps its place; it sticks to the left edge only once scrolling reaches it (table.md, item 3).
      ...resolved.order,
      ...(hasActionsColumn && actionsColumnId ? [actionsColumnId] : []),
    ],
    [
      selectable,
      selectionColumnId,
      resolved.order,
      hasActionsColumn,
      actionsColumnId,
    ],
  );
  const visibility = useMemo<VisibilityState>(
    () => ({
      ...Object.fromEntries([...resolved.hidden].map((id) => [id, false])),
      ...columnVisibility,
    }),
    [resolved.hidden, columnVisibility],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const columnActions: DataTableColumnActions = {
    hideColumn: (id) =>
      persist({ ...resolved, hidden: new Set([...resolved.hidden, id]) }),
    togglePin: (id) => {
      const pinned = new Set(resolved.pinned);
      if (!pinned.delete(id)) pinned.add(id);
      persist({ ...resolved, pinned });
    },
    isPinned: (id) => resolved.pinned.has(id),
    openSettings: () => setSettingsOpen(true),
  };
  // TanStack Table hands back one mutable instance that the React Compiler
  // cannot memoize, so it skips compiling this component; the table is still
  // correct without it.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    meta: columnActions,
    data: tableData,
    columns: withSelection,
    manualPagination,
    // Controlled hosts own URL page resets and correction after writes.
    autoResetPageIndex: paginationState === undefined,
    rowCount,
    manualSorting,
    ...(onPaginationChange ? { onPaginationChange } : {}),
    getRowId,
    state: {
      sorting: sortingState ?? sorting,
      columnFilters,
      columnVisibility: visibility,
      columnOrder,
      rowSelection,
      ...(paginationState ? { pagination: paginationState } : {}),
    },
    initialState: { pagination: { pageSize } },
    onSortingChange: onSortingChange ?? setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: (updater) =>
      setColumnVisibility((old) =>
        typeof updater === 'function'
          ? updater({ ...visibility, ...old })
          : updater,
      ),
    onRowSelectionChange: setRowSelection,
    enableRowSelection: selectable || undefined,
    getCoreRowModel: getCoreRowModel(),
    ...(!manualSorting ? { getSortedRowModel: getSortedRowModel() } : {}),
    getFilteredRowModel: getFilteredRowModel(),
    ...(pagination && !manualPagination
      ? { getPaginationRowModel: getPaginationRowModel() }
      : {}),
  });

  const rows = table.getRowModel().rows;
  // Records and the lines around them, in the order drawn: a group's head lines, its records (unless folded), its foot
  // lines. Groups stand in the order their first record has in `data`; the records of a group follow the table's sort.
  const entries: BodyEntry<TData>[] = [];
  if (groups) {
    for (const part of partitionByGroup(
      rows,
      (row) => groups.by(row.original),
      (row) => row.index,
    )) {
      const originals = part.items.map((row) => row.original);
      if (part.key === '') {
        for (const row of part.items) entries.push({ kind: 'row', row });
        continue;
      }
      for (const line of groups.head?.(part.key, originals) ?? [])
        entries.push({ kind: 'line', line });
      if (!groups.collapsed?.has(part.key))
        for (const row of part.items) entries.push({ kind: 'row', row });
      for (const line of groups.foot?.(part.key, originals) ?? [])
        entries.push({ kind: 'line', line });
    }
  } else for (const row of rows) entries.push({ kind: 'row', row });
  // Another page of a client-paged table starts with nothing selected as well.
  const pageIndex = table.getState().pagination.pageIndex;
  const [selectionPage, setSelectionPage] = useState(pageIndex);
  if (selectionPage !== pageIndex) {
    setSelectionPage(pageIndex);
    anchorRef.current = undefined;
    if (Object.keys(rowSelection).length) setRowSelection({});
  }
  const selectedRows = selectable ? table.getSelectedRowModel().rows : [];
  // The host hears of a selection when it changes, not on every draw.
  const selectionChangeRef = useRef(onSelectionChange);
  useLayoutEffect(() => {
    selectionChangeRef.current = onSelectionChange;
  });
  const selectedKey = selectedRows.map((row) => row.id).join('\u0000');
  const reportedRef = useRef('');
  const selectedRowsRef = useRef(selectedRows);
  useLayoutEffect(() => {
    selectedRowsRef.current = selectedRows;
  });
  useEffect(() => {
    if (reportedRef.current === selectedKey) return;
    reportedRef.current = selectedKey;
    selectionChangeRef.current?.(
      selectedRowsRef.current.map((row) => row.original),
    );
  }, [selectedKey]);
  // The docked bulk bar of cards reports its height; the table then ends with a spacer as tall.
  const [cardBarHeight, setCardBarHeight] = useState(0);
  // A picker (`quietSelection`) has no bar: the host shows what is ticked.
  const barRows = quietSelection ? [] : selectedRows;
  const actions = barRows.length ? (bulkActions?.(barRows) ?? []) : [];
  const pinnedIds = resolved.order.filter(
    (id) => resolved.pinned.has(id) && table.getColumn(id)?.getIsVisible(),
  );
  const firstColumn = table
    .getVisibleLeafColumns()
    .find(
      (column) =>
        column.id !== selectionColumnId && column.id !== actionsColumnId,
    );
  const firstDataColumn =
    firstColumn && !metaOf(firstColumn as Column<unknown, unknown>).plain
      ? firstColumn.id
      : undefined;
  const labelOf = (id: string): ReactNode => {
    const column = table.getColumn(id);
    if (!column) return id;
    const own = metaOf(column as Column<unknown, unknown>).label;
    if (own !== undefined) return own;
    const host = getColumnLabel?.(column);
    if (host !== undefined && host !== null) return host;
    const plain = plainHeader(column as Column<unknown, unknown>);
    if (plain !== undefined) return plain;
    // Otherwise the header the table shows, such as a `DataTableColumnHeader` title.
    const header = table.getFlatHeaders().find((item) => item.column.id === id);
    return header
      ? flexRender(column.columnDef.header, header.getContext())
      : id;
  };
  const narrow = useNarrow();
  const [savedOpen, setSavedOpen] = useState(false);
  const phoneSort =
    cards && getColumnLabel !== undefined && !noPhoneSort
      ? getColumnLabel
      : undefined;
  const selectionHeader =
    cards && cardsSelectable
      ? table
          .getHeaderGroups()
          .at(-1)
          ?.headers.find(
            (header) =>
              header.column.id === selectionColumnId &&
              header.column.getIsVisible(),
          )
      : undefined;
  const requestedState =
    (listState === 'ready' && rows.length === 0
      ? columnFilters.length > 0
        ? 'no-results'
        : 'empty'
      : listState) ??
    (loading && data.length === 0
      ? 'loading'
      : rows.length
        ? 'ready'
        : columnFilters.length
          ? 'no-results'
          : 'empty');
  const state =
    (requestedState === 'empty' || requestedState === 'no-results') &&
    ((manualPagination && columnFilters.length === 0 && (rowCount ?? 0) > 0) ||
      (!manualPagination && table.getPrePaginationRowModel().rows.length > 0))
      ? 'loading'
      : requestedState;
  const clearFilters = () => {
    table.resetColumnFilters();
    table.setPageIndex(0);
    onClearFilters?.();
  };
  // The host's applied search or filters keep "Clear filters" beside its controls while rows show.
  const clearsWithResults = filtered && onClearFilters !== undefined;
  const hasStateActions =
    (state === 'no-results' &&
      (columnFilters.length > 0 || onClearFilters !== undefined)) ||
    (clearsWithResults &&
      state !== 'forbidden' &&
      state !== 'unauthenticated') ||
    ((state === 'failed' || state === 'refresh-failed') &&
      onRetry !== undefined) ||
    state === 'unauthenticated';
  const showRows =
    rows.length > 0 && (state === 'ready' || state === 'refresh-failed');
  const chipsShown = conditions !== undefined && conditionController.count > 0;
  // A list with quick tabs, toggle chips or saved filters has the list toolbar: the tabs row above, the applied row below.
  const bar =
    quickTabs !== undefined ||
    (toggles?.length ?? 0) > 0 ||
    savedViews !== undefined;
  const foldedBar = bar && narrow;
  const barModified = savedViews
    ? savedViews.query !== ''
    : conditionController.count > 0;
  // The row of condition chips exists only while there is a chip; otherwise "Về mặc định" ends the toolbar row.
  // Folded under 640px the toggle chips live inside "Lọc"; one that is away from its default shows as a chip in that row, so
  // "Về mặc định" never stands alone with nothing to say what is applied.
  const foldedToggleChips = foldedBar
    ? (toggles ?? []).filter((toggle) => toggle.on)
    : [];
  const chipsShownInRow =
    (conditions !== undefined && conditionController.rows.length > 0) ||
    foldedToggleChips.length > 0;
  const emptyBlock = !showRows && state !== 'loading';
  // Nothing matches the applied filter: the message and its "Clear filters" stand on the page, with no frame or line
  // around them (owner, 2026-11-22).
  const filteredEmpty = emptyBlock && (state === 'no-results' || chipsShown);
  // A page may hold the phone's sort button beside its own filters (`SortSlotContext`).
  const sortSlot = useContext(SortSlotContext);
  const sortAway = Boolean(phoneSort && sortSlot && !foldedBar);
  const hasToolbar = Boolean(
    bar ||
    toolbar ||
    hasStateActions ||
    search !== undefined ||
    conditions !== undefined ||
    summary != null ||
    (phoneSort && !sortAway) ||
    // A tree with "Open all" and "Close all" has its toolbar even with no search (the trial balance).
    tree?.onOpenAll ||
    tree?.onCloseAll,
  );
  const showFeedback = !showRows || state === 'refresh-failed';
  // Every visible column, and the trailing gear cell of a table without a row actions column.
  const headerColumnCount = Math.max(1, table.getVisibleLeafColumns().length);
  const showPagination =
    pagination &&
    (state === 'ready' || (state === 'refresh-failed' && rows.length > 0));
  // A new query hides the previous rows at once; keep their body and footer
  // geometry while it loads so the page below does not jump.
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const cardListRef = useRef<HTMLUListElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const [reserved, setReserved] = useState<{
    readonly body: number;
    readonly footer: number;
  }>();
  if (!showRows && state !== 'loading' && reserved !== undefined)
    setReserved(undefined);
  useEffect(() => {
    const body = bodyRef.current ?? cardListRef.current;
    if (!showRows || !body || typeof ResizeObserver === 'undefined') return;
    const footer = footerRef.current;
    const observer = new ResizeObserver(() => {
      const next = {
        body: body.offsetHeight,
        footer: footer?.offsetHeight ?? 0,
      };
      setReserved((old) =>
        old?.body === next.body && old.footer === next.footer ? old : next,
      );
    });
    observer.observe(body);
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
  }, [showRows, showPagination, cards]);
  const reserving = state === 'loading' && reserved !== undefined;

  // Pinned columns stick at the sum of the widths before them, measured, since a column without a set width takes
  // its content's width.
  const headerRef = useRef<HTMLTableSectionElement>(null);
  const pinnedKey = [selectable ? selectionColumnId : '', ...pinnedIds].join(
    '\u0000',
  );
  const selecting = barRows.length > 0;
  const [pinnedLeft, setPinnedLeft] = useState<
    Readonly<Record<string, number>>
  >({});
  useEffect(() => {
    const head = headerRef.current;
    const ids = pinnedKey.split('\u0000').filter(Boolean);
    if (!head || ids.length < 2 || typeof ResizeObserver === 'undefined')
      return;
    const measure = () => {
      const next: Record<string, number> = {};
      let left = 0;
      for (const id of ids) {
        const cell = head.querySelector<HTMLElement>(
          `[data-column="${globalThis.CSS.escape(id)}"]`,
        );
        if (!cell) continue;
        next[id] = left;
        left += cell.offsetWidth;
      }
      setPinnedLeft((old) =>
        Object.keys(next).length === Object.keys(old).length &&
        Object.entries(next).every(([id, value]) => old[id] === value)
          ? old
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const cell of head.querySelectorAll('th')) observer.observe(cell);
    return () => observer.disconnect();
  }, [pinnedKey, showRows, selecting]);
  // A table wider than its place (a portrait tablet, many columns) scrolls sideways on purpose: the container is
  // marked `data-scroll-x` and keeps its bar in view (`scroll-shown`), and two buttons above the table move it a
  // screen back or forward, since a touch screen hides scrollbars (responsive review 2026-11-21). The pinned gear
  // column's line marks where the columns pass under.
  const [scrollable, setScrollable] = useState({ back: false, forward: false });
  const scrollColumns = (direction: 1 | -1) => {
    const container = headerRef.current?.closest<HTMLElement>(
      '[data-slot="table-container"]',
    );
    container?.scrollBy({
      left: direction * container.clientWidth * 0.8,
      behavior: 'smooth',
    });
  };
  useEffect(() => {
    const container = headerRef.current?.closest<HTMLElement>(
      '[data-slot="table-container"]',
    );
    if (!container || typeof ResizeObserver === 'undefined') return;
    const mark = () => {
      // The cell under the gear is 40px wide while the table scrolls (styles.css, `col[data-filler]`), so it is left out
      // of the question: counted, those 40px kept a table that fits scrolling for good once one layout had been wider,
      // with the last amount behind the gear.
      const filler = container.querySelector<HTMLElement>(
        'thead [data-slot="data-table-filler"]',
      );
      const wide =
        container.scrollWidth - (filler?.offsetWidth ?? 0) >
        container.clientWidth + 1;
      if (wide) container.dataset.scrollX = 'true';
      else delete container.dataset.scrollX;
      container.classList.toggle('scroll-shown', wide);
      // The column-settings gear stays at the table's right end while the columns scroll sideways (owner 2026-12-06: "dính cái
      // cấu hình cột vào cuối bảng"): it is drawn at the table's own end, so it is moved back to the visible edge by this much.
      // On the `thead`, where the gear is: on the container the inherited property restyled every cell (sticky-head.ts).
      headerRef.current?.style.setProperty(
        '--gear-shift',
        `${Math.min(0, container.scrollLeft + container.clientWidth - container.scrollWidth)}px`,
      );
      const back = wide && container.scrollLeft > 1;
      const forward =
        wide &&
        container.scrollLeft + container.clientWidth <
          container.scrollWidth - 1;
      // The pinned columns draw their line only while columns pass under them (styles.css, "Pinned cells").
      if (back) container.dataset.scrollBack = 'true';
      else delete container.dataset.scrollBack;
      if (forward) container.dataset.scrollForward = 'true';
      else delete container.dataset.scrollForward;
      setScrollable((old) =>
        old.back === back && old.forward === forward ? old : { back, forward },
      );
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(container);
    const table = container.firstElementChild;
    if (table) observer.observe(table);
    container.addEventListener('scroll', mark, { passive: true });
    return () => {
      observer.disconnect();
      container.removeEventListener('scroll', mark);
    };
  }, [showRows]);
  // The toolbar and the column heads stay in view while the page scrolls (sticky-head.ts, styles.css).
  const rootRef = useRef<HTMLDivElement>(null);
  useKeptScroll(rootRef, tableId);
  useStickyHead(
    rootRef,
    `${emptyBlock}-${cards ? 'cards' : 'rows'}-${hasToolbar}`,
  );
  const pinnedStyle = (id: string): CSSProperties | undefined =>
    pinnedIds.includes(id) || (selectable && id === selectionColumnId)
      ? { left: pinnedLeft[id] ?? 0 }
      : undefined;
  // The last column pinned to the left draws the thin line where the scrolling columns pass under it. The tick box column
  // always sticks, pinned columns or none (ERPNext's grid: its checkbox and index columns always do, owner 2026-12-07).
  const pinnedEdge =
    pinnedIds.at(-1) ?? (selectable ? selectionColumnId : undefined);
  const pinnedOf = (id: string): Pinned | undefined =>
    id === pinnedEdge
      ? 'start-edge'
      : pinnedIds.includes(id) || (selectable && id === selectionColumnId)
        ? 'start'
        : id === actionsColumnId
          ? 'end'
          : undefined;

  // Application change, at the owner's request (2026-11-21, docs/design/table.md item 2): every column keeps a width
  // of its own, so dragging one column changes that column only and the table is as wide as its columns. A column
  // without a saved width takes the width the browser first gives it, measured once the rows show; after that the
  // table switches to a fixed layout, and a trailing filler cell takes whatever room is left (or the table scrolls).
  // The measurement is redone when the visible columns change or the table's own width changes (a window resized, the
  // sidebar opened), so paging does not make columns jump but a resize never leaves stale widths. When the measured
  // columns are wider than the table, the widest columns without a saved width are capped until they fit (never below
  // MIN_FLEX_WIDTH), so a desktop table wraps or truncates its long cells instead of scrolling sideways; chip lists
  // wrap. Only widths a person set by dragging can make it scroll (responsive review 2026-11-21: the Users table
  // measured 1116px in a 1094px place at 1440).
  const visibleIds = table.getVisibleLeafColumns().map((column) => column.id);
  const lastVisibleId = visibleIds[visibleIds.length - 1];
  // The font is part of the key: columns measured in the fallback font are too narrow once the real one has loaded.
  const fontEpoch = useFontEpoch();
  // A heading found cut while its column has no width a person set means the measurement was wrong (a font that was
  // not there yet, a change nobody reported): measure again, at most twice.
  const [stale, setStale] = useState(0);
  // A figure found cut in a body cell means the columns were measured on other rows (the first page, before a filter
  // or a sort brought longer amounts): measure again on the rows now shown. Counted per set of rows, so a column that
  // cannot be widened (no room) does not loop.
  const [staleRows, setStaleRows] = useState(0);
  const baseKey = `${visibleIds.join('\u0000')}\u0001${placeWidth}\u0001${fontEpoch}`;
  const measureKey = `${baseKey}\u0001${stale}\u0001${staleRows}`;
  const [measured, setMeasured] = useState<KeptWidths & { key: string }>();
  const widthsKey =
    memoryKey === undefined ? undefined : `${memoryKey}\u0001${baseKey}`;
  // A table shown again takes the widths it had; anything found cut or filled since measures again.
  const current: KeptWidths | undefined =
    measured?.key === measureKey
      ? measured
      : stale === 0 && staleRows === 0
        ? recallMeasure<KeptWidths>(widthsKey)
        : undefined;
  const fixedLayout = current !== undefined;
  useEffect(() => {
    if (placeWidth > 0)
      keepMeasure(memoryKey, { place: placeWidth, naturals, heights });
  }, [memoryKey, placeWidth, naturals, heights]);
  // The numbers the last measure read from the DOM, and what they were read on (see the measure below).
  const measureCacheRef = useRef<{
    rows: unknown;
    defs: unknown;
    font: number;
    stale: number;
    staleRows: number;
    place: number;
    first: string | undefined;
    last: string | undefined;
    natural: Record<string, number>;
    heading: Record<string, number>;
    /** The least a heading needs to read on two lines (its longest line at the best split, with its sort mark and padding). */
    headingTwo: Record<string, number>;
    /** Columns with nothing in any drawn row: they are as wide as their heading (two lines at most). */
    empty: string[];
  } | null>(null);
  useLayoutEffect(() => {
    const head = headerRef.current;
    if (!head || !showRows || selecting || cards || fixedLayout) return;
    // The place just read is on its way into state: measure once, for it.
    if (placeShown.current !== placeWidth) return;
    // Every leaf heading, wherever its row is: under a two-tier head some stand in the first row, spanning both.
    const cells = head.querySelectorAll<HTMLElement>('th[data-leaf]');
    // perf-client7: what each column needs (below) does not depend on the other columns, so when the columns change and
    // nothing else does (a table first drawn with every column, before the place is known, then drawn again without the
    // ones it has no room for) the numbers of the last pass are used again and no row is laid out for them. Only for
    // the same rows, columns, font, place, first and last column (the first is bold, the last keeps room for the gear),
    // a one-tier head (a spanning heading shares its width with the columns under it), and no tree or groups.
    const cache = measureCacheRef.current;
    const reuse =
      cache !== null &&
      cache.rows === rows &&
      cache.defs === withSelection &&
      cache.font === fontEpoch &&
      cache.stale === stale &&
      cache.staleRows === staleRows &&
      cache.place > 0 &&
      cache.place === placeWidth &&
      cache.first === firstDataColumn &&
      cache.last === lastVisibleId &&
      tree === undefined &&
      !groups &&
      head.querySelectorAll('tr').length === 1 &&
      cells.length === visibleIds.length &&
      visibleIds.every((id) => (cache.natural[id] ?? 0) > 0);
    // The width the automatic layout gave a column is read only for a column nothing else decides: one the person gave
    // a width, or one that declares neither `fitWidth` nor `autoHide`. Every other column takes its natural width below.
    const needsAuto =
      !reuse ||
      visibleIds.some(
        (id) =>
          declared.includes(id) &&
          !(
            widths[id] === undefined &&
            (fitInfo.get(id)?.fitWidth !== undefined ||
              fitInfo.get(id)?.autoHide !== undefined)
          ),
      );
    const next: Record<string, number> = {};
    const natural: Record<string, number> = {};
    const heading: Record<string, number> = {};
    const headingTwo: Record<string, number> = {};
    let empty = new Set<string>();
    let place = cache?.place ?? 0;
    if (needsAuto) {
      for (const cell of cells) next[cell.dataset.column!] = cell.offsetWidth;
      // A table not laid out yet (hidden, or a test document) measures zero; it keeps the automatic layout.
      if (!visibleIds.every((id) => (next[id] ?? 0) > 0)) {
        setUnmeasurable(true);
        return;
      }
      // perf-client7: the place is read here, in the layout the cells above were read in. It used to be read after the
      // table's width was put back, which made the browser lay out every row a third time (the table in its automatic
      // layout again) only to answer `clientWidth`; the place does not depend on the table's width, so the value is the same.
      place = wrapperRef.current ? placeOf(wrapperRef.current) : 0;
    } else {
      for (const cell of cells) next[cell.dataset.column!] = 0;
    }
    if (reuse) {
      Object.assign(natural, cache.natural);
      Object.assign(heading, cache.heading);
      Object.assign(headingTwo, cache.headingTwo);
      empty = new Set(cache.empty);
    } else {
      // What each column needs is its width when the table is as wide as its content (`max-content`): in the table's
      // own automatic layout a column is stretched to fill the place, or squeezed to its longest word.
      const tableElement = head.closest('table');
      if (tableElement) {
        const before = tableElement.style.width;
        tableElement.style.width = 'max-content';
        for (const cell of cells) {
          const id = cell.dataset.column!;
          // Rounded up from the real box: `offsetWidth` rounds down, and a badge 78.4px wide in a 78px cell showed "…" (rule 22).
          natural[id] = Math.max(
            cell.offsetWidth,
            Math.ceil(cell.getBoundingClientRect().width / cssZoom(cell)),
          );
          // The heading alone (its text and sort mark, with the cell's padding): no column is squeezed below it.
          // A heading that cannot sort is measured too (`data-table-heading`): only the sortable ones used to be, so a plain
          // column such as a tree's number was squeezed below its heading (owner, 2026-11-28).
          const sort = cell.querySelector<HTMLElement>(
            '[data-slot="data-table-sort"], [data-slot="data-table-heading"]',
          );
          if (sort) {
            // The head cell that carries the column gear has 26px more padding at its end (`data-gear`): the last column's
            // heading needs that much more than the others.
            const gear = id === lastVisibleId ? gearHeadExtra() : 0;
            heading[id] = sort.offsetWidth + HEADING_PADDING + gear;
            headingTwo[id] = twoLineHeadingWidth(sort) + gear;
          }
        }
        tableElement.style.width = before;
        // A column with nothing in any drawn row (and not the first one, which carries the record's name) asks for no more
        // than its heading: the room goes to the columns that have text (owner 2026-12-06, "chia bề rộng cột").
        if (rows.length > 0) {
          const filled = new Set<string>();
          for (const cell of tableElement.querySelectorAll<HTMLElement>(
            'tbody td[data-column]',
          )) {
            const id = cell.dataset.column!;
            if (isFilled(cell)) filled.add(id);
          }
          for (const id of visibleIds)
            if (!filled.has(id) && id !== firstDataColumn) empty.add(id);
        }
      }
      measureCacheRef.current = {
        rows,
        defs: withSelection,
        font: fontEpoch,
        stale,
        staleRows,
        place,
        first: firstDataColumn,
        last: lastVisibleId,
        natural: { ...natural },
        heading: { ...heading },
        headingTwo: { ...headingTwo },
        empty: [...empty],
      };
    }
    setNaturals((old) => {
      let changed = false;
      const merged = { ...old };
      for (const id of visibleIds) {
        const key = naturalKey(id);
        for (const [slot, width] of [
          [key, natural[id]],
          [`${key}${HEADING_SLOT}`, heading[id]],
        ] as const) {
          if (width > 0 && width > (merged[slot] ?? 0) + 1) {
            merged[slot] = width;
            changed = true;
          }
        }
      }
      return changed ? merged : old;
    });
    const flexible = visibleIds.filter(
      (id) =>
        widths[id] === undefined &&
        declared.includes(id) &&
        id !== selectionColumnId &&
        id !== actionsColumnId,
    );
    // A column that declares its width rules is measured by what it needs, not by the room the automatic layout gave
    // it; one that cannot squeeze (no `wrap`) keeps that width as its floor, so its heading is never cut.
    // The checkbox and actions cells are what they need, not what the automatic layout gave them.
    for (const id of visibleIds)
      if (!declared.includes(id) && natural[id] > 0)
        // The tick column is 40px (44px under a finger) whatever the cell measured: the box stands in the middle with 12px
        // each side, so the column line never touches it (owner 2026-12-06; styles.css, "Selection column").
        next[id] = id === selectionColumnId ? selectColumnWidth() : natural[id];
    const floors: Record<string, number> = {};
    for (const id of flexible) {
      const info = fitInfo.get(id);
      const fitted =
        info !== undefined &&
        (info.fitWidth !== undefined || info.autoHide !== undefined);
      const squeezes = info?.wrap && !(info.compact && isCompactPlace(place));
      // An empty column is as wide as its heading on two lines, nothing for its fit width or its minimum.
      if (empty.has(id) && heading[id] > 0) {
        const own = Math.max(
          72,
          fitInfo.get(id)?.minWidth ?? 0,
          headingTwo[id] ??
            Math.ceil((heading[id] - HEADING_PADDING) / 2) +
              HEADING_PADDING +
              8,
        );
        next[id] = own;
        floors[id] = own;
        continue;
      }
      if (fitted && natural[id] > 0)
        next[id] = squeezes
          ? Math.max(natural[id], info.fitWidth ?? 0)
          : natural[id];
      if (squeezes || !fitted) {
        const own = Math.max(info?.minWidth ?? 0, heading[id] ?? 0);
        if (own > 0) floors[id] = own;
      } else if (natural[id] > 0) floors[id] = natural[id];
    }
    // A heading breaks only between its words and takes two lines at most: no column is narrower than its heading on two lines
    // (the longest word counts, so "Opening" is never read "Openin/g"). A table that cannot give every column that much scrolls
    // sideways (rule 22).
    for (const id of flexible) {
      const least = headingTwo[id];
      if (!(least > 0)) continue;
      if ((next[id] ?? 0) < least) next[id] = least;
      if ((floors[id] ?? 0) < least) floors[id] = least;
    }
    // The gear cell at the end of the head takes 40px of the place too (`growColumns` below counts it): squeezing
    // against the whole place left a table up to 40px wider than its box, with its last column under a scrollbar.
    const fitted = {
      ...next,
      ...fitColumns(next, flexible, place, floors),
    };
    // Spare room goes to the columns before the filler cell does (owner, 2026-11-28; table.md, "Bề rộng dư"): the name
    // column first, up to a width that still reads as a name, then the other text columns up to half as much again.
    // The filler is what is left when every column is as wide as it reasonably gets.
    if (place > 0) {
      const total = Object.values(fitted).reduce(
        (sum, width) => sum + width,
        0,
      );
      // An empty column stays as narrow as its heading: it takes none of the spare room.
      const eligible = flexible.filter(
        (id) =>
          !fitInfo.get(id)?.end && !fitInfo.get(id)?.tight && !empty.has(id),
      );
      const wrapIds = eligible
        .filter((id) => fitInfo.get(id)?.wrap)
        .sort(
          (a, b) =>
            (fitInfo.get(b)?.minWidth ?? 0) - (fitInfo.get(a)?.minWidth ?? 0),
        );
      // A tree's name column is the name: it also gets room for names opened a few levels deeper than the roots it was
      // measured on, so Cây and Bảng share one arrangement of columns (owner, 2026-11-28).
      const nameId =
        treeColumn !== undefined && eligible.includes(treeColumn)
          ? treeColumn
          : wrapIds[0];
      if (nameId !== undefined && !wrapIds.includes(nameId))
        wrapIds.unshift(nameId);
      Object.assign(
        fitted,
        growColumns(
          fitted,
          [
            // A column the squeeze cut gets its own text back before any column grows past its text: the name first,
            // then the others evenly, so the one that lacks little is whole (#227, #233). The squeeze takes more than it
            // must where narrow columns count at the flexible floor.
            { ids: wrapIds.slice(0, 1), cap: (id) => next[id] ?? 0 },
            { ids: wrapIds.slice(1), cap: (id) => next[id] ?? 0 },
            {
              ids: wrapIds,
              cap: (id) =>
                id === nameId
                  ? NAME_MAX_WIDTH + (treeColumn === id ? 160 : 0)
                  : TEXT_MAX_WIDTH,
            },
            {
              ids: eligible.filter((id) => !wrapIds.includes(id)),
              cap: (_id, width) => Math.round(width * 1.5),
            },
          ],
          place - total,
          // Two or three columns cannot fill a wide screen at their caps: they take the rest too, so the filler stays small.
          // Owner 2026-12-13 ("cột cuối để trống rộng", Người dùng at 1858px): with more columns, the room left past every cap
          // goes to the name column (the one that wraps), never to an empty band at the end of the table.
          flexible.length <= 3
            ? eligible
            : nameId !== undefined
              ? [nameId]
              : [],
        ),
      );
    }
    const kept: KeptWidths = { widths: fitted, empty: [...empty] };
    keepMeasure(widthsKey, kept);
    setMeasured({ key: measureKey, ...kept });
  }, [
    showRows,
    selecting,
    cards,
    fixedLayout,
    measureKey,
    widthsKey,
    visibleIds,
    widths,
    declared,
    selectionColumnId,
    actionsColumnId,
    fitInfo,
    place,
    naturalKey,
    treeColumn,
    hasActionsColumn,
    rows,
    withSelection,
    fontEpoch,
    stale,
    staleRows,
    placeWidth,
    firstDataColumn,
    lastVisibleId,
    tree,
    groups,
  ]);
  // The same words in the same widths are cut where they were: a table shown again (a drawer kept and reopened runs
  // every effect again) does not measure every head once more, 75 ms of a reopened record (performance.md).
  const headCheckedRef = useRef<string | null>(null);
  useEffect(() => {
    const head = headerRef.current;
    if (!fixedLayout || stale >= 2 || !head || selecting) return;
    const checked = `${JSON.stringify(widths)}${JSON.stringify(current?.widths)}${stale}${fontEpoch}${head.textContent}`;
    if (headCheckedRef.current === checked) return;
    headCheckedRef.current = checked;
    const cut = [...head.querySelectorAll<HTMLElement>('th[data-column]')].some(
      (cell) =>
        widths[cell.dataset.column ?? ''] === undefined &&
        cell.querySelector('.sr-only') === null &&
        [cell, ...cell.querySelectorAll<HTMLElement>('*')].some(
          (element) =>
            element.scrollWidth > element.clientWidth + 1 &&
            getComputedStyle(element).overflow !== 'visible' &&
            (element.textContent ?? '').trim() !== '',
        ),
    );
    if (cut) setStale((count) => count + 1);
  }, [fixedLayout, stale, selecting, widths, current, fontEpoch]);
  // Owner 2026-11-28: "Còn nợ" showed "23.985…" after a filter, because the widths were measured on the first rows
  // (all zeros). A column that does not wrap and has no width a person set must never cut its cell: when a body cell is
  // cut, the columns are measured again on the rows now drawn (naturals only rise, the text columns give way first).
  // perf-client5: a new set of many rows draws its first STAGED_ROWS in one task and the rest in the next frame, so the
  // person sees the page they asked for (and the click's feedback) after a third of the work instead of all of it.
  // Only once the columns are measured (the first draw measures on every row, as before), and never for a tree, groups,
  // cards or a selection; `grown` holds the rows array that is drawn in full.
  const [grown, setGrown] = useState<unknown>();
  const staged =
    fixedLayout &&
    !selecting &&
    !cards &&
    tree === undefined &&
    !groups &&
    rows.length > STAGE_AFTER_ROWS &&
    grown !== rows;
  useEffect(() => {
    if (!staged) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setGrown(rows), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [staged, rows]);
  // A long table keeps only the rows near the window (row-window.ts). Not a tree: its keys move from row to row.
  const windowable =
    fixedLayout &&
    !cards &&
    tree === undefined &&
    showRows &&
    entries.length > WINDOW_AFTER_ROWS;
  // As JSON: a row id may hold any character, so no separator is safe.
  const keyText = windowable ? JSON.stringify(entries.map(entryKey)) : '';
  const windowKeys = useMemo(
    () => (keyText ? (JSON.parse(keyText) as string[]) : undefined),
    [keyText],
  );
  const rowWindow = useRowWindow(windowKeys, bodyRef, wrapperRef, heights);
  // Before the columns have widths: only the rows that decide them are drawn (sample-rows.ts). Everything is drawn when
  // a measure was found wrong.
  const sampling =
    !fixedLayout &&
    stale === 0 &&
    staleRows === 0 &&
    !unmeasurable &&
    !cards &&
    tree === undefined &&
    showRows &&
    rows.length > STAGE_AFTER_ROWS;
  const sampleKey = sampling ? visibleIds.join('\u0000') : '';
  const samples = useMemo(
    () =>
      sampleKey
        ? sampleRows(rows, sampleKey.split('\u0000'), STAGED_ROWS)
        : undefined,
    [rows, sampleKey],
  );
  let drawnEntries: readonly BodyEntry<TData>[] = entries;
  // Where each drawn entry stands among all of them.
  let drawnFrom = 0;
  if (samples) {
    const at = new Map(rows.map((row, index) => [row.id, index]));
    drawnEntries = entries.filter(
      (entry) => entry.kind === 'line' || samples.has(at.get(entry.row.id)!),
    );
  } else if (rowWindow) {
    drawnFrom = rowWindow.from;
    drawnEntries = entries.slice(rowWindow.from, rowWindow.to);
  } else if (staged) drawnEntries = entries.slice(0, STAGED_ROWS);
  // The room of the rows not drawn yet while sampling, so the page is as long as it will be.
  const sampleRest = samples ? (entries.length - drawnEntries.length) * 37 : 0;
  const rowsSeenRef = useRef<string | null>(null);
  const rowsRetriesRef = useRef(0);
  const rowsCutWidthsRef = useRef<string | null>(null);
  const rowsCheckedRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!fixedLayout || !body || selecting || cards) {
      rowsCheckedRef.current = null;
      return;
    }
    const signature = rows.map((item) => item.id).join('\u0000');
    if (rowsSeenRef.current !== signature) {
      rowsSeenRef.current = signature;
      rowsRetriesRef.current = 0;
      rowsCutWidthsRef.current = null;
    }
    if (rowsRetriesRef.current >= 3) return;
    // Some of the values below are new on every render, so this ran when a drawer opened over the list and laid the whole
    // table out again. The same words in the same widths are cut where they were: nothing to ask the layout (performance.md).
    const checked = `${JSON.stringify(widths)}${JSON.stringify(current?.widths)}${staged}${body.textContent}`;
    if (rowsCheckedRef.current === checked) return;
    rowsCheckedRef.current = checked;
    const emptied = new Set(current?.empty);
    const cut = [...body.querySelectorAll<HTMLElement>('td[data-column]')].some(
      (cell) => {
        const id = cell.dataset.column ?? '';
        // A column measured as empty that has something now: it is as narrow as its heading.
        if (emptied.has(id) && widths[id] === undefined && isFilled(cell))
          return true;
        return (
          declared.includes(id) &&
          widths[id] === undefined &&
          !fitInfo.get(id)?.wrap &&
          cell.scrollWidth > cell.clientWidth + 1 &&
          // perf-client5: a cell no wider than the column's measured natural width is cut because the place has no room
          // (fitColumns squeezed it), not because the columns were measured on other rows; measuring again can raise
          // no natural, so it would cost two more layouts of every row to end in the widths already there.
          cell.scrollWidth > (naturals[naturalKey(id)] ?? 0) + 1
        );
      },
    );
    if (cut) {
      // perf-client4b: a measure that ends in the same widths as the one that found the cut (a column with no room to
      // widen: Nhật ký, the ledger) gives the same widths again, so it is not repeated; each repeat was a full layout of
      // the table (Nhật ký measured 3 times per page change, 5 on load). The widths are what they were: a repeat that
      // changes nothing is the only kind this skips.
      const sizes = JSON.stringify(current ?? {});
      if (rowsCutWidthsRef.current === sizes) return;
      rowsCutWidthsRef.current = sizes;
      rowsRetriesRef.current += 1;
      setStaleRows((count) => count + 1);
    }
    // perf-client3: this used to run after every render of the table (a selection, a hover state, a toolbar change),
    // reading `scrollWidth` of every body cell each time (a forced layout). A cell can only become cut when the rows,
    // the widths or the columns change, so it runs on those.
  }, [
    fixedLayout,
    selecting,
    cards,
    rows,
    widths,
    declared,
    fitInfo,
    current,
    naturals,
    naturalKey,
    staged,
    // Rows that came into the window have not been looked at.
    drawnFrom,
  ]);
  const widthOf = (id: string): number | undefined =>
    widths[id] ?? current?.widths[id];
  // The filler stands before the row actions column, which stays at the right edge, or before the gear cell.
  // The gear no longer has a column of its own (Làm lại 3): it sits over the head's last cell, so without row actions
  // the filler stands last (`END_FILLER`).
  const fillerBefore = hasActionsColumn ? actionsColumnId : END_FILLER;
  const filler = fixedLayout ? (
    <TableHead aria-hidden data-slot='data-table-filler' className='p-0' />
  ) : null;
  // perf-client.md C1: each body row is a memoised `DataTableRow`, so a host re-render (a drawer opening, a toolbar
  // change) or a selection change draws only the rows whose content changed. What a row needs from the table's
  // geometry is gathered into one plain object, kept by content: it changes, and every row draws again, only when a
  // width, a pin, the first column or the filler changes, as when a column is dragged or resized.
  const visibleColumns = table.getVisibleLeafColumns();
  const reservedColumnIds = useMemo(
    () => [selectionColumnId, actionsColumnId ?? ''],
    [selectionColumnId, actionsColumnId],
  );
  const layoutKey = JSON.stringify({
    cells: Object.fromEntries(
      visibleIds.map((id) => {
        const width = widthOf(id);
        return [
          id,
          {
            width,
            pinned: pinnedOf(id),
            left: pinnedStyle(id)?.left,
            first: id === firstDataColumn || undefined,
            truncate:
              (width !== undefined &&
                declared.includes(id) &&
                !fitInfo.get(id)?.wrap) ||
              undefined,
            gearEnd:
              (!hasActionsColumn &&
                id === lastVisibleId &&
                fitInfo.get(id)?.end) ||
              undefined,
          },
        ];
      }),
    ),
    fillerBefore: fixedLayout ? fillerBefore : null,
    settingsCell: !hasActionsColumn,
  } satisfies RowLayout);
  const rowLayout = useMemo(
    () => JSON.parse(layoutKey) as RowLayout,
    [layoutKey],
  );
  // The host usually passes a new `onRowClick` on every render; rows get one stable function that calls the latest.
  // It runs only from a click, so reading the latest is what the host meant.
  const onRowClickRef = useRef(onRowClick);
  useLayoutEffect(() => {
    onRowClickRef.current = onRowClick;
  });
  const stableRowClick = useCallback(
    (row: Row<TData>) => onRowClickRef.current?.(row),
    [],
  );
  const rowClick = onRowClick ? stableRowClick : undefined;
  const clickableRef = useRef(rowClickable);
  useLayoutEffect(() => {
    clickableRef.current = rowClickable;
  });
  const stableClickable = useCallback(
    (row: Row<TData>) => clickableRef.current?.(row) ?? true,
    [],
  );
  const canClick = rowClickable ? stableClickable : undefined;
  // A tree row asked for by id is brought into view once, when it is drawn (it may appear only after its branch
  // is read); a new nonce asks again.
  const scrolledRef = useRef<number>(undefined);
  const scrollTo = tree?.scrollTo;
  useEffect(() => {
    if (!scrollTo || scrolledRef.current === scrollTo.nonce) return;
    const frame = requestAnimationFrame(() => {
      const row = wrapperRef.current?.querySelector(
        `[data-tree-row="${CSS.escape(scrollTo.id)}"]`,
      );
      if (!row) return;
      scrolledRef.current = scrollTo.nonce;
      row.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollTo, rows.length]);
  const columnSpan = headerColumnCount + (fixedLayout ? 1 : 0);
  const headerRows = rowWindow ? table.getHeaderGroups().length : 0;
  const outsideRows = (topLines?.length ?? 0) + (bottomLines?.length ?? 0);
  const colgroup = fixedLayout ? (
    <colgroup>
      {visibleIds.flatMap((id) => [
        ...(id === fillerBefore
          ? [<col key='data-table-filler' data-filler='' />]
          : []),
        <col key={id} style={{ width: widthOf(id) }} />,
      ])}
      {fillerBefore === END_FILLER ? (
        <col key='data-table-filler' data-filler='' />
      ) : null}
    </colgroup>
  ) : null;

  // Dragging a header across the others moves its column (table.md, "Kéo cột"); the keyboard does it in
  // "Column settings". Plain pointer events: a drag context per table would add a live region to every list.
  const [drop, setDrop] = useState<ColumnDrop>();
  // The drag's listeners were made with the render it started in; the drop it ends on is read from here.
  const dropRef = useRef<ColumnDrop | undefined>(undefined);
  const columnDrag: ColumnDrag = {
    move(from, x) {
      const head = headerRef.current;
      if (!head) return;
      let next: ColumnDrop | undefined;
      for (const cell of head.querySelectorAll<HTMLElement>(
        'th[data-movable]',
      )) {
        const rect = cell.getBoundingClientRect();
        const id = cell.dataset.column;
        if (id === undefined || x < rect.left || x > rect.right) continue;
        next = { from, to: id, after: x > rect.left + rect.width / 2 };
      }
      dropRef.current = next;
      setDrop((old) =>
        old?.from === next?.from &&
        old?.to === next?.to &&
        old?.after === next?.after
          ? old
          : next,
      );
    },
    end(cancelled) {
      const target = dropRef.current;
      dropRef.current = undefined;
      setDrop(undefined);
      if (cancelled || !target || target.from === target.to) return;
      const order = resolved.order.filter((id) => id !== target.from);
      const at = order.indexOf(target.to);
      if (at < 0) return;
      order.splice(target.after ? at + 1 : at, 0, target.from);
      persist({ ...resolved, order });
    },
  };
  // The gear of a table without an actions column is drawn at the table's own end and moved back to the visible edge by
  // `--gear-shift` as the columns scroll. The gear of a table WITH an actions column sits in that column's head, which is
  // pinned to the right edge already (`data-pinned='end'`): it needs no shift, and a shift moved it out of its own cell
  // onto the heading of the column before it ("Trạng thái" read "hái", owner 2026-12-06).
  const gearButton = (shift: boolean) => (
    <Button
      variant='ghost'
      size='icon-sm'
      data-slot='data-table-settings'
      aria-label={t('dataTable.columns.title')}
      // Solid backing 8px wider each side than the button, so a heading scrolled under it never shows half a word.
      className='relative z-10 bg-table-head shadow-[-8px_0_0_0_var(--table-head),8px_0_0_0_var(--table-head)]'
      style={
        shift ? { transform: 'translateX(var(--gear-shift, 0px))' } : undefined
      }
      onClick={(event) => {
        event.stopPropagation();
        setSettingsOpen(true);
      }}
    >
      <Settings2Icon />
    </Button>
  );
  const settingsButton = gearButton(true);
  const actionsGearButton = gearButton(false);

  const scrollButtons =
    !cards && !emptyBlock && (scrollable.back || scrollable.forward) ? (
      <ScrollButtons
        className={cn('h-9 shrink-0 items-center', bar && 'ml-auto')}
        back={scrollable.back}
        forward={scrollable.forward}
        onScroll={scrollColumns}
      />
    ) : null;
  return (
    // 12px between the toolbar, the chips of the applied conditions and the table (docs/design/table.md, "Khoảng cách
    // thanh công cụ và bảng", 2026-11-22).
    <div ref={rootRef} className={cn('flex flex-col gap-3', className)}>
      {sortAway && sortSlot && phoneSort
        ? createPortal(
            <DataTableSortMenu
              table={table}
              compact
              getColumnLabel={phoneSort}
            />,
            sortSlot,
          )
        : null}
      {hasToolbar ? (
        // One row on every width (mobile.md M4.1): the search box, "Filter", the phone's Sort button and the host's
        // extras, then the chips of the applied conditions; the row wraps when they do not fit, each new line flush
        // with the search box. The column scroll buttons stay at the top right, out of the wrapping part
        // (owner, 2026-11-22: light chips on the toolbar's row, docs/design/table.md "Lọc nâng cao").
        <div data-slot='data-table-toolbar' className='flex items-start gap-2'>
          <div
            // With the list toolbar the rows stack (tabs, toolbar, applied); otherwise the wrapper adds no box.
            className={bar ? 'flex min-w-0 flex-1 flex-col gap-2' : 'contents'}
          >
            {bar ? (
              <ListToolbarTop
                quickTabs={quickTabs}
                // Under 640px the toggle chips are inside "Lọc". Without tabs they stand on the toolbar's own row (below),
                // never alone on a row above it (R4-4, the account tree's "Ngừng dùng").
                toggles={foldedBar || !quickTabs ? undefined : toggles}
              />
            ) : null}
            <div
              data-slot='data-table-toolbar-main'
              // Chips 6px apart; under a finger 16px between lines, so the 44px presses of two lines do not overlap.
              className='flex min-w-0 flex-1 flex-wrap items-center gap-1.5 pointer-coarse:gap-y-4'
            >
              {search !== undefined ? (
                <div
                  className={cn(
                    'flex min-w-0 flex-1 basis-40 md:max-w-sm',
                    // With conditions the box keeps one width on a desktop, so the chips do not resize it.
                    (conditions !== undefined || tree !== undefined) &&
                      'md:w-60 md:flex-none',
                  )}
                >
                  {search}
                </div>
              ) : null}
              {conditions === undefined ? null : (
                <DataTableFilterButton
                  controller={conditionController}
                  extra={
                    foldedBar && toggles?.length ? (
                      <ToggleChips toggles={toggles} />
                    ) : undefined
                  }
                  changed={foldedBar && toggles?.some((toggle) => toggle.on)}
                />
              )}
              {bar && !foldedBar && !quickTabs && toggles?.length ? (
                <ToggleChips toggles={toggles} inline />
              ) : null}
              {savedViews && viewsStore ? (
                <SavedViewsMenu
                  store={viewsStore}
                  current={savedViews}
                  controlled={
                    foldedBar
                      ? { open: savedOpen, onOpenChange: setSavedOpen }
                      : undefined
                  }
                />
              ) : null}
              {foldedBar && (moreMenu || getColumnLabel) ? (
                <ToolbarMoreMenu
                  table={table}
                  items={moreMenu?.(table)}
                  getColumnLabel={getColumnLabel}
                  onSelectMode={
                    cards && selectable && selectOnDemand && !selectMode
                      ? () => setSelectMode(true)
                      : undefined
                  }
                  onReset={
                    barModified && !chipsShownInRow
                      ? () => savedViews?.reset()
                      : undefined
                  }
                  onSaved={
                    savedViews && viewsStore
                      ? () => setSavedOpen(true)
                      : undefined
                  }
                />
              ) : phoneSort && !sortAway ? (
                <DataTableSortMenu
                  table={table}
                  compact
                  getColumnLabel={phoneSort}
                />
              ) : null}
              {viewSwitch}
              {cards &&
              selectable &&
              selectOnDemand &&
              !selectMode &&
              !foldedBar ? (
                <Button
                  type='button'
                  variant='secondary'
                  data-slot='data-table-select-mode'
                  className='pointer-coarse:min-h-11'
                  onClick={() => setSelectMode(true)}
                >
                  {t('listToolbar.selectMany')}
                </Button>
              ) : null}
              {foldedBar && moreMenu ? null : toolbar?.(table)}
              {bar && !foldedBar && !chipsShownInRow && barModified ? (
                <ListToolbarReset
                  modified
                  onReset={() => savedViews?.reset()}
                />
              ) : null}
              {bar ? scrollButtons : null}
              {/* A tree's "Open all" and "Close all" stand right after the host's own controls (its view switch). */}
              {tree ? <TreeToolbarButtons tree={tree} /> : null}
              {conditions === undefined || bar ? null : (
                <DataTableFilterChips
                  controller={conditionController}
                  // The host's own "clear" covers its search and conditions together; without one, the conditions go
                  // here.
                  onClear={() => {
                    clearFilters();
                    if (!onClearFilters) conditionController.clear();
                  }}
                />
              )}
              {summary != null ? (
                <span
                  data-slot='data-table-summary'
                  className='ml-auto hidden text-sm text-muted-foreground md:inline'
                >
                  {summary}
                </span>
              ) : null}
              <ListFeedbackActions
                state={state}
                // With chips on show, × and their "Clear filters" are the page's way to clear (owner, 2026-11-22: three
                // clear buttons for one job); the empty state keeps its own.
                onClear={
                  !chipsShown && (columnFilters.length > 0 || onClearFilters)
                    ? clearFilters
                    : undefined
                }
                filtered={clearsWithResults}
                onRetry={onRetry}
                busy={loading}
              />
            </div>
            {bar && conditions !== undefined ? (
              <ListToolbarApplied
                chips={
                  <DataTableFilterChips
                    controller={conditionController}
                    showClear={false}
                  />
                }
                hasChips={chipsShownInRow}
                toggleChips={foldedToggleChips}
                modified={barModified}
                savedViews={savedViews}
                store={viewsStore}
              />
            ) : null}
          </div>
          {/* Moving the columns of a table wider than its place sits at the end of the toolbar's first line, not on a
              row of its own above the table (owner, 2026-11-22). With the list toolbar the first line is the tabs, so
              the buttons go to the end of the search line instead. */}
          {!bar ? scrollButtons : null}
        </div>
      ) : null}
      {cards ? (
        <div className='relative'>
          <RefreshIndicator
            pending={Boolean(loading && showRows && state !== 'refresh-failed')}
            identity={loadingIdentity}
          />
          {showFeedback ? (
            <div
              className={cn(!filteredEmpty && 'rounded-lg border')}
              style={
                reserving && reserved.body > 0
                  ? { height: reserved.body }
                  : undefined
              }
            >
              {state !== 'loading' || loading !== false ? (
                <TableFeedback
                  emptyState={emptyState}
                  noResultsState={noResultsState}
                  state={state}
                  identity={loadingIdentity}
                  empty={emptyMessage}
                  emptyAction={emptyAction}
                  noResults={noResults}
                  noResultsAction={noResultsAction}
                />
              ) : null}
            </div>
          ) : null}
          {showRows &&
          selectionHeader &&
          // Also a table whose host has no bulk bar: its ticked card brings the row too.
          (table.getIsSomeRowsSelected() ||
            table.getIsAllRowsSelected() ||
            (selectOnDemand && selectMode)) ? (
            // Select all on this page stays available without the table header (mobile.md M3.2).
            <div
              data-slot='data-table-card-select-all'
              className='mb-2 flex items-center gap-3 rounded-lg border px-4 py-2 text-sm'
            >
              <label className='flex min-w-0 flex-1 items-center gap-3'>
                {flexRender(
                  selectionHeader.column.columnDef.header,
                  selectionHeader.getContext(),
                )}
                {/* Visible and clickable, but not read out: the header checkbox carries its own name, and a label's text
                    would be added to it (Base UI names a checkbox by its enclosing label), reading it twice. */}
                <span aria-hidden='true'>
                  {t('dataTable.selectPage', {
                    defaultValue: 'Select all on this page',
                  })}
                </span>
              </label>
              {selectOnDemand ? (
                <Button
                  type='button'
                  variant='ghost'
                  data-slot='data-table-select-done'
                  className='shrink-0 pointer-coarse:min-h-11'
                  onClick={() => {
                    table.resetRowSelection();
                    setSelectMode(false);
                  }}
                >
                  {t('listToolbar.selectDone')}
                </Button>
              ) : null}
            </div>
          ) : null}
          {showRows ? (
            <ul
              ref={cardListRef}
              aria-busy={loading}
              className={cn('flex flex-col gap-2', showFeedback && 'mt-2')}
            >
              {(topLines ?? []).map((line) => (
                <DataTableLineCard
                  key={`top:${line.key}`}
                  line={line}
                  labelOf={labelOf}
                />
              ))}
              {entries.map((entry) =>
                entry.kind === 'line' ? (
                  <DataTableLineCard
                    key={`line:${entry.line.key}`}
                    line={entry.line}
                    labelOf={labelOf}
                  />
                ) : (
                  <DataTableCard
                    key={entry.row.id}
                    row={entry.row}
                    original={entry.row.original}
                    index={entry.row.index}
                    columns={visibleColumns}
                    selected={entry.row.getIsSelected()}
                    render={cards}
                    actionsColumnId={actionsColumnId}
                    selectionColumnId={
                      selectable && cardsSelectable ? selectionColumnId : null
                    }
                  />
                ),
              )}
              {(bottomLines ?? []).map((line) => (
                <DataTableLineCard
                  key={`bottom:${line.key}`}
                  line={line}
                  labelOf={labelOf}
                />
              ))}
            </ul>
          ) : null}
          {showRows && barRows.length ? (
            <CardSelectionBar phone={phone} onHeight={setCardBarHeight}>
              <SelectionBar
                stacked={phone}
                count={barRows.length}
                actions={actions}
                rows={barRows}
                onDone={() => table.resetRowSelection()}
              />
            </CardSelectionBar>
          ) : null}
        </div>
      ) : (
        // No frame around the table: the header bar and thin row rules carry it (docs/design/table.md, item 1).
        <div ref={wrapperRef} className='relative' data-slot='data-table'>
          <TablePlaceContext.Provider value={place}>
            {!hasToolbar &&
            !emptyBlock &&
            (scrollable.back || scrollable.forward) ? (
              <ScrollButtons
                className='mb-1 justify-end'
                back={scrollable.back}
                forward={scrollable.forward}
                onScroll={scrollColumns}
              />
            ) : null}
            {/* A retry after a refresh failure is announced by its own toolbar button. */}
            <RefreshIndicator
              pending={Boolean(
                loading && showRows && state !== 'refresh-failed',
              )}
              identity={loadingIdentity}
            />
            {/* Only retained rows are busy; a loading body owns its own busy region and status. */}
            {emptyBlock ? (
              // No rows to show: the feedback alone, without the column heads, so a table wider than its place neither
              // scrolls sideways nor shows heads cut at the edge (owner's screenshot, 2026-11-22). The table comes back
              // with its columns scrolled to the start.
              <div
                data-slot='data-table-feedback'
                className={cn(!filteredEmpty && 'border-t')}
              >
                <TableFeedback
                  emptyState={emptyState}
                  noResultsState={noResultsState}
                  state={state}
                  identity={loadingIdentity}
                  empty={emptyMessage}
                  emptyAction={emptyAction}
                  noResults={noResults}
                  noResultsAction={noResultsAction}
                />
              </div>
            ) : (
              <Table
                aria-busy={loading && showRows}
                aria-rowcount={
                  rowWindow
                    ? headerRows + entries.length + outsideRows
                    : undefined
                }
                className={fixedLayout ? 'table-fixed' : undefined}
                {...(tree
                  ? { role: 'treegrid', 'aria-label': tree.label }
                  : tableLabel
                    ? { 'aria-label': tableLabel }
                    : {})}
              >
                {colgroup}
                <TableHeader ref={headerRef}>
                  {barRows.length && !bulkDocked ? (
                    <TableRow data-slot='data-table-selection-bar'>
                      {table
                        .getHeaderGroups()
                        .at(-1)
                        ?.headers.filter(
                          (header) => header.column.id === selectionColumnId,
                        )
                        .map((header) => (
                          <TableHead
                            key={header.id}
                            data-column={header.column.id}
                            data-pinned={pinnedOf(header.column.id)}
                            style={pinnedStyle(header.column.id)}
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                          </TableHead>
                        ))}
                      <TableHead colSpan={columnSpan - 1}>
                        <SelectionBar
                          count={barRows.length}
                          actions={actions}
                          rows={barRows}
                          onDone={() => table.resetRowSelection()}
                        />
                      </TableHead>
                    </TableRow>
                  ) : (
                    table
                      .getHeaderGroups()
                      .map((headerGroup, groupIndex, all) => (
                        <TableRow key={headerGroup.id}>
                          {headerGroup.headers.map((header, at) => {
                            const id = header.column.id;
                            const left = headerGroup.headers[at - 1]?.column;
                            const isLeafColumn =
                              header.column.columns.length === 0;
                            // Under a two-tier head (a group of columns over others) a column without a group stands
                            // once, in the first row, spanning both; its placeholders and last-row cell draw nothing.
                            let shown = header;
                            let rowSpan: number | undefined;
                            if (isLeafColumn && all.length > 1) {
                              const lastRow = all[all.length - 1];
                              const own = lastRow.headers.find(
                                (item) =>
                                  item.column.id === id && !item.isPlaceholder,
                              );
                              const above =
                                groupIndex > 0 &&
                                all[groupIndex - 1].headers.some(
                                  (item) =>
                                    item.column.id === id && item.isPlaceholder,
                                );
                              if (header.isPlaceholder && own) {
                                if (above) return null;
                                shown = own;
                                rowSpan = all.length - groupIndex;
                              } else if (
                                groupIndex === all.length - 1 &&
                                header.column.depth < all.length - 1
                              )
                                return null;
                            }
                            const leaf = isLeafColumn;
                            const configurable = leaf && declared.includes(id);
                            return (
                              <Fragment key={header.id}>
                                {id === fillerBefore ? filler : null}
                                <HeaderCell
                                  header={shown}
                                  rowSpan={rowSpan}
                                  headRow={groupIndex}
                                  grouped={!isLeafColumn}
                                  configurable={configurable}
                                  resizeBefore={
                                    left !== undefined &&
                                    left.columns.length === 0 &&
                                    declared.includes(left.id)
                                  }
                                  width={widthOf(id)}
                                  pinned={pinnedOf(id)}
                                  style={pinnedStyle(id)}
                                  align={
                                    metaOf(
                                      header.column as Column<unknown, unknown>,
                                    ).align
                                  }
                                  drop={
                                    drop?.to === id && drop.from !== id
                                      ? drop.after
                                        ? 'after'
                                        : 'before'
                                      : undefined
                                  }
                                  dragged={drop?.from === id}
                                  drag={columnDrag}
                                  onSort={() => cycleSort(header.column)}
                                  onResize={(width) =>
                                    setDragWidth({ id, width })
                                  }
                                  onResizeEnd={(width) => {
                                    setDragWidth(undefined);
                                    if (width === undefined) return;
                                    persist({
                                      ...resolved,
                                      widths: {
                                        ...resolved.widths,
                                        [id]: width,
                                      },
                                    });
                                  }}
                                  settings={
                                    leaf && id === actionsColumnId
                                      ? actionsGearButton
                                      : undefined
                                  }
                                  overlay={
                                    leaf &&
                                    !hasActionsColumn &&
                                    id === lastVisibleId &&
                                    !filler
                                      ? settingsButton
                                      : undefined
                                  }
                                  gearRoom={
                                    leaf &&
                                    !hasActionsColumn &&
                                    id === lastVisibleId &&
                                    !!filler
                                  }
                                />
                              </Fragment>
                            );
                          })}
                          {!hasActionsColumn && groupIndex === all.length - 1
                            ? filler && (
                                // The gear is the head's corner: in the filler cell that ends the row (a column left out for
                                // width leaves a wide filler, and the gear over "Có" read as that column's button), and the
                                // filler is not a nameless column then. A filler narrower than the gear spills over the last
                                // cell's reserved 28px.
                                <TableHead
                                  data-slot='data-table-filler'
                                  className='relative p-0'
                                >
                                  <span
                                    data-slot='data-table-settings-overlay'
                                    className='absolute top-1/2 right-0.5 z-20 -translate-y-1/2'
                                  >
                                    {/* The filler is sticky at the right edge (styles.css, "The gear's own cell"), so the gear
                                        stays in it without being moved by `--gear-shift`. */}
                                    {actionsGearButton}
                                  </span>
                                </TableHead>
                              )
                            : null}
                        </TableRow>
                      ))
                  )}
                </TableHeader>
                <TableBody ref={bodyRef}>
                  {showFeedback ? (
                    <TableRow>
                      <TableCell
                        colSpan={columnSpan}
                        className='p-0'
                        style={
                          reserving && reserved.body > 0
                            ? { height: reserved.body }
                            : undefined
                        }
                      >
                        {/* Readiness may stay unresolved while the parent query is paused. */}
                        {state !== 'loading' || loading !== false ? (
                          <TableFeedback
                            emptyState={emptyState}
                            noResultsState={noResultsState}
                            state={state}
                            identity={loadingIdentity}
                            empty={emptyMessage}
                            emptyAction={emptyAction}
                            noResults={noResults}
                            noResultsAction={noResultsAction}
                          />
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {showRows
                    ? (topLines ?? []).map((line) => (
                        <DataTableLineRow
                          key={`top:${line.key}`}
                          line={line}
                          columns={visibleColumns}
                          layout={rowLayout}
                          reservedIds={reservedColumnIds}
                        />
                      ))
                    : null}
                  {/* No room, no row: the last record stays the last child and keeps no line under it. */}
                  {showRows && rowWindow && rowWindow.above > 0 ? (
                    <WindowSpace
                      side='above'
                      height={rowWindow.above}
                      span={columnSpan}
                    />
                  ) : null}
                  {showRows
                    ? drawnEntries.map((entry, at) =>
                        entry.kind === 'line' ? (
                          <DataTableLineRow
                            key={`line:${entry.line.key}`}
                            line={entry.line}
                            columns={visibleColumns}
                            layout={rowLayout}
                            reservedIds={reservedColumnIds}
                            windowRow={rowWindow && entryKey(entry)}
                            rowIndex={
                              rowWindow &&
                              headerRows +
                                (topLines?.length ?? 0) +
                                drawnFrom +
                                at +
                                1
                            }
                          />
                        ) : (
                          <DataTableRow
                            key={entry.row.id}
                            row={entry.row}
                            original={entry.row.original}
                            index={entry.row.index}
                            columns={visibleColumns}
                            selected={entry.row.getIsSelected()}
                            nextSelected={isSelectedEntry(drawnEntries[at + 1])}
                            windowRow={rowWindow && entryKey(entry)}
                            rowIndex={
                              rowWindow &&
                              headerRows +
                                (topLines?.length ?? 0) +
                                drawnFrom +
                                at +
                                1
                            }
                            selectionColumnId={selectionColumnId}
                            layout={rowLayout}
                            onRowClick={rowClick}
                            canClick={canClick}
                            rowData={rowData}
                            keyboard={rowKeyboard}
                            tree={treeBridge}
                          />
                        ),
                      )
                    : null}
                  {showRows &&
                  (rowWindow ? rowWindow.below : sampleRest) > 0 ? (
                    <WindowSpace
                      side='below'
                      height={rowWindow ? rowWindow.below : sampleRest}
                      span={columnSpan}
                    />
                  ) : null}
                </TableBody>
                {showRows && bottomLines?.length ? (
                  <TableFooter data-slot='data-table-foot-lines'>
                    {bottomLines.map((line) => (
                      <DataTableLineRow
                        key={line.key}
                        line={line}
                        columns={visibleColumns}
                        layout={rowLayout}
                        reservedIds={reservedColumnIds}
                      />
                    ))}
                  </TableFooter>
                ) : null}
              </Table>
            )}
            <ColumnSettingsDialog
              open={settingsOpen}
              onOpenChange={setSettingsOpen}
              resolved={resolved}
              measured={current?.widths}
              labelOf={labelOf}
              canHide={(id) => table.getColumn(id)?.getCanHide() !== false}
              onUpdate={(next) => {
                // The dialog's choices replace any column the View menu hid for this session.
                setColumnVisibility({});
                persist(next);
              }}
              onReset={() => {
                setColumnVisibility({});
                saveKeepingViews(null);
              }}
            />
          </TablePlaceContext.Provider>
        </div>
      )}
      {summary != null && showRows ? (
        <p className='text-sm text-muted-foreground md:hidden'>{summary}</p>
      ) : null}
      {showPagination || (pagination && reserving) ? (
        <div ref={footerRef} data-slot='data-table-footer'>
          <DataTablePagination
            table={table}
            pageSizeOptions={pageSizeOptions}
            // The bulk bar is the one place a selection is counted (owner's review 2026-11-24).
            showSelectedCount={showSelectedCount && !selectable}
            disabled={loading || !showPagination}
            countPending={!showPagination}
            pageBounds={pageBounds}
            numbered={numberedPages === true}
          />
        </div>
      ) : null}
      {!cards && bulkDocked && showRows && barRows.length ? (
        <CardSelectionBar phone={false} onHeight={setCardBarHeight}>
          <SelectionBar
            count={barRows.length}
            actions={actions}
            rows={barRows}
            onDone={() => table.resetRowSelection()}
          />
        </CardSelectionBar>
      ) : null}
      {(cards || bulkDocked) &&
      showRows &&
      barRows.length > 0 &&
      cardBarHeight ? (
        // The last thing of the list, after the pagination: as tall as the docked bulk bar (its safe-area padding
        // included) and a gap, so the last card and the pagination scroll up clear of it.
        <div
          aria-hidden='true'
          data-slot='data-table-card-selection-spacer'
          style={{ height: cardBarHeight + 8 }}
        />
      ) : null}
    </div>
  );
}

/** What a body row takes from the table's geometry, per visible column id (see `layoutKey` in `DataTable`). */
interface RowLayout {
  readonly cells: Readonly<
    Record<
      string,
      {
        readonly width?: number;
        readonly pinned?: Pinned;
        readonly left?: CSSProperties['left'];
        readonly first?: true;
        readonly truncate?: true;
        /** The last column, a number one, whose head keeps room for the gear: its cells keep the same room, so the heading sits over the figures. */
        readonly gearEnd?: true;
      }
    >
  >;
  /** The column the filler cell stands before, once the table has a fixed layout; `null` before that. */
  readonly fillerBefore: string | null;
  /** The table has no row actions column, so each row ends with the empty cell under the gear. */
  readonly settingsCell: boolean;
}

/**
 * What a memoised row or card shows, besides the `Row` object itself: TanStack builds new `Row` objects whenever
 * `data` changes, so rows compare by the record (`original`, kept by `useListData` when unchanged), its place, the
 * visible columns (a new array when the column definitions, their order or visibility change), and the selection.
 */
interface RowIdentity<TData> {
  readonly row: Row<TData>;
  readonly original: TData;
  readonly index: number;
  readonly columns: readonly Column<TData, unknown>[];
  readonly selected: boolean;
}

function sameRow<TData>(
  previous: RowIdentity<TData>,
  next: RowIdentity<TData>,
): boolean {
  return (
    previous.row.id === next.row.id &&
    previous.original === next.original &&
    previous.index === next.index &&
    previous.columns === next.columns &&
    previous.selected === next.selected
  );
}

interface DataTableRowProps<TData> extends RowIdentity<TData> {
  /** The next body row is selected too: styles.css joins a run of selected rows (it was a `:has(+ …)` rule). */
  readonly nextSelected?: boolean;
  /** The id of the selection column, whose cell alone reads `selected`. */
  readonly selectionColumnId?: string;
  readonly layout: RowLayout;
  readonly onRowClick?: (row: Row<TData>) => void;
  /** Which rows `onRowClick` applies to (`DataTable`'s `rowClickable`, kept stable). */
  readonly canClick?: (row: Row<TData>) => boolean;
  readonly rowData?: DataTableProps<TData>['rowData'];
  readonly keyboard?: boolean;
  /** Set in a tree table (`DataTable`'s `tree`). */
  readonly tree?: TreeBridge<TData>;
  /** In a table that keeps only the rows near the window: the row's key and its place among all rows. */
  readonly windowRow?: string;
  readonly rowIndex?: number;
}

/**
 * One body row (perf-client.md C1). It draws again only when `sameRow` or its `layout` or click handler says it
 * changed; a cell's output must therefore depend only on its record, its column definition and the row's selection,
 * which is what a column definition receives. Rendering behaviour is the inline row the table drew before.
 */
function DataTableRowImpl<TData>({
  row,
  selected,
  nextSelected,
  selectionColumnId,
  layout,
  onRowClick,
  canClick,
  rowData,
  keyboard,
  tree,
  windowRow,
  rowIndex,
}: DataTableRowProps<TData>): ReactElement {
  const filler = (
    <TableCell aria-hidden data-slot='data-table-filler' className='p-0' />
  );
  const info = tree?.info(row.original);
  const placeholder = info !== undefined && info.kind && info.kind !== 'node';
  const clickable =
    onRowClick !== undefined && !placeholder && (canClick?.(row) ?? true);
  return (
    <TableRow
      data-state={selected ? 'selected' : undefined}
      data-next-selected={selected && nextSelected ? '' : undefined}
      data-window-row={windowRow}
      aria-rowindex={rowIndex}
      className={cn(
        clickable && 'cursor-pointer',
        info?.tinted && 'bg-accent hover:bg-accent',
        tree && !placeholder && 'outline-none focus-visible:bg-muted/60',
      )}
      onClick={clickable ? () => onRowClick(row) : undefined}
      {...(clickable && keyboard && !tree
        ? {
            tabIndex: 0,
            onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
              // A control inside the row (a link, a button) keeps its own keys.
              if (event.target !== event.currentTarget) return;
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onRowClick(row);
              }
            },
          }
        : {})}
      {...Object.fromEntries(
        Object.entries(rowData?.(row.original) ?? {}).map(([name, value]) => [
          `data-${name}`,
          value,
        ]),
      )}
      {...(tree && info
        ? {
            'data-tree-row': row.id,
            'aria-level': info.depth + 1,
            'aria-expanded': info.hasChildren ? info.open : undefined,
            'aria-busy': info.kind === 'skeleton' || undefined,
            'data-fresh': info.tinted || undefined,
            tabIndex: placeholder ? undefined : 0,
            onKeyDown: placeholder
              ? undefined
              : (event: KeyboardEvent<HTMLTableRowElement>) => {
                  // The arrow, the row's menu and any control inside do their own keys.
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    if (onRowClick) onRowClick(row);
                    else if (info.hasChildren) tree.toggle(row.original);
                  } else if (
                    event.key === 'ArrowRight' &&
                    info.hasChildren &&
                    !info.open
                  )
                    tree.toggle(row.original);
                  else if (
                    event.key === 'ArrowLeft' &&
                    info.hasChildren &&
                    info.open
                  )
                    tree.toggle(row.original);
                  else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    moveFocus(event.currentTarget, 1);
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    moveFocus(event.currentTarget, -1);
                  } else if (event.key === 'Home' || event.key === 'End') {
                    // Back to the top (or down to the end) of a long, fully opened tree without the pointer.
                    event.preventDefault();
                    moveFocus(
                      event.currentTarget,
                      event.key === 'Home' ? 'first' : 'last',
                    );
                  }
                },
          }
        : {})}
    >
      {row.getVisibleCells().map((cell) => {
        const id = cell.column.id;
        if (tree === undefined) {
          // A cell of a plain table is its own memo: select-all or one tick redraws the selection column's cell and
          // the row's `data-state`, not every other cell of every row (perf-client4a, perf-client.md section 12).
          return (
            <Fragment key={cell.id}>
              {id === layout.fillerBefore ? filler : null}
              <DataTableBodyCell
                cell={cell}
                own={layout.cells[id] ?? NO_CELL_LAYOUT}
                selected={id === selectionColumnId ? selected : undefined}
              />
            </Fragment>
          );
        }
        const own = layout.cells[id] ?? {};
        const align = metaOf(cell.column as Column<unknown, unknown>).align;
        const treeColumn = tree !== undefined && id === tree.column;
        // A placeholder row draws only the tree column, and a branch being read only a bar in it.
        const content =
          placeholder && !treeColumn ? null : info?.kind === 'skeleton' ? (
            <TreeSkeleton info={info} />
          ) : (
            flexRender(cell.column.columnDef.cell, cell.getContext())
          );
        return (
          <Fragment key={cell.id}>
            {id === layout.fillerBefore ? filler : null}
            <TableCell
              data-column={id}
              data-pinned={own.pinned}
              data-first={own.first}
              className={cn(
                align === 'end' && 'text-right tabular-nums',
                own.truncate && 'truncate',
              )}
              style={{
                ...widthStyle(own.width),
                ...(own.left === undefined ? {} : { left: own.left }),
              }}
            >
              {treeColumn && info ? (
                info.kind === 'skeleton' ? (
                  content
                ) : (
                  <TreeCell
                    info={info}
                    onToggle={() => tree.toggle(row.original)}
                  >
                    {content}
                  </TreeCell>
                )
              ) : (
                content
              )}
            </TableCell>
          </Fragment>
        );
      })}
      {layout.settingsCell && layout.fillerBefore !== null ? filler : null}
    </TableRow>
  );
}

const NO_CELL_LAYOUT: RowLayout['cells'][string] = {};

interface DataTableBodyCellProps<TData> {
  readonly cell: Cell<TData, unknown>;
  readonly own: RowLayout['cells'][string];
  /** Only the selection column's cell reads the row's selection; every other cell gets `undefined`. */
  readonly selected: boolean | undefined;
}

/**
 * One body cell of a table with no tree. It draws again only when its `Cell` (a new object whenever the data, the
 * columns or their visibility change), its layout or, for the selection column, the selection changes. A column
 * definition's `cell` must therefore not read the row's selection (none in the application does; the selection
 * column is the one that does, and it is given `selected`).
 */
function DataTableBodyCellImpl<TData>({
  cell,
  own,
}: DataTableBodyCellProps<TData>): ReactElement {
  const align = metaOf(cell.column as Column<unknown, unknown>).align;
  return (
    <TableCell
      data-column={cell.column.id}
      data-pinned={own.pinned}
      data-first={own.first}
      data-gear-end={own.gearEnd}
      className={cn(
        align === 'end' && 'text-right tabular-nums',
        own.truncate && 'truncate',
      )}
      style={{
        ...widthStyle(own.width),
        ...(own.left === undefined ? {} : { left: own.left }),
      }}
    >
      {flexRender(cell.column.columnDef.cell, cell.getContext())}
    </TableCell>
  );
}

const DataTableBodyCell = memo(
  DataTableBodyCellImpl,
  (previous, next) =>
    previous.cell === next.cell &&
    previous.own === next.own &&
    previous.selected === next.selected,
) as typeof DataTableBodyCellImpl;

const DataTableRow = memo(
  DataTableRowImpl,
  (previous, next) =>
    sameRow(previous, next) &&
    previous.nextSelected === next.nextSelected &&
    previous.selectionColumnId === next.selectionColumnId &&
    previous.layout === next.layout &&
    previous.onRowClick === next.onRowClick &&
    previous.canClick === next.canClick &&
    previous.rowData === next.rowData &&
    previous.keyboard === next.keyboard &&
    previous.windowRow === next.windowRow &&
    previous.rowIndex === next.rowIndex &&
    previous.tree === next.tree,
) as typeof DataTableRowImpl;

/** The room of the rows that are not drawn. */
function WindowSpace({
  side,
  height,
  span,
}: {
  readonly side: 'above' | 'below';
  readonly height: number;
  readonly span: number;
}): ReactElement {
  return (
    <tr aria-hidden data-window-space={side} style={{ overflowAnchor: 'none' }}>
      <td colSpan={span} style={{ height, padding: 0, border: 0 }} />
    </tr>
  );
}

function entryKey<TData>(entry: BodyEntry<TData>): string {
  return entry.kind === 'row' ? entry.row.id : `\u0002${entry.line.key}`;
}

/** A record of the table or a line around the records (`DataTableLine`), in the order they are drawn. */
type BodyEntry<TData> =
  | { readonly kind: 'row'; readonly row: Row<TData> }
  | { readonly kind: 'line'; readonly line: DataTableLine };

function isSelectedEntry<TData>(entry: BodyEntry<TData> | undefined): boolean {
  return entry?.kind === 'row' && entry.row.getIsSelected();
}

const LINE_TONE: Record<NonNullable<DataTableLine['tone']>, string> = {
  plain: 'font-medium hover:bg-transparent',
  group: 'bg-muted/50 font-medium',
  total: 'border-t font-medium hover:bg-transparent',
  grand: 'border-t-2 bg-muted/50 font-semibold',
};

/**
 * One line that is not a record, drawn with the table's own columns so the column lines and widths run straight through
 * it. The label sits in the first data column and spans up to the first column that has an amount.
 */
function DataTableLineRow<TData>({
  line,
  columns,
  layout,
  reservedIds,
  windowRow,
  rowIndex,
}: {
  readonly line: DataTableLine;
  readonly columns: readonly Column<TData, unknown>[];
  readonly layout: RowLayout;
  readonly reservedIds: readonly string[];
  readonly windowRow?: string;
  readonly rowIndex?: number;
}): ReactElement {
  const filler = (
    <TableCell aria-hidden data-slot='data-table-filler' className='p-0' />
  );
  const ids = columns.map((column) => column.id);
  const dataIds = ids.filter((id) => !reservedIds.includes(id));
  const span = line.label === undefined ? 0 : labelSpan(dataIds, line.cells);
  const covered = new Set(dataIds.slice(1, span));
  const tone = line.tone ?? 'plain';
  return (
    <TableRow
      data-line={tone}
      data-line-key={line.key}
      data-window-row={windowRow}
      aria-rowindex={rowIndex}
      {...Object.fromEntries(
        Object.entries(line.data ?? {}).map(([name, value]) => [
          `data-${name}`,
          value,
        ]),
      )}
      className={cn(LINE_TONE[tone], line.onClick && 'cursor-pointer')}
      onClick={line.onClick}
    >
      {columns.map((column) => {
        const id = column.id;
        if (covered.has(id)) return null;
        const own = layout.cells[id] ?? {};
        const first = span > 0 && id === dataIds[0];
        const align = metaOf(column as Column<unknown, unknown>).align;
        return (
          <Fragment key={id}>
            {id === layout.fillerBefore ? filler : null}
            <TableCell
              data-column={id}
              data-pinned={own.pinned}
              data-gear-end={own.gearEnd}
              colSpan={first && span > 1 ? span : undefined}
              className={cn(
                // A group's heading reads from the left; the label of a total sits against its figures.
                align === 'end' &&
                  !(first && tone === 'group') &&
                  'text-right tabular-nums',
                first && 'whitespace-normal text-foreground',
              )}
              style={{
                ...(first && span > 1 ? {} : widthStyle(own.width)),
                ...(own.left === undefined ? {} : { left: own.left }),
              }}
            >
              {/* A host may put a control in a reserved column too: the × of a line still being typed. */}
              {first ? line.label : line.cells?.[id]}
            </TableCell>
          </Fragment>
        );
      })}
      {layout.settingsCell && layout.fillerBefore !== null ? filler : null}
    </TableRow>
  );
}

/** A line on a phone: the host's own card, or the label over each amount under its column's name. */
function DataTableLineCard({
  line,
  labelOf,
}: {
  readonly line: DataTableLine;
  readonly labelOf: (id: string) => ReactNode;
}): ReactElement {
  const tone = line.tone ?? 'plain';
  const cells = Object.entries(line.cells ?? {}).filter(
    ([, value]) => value !== undefined && value !== null && value !== '',
  );
  return (
    <li
      data-slot='data-table-card-line'
      data-line={tone}
      data-line-key={line.key}
      {...Object.fromEntries(
        Object.entries(line.data ?? {}).map(([name, value]) => [
          `data-${name}`,
          value,
        ]),
      )}
      className={cn(
        'rounded-lg px-3 py-2 text-sm',
        tone === 'group' && 'mt-2 bg-muted/60 font-medium',
        tone === 'grand' && 'bg-muted/60 font-semibold',
        tone === 'total' && 'border-t font-medium',
        tone === 'plain' && 'font-medium',
      )}
    >
      {line.card ?? (
        <div className='flex flex-col gap-0.5'>
          {line.label !== undefined ? <span>{line.label}</span> : null}
          {cells.map(([id, value]) => (
            <span
              key={id}
              className='flex items-baseline justify-between gap-3'
            >
              <span className='text-xs font-normal text-muted-foreground'>
                {labelOf(id)}
              </span>
              <span className='tabular-nums'>{value}</span>
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

interface DataTableCardProps<TData> extends RowIdentity<TData> {
  readonly render: NonNullable<DataTableProps<TData>['renderCard']>;
  readonly actionsColumnId: string | null;
  /** The checkbox column, or null for a list without bulk actions. */
  readonly selectionColumnId: string | null;
}

/**
 * One phone card: the host's `renderCard` and the row's actions cell (mobile.md M3.1). Actions the card does not
 * place itself go to its top-right corner, with room kept for them so they never cover its text. Memoised like
 * `DataTableRow`, and by the reference of `renderCard`, which runs while the card draws: a host keeps it with
 * `useCallback` listing everything the card reads, or every card draws again with the host.
 */
const DataTableCard = memo(
  DataTableCardImpl,
  (previous, next) =>
    sameRow(previous, next) &&
    previous.render === next.render &&
    previous.actionsColumnId === next.actionsColumnId &&
    previous.selectionColumnId === next.selectionColumnId,
) as typeof DataTableCardImpl;

function DataTableCardImpl<TData>({
  row,
  selected,
  render,
  actionsColumnId,
  selectionColumnId,
}: DataTableCardProps<TData>): ReactElement {
  const cellOf = (id: string | null) =>
    id === null
      ? undefined
      : row.getVisibleCells().find((candidate) => candidate.column.id === id);
  const cell = cellOf(actionsColumnId);
  const selectCell = cellOf(selectionColumnId);
  // Phone tap targets are at least 32px (M8.1), even when the row's cell uses a smaller icon button.
  const actions = cell ? (
    <div
      data-slot='data-table-card-actions'
      className='flex shrink-0 items-center gap-1 [&_button]:min-h-8 [&_button]:min-w-8 [&_a]:min-h-8'
    >
      {flexRender(cell.column.columnDef.cell, cell.getContext())}
    </div>
  ) : null;
  // The checkbox of a list with bulk actions; under a finger its hit area is widened by styles.css.
  const select = selectCell ? (
    <div data-slot='data-table-card-select' className='flex shrink-0'>
      {flexRender(selectCell.column.columnDef.cell, selectCell.getContext())}
    </div>
  ) : null;
  let placed = actions === null;
  let selectPlaced = select === null;
  const content = render(row, {
    get actions() {
      placed = true;
      return actions;
    },
    get select() {
      selectPlaced = true;
      return select;
    },
  });
  return (
    <li
      data-slot='data-table-card'
      data-state={selected ? 'selected' : undefined}
      className={cn(
        (!placed || !selectPlaced) && 'relative',
        !placed && '[&>*:first-child]:pr-14',
        !selectPlaced && '[&>*:first-child]:pl-11',
      )}
    >
      {content}
      {selectPlaced ? null : (
        <div className='absolute top-3.5 left-3.5'>{select}</div>
      )}
      {placed ? null : <div className='absolute top-2 right-2'>{actions}</div>}
    </li>
  );
}

/** A header being dragged over the others: which column moves, and to which side of which one. */
interface ColumnDrop {
  readonly from: string;
  readonly to: string;
  readonly after: boolean;
}
interface ColumnDrag {
  readonly move: (from: string, clientX: number) => void;
  readonly end: (cancelled: boolean) => void;
}

/** Where a cell sticks: with the columns pinned left (the last of them marked), or with the row actions on the right. */
type Pinned = 'start' | 'start-edge' | 'end';

/** Three states on click: ascending, descending, then back to the list's own order (docs/design/table.md, item 1). */
function cycleSort<TData>(column: Column<TData, unknown>): void {
  const current = column.getIsSorted();
  if (current === false) column.toggleSorting(false);
  else if (current === 'asc') column.toggleSorting(true);
  else column.clearSorting();
}

function widthStyle(width: number | undefined): CSSProperties | undefined {
  return width === undefined
    ? undefined
    : { width, minWidth: width, maxWidth: width };
}

/** One header cell: sorts on click, moves by drag, and resizes from its right edge by pointer or arrow keys. */
function HeaderCell<TData>({
  header,
  rowSpan,
  headRow,
  grouped,
  configurable,
  resizeBefore,
  width,
  pinned,
  style,
  align,
  drop,
  dragged,
  drag,
  onSort,
  onResize,
  onResizeEnd,
  settings,
  overlay,
  gearRoom,
}: {
  readonly header: Header<TData, unknown>;
  /** A column without a group of a two-tier head spans both rows. */
  readonly rowSpan: number | undefined;
  /** The row of the head the cell stands in, 0 for the first. */
  readonly headRow: number;
  /** A group of columns over others: its name centred over them, not sortable or movable. */
  readonly grouped: boolean;
  readonly configurable: boolean;
  /** The column on the left can be resized: this cell takes the other half of that edge. */
  readonly resizeBefore: boolean;
  readonly width: number | undefined;
  readonly pinned: Pinned | undefined;
  readonly style: CSSProperties | undefined;
  readonly align: 'start' | 'end' | undefined;
  readonly drop: 'before' | 'after' | undefined;
  readonly dragged: boolean;
  readonly drag: ColumnDrag;
  readonly onSort: () => void;
  readonly onResize: (width: number) => void;
  readonly onResizeEnd: (width: number | undefined) => void;
  readonly settings: ReactNode;
  /**
   * The column-settings gear of a table with no row actions column, drawn over this (the last) cell's right end, which
   * keeps 28px free for it: the gear has no column of its own (docs/design/accounting-ui.md, "Làm lại 3").
   */
  readonly overlay?: ReactNode;
  /** The gear stands in the filler cell after this (last) cell, not over it: the cell still keeps the 28px free for it. */
  readonly gearRoom?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const column = header.column;
  // A pinned column keeps its place; it moves only in "Column settings".
  const movable = configurable && pinned === undefined;
  const cellRef = useRef<HTMLTableCellElement | null>(null);
  // A drag ends with a click on the header it started from; that click must not also sort.
  const movedRef = useRef(false);
  const startMove = (event: ReactPointerEvent<HTMLTableCellElement>) => {
    if (!movable || event.button !== 0) return;
    const startX = event.clientX;
    movedRef.current = false;
    const move = (next: PointerEvent) => {
      if (!movedRef.current && Math.abs(next.clientX - startX) < 6) return;
      movedRef.current = true;
      drag.move(column.id, next.clientX);
    };
    const finish = (cancelled: boolean) => () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      if (movedRef.current) drag.end(cancelled);
    };
    const up = finish(false);
    const cancel = finish(true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };
  const sorted = column.getCanSort() ? column.getIsSorted() : false;
  const content = header.isPlaceholder
    ? null
    : flexRender(column.columnDef.header, header.getContext());
  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = cellRef.current?.offsetWidth ?? width ?? 120;
    let latest = startWidth;
    let dragged = false;
    const live = perFrame(onResize);
    const move = (moved: PointerEvent) => {
      dragged = true;
      latest = clampWidth(
        startWidth + (moved.clientX - startX) / cssZoom(cellRef.current),
      );
      live.push(latest);
    };
    const up = () => {
      live.stop();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      // A press on the edge that never moved is not a resize: it must not freeze the measured width as the person's
      // own (that kept a heading cut for good, owner 2026-11-28).
      onResizeEnd(dragged ? latest : undefined);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return (
    <TableHead
      ref={cellRef}
      colSpan={header.colSpan}
      rowSpan={rowSpan}
      data-column={column.id}
      data-leaf={grouped ? undefined : true}
      data-group={grouped || undefined}
      data-head-row={headRow}
      data-pinned={pinned}
      data-movable={movable || undefined}
      data-dragging={dragged || undefined}
      data-drop={drop}
      aria-sort={
        column.getCanSort()
          ? sorted === 'asc'
            ? 'ascending'
            : sorted === 'desc'
              ? 'descending'
              : 'none'
          : undefined
      }
      className={cn(
        'group/head relative',
        align === 'end' && 'text-right',
        grouped && 'text-center',
        movable && 'cursor-grab active:cursor-grabbing',
      )}
      data-gear={overlay || gearRoom ? '' : undefined}
      style={{ ...widthStyle(width), ...style }}
      onPointerDown={startMove}
    >
      {column.getCanSort() ? (
        // Owner's request (2026-11-21): no ▾ sort menu beside the name; clicking the name cycles the sort.
        <button
          type='button'
          data-slot='data-table-sort'
          className={cn(
            'group/sort inline-flex max-w-full min-w-0 items-center gap-1 text-left',
            align === 'end' && 'flex-row-reverse text-right',
          )}
          onClick={(event) => {
            event.stopPropagation();
            if (movedRef.current) {
              movedRef.current = false;
              return;
            }
            onSort();
          }}
        >
          {/* A heading is never cut with an ellipsis: when the column is squeezed it takes a second or third line (rule 22). */}
          <span className='line-clamp-2 whitespace-normal'>{content}</span>
          <SortIndicator direction={sorted} />
        </button>
      ) : settings ? (
        // 16px high: the 28px button stands in the head's padding, so a head with the column settings is 30px like the others.
        <span className='flex h-4 items-center justify-end'>
          <span className='sr-only'>{content}</span>
          {settings}
        </span>
      ) : configurable && !header.column.columnDef.meta?.ownHead ? (
        <span data-slot='data-table-heading' title={t('dataTable.notSortable')}>
          {content}
        </span>
      ) : (
        <span data-slot='data-table-heading'>{content}</span>
      )}
      {overlay ? (
        <span
          data-slot='data-table-settings-overlay'
          className='absolute top-1/2 right-0.5 z-20 -translate-y-1/2'
          onPointerDown={(event) => event.stopPropagation()}
        >
          {overlay}
        </span>
      ) : null}
      {resizeBefore ? (
        // Head cells are stacked in order, so this one covers the half of the left column's handle that sticks out of it.
        // A press here is passed to that handle.
        <span
          aria-hidden
          title={t('dataTable.columns.resize')}
          data-slot='data-table-resize-before'
          className='absolute inset-y-1 left-0 z-10 w-1 cursor-col-resize touch-none'
          onPointerDown={(event) => {
            event.stopPropagation();
            event.preventDefault();
            cellRef.current?.previousElementSibling
              ?.querySelector('[data-slot=data-table-resize]')
              ?.dispatchEvent(
                new PointerEvent('pointerdown', event.nativeEvent),
              );
          }}
          onClick={(event) => event.stopPropagation()}
        />
      ) : null}
      {configurable ? (
        // Pointer only and hidden from assistive technology, so the header's name stays the column's name; the
        // keyboard sets a width in "Column settings".
        <div
          aria-hidden
          title={t('dataTable.columns.resize')}
          data-slot='data-table-resize'
          // The last column's handle stays inside the row: sticking out 4px made a table that fits scroll sideways (R4 step 0). The column
          // before the filler cell is the last one too when the filler has no width left (the reconciliation tables, B10 step 0).
          className='absolute inset-y-1 -right-1 z-10 w-2 cursor-col-resize touch-none rounded-full in-[th:last-child]:right-0 in-[th:has(+[data-slot=data-table-filler])]:right-0'
          onPointerDown={startResize}
          onClick={(event) => event.stopPropagation()}
        />
      ) : null}
    </TableHead>
  );
}

/**
 * The bulk bar on cards: docked at the bottom of the screen while cards are selected, full width on a phone, a floating
 * bar over the list's column on a tablet showing cards. The table ends with a spacer as tall as the bar (after its
 * pagination), so the last card and the pagination scroll up out from under it (owner's review 2026-11-24: "trên điện thoại, thanh hàng loạt thành thanh đáy").
 */
function CardSelectionBar({
  phone,
  onHeight,
  children,
}: {
  readonly phone: boolean;
  /** The bar's height with its safe-area padding; the table ends with a spacer as tall. */
  readonly onHeight: (height: number) => void;
  readonly children: ReactNode;
}): ReactElement {
  const barRef = useRef<HTMLDivElement>(null);
  const [column, setColumn] = useState<{ left: number; width: number }>();
  useLayoutEffect(() => {
    const bar = barRef.current;
    const list = bar?.parentElement;
    if (!bar || !list) return;
    const measure = () => {
      onHeight(bar.offsetHeight);
      const box = list.getBoundingClientRect();
      setColumn((old) =>
        old?.left === box.left && old.width === box.width
          ? old
          : { left: box.left, width: box.width },
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(list);
    return () => {
      observer.disconnect();
      onHeight(0);
    };
  }, [onHeight]);
  return (
    <>
      <div
        ref={barRef}
        data-slot='data-table-card-selection-bar'
        style={phone || !column ? undefined : column}
        className={cn(
          'fixed z-40 bg-background text-sm shadow-lg',
          phone
            ? 'inset-x-0 bottom-0 border-t px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]'
            : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))] rounded-lg border px-3 py-2',
        )}
      >
        {children}
      </div>
    </>
  );
}

/**
 * The header row while rows are selected (docs/design/table.md, "Chọn nhiều dòng"): "N selected", up to three
 * frequent actions as buttons, the others under ⋯, and Clear. A narrow bar keeps each button's icon and its label as
 * the name and tooltip. `stacked` is the bottom bar of cards: the count and Clear on one line, the actions below as
 * equal cells with the label under the icon. An action marked `destructive` asks before it runs.
 */
function SelectionBar<TData>({
  count,
  actions,
  rows,
  onDone,
  stacked = false,
}: {
  readonly count: number;
  readonly actions: readonly DataTableBulkAction<TData>[];
  readonly rows: readonly Row<TData>[];
  readonly onDone: () => void;
  readonly stacked?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState<DataTableBulkAction<TData>>();
  const [busy, setBusy] = useState(false);
  const run = async (action: DataTableBulkAction<TData>) => {
    setBusy(true);
    try {
      await action.onSelect(rows);
      onDone();
    } finally {
      setBusy(false);
      setConfirm(undefined);
    }
  };
  const start = (action: DataTableBulkAction<TData>) => {
    if (action.destructive) setConfirm(action);
    else void run(action);
  };
  const shown = actions.filter((action) => !action.menu).slice(0, 3);
  const rest = actions.filter((action) => !shown.includes(action));
  const safe = rest.filter((action) => !action.destructive);
  const destructive = rest.filter((action) => action.destructive);
  const titleOf = (label: ReactNode) =>
    typeof label === 'string' ? label : undefined;
  const more = t('dataTable.moreActions');
  const clear = t('dataTable.clearSelection');
  const itemIcon = (action: DataTableBulkAction<TData>) =>
    action.icon ? <action.icon aria-hidden='true' /> : null;

  const buttons = shown.map((action) =>
    stacked ? (
      <Button
        key={action.key}
        variant={action.destructive ? 'destructive' : 'ghost'}
        disabled={busy}
        className='h-auto min-w-0 flex-col gap-1 px-0.5 py-1.5 text-xs font-normal whitespace-normal'
        onClick={() => start(action)}
      >
        {itemIcon(action)}
        <span className='line-clamp-2 text-center leading-tight'>
          {action.label}
        </span>
      </Button>
    ) : (
      <Button
        key={action.key}
        variant={action.destructive ? 'destructive' : 'outline'}
        size='sm'
        disabled={busy}
        title={titleOf(action.label)}
        className='shrink-0'
        onClick={() => start(action)}
      >
        {itemIcon(action)}
        <span className={action.icon ? '@max-xl:sr-only' : undefined}>
          {action.label}
        </span>
      </Button>
    ),
  );
  const menu = rest.length ? (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          stacked ? (
            <Button
              variant='ghost'
              disabled={busy}
              className='h-auto min-w-0 flex-col gap-1 px-0.5 py-1.5 text-xs font-normal'
            />
          ) : (
            <Button
              variant='outline'
              size='icon-sm'
              disabled={busy}
              aria-label={more}
              title={more}
            />
          )
        }
      >
        <EllipsisIcon aria-hidden='true' />
        {stacked ? <span className='leading-tight'>{more}</span> : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={stacked ? 'end' : 'start'}
        side={stacked ? 'top' : 'bottom'}
        className='w-auto min-w-48'
      >
        {safe.map((action) => (
          <DropdownMenuItem key={action.key} onClick={() => start(action)}>
            {itemIcon(action)}
            {action.label}
          </DropdownMenuItem>
        ))}
        {safe.length && destructive.length ? <DropdownMenuSeparator /> : null}
        {destructive.map((action) => (
          <DropdownMenuItem
            key={action.key}
            variant='destructive'
            onClick={() => setConfirm(action)}
          >
            {itemIcon(action)}
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;
  const counted = (
    <span
      className='shrink-0 font-semibold text-foreground tabular-nums'
      aria-live='polite'
    >
      {t('dataTable.selected', { count })}
    </span>
  );

  return (
    <div
      data-slot='data-table-bulk-bar'
      className={cn(
        'min-w-0',
        stacked
          ? 'flex flex-col gap-1.5'
          : '@container flex items-center gap-2',
      )}
    >
      {stacked ? (
        <>
          <div className='flex items-center gap-2'>
            {counted}
            <Button
              variant='ghost'
              size='sm'
              className='ml-auto'
              onClick={onDone}
            >
              <XIcon aria-hidden='true' />
              {clear}
            </Button>
          </div>
          {shown.length || rest.length ? (
            <div
              role='toolbar'
              aria-label={t('dataTable.bulkActions')}
              className='grid auto-cols-fr grid-flow-col gap-0.5'
            >
              {buttons}
              {menu}
            </div>
          ) : null}
        </>
      ) : (
        <>
          {counted}
          {shown.length || rest.length ? (
            <div
              role='toolbar'
              aria-label={t('dataTable.bulkActions')}
              className='flex min-w-0 items-center gap-1.5'
            >
              {buttons}
              {menu}
            </div>
          ) : null}
          <Button
            variant='ghost'
            size='sm'
            className='ml-auto shrink-0'
            title={clear}
            onClick={onDone}
          >
            <XIcon aria-hidden='true' />
            <span className='@max-2xl:sr-only'>{clear}</span>
          </Button>
        </>
      )}
      <ConfirmDialog
        open={confirm !== undefined}
        onClose={() => {
          if (!busy) setConfirm(undefined);
        }}
        title={confirm?.destructive?.title ?? ''}
        description={confirm?.destructive?.description}
        confirmLabel={confirm?.destructive?.confirmLabel ?? ''}
        busy={busy}
        onConfirm={() => {
          if (confirm) void run(confirm);
        }}
      />
    </div>
  );
}

/**
 * The body of a list that shows no rows: the host's own `emptyState` or `noResultsState` when it gave one, otherwise
 * the shared one-line feedback.
 */
function TableFeedback({
  emptyState,
  noResultsState,
  ...props
}: ComponentProps<typeof ListFeedback> & {
  readonly emptyState?: ReactNode;
  readonly noResultsState?: ReactNode;
}): ReactElement {
  if (props.state === 'empty' && emptyState !== undefined)
    return <>{emptyState}</>;
  if (props.state === 'no-results' && noResultsState !== undefined)
    return <>{noResultsState}</>;
  return <ListFeedback {...props} />;
}

/** The two buttons that move a table wider than its place a screen back or forward. */
function ScrollButtons({
  back,
  forward,
  onScroll,
  className,
}: {
  readonly back: boolean;
  readonly forward: boolean;
  readonly onScroll: (direction: 1 | -1) => void;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot='data-table-scroll-buttons'
      className={cn('flex gap-1', className)}
    >
      <Button
        variant='ghost'
        size='icon-sm'
        disabled={!back}
        aria-label={t('dataTable.scrollColumnsBack')}
        title={t('dataTable.scrollColumnsBack')}
        onClick={() => onScroll(-1)}
      >
        <ChevronLeftIcon />
      </Button>
      <Button
        variant='ghost'
        size='icon-sm'
        disabled={!forward}
        aria-label={t('dataTable.scrollColumnsForward')}
        title={t('dataTable.scrollColumnsForward')}
        onClick={() => onScroll(1)}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  );
}
