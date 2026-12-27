import { perFrame } from '#lib/per-frame';
import { cssZoom } from '#lib/css-zoom';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  Keyboard,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useContext,
} from 'react';
import { flushSync } from 'react-dom';
import { cn } from 'cn';

import { ColumnSettingsDialog } from '#components/data-table/column-settings-dialog';
import { ToneChip } from '#components/tone-chip';
import { useTableSettings } from '#hooks/use-table-settings';
import { Button } from '#components/ui/button';
import { LineMarksContext } from './line-marks.js';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Tooltip, TooltipContent } from '#components/ui/tooltip';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { ShortCardContext, type CardSub } from '../short-form/card-line.js';
import { LineSheet, type LineSheetRow } from '../short-form/line-sheet.js';
import type { OpenRowControl } from './open-row-control.js';
import { actionsTrack, trackOf } from './doc-lines-track.js';
import {
  SHORT_ACTIONS_ONE_PX,
  SHORT_ONE_BUTTON_BELOW_PX,
  SHORT_ACTIONS_PX,
  SHORT_NAME_MIN_PX,
} from '#components/short-form/widths';
import {
  arrangeLineColumns,
  clampLineWidth,
  isRequiredColumn,
  lineSettingsOf,
  lineTableId,
  RESIZE_BIG_STEP_PX,
  RESIZE_STEP_PX,
} from './doc-lines-columns.js';
import { opensLineDetails } from './open-line.js';
import {
  DocDetailsHost,
  DocSubline,
  planDetails,
  type DocDetail,
  type DocDetailsPlan,
} from './doc-line-details.js';

/** What a column holds; the card of a narrow screen lays them out by it. */
export type DocLineRole =
  'name' | 'quantity' | 'rate' | 'percent' | 'amount' | 'text';

export interface DocLineColumn {
  readonly key: string;
  readonly header: string;
  /** A red star after the header: every line returned must fill it. */
  readonly markRequired?: boolean;
  /** What a short header stands for; the header's tooltip ("Nợ lúc lập": "Còn nợ lúc lập phiếu"). */
  readonly hint?: string;
  readonly role: DocLineRole;
  /** Heading and cell from the left edge, whatever the role says (a bar with its own two ends). */
  readonly align?: 'start';
  /** The CSS track of the column; a sensible default by role (spec: qty 128, rate 112, percent 64, amount 132). */
  readonly width?: string;
  /** The card of a narrow pane leaves this column out (the name's cell says it in words instead, given `layout`). */
  readonly cardHidden?: boolean;
  /** The read card of a short form says this value with no label before it (a kind, a date, a status). */
  readonly cardBare?: boolean;
  /**
   * How the column's cell sits in a card: `pair` shares a row with the next `pair` cell (Nợ and Có side by side, each a
   * figure of at most 13 digits), `full` takes a row of its own. Without it the role decides (`CARD_CELL`).
   */
  readonly card?: 'pair' | 'full';
  /** A column the line cannot do without (the quantity): the column settings never hide it. The name column is always so. */
  readonly required?: boolean;
  /** The name column keeps the floor its page declared (a `minmax(11rem,…)` is not raised to 13rem): for a table whose other columns hold inputs that cannot be narrower (the invoice at 1166px; coordinator 2026-12-08). */
  readonly keepFloor?: boolean;
  /** A header too long for its narrow column takes two lines instead of widening it. */
  readonly wrapHeader?: boolean;
  /** Hidden until a person shows it with the column settings (the price columns of a delivery note, mock phieu-giao-nhap). */
  readonly defaultHidden?: boolean;
  /** Hidden because it repeats the head on every line: waits in "Column settings" only, no arrow opens the line for it. */
  readonly quietWhenHidden?: boolean;
  /** Pinned at the left until a person arranges the table: the figures scroll sideways under it in a narrow drawer (the costing order, the invoice item). */
  readonly defaultPinned?: boolean;
}

export interface DocLineRow {
  readonly id: string;
}

/** The edit table turns into cards below 48rem of its own width, the read table below 40rem. */
export const EDIT_CARD_BELOW_PX = 768;
export const VIEW_CARD_BELOW_PX = 640;
/** The record frame's width (64rem) from which it has two columns and the line table is never a card. */
const TWO_COLUMN_PX = 1024;

/**
 * The cells of a card's figure rows (flex, wrapping). A money cell asks for 11.5rem (room for 15 digits and their dots)
 * and grows into what is left, so it wraps to its own line before it would ever cut a digit; the quantity and the
 * percent are small and fixed. The item name is not here: it takes the whole width of the card.
 */
const CARD_CELL: Record<DocLineRole, string> = {
  name: 'grow basis-[8rem]',
  quantity: 'grow-0 shrink-0 basis-[5.5rem]',
  rate: 'grow basis-[11.5rem]',
  percent: 'grow basis-[4rem]',
  amount: 'grow basis-[11.5rem]',
  text: 'grow basis-[8rem]',
};

/** A cell with nothing to say: no label is drawn for it. */
const isBlank = (content: ReactNode): boolean =>
  content === null ||
  content === undefined ||
  content === false ||
  (typeof content === 'string' && ['', '-', '—'].includes(content.trim()));

/** A text column that holds a unit (`uom`, `unit`): the card joins it to the first quantity instead of giving it a line. */
const isUnitColumn = (column: DocLineColumn): boolean =>
  column.role === 'text' && /(^|\.)(uom|unit|stockUom)$/i.test(column.key);

/**
 * One fact of a read card: label at the start, value at the end of the same line. A page's cell may draw an element that shows
 * nothing (an empty note); the line then hides itself, so no label is left without a value (components.md, "Thẻ dòng").
 */
function CardFact({
  role,
  header,
  children,
}: {
  readonly role: DocLineRole;
  readonly header: string;
  readonly children: ReactNode;
}): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const line = ref.current;
    const value = line?.lastElementChild;
    if (!line || !value) return;
    const text = (value.textContent ?? '').trim();
    const shows =
      text !== '' && text !== '-' && text !== '—'
        ? true
        : Boolean(value.querySelector('svg, img, button, input'));
    line.style.display = shows ? '' : 'none';
  });
  return (
    <div
      ref={ref}
      data-doc-cell
      data-card-role={role}
      className='flex min-w-0 items-baseline justify-between gap-3'
    >
      <span className='shrink-0 text-xs text-muted-foreground'>{header}</span>
      {/* Pages draw their read cells with the height of an input and start-aligned in a card; a fact line needs neither. */}
      <span className='min-w-0 text-right text-sm tabular-nums break-words [&_.text-left]:text-right [&_div]:min-h-0! [&_span]:min-h-0! [&_div]:justify-end! [&_div]:w-auto!'>
        {children}
      </span>
    </div>
  );
}

/**
 * A cell of a card being edited. A box to type in keeps its label above it; a cell that only shows a figure or a word (the book
 * quantity, the difference, the unit) is a fact line like those of a read card, label at the start and value at the end, and an
 * empty one leaves no label behind (components.md, "Thẻ dòng"; seen 20/12/2026 on the stock count).
 */
function EditCardCell({
  column,
  role,
  header,
  className,
  children,
}: {
  readonly column: string;
  readonly role: DocLineRole;
  readonly header: string;
  readonly className: string;
  readonly children: ReactNode;
}): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  const valueRef = useRef<HTMLDivElement | null>(null);
  const [plain, setPlain] = useState(false);
  useLayoutEffect(() => {
    const box = ref.current;
    const value = valueRef.current;
    if (!box || !value) return;
    const read = (): void => {
      const hasControl = Boolean(
        value.querySelector(
          'input, select, textarea, button, [role=combobox], [role=switch], [role=checkbox]',
        ),
      );
      const text = (value.textContent ?? '').trim();
      const empty =
        !hasControl &&
        !value.querySelector('svg, img') &&
        (text === '' || text === '-' || text === '—');
      box.style.display = empty ? 'none' : '';
      setPlain((was) => (was === !hasControl ? was : !hasControl));
    };
    read();
    // A cell that loads its own list (the unit of an item) draws its control later, without this card drawing again.
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(read);
    observer.observe(value, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  });
  return (
    <div
      ref={ref}
      data-doc-cell
      data-doc-col={column}
      data-card-role={role}
      className={cn(
        'min-w-0',
        plain
          ? 'flex basis-full items-baseline justify-between gap-3 text-sm tabular-nums'
          : className,
      )}
    >
      <div
        className={cn(
          'text-xs text-muted-foreground',
          plain ? 'shrink-0' : 'mb-1',
        )}
      >
        {header}
      </div>
      <div
        ref={valueRef}
        className={cn(
          'text-sm tabular-nums',
          plain &&
            'min-w-0 text-right [&_.text-left]:text-right [&_div]:min-h-0! [&_span]:min-h-0! [&_div]:justify-end! [&_div]:w-auto!',
        )}
      >
        {children}
      </div>
    </div>
  );
}

const ALIGN: Record<DocLineRole, string> = {
  name: 'text-left',
  quantity: 'justify-end text-right',
  rate: 'justify-end text-right',
  percent: 'justify-end text-right',
  amount: 'justify-end text-right',
  text: 'text-left',
};

/**
 * Whether the pane the element sits in is `px` or more wide, kept up to date. It is the pane's width (the frame's
 * `@container/doc`, else the element's parent), not the table's own, because the table narrows by the totals column
 * beside it while the pane is the same width the rest of the frame answers to. `force` fixes it (tests, where nothing
 * measures).
 */
function useWideEnough(
  ref: { readonly current: HTMLElement | null },
  px: number,
  force?: boolean,
): boolean {
  const [wide, setWide] = useState(true);
  const shown = useRef(true);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || force !== undefined) return;
    const pane =
      node.closest<HTMLElement>('[data-slot="document-frame"]') ??
      node.parentElement ??
      node;
    // Rule 34/38: from 64rem of record width the screen has two columns and its line table is always a table (the cards are for the
    // narrow layout), even when the property column leaves the left column under `px` (the 1166px window: about 670px).
    const record = node.closest<HTMLElement>('[data-slot="record-page"]');
    const measure = (): void => {
      const next =
        pane.clientWidth >= px ||
        pane.clientWidth === 0 ||
        (record !== null && record.clientWidth >= TWO_COLUMN_PX);
      if (next === shown.current) return;
      shown.current = next;
      // Flushed, so a narrow table is never painted first; only when it changes, so nothing else is flushed early.
      flushSync(() => setWide(next));
    };
    // No reading here: the observer's first report comes after the layout and before the paint.
    if (typeof ResizeObserver === 'undefined') return measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    if (record) observer.observe(record);
    return () => observer.disconnect();
  }, [ref, px, force]);
  return force ?? wide;
}

/**
 * Fast entry with Enter (chủ dự án 2026-12-22), declared per type: after a pick the cursor goes to the first of `stops`; Enter
 * walks them, then goes to the item of the next line, adding a line after the last one. A line with nothing picked adds no
 * line. Tab is unchanged, and a picker's own Enter still picks.
 */
export interface DocEnterFlow<Row> {
  /** The column the item is picked in. */
  readonly item: string;
  /** The columns Enter walks through after the item, in order. */
  readonly stops: readonly string[];
  /** What was picked on a line ('' for none). */
  readonly picked: (row: Row) => string;
}

export interface DocLinesProps<Row extends DocLineRow> {
  readonly enterFlow?: DocEnterFlow<Row>;
  /** Stands in the line number's column instead of the number: a table of lines a person ticks. */
  readonly lead?: {
    readonly header: ReactNode;
    readonly cell: (row: Row, index: number) => ReactNode;
  };
  /** A hidden column is just hidden (the short forms: no arrow and no panel on a line). Only for columns never required. */
  readonly hiddenStayHidden?: boolean;
  /**
   * Every field of a line is a column (chủ dự án 2026-12-22, the short quotation): no ▸ and no panel of the page's own, the table
   * scrolls sideways down to 40rem with the name pinned, and below that each line is a card holding every field. A column the
   * person hides still goes to the line's panel.
   */
  readonly detailsAsColumns?: boolean;
  /**
   * The table of a short form (`#components/short-form`, inside `ShortTable`): column widths stand as declared
   * (`SHORT_WIDTH`), the last column holds copy and bin, a phone line is a compact card that opens on a touch. Implies
   * `detailsAsColumns`.
   */
  readonly short?: boolean;
  /** A read phone card whose figure is the quantity, the money under it (a delivery note). */
  readonly readQuantityLeads?: boolean;
  /** The columns a compact phone card shows before it is opened (with `short`). */
  readonly shortCardColumns?: readonly string[];
  /** The unit inside the quantity box of a phone card can be tapped to choose another. */
  readonly shortCardUnitPick?: boolean;
  /** The boxes of a phone card say their column's title above them (Phiếu nhận: three numbers side by side). */
  readonly shortCardLabels?: boolean;
  /** The line under the name of a closed short card on a phone. */
  readonly cardSub?: (row: Row, index: number) => CardSub | null | undefined;
  /** A quiet figure left of the quantity box of a short card with no price. */
  readonly cardLead?: (row: Row, index: number) => ReactNode;
  /** `edit`: cells are controls, rows can be added and removed. `view`: text, one row open at a time, nothing to change. */
  readonly mode: 'edit' | 'view';
  readonly rows: readonly Row[];
  readonly columns: readonly DocLineColumn[];
  /** The content of one cell: a control when editing, text when reading. */
  readonly renderCell: (
    row: Row,
    column: DocLineColumn,
    index: number,
    layout: 'table' | 'card',
  ) => ReactNode;
  /**
   * What a row has besides its columns, cell by cell (`DocDetail`): `planDetails` picks how it shows (nothing, a sub-line
   * under the name, or the detail panel in the frame's right column / a sheet). `null` or empty: nothing at all.
   */
  readonly renderDetails?: (
    row: Row,
    index: number,
  ) => readonly DocDetail[] | null;
  /**
   * The id a person's column widths, order and hidden columns are kept under (`/api/me/tableSettings/:tableId`, like a list's).
   * Without it the id is made from the column keys, so tables of one kind share an arrangement.
   */
  readonly tableId?: string;
  /** Drops what was typed in the row's after-approval cells; offered when a panel closes with one changed. */
  readonly onDiscardRow?: (row: Row, index: number) => void;
  /** An approved document whose line fields this person may not change: the panel says so in one line. */
  readonly detailsLocked?: boolean;
  /** The label of the add row ("Thêm mặt hàng"); without `onAdd` the row is not drawn. */
  readonly addLabel?: string;
  readonly onAdd?: () => void;
  /** What the add row says beside its button when the table takes keys of its own ("Enter xuống dòng mới"). */
  readonly addHint?: string;
  /** Another way to add rows, on the add row's line ("Lấy từ phiếu nhận"). */
  readonly addExtra?: ReactNode;
  /** Why a row cannot be added yet ("Chọn khách hàng trước"): shown in place of the add button. */
  readonly addBlockedReason?: string;
  readonly onDuplicate?: (row: Row, index: number) => void;
  readonly onRemove?: (row: Row, index: number) => void;
  /** Error text by row id; the row tints and the text sits under it. */
  readonly rowErrors?: Readonly<Record<string, string>>;
  /** The row whose panel is open (and which is framed); controlled, so the error strip can open the row of an error. */
  readonly openRowId?: string | null;
  readonly onOpenRowChange?: (id: string | null) => void;
  /** The same, held outside the host so choosing a line does not draw the host (`useOpenRowControl`); wins over `openRowId`. */
  readonly openControl?: OpenRowControl;
  /** Fixes the layout (tests); otherwise it follows the table's own width. */
  readonly layout?: 'table' | 'card';
  /** What a row is called in the buttons' names ("Mặt hàng 2"). */
  readonly rowLabel?: (row: Row, index: number) => string;
  /**
   * The line's own name, the head of its detail panel: the item's name, "1121 Tiền gửi ngân hàng Vietcombank", a document's
   * number. An empty answer falls back to `rowLabel`.
   */
  readonly rowTitle?: (row: Row, index: number) => string;
  readonly className?: string;
  /**
   * Opts in to drawing only the rows that changed. Everything besides the row itself, its index, its error text and the
   * open state that `renderCell`, `renderExpansion` and `rowLabel` read (the language, the lists a cell names things by,
   * the document's own fields, a flag a cell shows) goes in this list; a row whose own data and this list are the same
   * as at its last drawing is not drawn again, so adding a line no longer redraws every old one (20 lines: 72 to 176 ms
   * a click on the build, 328 to 656 ms at CPU x4). Without it every row is drawn on every render, as before.
   *
   * A cell kept this way is an old closure: the handlers inside it must read the newest draft (a ref), never the draft
   * of the render that made them. `onDuplicate` and `onRemove` here are called through a ref, so they are always the
   * newest.
   */
  readonly cellDeps?: readonly unknown[];
  /**
   * What one row's cells read that is not the row itself, for a host that gave `cellDeps` (whether it is the last row, every
   * error of its fields): the row is drawn again when it changes.
   */
  readonly rowDep?: (row: Row, index: number) => unknown;
  /**
   * A last row of sums under a table ("Cộng"): what stands under each column, the label under the name. A card layout draws
   * none (the document's totals say the same there).
   */
  readonly footer?: (column: DocLineColumn) => ReactNode;
  /**
   * A card written by the screen (a phone's mock): the head keeps the number and the name column's cell, the ▸ moves to
   * the right corner, and this stands under them in place of the labelled cells and the amount bar. `null` for a row
   * keeps the ordinary card.
   */
  readonly cardBody?: (row: Row, index: number) => ReactNode;
  /**
   * With `cardBody` on a card that is read: the main figure at the end of the first line (the Thành tiền, else the quantity with
   * its unit), as the ordinary card draws it. Without it that card has none.
   */
  readonly cardMain?: (row: Row, index: number) => ReactNode;
  /** A card being edited: the column that stands as the main figure at the end of the name's row (and not again below). */
  readonly cardMainKey?: string;
}

const NO_COLUMNS: readonly DocLineColumn[] = [];
/** Columns that only state what is in stock or was paid last. */
const STOCK_FACTS: ReadonlySet<string> = new Set([
  'stock',
  'onHand',
  'available',
  'after',
  'last',
  'lastRate',
]);
const noSubscribe = (): (() => void) => () => undefined;
const noneOpen = (): null => null;

const textOf = (value: ReactNode): string =>
  typeof value === 'string' ? value : '';

/** A row of the table or a card, drawn again only when its signature changes (`cellDeps`), else every time. */
const RowSlot = memo(
  function RowSlot({ render }: RowSlotProps): ReactElement {
    return <>{render()}</>;
  },
  (before, after) =>
    before.sig !== null &&
    after.sig !== null &&
    before.sig.length === after.sig.length &&
    before.sig.every((item, at) => Object.is(item, after.sig![at])),
);

interface RowSlotProps {
  /** What the row's drawing depends on; `null` draws it every time. */
  readonly sig: readonly unknown[] | null;
  readonly render: () => ReactNode;
}

const pinMeasured = new Map<string, Readonly<Record<string, number>>>();

/**
 * The editable lines of a document (docs/design/accounting-ui.md, "Bảng dòng sửa tại chỗ"). One CSS grid for every row,
 * so the figure columns are as wide as their widest figure and never cut a digit; hairline column rules; no EmptyState:
 * an empty table is its header and one 40px add row. What a line has besides its columns is declared per cell
 * (`renderDetails`, see `doc-line-details.tsx`): text of 1 to 3 cells is a sub-line under the name; an input, or 4 texts
 * or more, is the detail panel of the framed line (the frame's right column from 64rem, else a sheet). Nothing opens
 * between rows. Below 48rem (read: 40rem) every row is a card.
 *
 * Keys: Tab in the last cell of the last row adds a row and puts the cursor in its first cell; Enter in a cell marked
 * `data-doc-next` goes to the next such cell, like a sheet; Ctrl Enter opens or closes the panel of the row; ↑ ↓ on a line's number move to the next line that has one, Enter opens it; Ctrl D copies it;
 * Alt Delete removes it.
 */
export function DocLines<Row extends DocLineRow>({
  mode,
  lead,
  rows,
  columns: declaredColumns,
  detailsAsColumns: asColumns = false,
  short = false,
  readQuantityLeads = false,
  shortCardColumns,
  shortCardUnitPick,
  shortCardLabels,
  cardSub,
  cardLead,
  renderCell: hostCell,
  renderDetails: declaredDetails,
  tableId,
  onDiscardRow,
  detailsLocked,
  addLabel,
  onAdd,
  addHint,
  enterFlow,
  hiddenStayHidden,
  addExtra,
  addBlockedReason,
  onDuplicate,
  onRemove,
  rowErrors,
  openRowId,
  onOpenRowChange,
  openControl,
  layout,
  rowLabel,
  rowTitle,
  className,
  cellDeps,
  cardBody,
  cardMain,
  cardMainKey,
  rowDep,
  footer,
}: DocLinesProps<Row>): ReactElement {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement | null>(null);
  // The newest handlers, for a row that was not drawn again (its buttons were made by an older render).
  const latestRef = useRef({
    onDuplicate,
    onRemove,
    onOpenRowChange,
    onDiscardRow,
    openControl,
    onAdd,
  });
  useLayoutEffect(() => {
    latestRef.current = {
      onDuplicate,
      onRemove,
      onOpenRowChange,
      onDiscardRow,
      openControl,
      onAdd,
    };
  });
  const editing = mode === 'edit';
  const detailsAsColumns = asColumns || short;
  const allMarks = useContext(LineMarksContext);
  const marks = short ? allMarks : null;
  // A cell changed since the document was returned says what it was, struck through, under what it is now.
  const renderCell: typeof hostCell = (row, column, ...rest) => {
    const content = hostCell(row, column, ...rest);
    const before = marks?.changed.get(row.id)?.get(column.key)?.text;
    return before ? (
      <div className='flex w-full min-w-0 flex-col'>
        {content}
        <s
          data-doc-before
          className='text-xs font-normal text-muted-foreground'
        >
          {before}
        </s>
      </div>
    ) : (
      content
    );
  };
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [descriptionSlot, setDescriptionSlot] = useState<HTMLElement | null>(
    null,
  );
  const ownDetails = detailsAsColumns ? undefined : declaredDetails;
  const allColumns = useMemo(
    () =>
      detailsAsColumns
        ? declaredColumns.map((column) =>
            column.role === 'name'
              ? { ...column, defaultPinned: true }
              : column.role === 'rate' && !short
                ? // Room for 11 digits and their dots inside the box ("99.999.999.999"): the box does not grow with it.
                  { ...column, width: 'minmax(10.5rem,max-content)' }
                : column,
          )
        : declaredColumns,
    [declaredColumns, detailsAsColumns, short],
  );
  const wide = useWideEnough(
    rootRef,
    editing && !detailsAsColumns ? EDIT_CARD_BELOW_PX : VIEW_CARD_BELOW_PX,
    layout === undefined ? undefined : layout === 'table',
  );
  const cards = !wide;
  // A short form in a narrow pane keeps one button per line: copy and remove are in its menu (khung-man-that.md).
  const narrow =
    !useWideEnough(
      rootRef,
      SHORT_ONE_BUTTON_BELOW_PX,
      layout === undefined ? undefined : true,
    ) && short;
  // The person's arrangement of the columns (width, order, hidden), as a list's: never in a card, which shows every column.
  const settingsId = lineTableId(allColumns, tableId);
  const { settings: savedColumns, save: saveColumns } =
    useTableSettings(settingsId);
  const arranged = useMemo(
    () => arrangeLineColumns(allColumns, savedColumns),
    [allColumns, savedColumns],
  );
  const [dragWidths, setDragWidths] = useState<
    Readonly<Record<string, number>>
  >({});
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [measuredWidths, setMeasuredWidths] = useState<
    Readonly<Record<string, number>>
  >({});
  const columns = cards ? allColumns : arranged.shown;
  const hiddenColumns = cards ? NO_COLUMNS : arranged.hidden;
  // Pinned columns stay while the others scroll under them: each sticks at the sum of the pinned widths before it, measured
  // (a column without a set width takes what the browser gives it). The row number column goes with them.
  const pinnedKey = cards
    ? ''
    : columns
        .filter((column) => arranged.resolved.pinned.has(column.key))
        .map((column) => column.key)
        .join('\u0000');
  const hasPinned = pinnedKey !== '';
  // The row number column always sticks (ERPNext's checkbox and index columns do), and so does the settings button on the
  // right; a column chosen as pinned sticks after them. The last of them draws the thin line, while columns pass under it.
  const edgeId = cards
    ? null
    : hasPinned
      ? pinnedKey.split('\u0000').at(-1)!
      : '';
  // Whether the frame is scrolled sideways (the line shows only then). Changed on the scroll event only when it flips, so
  // scrolling re-renders nothing and measures nothing.
  const [scrolled, setScrolled] = useState(false);
  // The head is its own box above the body (tall-body.md, item 6: a box with `overflow-x: auto` cannot hold a head that sticks to
  // the page, so the head sticks as a whole and follows the body sideways). Its `scrollLeft` is copied from the body's in one
  // animation frame, and back when a finger or Shift + wheel moves the head; each copy is skipped when the two already agree.
  const headRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const headGridRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    const head = headRef.current;
    if (!root || cards) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      if (head && head.scrollLeft !== root.scrollLeft)
        head.scrollLeft = root.scrollLeft;
      setScrolled(root.scrollLeft > 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    const onHeadScroll = () => {
      if (head && root.scrollLeft !== head.scrollLeft)
        root.scrollLeft = head.scrollLeft;
    };
    // One frame later: reading `scrollLeft` while the form is being mounted makes the browser lay the page out once more
    // (performance.md, "Opening a record in one round"), and both boxes start at 0.
    onScroll();
    root.addEventListener('scroll', onScroll, { passive: true });
    head?.addEventListener('scroll', onHeadScroll, { passive: true });
    return () => {
      root.removeEventListener('scroll', onScroll);
      head?.removeEventListener('scroll', onHeadScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [cards]);
  // The offsets last measured for these columns at this window width, so a saved paper is drawn with its pinned column
  // in place at the first pass instead of being drawn again after the measure (.agents/rules/performance.md).
  const pinMemory = `${settingsId}|${pinnedKey}|${window.innerWidth}`;
  const [pinLeft, setPinLeft] = useState<Readonly<Record<string, number>>>(
    () => pinMeasured.get(pinMemory) ?? {},
  );
  // The measure lays the whole form out on the spot, so it runs when the columns or their set widths change and not on every
  // render (`columns` is a new array each time); afterwards the observer tells when a cell's width changed.
  const columnKeys = columns.map((column) => column.key).join('\u0000');
  const widthKey = JSON.stringify([dragWidths, arranged.widths]);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!hasPinned || !root) {
      setPinLeft((held) => (Object.keys(held).length ? {} : held));
      return;
    }
    const measure = () => {
      const heads = root.querySelectorAll<HTMLElement>('[data-doc-sizer]');
      const pinned = new Set(pinnedKey.split('\u0000'));
      let at = heads[0]?.offsetWidth ?? 0;
      const next: Record<string, number> = {};
      columnKeys.split('\u0000').forEach((key, index) => {
        if (!pinned.has(key)) return;
        next[key] = at;
        at += heads[index + 1]?.offsetWidth ?? 0;
      });
      // A hidden (kept) table measures 0 and says nothing about the next one.
      if (root.clientWidth) pinMeasured.set(pinMemory, next);
      setPinLeft((held) =>
        JSON.stringify(held) === JSON.stringify(next) ? held : next,
      );
    };
    // Read in the observer's report, after the layout; a page without ResizeObserver (the tests' DOM) reads at once.
    if (typeof ResizeObserver !== 'function') return measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(root);
    for (const cell of root.querySelectorAll('[data-doc-sizer]'))
      watcher.observe(cell);
    return () => watcher.disconnect();
  }, [hasPinned, pinnedKey, columnKeys, widthKey, pinMemory]);
  const widthOf = (column: DocLineColumn): string | undefined => {
    const px = dragWidths[column.key] ?? arranged.widths[column.key];
    return px === undefined ? undefined : `${px}px`;
  };
  const detailColumns = hiddenStayHidden
    ? NO_COLUMNS
    : hiddenColumns.filter((column) => !column.quietWhenHidden);
  /** A hidden column's cell is not gone: it stands in the line's panel, so a required or wrong value can still be reached. */
  const renderDetails =
    ownDetails || detailColumns.length
      ? (row: Row, index: number): readonly DocDetail[] => [
          ...(ownDetails?.(row, index) ?? []),
          ...detailColumns.map((column): DocDetail =>
            mode === 'edit'
              ? {
                  key: `column-${column.key}`,
                  label: column.header,
                  kind: 'edit',
                  group: t('doc.lines.hiddenColumns'),
                  node: (
                    <div className='grid gap-1'>
                      <span className='text-xs text-muted-foreground'>
                        {column.header}
                      </span>
                      {renderCell(row, column, index, 'card')}
                    </div>
                  ),
                }
              : {
                  key: `column-${column.key}`,
                  label: column.header,
                  kind: 'info',
                  value: renderCell(row, column, index, 'card'),
                },
          ),
        ]
      : undefined;
  const [focusFirst, setFocusFirst] = useState(false);
  const [ownOpen, setOwnOpen] = useState<string | null>(null);
  const heard = useSyncExternalStore(
    openControl?.subscribe ?? noSubscribe,
    openControl?.get ?? noneOpen,
    noneOpen,
  );
  const open = openControl
    ? heard
    : openRowId !== undefined
      ? openRowId
      : ownOpen;
  const setOpen = useCallback((id: string | null) => {
    if (latestRef.current.openControl) latestRef.current.openControl.set(id);
    else setOwnOpen(id);
    latestRef.current.onOpenRowChange?.(id);
  }, []);
  // A Tab off the last cell adds a row; once it exists the cursor goes to its first cell.
  const focusNewRef = useRef<number | null>(null);
  useEffect(() => {
    if (focusNewRef.current === null || rows.length <= focusNewRef.current)
      return;
    focusNewRef.current = null;
    const last =
      rootRef.current?.querySelectorAll<HTMLElement>('[data-doc-row]');
    const cell =
      last?.[last.length - 1]?.querySelector<HTMLElement>('[data-doc-first]');
    // The ▸ before the name is a button too, but the cursor goes to the cell's field, not to it.
    cell
      ?.querySelector<HTMLElement>(
        'input,select,textarea,button:not([data-doc-expander]),[tabindex]:not([data-doc-expander])',
      )
      ?.focus();
  }, [rows.length]);

  // A refused save whose error sits on a field only the panel holds (a cost centre, a tax template): no cell of the table
  // shows it, so the framed line opens its panel, which frames the field in red and puts the cursor there. An error on a
  // cell the table itself shows is left to the cell. Once per new set of errors, so closing the panel is not undone.
  const errorSig = rowErrors
    ? Object.entries(rowErrors)
        .map(([key, text]) => `${key}\u0000${text}`)
        .join('\u0001')
    : '';
  const lastErrorSigRef = useRef('');
  useEffect(() => {
    if (!errorSig) {
      lastErrorSigRef.current = '';
      return;
    }
    if (errorSig === lastErrorSigRef.current) return;
    lastErrorSigRef.current = errorSig;
    const id = errorSig.split('\u0001')[0]?.split('\u0000')[0];
    if (!id || open === id) return;
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id;
    const node = rootRef.current?.querySelector<HTMLElement>(
      `[data-doc-row="${escaped}"]`,
    );
    if (
      !node ||
      node.querySelector(
        '[aria-invalid="true"], [data-slot="choice-field"][data-invalid]',
      )
    )
      return;
    const index = rows.findIndex((row) => row.id === id);
    if (
      index < 0 ||
      !planDetails(renderDetails?.(rows[index], index), { editing }).panel
    )
      return;
    const timer = setTimeout(() => setOpen(id));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- reads the rows only at the moment a new refusal arrives
  }, [errorSig]);

  const dataColumns = columns;
  const trackWithWidth = (column: DocLineColumn, at: number): string => {
    const set = widthOf(column);
    if (set) return set;
    if (!short) return trackOf(column, at === 0);
    if (column.role === 'name')
      return `minmax(var(--short-name,${SHORT_NAME_MIN_PX}px),1fr)`;
    const width = column.width ?? trackOf(column, at === 0);
    // A figure is never broken: its column is at least as wide as the longest one and the table scrolls sideways.
    // A unit is a short word that must be read whole too: "Chuyến" lost its last letter under the column line at 60px.
    const figure =
      ['quantity', 'rate', 'amount', 'percent'].includes(column.role) ||
      width.startsWith('var(--col-done') ||
      width.startsWith('var(--col-uom');
    return figure && !width.startsWith('minmax(')
      ? `minmax(max-content,${width})`
      : width;
  };
  // Every column at a width the person set leaves nothing to stretch, so the head's ground and the rows would stop short of the
  // frame's right edge (owner 2026-12-07: the head bar shorter than the body). The last column then takes what is left.
  const baseTracks = dataColumns.map(trackWithWidth);
  const stretch = (track: string): string => {
    // `minmax(7.5rem,max-content)` (a figure column) stretches once its maximum is `auto`; a plain width gets `1fr` as its maximum.
    const figure = /^minmax\((.+),max-content\)$/u.exec(track);
    if (figure) return `minmax(${figure[1]},auto)`;
    // A short form's width is a variable of the pane (`--col-qty`, short-form.css).
    if (track.startsWith('var(')) return `minmax(${track},1fr)`;
    return /^[\d.]+(px|rem)$/u.test(track) ? `minmax(${track},1fr)` : track;
  };
  const dataTracks = baseTracks.some((track) => track.includes('fr'))
    ? baseTracks
    : baseTracks.map((track, at) =>
        at === baseTracks.length - 1 ? stretch(track) : track,
      );
  // The last column holds the bin only; the way into a line's panel is the small arrow BEFORE the name (owner 2026-12-05).
  const actionButtons = editing && onRemove ? 1 : 0;
  const actionsColumn =
    actionButtons > 0 || (short && editing && !!onDuplicate);
  // The settings button owns a last column of its own in every table, so it can stay at the table's right edge while the
  // columns scroll sideways (owner 2026-12-06: "dính cái cấu hình cột vào cuối bảng").
  const trailing = 1;
  const template = [
    'var(--doc-index,2.25rem)',
    ...dataTracks,
    short
      ? editing && onDuplicate
        ? `var(--short-actions,${SHORT_ACTIONS_PX}px)`
        : `var(--short-actions-one,${SHORT_ACTIONS_ONE_PX}px)`
      : actionsTrack(Math.max(actionButtons, 1)),
  ].join(' ');

  // The head grid copies the body grid's resolved column widths (px). Read when the sizer cells or the grid change size, in the
  // observer's callback (after layout, before paint), never per scroll or per render.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const headGrid = headGridRef.current;
    if (!grid || !headGrid || cards || typeof ResizeObserver === 'undefined')
      return;
    const copy = () => {
      const tracks = getComputedStyle(grid).gridTemplateColumns;
      if (!tracks || tracks === 'none') return;
      if (headGrid.style.gridTemplateColumns !== tracks)
        headGrid.style.gridTemplateColumns = tracks;
      const width = `${grid.getBoundingClientRect().width / cssZoom(grid)}px`;
      if (headGrid.style.width !== width) headGrid.style.width = width;
    };
    const watcher = new ResizeObserver(copy);
    watcher.observe(grid);
    for (const cell of grid.querySelectorAll('[data-doc-sizer]'))
      watcher.observe(cell);
    return () => watcher.disconnect();
  }, [cards, template, columns.length]);

  /** How one row's details show. */
  const planOf = (row: Row, index: number): DocDetailsPlan =>
    planDetails(renderDetails?.(row, index), { editing });
  // Whether a line has a panel, worked out once for as long as the line's signature (`cellDeps`) stays the same: moving the panel
  // asked every one of the 20 lines for all its details at each step (43 plans for one click on "next", 22 to open).
  const [panelFlags] = useState(
    () => new Map<string, { sig: readonly unknown[]; panel: boolean }>(),
  );
  const hasPanel = (row: Row, index: number): boolean => {
    const sig = signature(row, index);
    if (!sig) return planOf(row, index).panel;
    const held = panelFlags.get(row.id);
    if (
      held &&
      held.sig.length === sig.length &&
      held.sig.every((item, at) => Object.is(item, sig[at]))
    )
      return held.panel;
    const panel = planOf(row, index).panel;
    panelFlags.set(row.id, { sig, panel });
    return panel;
  };
  /** The nearest line before or after `from` that has a panel, looking no further than it must (`-1` when there is none). */
  const panelNear = (from: number, step: -1 | 1): number => {
    for (let at = from + step; at >= 0 && at < rows.length; at += step)
      if (hasPanel(rows[at], at)) return at;
    return -1;
  };
  const focusSelect = (id: string): void => {
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id;
    rootRef.current
      ?.querySelector<HTMLElement>(
        `[data-doc-row="${escaped}"] [data-doc-select]`,
      )
      ?.focus();
  };
  /** The panel moves to the next row that has one; the framed row follows. */
  const moveTo = (from: number, step: -1 | 1): void => {
    const next = panelNear(from, step);
    if (next < 0) return;
    const id = rows[next].id;
    if (open !== null) setOpen(id);
    focusSelect(id);
  };

  const add = useCallback(() => {
    focusNewRef.current = rows.length;
    onAdd?.();
  }, [onAdd, rows.length]);

  const cellControl = (rowId: string, column: string): HTMLElement | null => {
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(rowId) : rowId;
    const cell = rootRef.current?.querySelector<HTMLElement>(
      `[data-doc-row="${escaped}"] [data-doc-col="${column}"]`,
    );
    return (
      cell?.querySelector<HTMLElement>('[role="combobox"]') ??
      cell?.querySelector<HTMLElement>(
        'input,textarea,select,button:not([data-doc-expander])',
      ) ??
      null
    );
  };
  // What each line had picked at the last render: a new pick on a line sends the cursor on.
  const pickedRef = useRef(new Map<string, string>());
  useEffect(() => {
    if (!enterFlow || !editing) return;
    let changed: string | undefined;
    let first = false;
    for (const row of rows) {
      const now = enterFlow.picked(row);
      const was = pickedRef.current.get(row.id);
      if (was !== undefined && now && now !== was) {
        changed = row.id;
        first = was === '';
      }
      pickedRef.current.set(row.id, now);
    }
    if (changed === undefined) return;
    // A short form keeps one empty line ready under the last one picked (mocks of every short form).
    if (short && first && rows.at(-1)?.id === changed)
      latestRef.current.onAdd?.();
    const rowId = changed;
    let tries = 0;
    // The picker hands the focus back to its own button a few frames after the pick; only then does the cursor move.
    const step = (): void => {
      const trigger = cellControl(rowId, enterFlow.item);
      const active = document.activeElement;
      const next = enterFlow.stops[0]
        ? cellControl(rowId, enterFlow.stops[0])
        : null;
      tries += 1;
      if (
        next &&
        (active === trigger || (tries > 30 && active === document.body))
      )
        next.focus();
      else if (tries <= 30) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement;
    const rowNode = target.closest<HTMLElement>('[data-doc-row]');
    const id = rowNode?.dataset.docRow;
    const index = rows.findIndex((row) => row.id === id);
    const row = index >= 0 ? rows[index] : undefined;
    // The number of a line that has details is its handle: ↑ ↓ move to the next such line, Enter opens its panel.
    if (row && target.matches('[data-doc-select]') && !event.ctrlKey) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        moveTo(index, event.key === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        setFocusFirst(true);
        setOpen(row.id);
        return;
      }
    }
    if (event.key === 'Tab' && !event.shiftKey && editing && onAdd && row) {
      const lastRow = index === rows.length - 1;
      // The last cell is the last field of the row (the amount and the buttons are not fields to type in).
      const fields = rowNode!.querySelectorAll<HTMLElement>(
        '[data-doc-cell] input,[data-doc-cell] select,[data-doc-cell] textarea,[data-doc-cell] [role="combobox"]',
      );
      if (lastRow && fields.length && fields[fields.length - 1] === target) {
        event.preventDefault();
        add();
      }
      return;
    }
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      const column =
        target.closest<HTMLElement>('[data-doc-col]')?.dataset.docCol;
      const at = column && enterFlow ? enterFlow.stops.indexOf(column) : -1;
      if (
        enterFlow &&
        editing &&
        row &&
        at >= 0 &&
        target instanceof HTMLInputElement &&
        !event.defaultPrevented
      ) {
        event.preventDefault();
        const following = enterFlow.stops
          .slice(at + 1)
          .map((key) => cellControl(row.id, key))
          .find((control) => control);
        if (following) following.focus();
        else if (rows[index + 1])
          cellControl(rows[index + 1].id, enterFlow.item)?.focus();
        else if (onAdd && enterFlow.picked(row)) {
          // The typed figure reaches the form before the new line is made.
          target.blur();
          add();
        }
        return;
      }
      if (target.matches('[data-doc-next]')) {
        const nexts = Array.from(
          rootRef.current?.querySelectorAll<HTMLElement>('[data-doc-next]') ??
            [],
        ).filter((cell) => {
          // A cell that names its column steps down that column only.
          const column = target.getAttribute('data-doc-next');
          return (
            !column ||
            column === 'true' ||
            cell.getAttribute('data-doc-next') === column
          );
        });
        const next = nexts[nexts.indexOf(target) + 1];
        if (next) {
          event.preventDefault();
          next.focus();
        }
      }
      return;
    }
    if (!row) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      if (!planOf(row, index).panel) return;
      event.preventDefault();
      setOpen(open === row.id ? null : row.id);
    } else if (
      editing &&
      event.key === 'd' &&
      (event.ctrlKey || event.metaKey) &&
      onDuplicate
    ) {
      event.preventDefault();
      onDuplicate(row, index);
    } else if (editing && event.key === 'Delete' && event.altKey && onRemove) {
      event.preventDefault();
      onRemove(row, index);
    }
  };

  const rowName = (row: Row, index: number): string =>
    rowLabel?.(row, index) ?? String(index + 1);

  /** A line that has a panel gets a button that opens it (the click on the line does too); a line without one, none. */
  const expander = (
    row: Row,
    index: number,
    plan: DocDetailsPlan,
  ): ReactNode =>
    plan.panel ? (
      <IconAction
        expander
        className='size-6 pointer-coarse:size-11'
        label={t('doc.lines.expand')}
        suffix={rowName(row, index)}
        shortcut='Ctrl Enter'
        expanded={open === row.id}
        onClick={() => setOpen(open === row.id ? null : row.id)}
      >
        <ChevronRight />
      </IconAction>
    ) : null;

  const remover = (row: Row, index: number): ReactNode =>
    editing && onRemove ? (
      <IconAction
        className='opacity-40 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100'
        label={t('doc.lines.remove')}
        suffix={rowName(row, index)}
        shortcut='Alt Delete'
        onClick={() => latestRef.current.onRemove?.(row, index)}
      >
        <Trash2 />
      </IconAction>
    ) : null;

  const copier = (row: Row, index: number): ReactNode =>
    short && editing && onDuplicate ? (
      <IconAction
        className='opacity-60 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100'
        label={t('doc.lines.duplicate')}
        suffix={rowName(row, index)}
        shortcut='Ctrl D'
        onClick={() => latestRef.current.onDuplicate?.(row, index)}
      >
        <Copy />
      </IconAction>
    ) : null;

  const lineMenu = (row: Row, index: number): ReactNode => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            className='text-muted-foreground pointer-coarse:size-11'
            data-slot='doc-line-menu'
            aria-label={`${t('doc.lines.more')} ${rowName(row, index)}`}
          />
        }
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-auto'>
        <DropdownMenuItem
          onClick={() => latestRef.current.onDuplicate?.(row, index)}
        >
          <Copy />
          {t('doc.lines.duplicate')}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant='destructive'
          onClick={() => latestRef.current.onRemove?.(row, index)}
        >
          <Trash2 />
          {t('doc.lines.remove')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  /** The name cell's extras: the sub-line and, while an after-approval cell is typed and not saved, "Đã sửa". */
  const nameExtras = (row: Row, plan: DocDetailsPlan): ReactNode => (
    <>
      <DocSubline items={plan.sub} />
      {plan.errors.length ? (
        <span
          data-slot='doc-line-failure'
          className='mt-0.5 flex min-w-0 items-baseline gap-2 text-xs text-destructive'
        >
          <span className='min-w-0 truncate'>
            {textOf(plan.errors[0]?.value).split('\n')[0]}
          </span>
          <button
            type='button'
            className='shrink-0 text-primary underline-offset-2 hover:underline pointer-coarse:min-h-11'
            onClick={() => setOpen(row.id)}
          >
            {t('doc.details.seeAll')}
          </button>
        </span>
      ) : null}
      {plan.changed ? (
        <ToneChip tone='orange' className='mt-1 h-5 w-fit'>
          {t('doc.details.changedChip')}
        </ToneChip>
      ) : null}
    </>
  );

  /** A click on the line (not on a control in it) opens its panel and frames it. */
  const onRowClick = (
    event: MouseEvent<HTMLElement>,
    row: Row,
    plan: DocDetailsPlan,
  ): void => {
    if (!plan.panel) return;
    if (!opensLineDetails(event.currentTarget, event.target)) return;
    setOpen(row.id);
  };

  /** A cell of the table while reading: plain text starts on the first line of the arrow and of the bold amounts. */
  const tableCell = (
    row: Row,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const cell = renderCell(row, column, index, 'table');
    if (
      mode === 'edit' ||
      (typeof cell !== 'string' && typeof cell !== 'number')
    )
      return cell;
    return (
      <span className='min-w-0 pt-1.5 leading-5 break-words pointer-coarse:pt-3'>
        {cell}
      </span>
    );
  };

  const errorLine = (row: Row): ReactNode =>
    rowErrors?.[row.id] ? (
      <p
        role='alert'
        data-slot='doc-line-error'
        className={cn(
          'px-3 py-1.5 text-xs text-destructive',
          !cards && '[grid-column:1/-1]',
        )}
      >
        {rowErrors[row.id]}
      </p>
    ) : null;

  const addRow =
    editing && onAdd ? (
      <div
        data-slot='doc-line-add'
        className={cn(
          cards
            ? // Cards (phone): the add button fills the row and any extra action ("Lấy dòng từ đơn bán") wraps under it; on one
              // unwrapped line the extra button pushed the drawer wider than an iPhone screen (owner, 2026-12-20).
              'flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2 pointer-coarse:min-h-11'
            : 'border-t [grid-column:1/-1]',
        )}
      >
        {/* In a table the row stands still at the frame's left edge while the columns scroll sideways (ERPNext's "Add Row" is
            outside its grid): the inner box is as wide as the frame (`100cqw`, the frame is a size container) and sticky. */}
        <div
          className={cn(
            cards
              ? 'contents'
              : 'sticky left-0 flex min-h-10 w-[100cqw] items-center gap-3 px-2',
          )}
        >
          {addBlockedReason ? (
            <span className='px-1 text-[13px] text-muted-foreground'>
              {addBlockedReason}
            </span>
          ) : (
            <>
              <Button
                type='button'
                variant={cards ? 'secondary' : 'ghost'}
                size='sm'
                className={cn(
                  'text-primary pointer-coarse:h-11',
                  cards && 'w-full text-secondary-foreground',
                )}
                onClick={add}
              >
                <Plus data-icon='inline-start' />
                {addLabel ?? t('doc.lines.add')}
              </Button>
              {detailsAsColumns && !cards ? null : addExtra}
              {!cards ? (
                <span className='text-xs text-muted-foreground'>
                  {addHint ??
                    (!short
                      ? t('doc.lines.addHint')
                      : enterFlow
                        ? t('shortForms.enterHint')
                        : null)}
                </span>
              ) : null}
              {/* A short form puts the other way of adding rows at the right end of the row (mau-don-mua). */}
              {detailsAsColumns && !cards && addExtra ? (
                <span className='ml-auto flex'>{addExtra}</span>
              ) : null}
            </>
          )}
        </div>
      </div>
    ) : null;

  /** What one row's drawing depends on (`cellDeps`); `null` when the host did not opt in. */
  // Where each pinned cell sticks is part of what a row draws: a line kept as it was would keep its cells unpinned (static)
  // once the head has been measured and the offsets arrive.
  const pinMark = `${edgeId}|${columns.map((column) => pinLeft[column.key] ?? '').join(',')}`;
  const signature = (row: Row, index: number): readonly unknown[] | null =>
    cellDeps
      ? [
          pinMark,
          cards,
          editing,
          mode,
          index,
          open === row.id,
          rowErrors?.[row.id],
          columns,
          Object.keys(row).length,
          ...(Object.values(row) as unknown[]),
          rowDep?.(row, index),
          marks,
          ...cellDeps,
        ]
      : null;

  // Which row is last is put on the node here: a `:has(~ …)` rule was tried again on every change of the page, and a
  // prop would draw the row before again each time one is added.
  useLayoutEffect(() => {
    const drawn = rootRef.current?.querySelectorAll('[data-doc-row]');
    drawn?.forEach((node, at) =>
      node.toggleAttribute('data-last-row', at === drawn.length - 1),
    );
  });

  const openIndex =
    open === null || open === undefined
      ? -1
      : rows.findIndex((row) => row.id === open);
  const openRow = openIndex >= 0 ? rows[openIndex] : undefined;
  const openPlan = openRow ? planOf(openRow, openIndex) : null;
  // The column-settings button stands at the head's right corner, in the same icon, size and style as a list's (`DataTable`):
  // in the actions column's head when the table has one, else over the last column's head, which keeps room for it.
  const columnsButton = (
    <Button
      type='button'
      variant='ghost'
      size='icon-sm'
      data-doc-columns
      data-slot='doc-lines-settings'
      aria-label={t('doc.lines.columns.open')}
      title={t('doc.lines.columns.open')}
      className='shrink-0 pointer-coarse:size-11'
      onClick={() => {
        const measured: Record<string, number> = {};
        for (const node of rootRef.current?.querySelectorAll<HTMLElement>(
          '[data-doc-col]',
        ) ?? [])
          if (node.dataset.docCol)
            measured[node.dataset.docCol] = node.offsetWidth;
        setMeasuredWidths(measured);
        setColumnsOpen(true);
      }}
    >
      <Settings2 />
    </Button>
  );
  const columnsDialog = (
    <ColumnSettingsDialog
      open={columnsOpen}
      onOpenChange={setColumnsOpen}
      resolved={{
        ...arranged.resolved,
        widths: arranged.widths,
        hidden: new Set(
          allColumns
            .filter(
              (column) =>
                arranged.resolved.hidden.has(column.key) &&
                !isRequiredColumn(column),
            )
            .map((column) => column.key),
        ),
      }}
      measured={measuredWidths}
      labelOf={(key) =>
        allColumns.find((column) => column.key === key)?.header ?? key
      }
      canHide={(key) => {
        const column = allColumns.find((item) => item.key === key);
        return column ? !isRequiredColumn(column) : true;
      }}
      onUpdate={(next) => saveColumns(lineSettingsOf(allColumns, next))}
      onReset={() => saveColumns(null)}
    />
  );
  const hostNode =
    openRow && openPlan?.panel ? (
      <DocDetailsHost
        plan={openPlan}
        position={t('doc.details.position', {
          number: openIndex + 1,
          total: rows.length,
        })}
        regionLabel={`${t('doc.details.region')} ${openIndex + 1}`}
        title={rowTitle?.(openRow, openIndex) || rowName(openRow, openIndex)}
        hasPrev={panelNear(openIndex, -1) >= 0}
        hasNext={panelNear(openIndex, 1) >= 0}
        onMove={(step) => moveTo(openIndex, step)}
        onClose={() => setOpen(null)}
        onDiscard={
          onDiscardRow
            ? () => latestRef.current.onDiscardRow?.(openRow, openIndex)
            : undefined
        }
        onDuplicate={
          editing && onDuplicate
            ? () => latestRef.current.onDuplicate?.(openRow, openIndex)
            : undefined
        }
        locked={detailsLocked}
        error={rowErrors?.[openRow.id]}
        focusFirst={focusFirst}
        onFocused={() => setFocusFirst(false)}
        returnTo={() => focusSelect(openRow.id)}
      />
    ) : null;

  /** A read card of a list: the name, the figure the list leads with, the other named figures labelled. */
  const labelledViewCard = (row: Row, index: number): ReactNode => {
    const name = columns.find((column) => column.role === 'name');
    const isOpen = expanded.has(row.id);
    const main = shortCardColumns ?? ['qty', 'rate', 'amount'];
    const unit = columns.find((column) => column.key === 'uom');
    const shown = columns.filter(
      (column) => column !== name && main.includes(column.key),
    );
    const figure = shown.findLast((column) => column.role === 'amount');
    const rest = columns.filter(
      (column) =>
        column !== name &&
        !main.includes(column.key) &&
        !column.cardHidden &&
        !(column === unit && main.includes('qty')),
    );
    const value = (column: DocLineColumn, labelled: boolean): ReactNode => {
      const content = renderCell(row, column, index, 'card');
      if (isBlank(content)) return null;
      const joined =
        column.key === 'qty' && unit && !main.includes('uom')
          ? renderCell(row, unit, index, 'card')
          : null;
      return (
        <div
          key={column.key}
          data-view-field
          data-doc-col={column.key}
          className='flex min-w-0 items-baseline gap-x-1 [&_div]:min-h-0! [&_div]:w-auto! [&_span]:min-h-0!'
        >
          {labelled && !column.cardBare && column !== unit ? (
            <span className='text-muted-foreground'>{column.header}</span>
          ) : null}
          <div data-doc-cell data-doc-role={column.role} className='min-w-0'>
            {content}
          </div>
          {isBlank(joined) ? null : <div>{joined}</div>}
        </div>
      );
    };
    return (
      <div
        data-doc-row={row.id}
        data-short-card
        data-view-card
        className={
          marks?.returned.has(row.id)
            ? 'ring-1 ring-destructive ring-inset'
            : undefined
        }
        data-open={isOpen || undefined}
      >
        <div data-short-card-head>
          <div
            data-doc-cell
            data-doc-first
            data-doc-col={name?.key}
            data-doc-role='name'
          >
            <ShortCardContext.Provider
              value={{ open: isOpen, sub: cardSub?.(row, index) }}
            >
              {name ? renderCell(row, name, index, 'card') : null}
            </ShortCardContext.Provider>
          </div>
          {figure ? (
            <div className='shrink-0 text-right text-14 whitespace-nowrap tabular-nums [&_[data-doc-cell]]:p-0!'>
              {value(figure, false)}
            </div>
          ) : null}
          {rest.length ? (
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              className='-my-3 -mr-2 size-11 shrink-0 text-muted-foreground'
              aria-label={`${t('doc.lines.expand')} ${rowName(row, index)}`}
              aria-expanded={isOpen}
              onClick={() =>
                setExpanded((held) => {
                  const next = new Set(held);
                  if (!next.delete(row.id)) next.add(row.id);
                  return next;
                })
              }
            >
              <ChevronDown className={cn(isOpen && 'rotate-180')} />
            </Button>
          ) : null}
        </div>
        <div
          data-view-rest
          className='mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-13 [&_[data-doc-cell]]:p-0!'
        >
          {shown
            .filter((column) => column !== figure)
            .map((column) => value(column, true))}
        </div>
        {isOpen ? (
          <div
            data-view-rest
            className='mt-2 grid gap-1 border-t pt-2 text-13 [&_[data-doc-cell]]:p-0! [&>[data-view-field]]:justify-between'
          >
            {rest.map((column) => value(column, true))}
          </div>
        ) : null}
      </div>
    );
  };

  /**
   * A line that is read, on a phone (mock xem-dien-thoai): the name, under it one line of figures with no labels
   * ("1.980 kg, giá 25.000"), the money at the right and, where the goods still move, a bar at the foot. A view whose
   * figure is the quantity (a delivery note) puts it at the right with the money under it. Columns the card does not
   * know stay behind an arrow; with none there is no arrow.
   */
  const shortViewCard = (row: Row, index: number): ReactNode => {
    // A list that names the figures of its card keeps them, labelled; the lines of a document read as below.
    if (shortCardColumns || shortCardLabels)
      return labelledViewCard(row, index);
    const name = columns.find((column) => column.role === 'name');
    const isOpen = expanded.has(row.id);
    const of = (key: string) => columns.find((column) => column.key === key);
    const content = (column: DocLineColumn | undefined): ReactNode => {
      if (!column) return null;
      const made = renderCell(row, column, index, 'card');
      return isBlank(made) ? null : made;
    };
    const unit = content(of('uom'));
    const count = content(of('qty'));
    const quantity =
      count === null ? null : (
        <>
          {count} {unit}
        </>
      );
    const money = content(
      columns.findLast((column) => column.role === 'amount'),
    );
    const rate = content(of('rate'));
    const discount = content(of('discount'));
    const lot = content(of('lot'));
    const moving = ['delivered', 'received', 'ordered', 'made']
      .map(of)
      .find(Boolean);
    const progress = content(moving);
    const known = new Set([
      'qty',
      'uom',
      'rate',
      'discount',
      'amount',
      'lot',
      'tax',
      'taxAmount',
      'invoiced',
      'delivered',
      'received',
      'ordered',
      'made',
    ]);
    const rest = columns.filter(
      (column) =>
        column !== name &&
        column.role !== 'amount' &&
        !known.has(column.key) &&
        !column.cardHidden &&
        content(column) !== null,
    );
    const quantityLeads = readQuantityLeads || money === null;
    const price =
      rate === null ? null : (
        <>
          {progress === null && !quantityLeads
            ? t('shortForms.view.card.atPrice')
            : null}
          {rate}
          {discount === null ? null : (
            <>
              {t('shortForms.view.card.less')} {discount}%
            </>
          )}
        </>
      );
    const lead = quantityLeads ? (
      lot === null ? null : (
        <>
          {of('lot')?.header.toLocaleLowerCase()} {lot}
        </>
      )
    ) : progress === null ? (
      <>
        {quantity}
        {quantity !== null && price !== null ? ', ' : null}
        {price}
      </>
    ) : (
      price
    );
    return (
      <div
        data-doc-row={row.id}
        data-short-card
        data-view-card
        className={
          marks?.returned.has(row.id)
            ? 'ring-1 ring-destructive ring-inset'
            : undefined
        }
        data-open={isOpen || undefined}
      >
        <div data-short-card-head>
          <div
            data-doc-cell
            data-doc-first
            data-doc-col={name?.key}
            data-doc-role='name'
          >
            <ShortCardContext.Provider
              value={{
                open: false,
                sub: cardSub?.(row, index) ?? (lead ? { text: lead } : null),
              }}
            >
              {name ? renderCell(row, name, index, 'card') : null}
            </ShortCardContext.Provider>
          </div>
          <div className='shrink-0 text-right whitespace-nowrap tabular-nums'>
            {quantityLeads ? (
              <>
                <div className='text-14 font-bold'>{quantity}</div>
                {money === null ? null : (
                  <div className='text-13 text-muted-foreground'>{money}</div>
                )}
              </>
            ) : (
              <div className='text-14 font-bold'>{money}</div>
            )}
          </div>
          {rest.length ? (
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              className='-my-3 -mr-2 size-11 shrink-0 text-muted-foreground'
              aria-label={`${t('doc.lines.expand')} ${rowName(row, index)}`}
              aria-expanded={isOpen}
              onClick={() =>
                setExpanded((held) => {
                  const next = new Set(held);
                  if (!next.delete(row.id)) next.add(row.id);
                  return next;
                })
              }
            >
              <ChevronDown className={cn(isOpen && 'rotate-180')} />
            </Button>
          ) : null}
        </div>
        {progress === null ? null : (
          <div data-view-card-moving className='mt-2'>
            {progress}
          </div>
        )}
        {isOpen ? (
          <div
            data-view-rest
            className='mt-2 grid gap-1 border-t pt-2 text-13 [&_[data-doc-cell]]:p-0!'
          >
            {rest.map((column) => (
              <div
                key={column.key}
                data-view-field
                data-doc-col={column.key}
                className='flex items-baseline justify-between gap-x-3'
              >
                <span className='text-muted-foreground'>{column.header}</span>
                <div data-doc-cell data-doc-role={column.role}>
                  {content(column)}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  /** The box a phone card types in says which number it is while empty. */
  const namedBox =
    (header: string, role: DocLineColumn['role']) =>
    (node: HTMLDivElement | null): void => {
      const caption = node?.querySelector(':scope > span');
      // A box under a caption that is drawn does not repeat it: an empty figure reads "0".
      const repeats =
        (role === 'quantity' || role === 'rate') &&
        (caption?.getBoundingClientRect().width ?? 0) > 4;
      for (const box of node?.querySelectorAll('input') ?? []) {
        if (repeats) box.placeholder = '0';
        else if (!box.placeholder) box.placeholder = header;
      }
    };

  /** A phone line of a short form: name and the main boxes; every field in a sheet (`LineSheet`). */
  const shortCardRow = (row: Row, index: number): ReactNode => {
    const name = columns.find((column) => column.role === 'name');
    const main = shortCardColumns ?? ['qty', 'rate', 'amount'];
    const unit = columns.find((column) => column.key === 'uom');
    const field = (column: DocLineColumn): ReactNode => {
      const content = renderCell(row, column, index, 'card');
      if (content === null || content === false) return null;
      return (
        <div
          key={column.key}
          ref={namedBox(column.header, column.role)}
          data-short-card-field
          data-with-unit={
            (column.key === 'qty' && unit && !main.includes('uom')) || undefined
          }
          data-doc-col={column.key}
        >
          <span>{column.header}</span>
          <div data-short-card-value data-doc-cell data-doc-role={column.role}>
            {content}
          </div>
        </div>
      );
    };
    const lead = cardLead?.(row, index);
    return (
      <div
        data-doc-row={row.id}
        data-short-card
        data-edit-card
        data-lead={lead ? true : undefined}
        className={
          marks?.returned.has(row.id)
            ? 'ring-1 ring-destructive ring-inset'
            : undefined
        }
        data-invalid={rowErrors?.[row.id] ? true : undefined}
      >
        {/* A tap anywhere on the name opens the line; a line with nothing picked opens the item list. */}
        <div
          data-short-card-head
          onClick={(event) => {
            const head = event.currentTarget;
            if (
              head.querySelector('[data-short-item]:not([data-blank])') &&
              !(event.target as HTMLElement).closest('button')
            )
              setOpen(row.id);
          }}
        >
          <div
            data-doc-cell
            data-doc-first
            data-doc-col={name?.key}
            data-doc-role='name'
          >
            <ShortCardContext.Provider
              value={{ open: false, sub: cardSub?.(row, index) }}
            >
              {name ? renderCell(row, name, index, 'card') : null}
            </ShortCardContext.Provider>
          </div>
          {/* Says in words that the line opens: a lone arrow read as the item list's (bug #154). */}
          <Button
            type='button'
            variant='outline'
            size='sm'
            data-short-card-open
            className='h-11 shrink-0 gap-0.5 pr-1.5 pl-2.5 text-muted-foreground'
            aria-label={`${t('doc.lines.expand')} ${rowName(row, index)}`}
            aria-haspopup='dialog'
            onClick={() => setOpen(row.id)}
          >
            {t('shortForms.frame.lineMore')}
            <ChevronRight />
          </Button>
        </div>
        <div
          data-short-card-main
          data-card-labels={shortCardLabels || undefined}
        >
          {lead ? <span data-short-card-lead>{lead}</span> : null}
          {columns
            .filter((column) => main.includes(column.key))
            .flatMap((column) => [
              field(column),
              column.key === 'qty' && unit && !main.includes('uom') ? (
                <div
                  key='unit'
                  data-short-card-unit
                  data-pick={shortCardUnitPick || undefined}
                  inert={!shortCardUnitPick}
                >
                  {renderCell(row, unit, index, 'card')}
                </div>
              ) : null,
            ])}
        </div>
        {errorLine(row)}
      </div>
    );
  };

  /** The open line of a phone's short form, whole. */
  const lineSheet = (row: Row, index: number): ReactNode => {
    const name = columns.find((column) => column.role === 'name');
    const unit = columns.find((column) => column.key === 'uom');
    const quantity =
      columns.find((column) => column.key === 'qty') ??
      columns.find((column) => column.role === 'quantity');
    const amount = columns.findLast(
      (column) => column.role === 'amount' && !column.cardHidden,
    );
    // A fact the line under the name already says is not repeated as a row.
    const said = Boolean(cardSub?.(row, index) || cardLead?.(row, index));
    const rows = columns.flatMap((column): LineSheetRow[] => {
      if (
        column === name ||
        // What the table does not show, the sheet does not either (the prices of a delivery note).
        column.defaultHidden ||
        (said && STOCK_FACTS.has(column.key)) ||
        column === quantity ||
        column === amount ||
        column.cardHidden ||
        (column === unit && quantity)
      )
        return [];
      const content = renderCell(row, column, index, 'card');
      const discount = column.key === 'discountPercentage';
      return content === null || content === false
        ? []
        : [
            {
              key: column.key,
              label: discount ? t('shortForms.frame.discount') : column.header,
              suffix: discount ? '%' : undefined,
              figure: ['quantity', 'rate', 'percent', 'amount'].includes(
                column.role,
              ),
              content,
            },
          ];
    });
    return (
      <LineSheet
        title={rowTitle?.(row, index) || rowName(row, index)}
        head={
          <ShortCardContext.Provider
            value={{
              open: false,
              sub: cardSub?.(row, index),
              descriptionSlot,
            }}
          >
            {name ? renderCell(row, name, index, 'card') : null}
          </ShortCardContext.Provider>
        }
        descriptionRef={setDescriptionSlot}
        quantity={
          quantity
            ? {
                key: quantity.key,
                // "Số lượng" unless the line counts more than one quantity (Phiếu nhận), where the head says which.
                label:
                  quantity.key === 'qty' &&
                  !columns.some((column) => column.key === 'documentQty')
                    ? t('shortForms.frame.qty')
                    : quantity.header,
                required: quantity.markRequired || quantity.required,
                content: renderCell(row, quantity, index, 'card'),
                unit: unit ? renderCell(row, unit, index, 'card') : null,
              }
            : null
        }
        rows={rows}
        amount={
          amount && !amount.defaultHidden
            ? {
                label: amount.header,
                content: renderCell(row, amount, index, 'card'),
              }
            : null
        }
        error={rowErrors?.[row.id]}
        onRemove={
          onRemove
            ? () => {
                setOpen(null);
                latestRef.current.onRemove?.(row, index);
              }
            : undefined
        }
        onClose={() => setOpen(null)}
      />
    );
  };

  if (cards) {
    return (
      <div
        ref={rootRef}
        data-slot='doc-lines'
        data-layout='card'
        data-mode={mode}
        data-line-columns={detailsAsColumns || undefined}
        data-short={short || undefined}
        onKeyDown={onKeyDown}
        // One column that may shrink to the pane (`minmax(0,1fr)`): a word that cannot break (an id, a key) must not widen the cards past
        // the right edge (owner 2026-12-05, a journal line card at 390 lost its right border).
        className={cn('grid grid-cols-[minmax(0,1fr)] gap-2', className)}
      >
        {rows.map((row, index) => (
          <RowSlot
            key={row.id}
            // A compact card also depends on whether it is opened.
            sig={short ? null : signature(row, index)}
            render={() =>
              !short
                ? cardRow(row, index)
                : mode === 'view'
                  ? shortViewCard(row, index)
                  : shortCardRow(row, index)
            }
          />
        ))}
        {addRow}
        {short && editing && openRow && !openPlan?.panel
          ? lineSheet(openRow, openIndex)
          : hostNode}
      </div>
    );
  }

  function cardRow(row: Row, index: number): ReactNode {
    const name = columns.find((column) => column.role === 'name');
    const body = cardBody?.(row, index) ?? null;
    // A card that is read takes the LAST amount column as its Thành tiền (a page may put another amount, the order's price, before it);
    // an edited card keeps the first one for its bottom bar.
    const amount =
      mode === 'view' && !body
        ? columns.findLast(
            (column) => column.role === 'amount' && !column.cardHidden,
          )
        : columns.find((column) => column.role === 'amount');
    const amountContent = amount
      ? renderCell(row, amount, index, 'card')
      : null;
    const others = columns.filter(
      (column) =>
        column !== name &&
        column !== amount &&
        !column.cardHidden &&
        !(mode !== 'view' && cardMainKey && column.key === cardMainKey),
    );
    const editMain =
      mode !== 'view' && cardMainKey
        ? columns.find((column) => column.key === cardMainKey)
        : undefined;
    const plan = planOf(row, index);
    const selected = open === row.id && plan.panel;
    // A card that is read has no bottom bar: its main figure stands at the end of the first line, beside the name (the Thành tiền
    // when the line has money the viewer may see, else the first quantity with its unit), and is not repeated below.
    const reading = mode === 'view' && !body;
    const amountShown = Boolean(
      amount && amountContent !== false && !isBlank(amountContent),
    );
    const unitOf = others.find(isUnitColumn);
    const quantityOf = others.find((other) => other.role === 'quantity');
    const unitAfter = (column: DocLineColumn | undefined) =>
      unitOf && column ? others[others.indexOf(unitOf) - 1] === column : false;
    const mainQuantity =
      reading && !amountShown
        ? (others.find(
            (other) => other.role === 'quantity' && unitAfter(other),
          ) ?? quantityOf)
        : undefined;
    const mainUnit =
      mainQuantity &&
      unitOf &&
      (unitAfter(mainQuantity) || mainQuantity === quantityOf)
        ? unitOf
        : undefined;
    const mainContent: ReactNode = editMain
      ? renderCell(row, editMain, index, 'card')
      : cardMain && (body || mode !== 'view')
        ? (cardMain(row, index) ?? null)
        : !reading
          ? null
          : amountShown
            ? amountContent
            : mainQuantity
              ? (() => {
                  const figure = renderCell(row, mainQuantity, index, 'card');
                  if (isBlank(figure)) return null;
                  const unit = mainUnit
                    ? renderCell(row, mainUnit, index, 'card')
                    : null;
                  return isBlank(unit) ? (
                    figure
                  ) : (
                    <span className='flex items-baseline justify-end gap-x-1 [&>*]:w-auto!'>
                      {figure}
                      {unit}
                    </span>
                  );
                })()
              : null;
    const hasAmount = Boolean(
      !body &&
      !reading &&
      amount &&
      amountContent !== null &&
      amountContent !== false,
    );
    return (
      <div
        data-doc-row={row.id}
        data-invalid={rowErrors?.[row.id] ? true : undefined}
        aria-selected={plan.panel ? selected : undefined}
        onClick={(event) => onRowClick(event, row, plan)}
        className={cn(
          'rounded-xl border bg-card',
          plan.panel && 'cursor-pointer',
          selected && 'border-primary bg-accent',
          rowErrors?.[row.id] && 'border-destructive/60 bg-destructive/5',
        )}
      >
        <div className='grid gap-2 p-3'>
          {/* Number, ▸ and name stand on one line, 8px apart (rule 22: ▸ right before the name; the name wraps under itself). Each of
              the first two is one control high (32px, 44px under a finger) and centred in it, as the item's box is, so the number, the
              arrow and the first line of the name share a middle. */}
          <div
            className={cn(
              'flex gap-1',
              mode === 'view' ? 'items-baseline' : 'items-start',
            )}
          >
            {/* The number is small plain text in both modes ("1."), the same first row as a read card (owner 2026-12-20). */}
            <span
              className={cn(
                'shrink-0 text-xs text-muted-foreground tabular-nums',
                mode !== 'view' && 'flex h-8 items-center pointer-coarse:h-11',
              )}
            >
              {index + 1}.
            </span>
            <div
              data-doc-cell
              data-doc-first
              data-doc-name
              data-doc-col={name?.key}
              className={cn(
                'min-w-0 flex-1 text-sm',
                // A name that is read is the card's title: bold, on the same baseline as the number and the main figure.
                // An edit card too: its name is text, and a box inside it keeps the normal weight.
                'font-semibold [&_input]:font-normal [&_select]:font-normal [&_textarea]:font-normal',
              )}
            >
              {name ? renderCell(row, name, index, 'card') : null}
              {nameExtras(row, plan)}
            </div>
            {/* The way into the panel sits in the first row, beside the number: a bar of its own would be an empty row. A card with
                no amount has no bottom bar at all (owner 2026-12-05 sweep: a bar holding only the bin is a tall empty strip), so
                its bin stands here too. */}
            {mainContent && !isBlank(mainContent) ? (
              <span
                data-doc-cell
                data-card-main
                // 12px of its own before it, so a long name wraps and never touches it; the figure itself never wraps.
                className={cn(
                  'ml-auto shrink-0 pl-3 text-right text-sm font-semibold whitespace-nowrap tabular-nums [&_.text-left]:text-right [&_div]:min-h-0! [&_span]:min-h-0! [&_div]:justify-end! [&_div]:w-auto!',
                  // One control high like the number and the ▸, so the three share a middle in a card being edited.
                  mode !== 'view' &&
                    'flex h-8 items-center pointer-coarse:h-11',
                )}
              >
                {mainContent}
              </span>
            ) : null}
            {!hasAmount ? remover(row, index) : null}
            {plan.panel ? (
              <span className='flex h-8 shrink-0 items-center justify-center pointer-coarse:h-11'>
                {expander(row, index, plan)}
              </span>
            ) : null}
          </div>
          {body}
          {others.length && !body && mode === 'view' ? (
            // A card that is read: each fact is a line, its label at the start and its value at the end of the same line, like a
            // record's side column; a fact with nothing leaves no label; the unit joins its quantity ("2.000 Cái"). Owner
            // 2026-12-20: the old two-column grid put labels on top and values far from them.
            <div data-slot='doc-card-facts' className='grid gap-1.5'>
              {others.map((column) => {
                const unitColumn = others.find(isUnitColumn);
                // The main figure (and its unit) is in the first line already.
                if (column === mainQuantity || column === mainUnit) return null;
                // The unit joins the figure just before it (the quantity), else the first quantity of the card.
                const owner = unitColumn
                  ? (others[others.indexOf(unitColumn) - 1] ??
                    others.find((other) => other.role === 'quantity'))
                  : undefined;
                if (unitColumn && column === unitColumn && owner) return null;
                let content = renderCell(row, column, index, 'card');
                if (isBlank(content)) return null;
                const unit =
                  unitColumn && column === owner
                    ? renderCell(row, unitColumn, index, 'card')
                    : null;
                if (!isBlank(unit))
                  content = (
                    // Both cells may draw a block: a flex row keeps the figure and its unit on one line.
                    <span className='flex items-baseline justify-end gap-x-1 [&>*]:w-auto!'>
                      {content}
                      {unit}
                    </span>
                  );
                return (
                  <CardFact
                    key={column.key}
                    role={column.role}
                    header={column.header}
                  >
                    {content}
                  </CardFact>
                );
              })}
            </div>
          ) : null}
          {others.length && !body && mode !== 'view' ? (
            // A card being edited keeps the wrapping row, where each box asks for the room of its input (a read card is above).
            <div className='flex flex-wrap gap-x-2 gap-y-2'>
              {others.map((column) => {
                const content = renderCell(row, column, index, 'card');
                // A cell that has nothing for this row (a party on a cash line) leaves no empty label behind.
                if (content === null || content === false) return null;
                return (
                  <EditCardCell
                    key={column.key}
                    column={column.key}
                    role={column.role}
                    header={column.header}
                    className={cn(
                      column.card === 'pair'
                        ? 'grow basis-[9rem]'
                        : column.card === 'full'
                          ? 'basis-full'
                          : column.wrapHeader
                            ? // Wide enough for its long header on one line, so its box stays level with the others.
                              'grow basis-[7.5rem]'
                            : CARD_CELL[column.role],
                    )}
                  >
                    {content}
                  </EditCardCell>
                );
              })}
            </div>
          ) : null}
          {hasAmount ? (
            <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-2'>
              {amount && hasAmount ? (
                <div
                  data-doc-cell
                  className='flex min-w-[11.5rem] flex-1 items-baseline justify-between gap-3'
                >
                  <span className='text-xs text-muted-foreground'>
                    {amount.header}
                  </span>
                  <span className='text-sm font-semibold whitespace-nowrap tabular-nums'>
                    {amountContent}
                  </span>
                </div>
              ) : null}
              <div className='ml-auto flex items-center gap-0.5'>
                {remover(row, index)}
              </div>
            </div>
          ) : null}
        </div>
        {errorLine(row)}
      </div>
    );
  }

  const headerCells = (
    <>
      <HeaderCell pin={0} edge={edgeId === ''}>
        {lead ? lead.header : t('doc.lines.index')}
      </HeaderCell>
      {columns.map((column) => (
        <HeaderCell
          key={column.key}
          colKey={column.key}
          className={cn(
            ALIGN[column.role],
            column.align === 'start' && 'justify-start text-left',
            column.wrapHeader && 'whitespace-normal',
          )}
          title={column.hint}
          column
          pin={pinLeft[column.key]}
          edge={edgeId === column.key}
        >
          {column.header}
          {column.markRequired ? (
            <span className='text-destructive'>{'\u00a0*'}</span>
          ) : null}
          <ColumnResizer
            label={`${t('doc.lines.columns.resize')} ${column.header}`}
            measure={(node) => node.offsetWidth}
            clamp={(px) => clampLineWidth(column, px)}
            onLive={(px) =>
              setDragWidths((held) => ({ ...held, [column.key]: px }))
            }
            onEnd={(px) => {
              setDragWidths({});
              if (px === undefined) return;
              saveColumns(
                lineSettingsOf(allColumns, {
                  ...arranged.resolved,
                  widths: { ...arranged.widths, [column.key]: px },
                }),
              );
            }}
          />
        </HeaderCell>
      ))}
      <HeaderCell column className='justify-center px-0' pin='right'>
        {columnsButton}
      </HeaderCell>
    </>
  );

  return (
    <div
      data-slot='doc-lines-shell'
      data-line-columns={detailsAsColumns || undefined}
      role='table'
      data-scroll-back={scrolled || undefined}
      className={cn(
        'rounded-xl border bg-card text-sm [--doc-action:1.75rem] pointer-coarse:[--doc-action:2.75rem] pointer-coarse:[--doc-index:3rem] [--doc-money:5rem] pointer-coarse:[--doc-money:6.5rem] [--doc-input:7rem] pointer-coarse:[--doc-input:7.5rem]',
        className,
      )}
    >
      {/* The head row: its own box, sticky under the record's head and tab strip (`--record-sticky-height`), scrolled sideways
          with the body (see `headRef`). Its grid takes the body's resolved column widths, because some tracks size by their
          content and a grid of the head alone would not match. */}
      <div
        ref={headRef}
        data-slot='doc-lines-head'
        role='rowgroup'
        className='sticky top-[var(--record-sticky-height,0px)] z-[8] overflow-x-auto overflow-y-clip rounded-t-xl bg-muted [container-type:inline-size] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
      >
        <div
          ref={headGridRef}
          data-slot='doc-lines-head-grid'
          role='row'
          className='grid w-full min-w-min'
          style={{ gridTemplateColumns: template }}
        >
          {headerCells}
        </div>
      </div>
      <div
        ref={rootRef}
        data-slot='doc-lines'
        data-layout='table'
        data-mode={mode}
        role='rowgroup'
        onKeyDown={onKeyDown}
        data-scroll-back={scrolled || undefined}
        // A short form's table often holds more columns than its pane: the bar stays drawn (`.scroll-shown`, styles.css).
        className={cn(
          '[container-type:inline-size] overflow-x-auto rounded-b-xl',
          short && 'scroll-shown',
        )}
      >
        <div
          ref={gridRef}
          data-slot='doc-lines-grid'
          className='grid w-full min-w-min'
          style={{ gridTemplateColumns: template }}
        >
          {/* Sizer row: the head's text, zero tall and hidden, so the content-sized columns are as wide as with the head in this
              grid. The real head is the box above. */}
          <div role='presentation' aria-hidden className='contents'>
            <SizerCell />
            {columns.map((column) => (
              <SizerCell key={column.key} column wrap={column.wrapHeader}>
                {column.header}
              </SizerCell>
            ))}
            <SizerCell column />
          </div>
          {rows.map((row, index) => (
            <RowSlot
              key={row.id}
              sig={signature(row, index)}
              render={() => {
                const plan = planOf(row, index);
                const selected = open === row.id && plan.panel;
                const edge = (at: number): CellEdge | undefined =>
                  selected
                    ? at === 0
                      ? 'first'
                      : at === columns.length + trailing
                        ? 'last'
                        : 'mid'
                    : undefined;
                return (
                  <Fragment>
                    <div
                      role='row'
                      data-doc-row={row.id}
                      data-invalid={rowErrors?.[row.id] ? true : undefined}
                      aria-selected={plan.panel ? selected : undefined}
                      onClick={(event) => onRowClick(event, row, plan)}
                      className='group/row contents'
                    >
                      <Cell
                        data-row-index
                        className='justify-center leading-8 text-muted-foreground tabular-nums'
                        error={!!rowErrors?.[row.id]}
                        edge={edge(0)}
                        pin={0}
                        pinEdge={edgeId === ''}
                      >
                        {lead ? (
                          lead.cell(row, index)
                        ) : plan.panel ? (
                          <button
                            type='button'
                            data-doc-select
                            aria-label={`${t('doc.details.region')} ${index + 1}`}
                            className='-mx-2 flex h-8 w-[calc(100%+1rem)] items-center justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11'
                            onClick={() =>
                              setOpen(open === row.id ? null : row.id)
                            }
                          >
                            {index + 1}
                          </button>
                        ) : (
                          index + 1
                        )}
                      </Cell>
                      {columns.map((column, at) => (
                        <Cell
                          key={column.key}
                          data-doc-cell
                          data-doc-col={column.key}
                          data-doc-role={column.role}
                          data-doc-first={
                            column.role === 'name' ? true : undefined
                          }
                          className={cn(
                            // A border, not a shadow: a cell at a pinned edge sets its own box-shadow inline.
                            marks?.returned.has(row.id) &&
                              'border-y border-y-destructive bg-destructive/5!',
                            marks?.changed.get(row.id)?.get(column.key)
                              ?.derived === false && 'bg-tone-amber-surface!',
                            ALIGN[column.role],
                            column.role === 'amount' &&
                              'justify-end leading-8 font-semibold whitespace-nowrap tabular-nums',
                            // A control in the name cell (the item picker) takes the whole cell, not the width of what it shows.
                            column.role === 'name' && '[&>*]:w-full',
                            column.role !== 'name' &&
                              column.role !== 'amount' &&
                              'tabular-nums',
                            column.align === 'start' &&
                              'justify-start text-left',
                          )}
                          error={!!rowErrors?.[row.id]}
                          edge={edge(at + 1)}
                          pin={pinLeft[column.key]}
                          pinEdge={edgeId === column.key}
                          column
                        >
                          {column.role === 'name' ? (
                            <div className='flex min-w-0 items-start gap-0.5'>
                              {/* A short form has no ▸, so no room is kept for one (chủ dự án 2026-12-22). */}
                              {detailsAsColumns &&
                              !detailColumns.length &&
                              !plan.panel ? null : (
                                <span className='flex h-8 w-6 shrink-0 items-center justify-center pointer-coarse:h-11 pointer-coarse:w-11'>
                                  {expander(row, index, plan)}
                                </span>
                              )}
                              <div className='flex min-w-0 flex-1 flex-col'>
                                {tableCell(row, column, index)}
                                {nameExtras(row, plan)}
                              </div>
                            </div>
                          ) : (
                            tableCell(row, column, index)
                          )}
                        </Cell>
                      ))}
                      <Cell
                        className='justify-end gap-0.5 px-1'
                        data-short-actions-cell={short || undefined}
                        error={!!rowErrors?.[row.id]}
                        edge={edge(columns.length + 1)}
                        pin='right'
                        column
                      >
                        {narrow && editing && onDuplicate && onRemove ? (
                          lineMenu(row, index)
                        ) : (
                          <>
                            {copier(row, index)}
                            {actionsColumn ? remover(row, index) : null}
                          </>
                        )}
                      </Cell>
                    </div>
                    {errorLine(row)}
                  </Fragment>
                );
              }}
            />
          ))}
          {footer && rows.length ? (
            <div role='row' data-slot='doc-lines-foot' className='contents'>
              <Cell className='bg-muted/60' pin={0} pinEdge={edgeId === ''}>
                {null}
              </Cell>
              {columns.map((column) => (
                <Cell
                  key={column.key}
                  className={cn(
                    ALIGN[column.role],
                    'bg-muted/60 leading-8 font-semibold whitespace-nowrap tabular-nums',
                    // The label starts where the names do, past the ▸'s slot.
                    column.role === 'name' && 'pl-[2.375rem]',
                  )}
                  pin={pinLeft[column.key]}
                  pinEdge={edgeId === column.key}
                  column
                >
                  {footer(column)}
                </Cell>
              ))}
              <Cell className='bg-muted/60 px-1' pin='right' column>
                {null}
              </Cell>
            </div>
          ) : null}
          {addRow}
          {hostNode}
          {columnsDialog}
        </div>
      </div>
    </div>
  );
}

/** A head cell's width and nothing else: no height, invisible, not read (the real head is `doc-lines-head`). */
function SizerCell({
  children,
  column,
  wrap,
}: {
  readonly children?: ReactNode;
  readonly column?: boolean;
  readonly wrap?: boolean;
}): ReactElement {
  return (
    <div
      data-doc-sizer
      className={cn(
        'pointer-events-none invisible h-0 min-w-0 overflow-hidden px-3 py-0 text-xs leading-tight font-medium whitespace-nowrap',
        column && 'border-l border-transparent',
        wrap && 'whitespace-normal',
      )}
    >
      {children}
    </div>
  );
}

function HeaderCell({
  children,
  className,
  column,
  colKey,
  title,
  pin,
  edge,
}: {
  readonly pin?: Pin;
  /** The last pinned cell on the left: it draws the thin line while columns pass under it. */
  readonly edge?: boolean;
  readonly colKey?: string;
  readonly children?: ReactNode;
  readonly className?: string;
  readonly column?: boolean;
  readonly title?: string;
}): ReactElement {
  return (
    <div
      role='columnheader'
      data-doc-col={colKey}
      data-pin-edge={edge || undefined}
      title={title}
      style={pinStyle(pin)}
      className={cn(
        // `sticky` already positions the cell (the resizer inside anchors to it); a later `relative` would win over it.
        pin === undefined ? 'relative' : 'sticky z-[6]',
        pin === 'right' && 'border-l',
        'flex min-h-8 pointer-coarse:min-h-11 min-w-0 items-center bg-muted px-3 py-1 text-xs leading-tight whitespace-nowrap font-medium text-muted-foreground first:justify-center first:rounded-tl-xl last:rounded-tr-xl',
        column && 'border-l border-(--column-line)',
        className?.includes('text-right') && 'justify-end',
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The edge of a header cell that drags a column's width, by pointer (a 24px strip under a finger, so the 44px header is one
 * touch target tall) and by Left/Right arrow (Shift: bigger step) once focused, as ERPNext's grid and `DataTable` do. A press
 * that never moved is not a resize and saves nothing.
 */
export function ColumnResizer({
  label,
  measure,
  clamp,
  onLive,
  onEnd,
}: {
  readonly label: string;
  readonly measure: (header: HTMLElement) => number;
  readonly clamp: (px: number) => number;
  readonly onLive: (px: number) => void;
  readonly onEnd: (px: number | undefined) => void;
}): ReactElement {
  const [now, setNow] = useState<number | undefined>(undefined);
  const start = (event: ReactPointerEvent<HTMLDivElement>) => {
    const header = event.currentTarget.parentElement;
    if (!header) return;
    event.preventDefault();
    event.stopPropagation();
    const from = event.clientX;
    const width = measure(header);
    const zoom = cssZoom(header);
    let latest = width;
    let dragged = false;
    const live = perFrame(onLive);
    const move = (moved: PointerEvent) => {
      dragged = true;
      latest = clamp(width + (moved.clientX - from) / zoom);
      live.push(latest);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      live.stop();
      onEnd(dragged ? latest : undefined);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const key = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const header = event.currentTarget.parentElement;
    if (!header || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight'))
      return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? RESIZE_BIG_STEP_PX : RESIZE_STEP_PX;
    const next = clamp(
      measure(header) + (event.key === 'ArrowRight' ? step : -step),
    );
    setNow(next);
    onEnd(next);
  };
  return (
    <div
      role='separator'
      aria-orientation='vertical'
      aria-label={label}
      aria-valuenow={now}
      tabIndex={0}
      data-doc-resize
      title={label}
      className='absolute inset-y-0 -right-1.5 z-10 w-3 cursor-col-resize touch-none rounded-full outline-none after:absolute after:inset-y-1 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full hover:after:bg-primary/40 focus-visible:after:bg-primary pointer-coarse:-right-3 pointer-coarse:w-6 in-[[role=columnheader]:last-child]:right-0'
      onPointerDown={start}
      onKeyDown={key}
      onClick={(event) => event.stopPropagation()}
    />
  );
}

/** Where a cell of the framed row sits: the frame is four-sided (top and bottom on every cell, a side on each end). */
type CellEdge = 'first' | 'mid' | 'last';

const FRAME = 'var(--primary)';
const EDGE_SHADOW: Record<CellEdge, string> = {
  first: `inset 2px 2px 0 0 ${FRAME}, inset 0 -2px 0 0 ${FRAME}`,
  mid: `inset 0 2px 0 0 ${FRAME}, inset 0 -2px 0 0 ${FRAME}`,
  last: `inset -2px 2px 0 0 ${FRAME}, inset 0 -2px 0 0 ${FRAME}`,
};

/** A pinned cell: a number is the left offset it sticks at (the widths of the pinned cells before it), 'right' the table's right edge. */
type Pin = number | 'right';
const pinStyle = (pin: Pin | undefined): CSSProperties | undefined =>
  pin === undefined
    ? undefined
    : pin === 'right'
      ? { right: 0 }
      : { left: pin };

function Cell({
  children,
  className,
  column,
  error,
  edge,
  pin,
  pinEdge,
  ...rest
}: {
  readonly pin?: Pin;
  readonly pinEdge?: boolean;
  readonly children?: ReactNode;
  readonly className?: string;
  readonly column?: boolean;
  readonly error?: boolean;
  readonly edge?: CellEdge;
} & Record<string, unknown>): ReactElement {
  return (
    <div
      role='cell'
      data-pin-edge={pinEdge || undefined}
      style={{
        ...pinStyle(pin),
        ...(edge ? { boxShadow: EDGE_SHADOW[edge] } : null),
      }}
      {...rest}
      className={cn(
        // Top-aligned: the cells of a row start on its first line, whether a neighbour (the item's name) takes two lines or one (rule 30).
        'flex min-h-11 items-start border-t px-2 py-1',
        pin !== undefined && 'sticky z-[5] bg-card',
        column && 'border-l border-(--column-line)',
        // A pinned cell keeps its solid ground, else the columns passing under it would show through.
        error && pin === undefined && 'bg-destructive/5',
        edge && 'bg-accent',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A square ghost button of a row: 28px, 44px under a finger, named, with its shortcut after the name. */
function IconAction({
  expander,
  className,
  label,
  suffix,
  shortcut,
  expanded,
  onClick,
  children,
}: {
  readonly expander?: boolean;
  readonly className?: string;
  readonly label: string;
  readonly suffix: string;
  readonly shortcut: string;
  readonly expanded?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  // The tooltip is built while it is asked for, at the button itself: every line holds three of these.
  const [tip, setTip] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        type='button'
        variant='ghost'
        size='icon-sm'
        aria-label={`${label} ${suffix}`}
        aria-expanded={expanded}
        data-doc-expander={expander ? '' : undefined}
        className={cn(
          'size-7 shrink-0 text-muted-foreground pointer-coarse:size-11',
          className,
        )}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') setTip(true);
        }}
        onPointerLeave={() => setTip(false)}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setTip(true);
        }}
        onBlur={() => setTip(false)}
        onClick={() => {
          setTip(false);
          onClick();
        }}
      >
        {children}
      </Button>
      {tip ? (
        <Tooltip open onOpenChange={setTip}>
          <TooltipContent anchor={button}>
            {label} ({shortcut})
          </TooltipContent>
        </Tooltip>
      ) : null}
    </>
  );
}

/** The "Phím tắt" button at the end of a lines section's title: opens the list of keys. Hidden under a finger. */
export function DocShortcuts(): ReactElement {
  const { t } = useTranslation();
  const keys = [
    'tab',
    'addRow',
    'enter',
    'expand',
    'duplicate',
    'remove',
    'save',
  ] as const;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-primary pointer-coarse:hidden'
          />
        }
      >
        <Keyboard data-icon='inline-start' />
        {t('doc.shortcuts.title')}
      </PopoverTrigger>
      <PopoverContent align='end' className='w-72'>
        <ul className='grid gap-1.5 text-[13px]'>
          {keys.map((key) => (
            <li key={key}>{t(`doc.shortcuts.${key}`)}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
