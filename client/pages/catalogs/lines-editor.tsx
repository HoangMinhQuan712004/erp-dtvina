import { dayText } from '#lib/day-text';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMoneyUnit } from '../../hooks/use-money-unit.js';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Settings2,
  Copy,
  EllipsisVertical,
  ListPlus,
  PanelRightOpen,
  Plus,
  Search,
  Trash2,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import { ColumnSettingsDialog } from '#components/data-table/column-settings-dialog';
import { useTableSettings } from '#hooks/use-table-settings';

import type { CatalogOption } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocDetailsHost,
  DocSubline,
  ColumnResizer,
  arrangeLineColumns,
  clampLineWidth,
  isRequiredColumn,
  lineSettingsOf,
  lineTableId,
  planDetails,
  type DocDetail,
  type DocLineColumn,
} from '#components/document-form';
import {
  FIELD_GRID,
  FIELD_SPAN,
  FieldError,
  FormField,
  type FieldSpan,
} from '#components/overlay';
import { pageSlots } from '#components/data-table/pagination';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { usePageSearch } from '#hooks/use-page-search';
import { matchesSearch } from '#lib/search-text';

import { LINE_KEYS } from './config.js';
import { holds, type LineRules } from './conditions.js';
import { CATALOG_ICONS, CATALOG_SUBSYSTEM, type CatalogKey } from './config.js';
import { formatAmount, isBlankLine, type LineDraft } from './form-model.js';
import {
  ChoiceField,
  CountInput,
  UnitInput,
  YesNoField,
  type Unit,
} from './inputs.js';
import { DynamicLinkPicker, DynamicLinkText } from './dynamic-link.js';
import { LinkPicker } from './link-picker.js';
import { readingColumnId } from './lines-reading-id.js';
import { LinesReadingTable, type ReadingRow } from './lines-reading-table.js';
import { useCatalogLinks } from './links.js';
import { catalogModule, type CatalogPlace } from './modules.js';
import { useCatalogNoun } from './noun.js';

/** Values of one line, as text. */
export type Values = Readonly<Record<string, string>>;

/**
 * One column of the wide table, and one cell of the narrow card. `fields` are alternatives that share the cell: the first
 * one the line shows is drawn (the credit days or the credit months). A cell with no `width` is not a column: it lives in
 * the line's details, which open under the line.
 */
export interface LineCell {
  readonly fields: readonly string[];
  /** The column's grid track (`minmax(0,1fr)`, `7rem`). */
  readonly width?: string;
  /** A translation key for the column's heading where the field's own label does not fit it. */
  readonly heading?: string;
  /** A number's unit; a number with none is a plain number. */
  readonly unit?: (values: Values) => Unit;
  /**
   * The room (rem) the column needs for its longest value and its heading on one line. A chosen value is never cut and a
   * heading never wraps, so a table too narrow for every column moves the cells with a `drop` into the line's details.
   */
  readonly need?: number;
  /** Leaves the table for the details when the table is too narrow: the highest number goes first; none stays always. */
  readonly drop?: number;
  /** A main cell: a settled line shows it in its collapsed card (with the summary). */
  readonly main?: boolean;
  /** On a card, stands beside the next such cell instead of taking the whole row (two short numbers). */
  readonly half?: boolean;
  /** An amount whose column heading already says the currency ("Nợ (VND)"): no "VND" beside the box or the value. */
  readonly noSuffix?: boolean;
  /** A column of the reading table that is no field of the line but worked out from it (an item's tax rate). */
  readonly read?: (row: LineDraft, index: number) => string;
  /** A computed column is a number: right-aligned. */
  readonly number?: boolean;
  /**
   * The cell's share of a four-part row where a `single` table or a line's details is laid out as fields; left out it follows
   * the field (a record or an amount takes two parts, any other number one).
   */
  readonly span?: FieldSpan;
  /** A translation key of the short word a closed fold's summary puts before this cell's value ("Doanh thu 511"). */
  readonly summaryLabel?: string;
}

/**
 * How a line table reads when it cannot be edited (an approved invoice): from `from` px of the table's own width, one dense
 * table of the main columns with a row of totals; a click on a row opens every other cell of the line under it. Narrower, the
 * cards of `LinesSpec.cells` stay. Every cell of `LinesSpec.cells` that is not a column here is in the row's details.
 */
export interface LinesView {
  readonly from: number;
  readonly cells: readonly LineCell[];
  /** The foot row: a figure under each column named here (by its first field), the first column says "Tổng". */
  readonly totals?: (
    rows: readonly LineDraft[],
  ) => Readonly<Record<string, number>>;
  /** The word of the first column of the foot row. */
  readonly totalLabel?: string;
}

export interface AddManyProps {
  readonly source: string;
  readonly held: ReadonlySet<string>;
  readonly onClose: () => void;
  readonly onAdd: (options: readonly CatalogOption[]) => void;
}

/** The lines of a compact table a page of its reading view holds (the editing table pages by the same 12). */
const READING_PAGE = 12;

/**
 * A cell that no field type draws: its choices depend on something the table does not hold (the values of a dimension depend on
 * the dimension of the record, a field of the parent). The editor gives it the cell's place and state, and reads it back as `text`.
 */
export interface CustomCell {
  readonly control: (context: {
    readonly id: string;
    readonly label: string;
    readonly value: string;
    readonly values: Values;
    readonly invalid: boolean;
    readonly describedBy?: string;
    readonly disabled: boolean;
    /** A cell of the wide table: no frame until hovered. */
    readonly bare: boolean;
    readonly onChange: (next: string) => void;
  }) => ReactNode;
  readonly text: (value: string, values: Values) => ReactNode;
}

export interface LinesSpec {
  /** What an empty cell says in the read view, by field (a translation key), when a dash would read as missing: the default finance book. */
  readonly emptyText?: Readonly<Record<string, string>>;
  /** Cells drawn by the caller, by field name (see `CustomCell`). */
  readonly custom?: Readonly<Record<string, CustomCell>>;
  readonly cells: readonly LineCell[];
  /** The table is drawn from this width of its own (px); narrower, each line is a card. */
  readonly tableFrom: number;
  /** A card (folded, or being read) is headed by the first cell's name, not "Line 1", and does not say it again. */
  readonly cardTitle?: boolean;
  /**
   * What a new line starts with; a function reads the lines and the record's own values, so a journal entry's new line
   * starts with the amount that balances the others.
   */
  readonly newLine?:
    | Values
    | ((rows: readonly LineDraft[], parent: Values | undefined) => Values);
  /** At most one line, drawn as ordinary fields of a group (the account of a mode of payment). */
  readonly single?: boolean;
  /** The translation keys of the words around the table; `catalogs.linesEditor` unless named. */
  readonly copy?: string;
  /** The words `copy` has of its own; the rest are the shared ones. All of them when left out. */
  readonly ownCopy?: readonly string[];
  /** The `data-slot` of a line. */
  readonly rowSlot?: string;
  readonly emptyIcon?: LucideIcon;
  /** The dense table this line table reads as once it cannot be edited. */
  readonly view?: LinesView;
  /**
   * Where a catalog cell lists its choices, by field, for a table that belongs to no document type of its own (the opening
   * invoice tool borrows the pickers of an invoice). Left out, `documents/<type>/options/<line>.<field>`.
   */
  readonly source?: (field: string) => string | undefined;
  /** Extra query of a catalog cell's options, by field (`accountType` narrows an account cell to one kind of account). */
  readonly pickQuery?: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
  /** The field Enter moves down, adding a line at the last. */
  readonly enterField?: string;
  /**
   * The whole table is a group closed behind its title with one line of what it holds beside it (docs/design/accounting-ui.md,
   * "Làm lại 4", luật 6): open at the start only while a required cell is empty or a cell has a problem. A `single` table
   * lays its cells out as fields of a four-part grid inside the fold.
   */
  readonly fold?: boolean;
  /** What the closed fold says when it has the line(s) it holds; the cells with a `summaryLabel` otherwise. */
  readonly foldSummary?: (
    rows: readonly LineDraft[],
    t: (key: string, options?: Record<string, unknown>) => string,
  ) => string | undefined;
  /**
   * The dense list of a long table (docs/design/accounting-ui.md, "Bảng con"): under `tableFrom` a line is 52px, its first cell
   * on the left as text and the second on the right as a box, with no label on any line (the labels stand once above); a tap
   * on the name opens the rest of the line in place. The lines are paged by 12 (10 on a phone), and the search box is there
   * from the first line. Left out, nothing changes: cards, and the search from `search.from`.
   */
  readonly compact?: boolean;
  /**
   * The dense list's box when it is not the second cell, and a cell read under the line's name (a price line: the price is typed,
   * its unit reads under the item).
   */
  readonly compactRight?: string;
  readonly compactUnder?: string;
  /**
   * A card of a line that is already saved shows its summary and its main cells only; "Mở đủ ô" opens the rest. A line
   * added now, or with a problem, is open.
   */
  readonly collapse?: boolean;
  /** A cell of the wide table that the line's other values hide is a dash (a journal entry's party cells), not a gap. */
  readonly dashWhenHidden?: boolean;
  /** A × on every line of the wide table beside the menu. */
  readonly quickRemove?: boolean;
  /**
   * No "Thêm dòng", insert or duplicate: the rows come from somewhere else (the payment entry's allocations come from the box
   * "Lấy chứng từ còn nợ"), and the person only changes or removes them.
   */
  readonly noAdd?: boolean;
  /**
   * A last, read-only column of the wide table that is no field of the line (the variants that use an attribute value): `heading` is
   * a locale key, `width` its grid track, `render` draws the cell of a line.
   */
  readonly tail?: {
    readonly heading: string;
    readonly width: string;
    readonly render: (row: LineDraft) => ReactNode;
  };
  /** A sentence beside "Thêm dòng" saying what the lines are for (a locale key). */
  readonly addHint?: string;
  /** A dummy last row of the wide table, in the first cell's column: a tap on it adds a line and moves into it (a locale key). */
  readonly blankRow?: string;
  /** The search box over the lines appears from this many; it looks at the label of this catalog field. */
  readonly search?: { readonly from: number; readonly field: string };
  readonly addMany?: {
    readonly field: string;
    readonly Dialog: ComponentType<AddManyProps>;
  };
  /** What else a line takes when one of its fields changed (the rate of a type "Actual" is nothing). */
  readonly afterChange?: (
    field: string,
    values: Values,
    at: { readonly index: number },
  ) => Values;
  /** A heading that names a record of the form's own values (`{{unit}}`: the item's stock unit). */
  readonly headingNames?: {
    readonly field: string;
    readonly catalog: CatalogKey;
    readonly param: string;
  };
  /**
   * What a line takes from the record it just chose (a term's days) once the record is read; `path` names another read, whose
   * answer depends on the form's own values.
   */
  readonly fetchOnPick?: Readonly<
    Record<
      string,
      {
        readonly catalog?: CatalogKey;
        readonly path?: (id: string) => string;
        readonly apply: (
          record: Record<string, unknown>,
          values: Values,
          parent?: Values,
        ) => Values;
      }
    >
  >;
  /** The line read as one sentence, on the card ("30 % sau 0 ngày kể từ ngày hoá đơn"). */
  readonly summary?: (
    values: Values,
    t: (key: string, options?: Record<string, unknown>) => string,
  ) => string | undefined;
  /** The foot of the table: a total. */
  readonly footer?: (
    rows: readonly LineDraft[],
    t: (key: string, options?: Record<string, unknown>) => string,
  ) => { readonly text: string; readonly invalid: boolean } | undefined;
}

export interface LinesEditorProps {
  readonly spec: LinesSpec;
  /** Only the module counts: its tone and where a record's link goes. */
  readonly place: Pick<CatalogPlace, 'module'>;
  /** The type the lines belong to: a catalog, or a document type such as `journalEntry`. */
  readonly catalog: string;
  /** The line table as the type describes it. */
  readonly line: DocumentTypeDescription['lines'][number];
  readonly rows: readonly LineDraft[];
  /** Left out, the lines are read only. */
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly rules?: LineRules;
  /** The record's own values, which a rule of a line may look at. */
  readonly parent?: Values;
  /** What an empty cell takes from the group or the company, and the cells the form leaves out (`LineHints`). */
  readonly hints?: LineHints;
  /** The table is the record's first tab, which already names it and counts it (rule 17): no heading of its own. */
  readonly hideHeading?: boolean;
}

/**
 * What the form knows about the cells of a line table that the line itself does not: the text an empty cell says about the
 * value it will take ("Thừa hưởng từ nhóm Cà phê: 5111 Doanh thu"), by `<line>.<field>`, and the cells that are not on the form
 * (the advance account while the company does not keep advances apart).
 */
export interface LineHints {
  readonly texts: Readonly<Record<string, string>>;
  readonly hidden?: readonly string[];
}

/** A cell's share of a four-part row: a record or a sum of money takes two parts, a long text four, any other box one. */
function spanOfCell(cell: LineCell, field: DescribedField): FieldSpan {
  if (cell.span) return cell.span;
  if (field.type === 'text') return 4;
  if (field.type === 'catalog' || field.type === 'choice') return 2;
  if (cell.unit?.({}) === 'money') return 2;
  if (
    field.type === 'decimal' ||
    field.type === 'integer' ||
    field.type === 'date' ||
    field.type === 'boolean'
  )
    return 1;
  return 2;
}

let made = 0;
/** A new line, named on screen only. */
function newLine(start: Values = {}): LineDraft {
  made += 1;
  return { key: `new-line-${made}`, values: { ...start } };
}

type Label = Omit<CatalogOption, 'id'>;

const REM = 16;

/**
 * The width of the box in px, kept up to date; 0 before it is measured (a test without layout). The box is passed as state,
 * not read from a ref: a table inside a closed fold is drawn only once the fold opens, and it is measured then.
 */
function useWidth(node: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    // An observer reports the size once as soon as it watches, so the first measure needs no call of its own.
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return width;
}

/**
 * The shared editor of the line tables of the accounting catalogs (docs/design/accounting-ui.md, section 2), grown from the
 * price list's: a table typed in like a spreadsheet from its own width, one card per line below it. Each cell follows its
 * rules (conditions.ts: it shows, is required or is locked by the other values of its line), the menu of a line inserts,
 * duplicates, moves and deletes, and what does not fit a column opens under the line as its details. Left without
 * `onChange` it reads only.
 */
export function LinesEditor({
  spec,
  place,
  catalog,
  line,
  rows,
  onChange,
  problems,
  refs,
  rules,
  parent,
  hints,
  hideHeading = false,
}: LinesEditorProps): ReactElement | null {
  const { t, i18n } = useTranslation();
  const moneyUnit = useMoneyUnit();
  const api = useApiClient();
  const noun = useCatalogNoun();
  const links = useCatalogLinks(place.module);
  const pageSearch = usePageSearch();
  const rootRef = useRef<HTMLElement | null>(null);
  // The table's box, as state so that a box drawn later (inside a fold that opens) is measured when it appears.
  const [box, setBox] = useState<HTMLElement | null>(null);
  const bindRoot = useCallback((node: HTMLElement | null) => {
    rootRef.current = node;
    setBox(node);
  }, []);
  const width = useWidth(box);
  const editable = Boolean(onChange);
  // Before it is measured (and where nothing is laid out, as in a test) the table is drawn.
  const viewing = !editable && !spec.single;
  /** What a sort by a column of the reading table compares: a number as a number, a record by its name, a choice by its words. */
  const sortValueOf = (entry: ReadingRow, cell: LineCell): string | number => {
    if (cell.read) {
      const text = cell.read(entry.line, entry.index);
      const number = Number(text.replace(/[^\d.,-]/gu, '').replace(',', '.'));
      return cell.number && Number.isFinite(number) && /\d/u.test(text)
        ? number
        : text;
    }
    const name = cellField(cell, entry.line.values);
    const field = name ? fields.get(name) : undefined;
    const value = name ? (entry.line.values[name] ?? '') : '';
    if (!field || !value)
      return isNumberCell(cell) ? Number.NEGATIVE_INFINITY : '';
    if (field.type === 'decimal' || field.type === 'integer') {
      const number = Number(value);
      return Number.isFinite(number) ? number : 0;
    }
    if (field.type === 'catalog' && field.catalog) {
      const known = labelOf(field.catalog, value);
      return known
        ? `${known.number ?? known.code ?? ''} ${known.name}`
        : value;
    }
    if (field.type === 'choice') {
      const option = field.options?.find((item) => item.value === value);
      return option ? t(option.title) : value;
    }
    return value;
  };

  // The table a record's view reads: the spec's own `view`, or its cells that have a column.
  const viewSpec: LinesView = spec.view ?? {
    from: spec.tableFrom,
    cells: spec.cells.filter((cell) => cell.width),
  };
  const wide =
    width === 0 || width >= (viewing ? viewSpec.from : spec.tableFrom);
  // The reading table: the view's columns, a chevron per row, a foot row (`LinesView`).
  const reading = viewing && wide;
  // The dense list of a `compact` table under its `tableFrom`: first cell as text on the left, second as a box on the right.
  const compactList =
    Boolean(spec.compact) && !wide && !reading && rows.length > 0;
  const copy = spec.copy ?? 'catalogs.linesEditor';
  // The words around the table: the catalog's own where it has them, else the shared ones.
  const w = (name: string, options?: Record<string, unknown>): string =>
    t(
      !spec.ownCopy || spec.ownCopy.includes(name)
        ? `${copy}.${name}`
        : `catalogs.linesEditor.${name}`,
      options,
    );
  const rowSlot = spec.rowSlot ?? 'lines-row';
  const [query, setQueryNow] = useState('');
  const [page, setPage] = useState(1);
  // The cell the cursor is in: the value an empty cell will take is said under that cell only.
  const [focused, setFocused] = useState<string>();
  const setQuery = (next: string) => {
    setQueryNow(next);
    setPage(1);
  };
  const [adding, setAdding] = useState(false);
  const [opening, setOpening] = useState<string>();
  // The line whose details are open in the panel (the frame's right column or a sheet, see `DocDetailsHost`).
  const [panelKey, setPanelKey] = useState<string>();
  // The panel was opened from the keyboard: the cursor goes to its first input.
  const [focusFirst, setFocusFirst] = useState(false);
  const openPanel = (key: string, byKeyboard: boolean) => {
    setFocusFirst(byKeyboard);
    setPanelKey(key);
  };
  const [taken, setTaken] = useState<Readonly<Record<string, Label>>>({});
  const focusRef = useRef<{ key?: string; part: string }>(undefined);
  // The newest lines, for an answer that comes after the person has gone on typing.
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const fields = new Map(line.fields.map((field) => [field.name, field]));
  const problemAt = (index: number, field: string) =>
    problems[`lines.${line.key}.${index}.${field}`];
  const tableProblem = problems[`lines.${line.key}`];
  const scopeOf = (values: Values) => ({ values, parent });
  const shown = (field: string, values: Values) =>
    holds(rules?.depends?.[field], scopeOf(values), true);
  const lockedBy = (field: string, values: Values) =>
    holds(rules?.readOnly?.[field], scopeOf(values));
  const requiredBy = (field: string, values: Values) =>
    Boolean(fields.get(field)?.required) ||
    holds(rules?.mandatory?.[field], scopeOf(values)) ||
    holds(rules?.expected?.[field], scopeOf(values));
  const fieldLabel = (field: string) => t(fields.get(field)?.title ?? field);
  /** What an empty cell takes from elsewhere, said in words; none when the cell is filled in. */
  const inheritedText = (field: string): string | undefined =>
    hints?.texts[`${line.key}.${field}`];
  const labelOf = (catalogKey: string, id: string): Label | undefined => {
    const held = refs?.[catalogKey]?.[id];
    return held
      ? {
          code: held.code,
          name: held.name,
          active: held.active,
          number: held.number,
        }
      : taken[`${catalogKey}:${id}`];
  };

  const named = spec.headingNames;
  const namedId = named ? parent?.[named.field] : undefined;
  const namedLabel =
    named && namedId ? labelOf(named.catalog, namedId)?.name : undefined;
  const headingParams = named ? { [named.param]: namedLabel ?? '' } : undefined;
  useEffect(() => {
    if (!named || !namedId || namedLabel) return;
    api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/${named.catalog}/records/${encodeURIComponent(namedId)}`,
      })
      .then(({ data }) => {
        const name = typeof data.name === 'string' ? data.name : '';
        setTaken((held) => ({
          ...held,
          [`${named.catalog}:${namedId}`]: {
            code: name,
            name,
            active: true,
            number: null,
          },
        }));
      })
      .catch(() => undefined);
  }, [api, named, namedId, namedLabel]);
  const isNumberCell = (cell: LineCell): boolean => {
    if (cell.number) return true;
    const field = fields.get(cell.fields[0] ?? '');
    return field?.type === 'decimal' || field?.type === 'integer';
  };
  // The columns the table has room for: a cell that does not fit moves to the line's details, the one with the highest `drop`
  // first, so no value is cut and no heading wraps.
  const sourceCells = reading ? viewSpec.cells : spec.cells;
  const declaredCells = sourceCells.filter((cell) => cell.width);
  // The person's arrangement of an editing table's columns (width, order, hidden), kept like a list's. The first column (the
  // line's name) is required and never hides; a hidden column's cell moves to the line's details, so it is still reachable.
  const cellKey = (cell: LineCell): string => cell.fields.join();
  const lineColumns: readonly DocLineColumn[] = declaredCells.map(
    (cell, at): DocLineColumn => ({
      key: cellKey(cell),
      header: cell.heading
        ? t(cell.heading, headingParams)
        : fieldLabel(cell.fields[0]),
      role: at === 0 ? 'name' : 'rate',
      required: at === 0,
    }),
  );
  const { settings: savedColumns, save: saveColumns } = useTableSettings(
    reading || !editable
      ? null
      : lineTableId(lineColumns, `lines.catalog.${line.key}`),
  );
  const arranged = arrangeLineColumns(
    lineColumns,
    reading || !editable ? null : savedColumns,
  );
  const [dragWidths, setDragWidths] = useState<
    Readonly<Record<string, number>>
  >({});
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>(
    {},
  );
  const cellOf = (key: string) =>
    declaredCells.find((cell) => cellKey(cell) === key);
  const listed = arranged.shown.flatMap((column) => {
    const cell = cellOf(column.key);
    return cell ? [cell] : [];
  });
  const hiddenCells = arranged.hidden.flatMap((column) => {
    const cell = cellOf(column.key);
    return cell ? [cell] : [];
  });
  const tableCells = [...listed];
  if (width > 0 && !reading) {
    const room = (cells: readonly LineCell[]) =>
      cells.reduce((sum, cell) => sum + (cell.need ?? 0), 0) +
      // The number, the line's buttons and the gaps between columns.
      2.5 +
      (editable
        ? 2.75 * (1 + (spec.quickRemove ? 1 : 0) + 1)
        : reading
          ? 2.75
          : 0) +
      0.5 * (cells.length + 2);
    while (tableCells.length > 1 && room(tableCells) * REM > width) {
      const out = tableCells.reduce<LineCell | undefined>(
        (worst, cell) =>
          cell.drop !== undefined &&
          (worst === undefined || cell.drop > (worst.drop ?? 0))
            ? cell
            : worst,
        undefined,
      );
      if (!out) break;
      tableCells.splice(tableCells.indexOf(out), 1);
    }
  }
  const viewFields = new Set(
    reading ? viewSpec.cells.flatMap((cell) => cell.fields) : [],
  );
  const detailCells = reading
    ? [
        ...listed.filter((cell) => !tableCells.includes(cell)),
        // Every cell of the card spec the table does not show: the line's full set of cells.
        ...spec.cells.filter(
          (cell) => !cell.fields.some((field) => viewFields.has(field)),
        ),
      ]
    : [
        ...listed.filter((cell) => !tableCells.includes(cell)),
        ...hiddenCells,
        ...spec.cells.filter((cell) => !cell.width),
      ];
  const cellField = (cell: LineCell, values: Values) =>
    cell.fields.find((name) => shown(name, values));
  const filled = rows.filter((row) => !isBlankLine(row)).length;

  // Each value of a field no two lines may share, and the first line that has it.
  const together = LINE_KEYS[catalog]?.[line.key];
  const uniqueNames = [
    ...(line.unique ?? []),
    ...(together?.slice(0, 1) ?? []),
  ];
  const uniqueKey = (name: string, values: Values): string =>
    together?.[0] === name
      ? `${name}:${together.map((part) => values[part] ?? '').join('|')}`
      : `${name}:${values[name] ?? ''}`;
  const firstLine = new Map<string, number>();
  rows.forEach((row, index) => {
    for (const name of uniqueNames) {
      const key = uniqueKey(name, row.values);
      if (row.values[name] && !firstLine.has(key)) firstLine.set(key, index);
    }
  });

  // Editing a compact table: the box is there from the first line. Reading a long one it is there from `search.from` (10),
  // so a price list of 44 lines can be searched without being edited (R4-4).
  const searchFrom = spec.search
    ? spec.compact && !viewing
      ? 1
      : spec.search.from
    : 0;
  const searchShown = spec.search !== undefined && rows.length >= searchFrom;
  const searching =
    spec.search !== undefined &&
    rows.length >= searchFrom &&
    query.trim() !== '';
  const visible = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row, index }) => {
      if (!searching || !spec.search) return true;
      const id = row.values[spec.search.field];
      const label = id
        ? labelOf(fields.get(spec.search.field)?.catalog ?? '', id)
        : undefined;
      // A line still being filled in, or with a problem, is never hidden.
      return (
        !label ||
        Object.keys(problems).some((path) =>
          path.startsWith(`lines.${line.key}.${index}.`),
        ) ||
        matchesSearch(`${label.code} ${label.name}`, query)
      );
    });

  // A long table is paged (12 lines, 10 on a phone); the lines of a page are all in the draft, so a change on one page survives
  // a move to another.
  const pageSize =
    spec.compact && !reading ? (width && width < 640 ? 10 : 12) : 0;
  const pageCount = pageSize
    ? Math.max(1, Math.ceil(visible.length / pageSize))
    : 1;
  const here = Math.min(page, pageCount);
  const onPage = pageSize
    ? visible.slice((here - 1) * pageSize, here * pageSize)
    : visible;

  // The cells a line's details hold; a refusal on one of them selects its line and opens the panel, so the cell and its words
  // are on screen (docs/design/line-details.md). It fires when the set of such refusals changes, not on every render.
  const hiddenFields = new Set(
    (compactList
      ? spec.cells.filter(
          (cell) =>
            !cell.fields.includes(
              spec.compactRight ?? spec.cells[1]?.fields[0] ?? '',
            ),
        )
      : detailCells
    ).flatMap((cell) => cell.fields),
  );
  const hiddenProblems = Object.keys(problems)
    .filter((path) => {
      const match = new RegExp(
        `^lines\\.${line.key}\\.(\\d+)\\.(.+)$`,
        'u',
      ).exec(path);
      return match !== null && hiddenFields.has(match[2]);
    })
    .sort()
    .join('|');
  useEffect(() => {
    if (!hiddenProblems) return;
    const at = Math.min(
      ...hiddenProblems.split('|').map((path) => Number(path.split('.')[2])),
    );
    const key = rowsRef.current[at]?.key;
    // Selecting the line follows a prop (the server's refusal): that is what this effect synchronises.
    if (key) setPanelKey(key);
  }, [hiddenProblems]);

  const element = useCallback((key: string | undefined, part: string) => {
    const scope = key
      ? rootRef.current?.querySelector(`[data-line-key="${key}"]`)
      : rootRef.current;
    const found = scope?.querySelectorAll<HTMLElement>(
      `[data-part="${part}"] :is(button, input, textarea), :is(button, input, textarea)[data-part="${part}"]`,
    );
    return [...(found ?? [])].find((node) => node.checkVisibility?.() ?? true);
  }, []);
  useEffect(() => {
    const next = focusRef.current;
    if (!next) return;
    focusRef.current = undefined;
    element(next.key, next.part)?.focus();
  });

  const change = (next: readonly LineDraft[]) => {
    rowsRef.current = next;
    onChange?.(next);
  };
  const update = (key: string, patch: (values: Values) => Values) =>
    change(
      // The one line of a `single` table exists once something is typed in it.
      spec.single && !rowsRef.current.some((row) => row.key === key)
        ? [{ key, values: patch({}) }]
        : rowsRef.current.map((row) =>
            row.key === key ? { ...row, values: patch(row.values) } : row,
          ),
    );
  const setValue = (key: string, field: string, value: string) => {
    const index = rowsRef.current.findIndex((row) => row.key === key);
    update(key, (values) => {
      const next = { ...values, [field]: value };
      return spec.afterChange?.(field, next, { index }) ?? next;
    });
  };
  const pick = (
    key: string,
    field: string,
    id: string | null,
    option?: CatalogOption,
  ) => {
    const target = fields.get(field)?.catalog;
    if (option && target)
      setTaken((held) => ({ ...held, [`${target}:${option.id}`]: option }));
    setValue(key, field, id ?? '');
    const fetcher = spec.fetchOnPick?.[field];
    if (!id || !fetcher) return;
    api
      .request<{ data: Record<string, unknown> }>({
        path:
          fetcher.path?.(id) ??
          `documents/${fetcher.catalog}/records/${encodeURIComponent(id)}`,
      })
      .then((answer) => {
        // Only while the line still holds the record that was asked for.
        const current = rowsRef.current.find((row) => row.key === key);
        if (current?.values[field] === id)
          update(key, (values) => fetcher.apply(answer.data, values, parent));
      })
      .catch(() => undefined);
  };

  const startOf = (current: readonly LineDraft[]): Values =>
    typeof spec.newLine === 'function'
      ? spec.newLine(current, parent)
      : (spec.newLine ?? {});
  const addLine = (at = rowsRef.current.length) => {
    const next = newLine(startOf(rowsRef.current));
    setQueryNow('');
    // The new line is at the end (or where it was inserted): the page that holds it is the one shown.
    setPage(
      pageSize && at >= rowsRef.current.length
        ? Math.floor(rowsRef.current.length / pageSize) + 1
        : pageSize
          ? Math.floor(at / pageSize) + 1
          : 1,
    );
    // A compact line is a row of text: the new one opens its panel, so its first cell can be chosen.
    // The panel holds that first cell's picker: opening the picker as well would put one sheet on another ("không hộp trên hộp"),
    // so the panel alone opens and the person taps the cell.
    const inPanel = spec.compact && !wide && !reading;
    if (inPanel) openPanel(next.key, false);
    const first = spec.cells[0]?.fields[0];
    if (inPanel) {
      // nothing else opens
    } else if (fields.get(first ?? '')?.type === 'catalog')
      setOpening(next.key);
    else focusRef.current = { key: next.key, part: first ?? '' };
    const list = [...rowsRef.current];
    list.splice(at, 0, next);
    change(list);
  };
  const remove = (index: number) => {
    const list = rowsRef.current;
    const after = list[index + 1] ?? list[index - 1];
    focusRef.current = after
      ? { key: after.key, part: 'menu' }
      : { part: 'add' };
    change(list.filter((_, at) => at !== index));
  };
  const duplicate = (index: number) => {
    const copyOf = newLine(rowsRef.current[index]?.values);
    const list = [...rowsRef.current];
    list.splice(index + 1, 0, copyOf);
    change(list);
  };
  const move = (index: number, by: -1 | 1) => {
    const list = [...rowsRef.current];
    const to = index + by;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    change(list);
  };
  const addMany = (options: readonly CatalogOption[]) => {
    const many = spec.addMany;
    if (!many) return;
    setAdding(false);
    setQuery('');
    const target = fields.get(many.field)?.catalog ?? '';
    setTaken((held) => ({
      ...held,
      ...Object.fromEntries(
        options.map((option) => [`${target}:${option.id}`, option]),
      ),
    }));
    const added = options.map((option) =>
      newLine({ ...startOf(rowsRef.current), [many.field]: option.id }),
    );
    // Lines nothing was typed in would stand between the old lines and the new ones.
    change([...rowsRef.current.filter((row) => !isBlankLine(row)), ...added]);
    const first = added[0]?.key;
    const enter = spec.enterField;
    // After the dialog has handed the focus back to the button that opened it.
    if (first && enter) setTimeout(() => element(first, enter)?.focus(), 80);
  };

  const onEnter = (index: number, event: KeyboardEvent) => {
    if (
      event.key !== 'Enter' ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing ||
      !spec.enterField
    )
      return;
    event.preventDefault();
    // The form around the table must not take this Enter as "save".
    event.stopPropagation();
    const at = visible.findIndex((entry) => entry.index === index);
    const next = visible[at + (event.shiftKey ? -1 : 1)];
    if (next && pageSize) {
      const target =
        Math.floor((at + (event.shiftKey ? -1 : 1)) / pageSize) + 1;
      // The next line may stand on the next page: the page turns and the focus follows once its box is drawn.
      focusRef.current = { key: next.row.key, part: spec.enterField };
      if (target !== here) setPage(target);
      else element(next.row.key, spec.enterField)?.focus();
    } else if (next) element(next.row.key, spec.enterField)?.focus();
    else if (!event.shiftKey && !spec.noAdd) {
      addLine();
      focusRef.current = undefined;
    }
  };

  const showLine = (index: number) => {
    setQueryNow('');
    if (pageSize) setPage(Math.floor(index / pageSize) + 1);
    const key = rows[index]?.key;
    const first = spec.cells[0]?.fields[0];
    if (!key || !first) return;
    requestAnimationFrame(() => {
      const target = element(key, first);
      target?.scrollIntoView?.({ block: 'center' });
      target?.focus();
    });
  };

  // ---------------------------------------------------------------------------------------------------------- one cell

  const textOf = (field: DescribedField, values: Values): ReactNode => {
    const value = values[field.name] ?? '';
    if (!value) {
      // A view hides an empty cell (no "–"): only a cell that has words for being empty ("Sổ mặc định") or an inherited value shows them.
      const said =
        inheritedText(field.name) ??
        (spec.emptyText?.[field.name]
          ? t(spec.emptyText[field.name])
          : undefined);
      return said === undefined ? null : (
        <span className='text-muted-foreground'>{said}</span>
      );
    }
    const custom = spec.custom?.[field.name];
    if (custom) return custom.text(value, values);
    if (field.dynamicLink)
      return (
        <DynamicLinkText
          type={catalog}
          field={`${line.key}.${field.name}`}
          target={values[field.dynamicLink.typeField] ?? ''}
          value={value}
        />
      );
    if (field.type === 'catalog' && field.catalog) {
      const known = labelOf(field.catalog, value);
      const path = links.recordPath(field.catalog, value);
      // An account or cost centre is called by its number first ("131 Phải thu của khách hàng").
      const text = known
        ? known.number
          ? `${known.number} ${known.name}`
          : known.name
        : value;
      return (
        <span className='inline-flex min-w-0 flex-wrap items-center gap-2'>
          {path ? (
            <RecordLink
              to={{ pathname: path, search: pageSearch }}
              className='min-w-0 break-words pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center'
            >
              {text}
            </RecordLink>
          ) : (
            text
          )}
          {known && !known.active ? (
            <StatusBadge tone='neutral' size='sm'>
              {t('catalogs.common.inactive')}
            </StatusBadge>
          ) : null}
        </span>
      );
    }
    if (field.type === 'choice') {
      const option = field.options?.find((item) => item.value === value);
      return option ? t(option.title) : value;
    }
    if (field.type === 'boolean')
      return t(
        value === 'true' ? 'dataTable.filter.yes' : 'dataTable.filter.no',
      );
    // A day is written dd/mm/yyyy in every language, through `dayText` (components.md, "Ngày luôn qua dayText()"), never as the
    // stored yyyy-mm-dd and never as the language of the viewer would write it (09/29/2026 in English).
    if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}$/u.test(value))
      return <span className='tabular-nums'>{dayText(value)}</span>;
    if (field.type === 'decimal' || field.type === 'integer') {
      const named = (item: LineCell) => item.fields.includes(field.name);
      // In the reading table the view's own column decides the unit (its heading already says "VND"); a cell in the details
      // is a card cell.
      const cell =
        (reading ? viewSpec.cells.find(named) : undefined) ??
        spec.cells.find(named);
      const unit = cell?.unit?.(values);
      const number = formatAmount(value, i18n.language);
      return (
        <span className='tabular-nums'>
          {number}
          {unit === 'percent'
            ? '%'
            : unit === 'money'
              ? cell?.noSuffix
                ? ''
                : ` ${moneyUnit}`
              : unit === 'days'
                ? ` ${t('catalogs.common.days')}`
                : unit === 'months'
                  ? ` ${t('catalogs.common.months')}`
                  : ''}
        </span>
      );
    }
    return <span className='whitespace-pre-wrap'>{value}</span>;
  };

  /** The input of one field of one line; `inTable` is a cell of the wide table. */
  const control = (
    row: LineDraft,
    index: number,
    name: string,
    inTable: boolean,
    cell: LineCell,
  ): ReactNode => {
    const field = fields.get(name);
    if (!field) return null;
    const values = row.values;
    const value = values[name] ?? '';
    const number = index + 1;
    const id = `lines-${line.key}-${row.key}-${name}`;
    const label = spec.single
      ? cell.heading
        ? t(cell.heading, headingParams)
        : fieldLabel(name)
      : w('cellOf', { field: fieldLabel(name), line: number });
    const problem = problemAt(index, name);
    const locked = lockedBy(name, values);
    const invalid = Boolean(problem);
    const describedBy = problem ? `${id}-error` : undefined;
    const onKeyDown =
      spec.enterField === name
        ? (event: KeyboardEvent<HTMLInputElement>) => onEnter(index, event)
        : undefined;
    const custom = spec.custom?.[name];
    if (custom)
      return custom.control({
        id,
        label,
        value,
        values,
        invalid,
        describedBy,
        disabled: locked,
        bare: inTable,
        onChange: (next) => setValue(row.key, name, next),
      });
    if (field.dynamicLink)
      return (
        <DynamicLinkPicker
          id={id}
          label={label}
          type={catalog}
          field={`${line.key}.${name}`}
          target={values[field.dynamicLink.typeField] ?? ''}
          value={value}
          invalid={invalid}
          describedBy={describedBy}
          onChange={(next) => setValue(row.key, name, next)}
          bare={inTable}
          triggerClassName={
            inTable
              ? 'border-transparent bg-transparent hover:border-input focus-visible:border-ring aria-invalid:border-destructive'
              : undefined
          }
        />
      );
    if (field.type === 'catalog' && field.catalog) {
      const target = field.catalog as CatalogKey;
      const first = firstLine.get(uniqueKey(name, values));
      const again =
        uniqueNames.includes(name) && first !== undefined && first < index;
      return (
        <LinkPicker
          target={target}
          id={id}
          label={label}
          noun={noun(target)}
          source={
            spec.source?.(name) ??
            `documents/${catalog}/options/${line.key}.${name}`
          }
          query={spec.pickQuery?.[name]}
          noCreate
          emptyText={
            inheritedText(name) ? t('catalogForm.inheritedShort') : undefined
          }
          value={value || null}
          selected={value ? labelOf(target, value) : undefined}
          onChange={(next, option) => pick(row.key, name, next, option)}
          unavailable={
            line.unique?.includes(name)
              ? (other) => {
                  const at = rows.findIndex(
                    (entry) =>
                      entry.key !== row.key && entry.values[name] === other,
                  );
                  return at < 0 ? undefined : w('taken', { line: at + 1 });
                }
              : undefined
          }
          icon={CATALOG_ICONS[target]}
          tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
          disabled={locked}
          clearable={!requiredBy(name, values)}
          invalid={invalid || again}
          describedBy={describedBy}
          defaultOpen={opening === row.key && name === spec.cells[0]?.fields[0]}
          bare={inTable}
          triggerClassName={
            inTable
              ? 'border-transparent bg-transparent hover:border-input focus-visible:border-ring aria-invalid:border-destructive'
              : undefined
          }
        />
      );
    }
    if (field.type === 'choice')
      return (
        <ChoiceField
          id={id}
          label={label}
          value={value}
          options={(field.options ?? []).map((option) => ({
            value: option.value,
            label: t(option.title),
          }))}
          invalid={invalid}
          describedBy={describedBy}
          disabled={locked}
          compact={inTable}
          clearable={!requiredBy(name, values)}
          onChange={(next) => setValue(row.key, name, next)}
          className={
            inTable
              ? 'border-transparent bg-transparent hover:border-input'
              : undefined
          }
        />
      );
    if (field.type === 'boolean')
      return (
        <YesNoField
          id={id}
          label={label}
          value={value}
          describedBy={describedBy}
          disabled={locked}
          onChange={(next) => setValue(row.key, name, next)}
        />
      );
    if (field.type === 'decimal' || field.type === 'integer') {
      const unit = cell.unit?.(values);
      const shared = {
        id,
        label,
        value,
        invalid,
        describedBy,
        readOnly: locked,
        onChange: (next: string) => setValue(row.key, name, next),
        onKeyDown,
        ...(cell.noSuffix ? { suffixClassName: 'hidden' } : {}),
      };
      if (unit) return <UnitInput {...shared} unit={unit} />;
      return (
        <CountInput
          {...shared}
          unit='days'
          suffixClassName='hidden'
          placeholder={field.type === 'integer' ? '0' : undefined}
        />
      );
    }
    if (field.type === 'date')
      return (
        <DatePicker
          id={id}
          label={label}
          // A cell is too narrow for the heading's words: it says "Chọn ngày".
          placeholder={inTable ? t('catalogs.common.pickDate') : undefined}
          value={value}
          disabled={locked}
          clearable={!requiredBy(name, values)}
          onChange={(next) => setValue(row.key, name, next)}
        />
      );
    if (field.type === 'text' && !inTable)
      return (
        <Textarea
          id={id}
          rows={2}
          className='min-h-14'
          aria-label={label}
          maxLength={field.maxLength}
          readOnly={locked}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(event) => setValue(row.key, name, event.target.value)}
        />
      );
    return (
      <Input
        id={id}
        aria-label={label}
        autoComplete='off'
        maxLength={field.maxLength}
        readOnly={locked}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(
          'pointer-coarse:h-11',
          inTable &&
            'border-transparent bg-transparent hover:border-input focus-visible:border-ring',
        )}
        value={value}
        onKeyDown={onKeyDown}
        onChange={(event) => setValue(row.key, name, event.target.value)}
      />
    );
  };

  /** A control with its error, or a read-only value. */
  const cellBody = (
    row: LineDraft,
    index: number,
    cell: LineCell,
    inTable: boolean,
  ): ReactNode => {
    if (cell.read)
      return <span className='tabular-nums'>{cell.read(row, index)}</span>;
    const name = cellField(cell, row.values);
    if (!name) return null;
    const field = fields.get(name);
    if (!field) return null;
    if (!editable) return textOf(field, row.values);
    const problem = problemAt(index, name);
    const id = `lines-${line.key}-${row.key}-${name}`;
    const first = firstLine.get(uniqueKey(name, row.values));
    const again =
      field.type === 'catalog' &&
      first !== undefined &&
      first < index &&
      uniqueNames.includes(name);
    return (
      <>
        {control(row, index, name, inTable, cell)}
        {again ? (
          <FieldError id={`${id}-error`} className='mt-1'>
            {w('duplicate')}{' '}
            <button
              type='button'
              className='cursor-pointer font-medium underline underline-offset-4 pointer-coarse:min-h-11'
              onClick={() => showLine(first)}
            >
              {w('duplicateLine', { line: first + 1 })}
            </button>
            {w('duplicateEnd')}
          </FieldError>
        ) : problem ? (
          <FieldError id={`${id}-error`} className='mt-1'>
            {problem}
          </FieldError>
        ) : null}
      </>
    );
  };

  /** A cell with its label above, in a card or in the details. */
  const labelled = (
    row: LineDraft,
    index: number,
    cell: LineCell,
    // The value as text under its label, even where the line can be edited (a collapsed card).
    asText = false,
    // The cell is a field of a four-part grid (a `single` table, a line's details in a fold): it takes its share of the row.
    gridSpan = false,
  ): ReactNode => {
    const name = cellField(cell, row.values);
    if (!name) return null;
    const field = fields.get(name);
    if (!field) return null;
    const heading = cell.heading
      ? t(cell.heading, headingParams)
      : fieldLabel(name);
    // Reading shows what the line has: a cell with nothing in it is not drawn (docs/design/accounting-ui.md, "Làm lại 4").
    if ((!editable || asText) && !row.values[name]) return null;
    if (!editable || asText)
      return (
        <dl
          key={name}
          data-field={name}
          className={cn(
            'flex min-w-0 gap-1.5',
            // Read in a single-line table: a fact on the facts line (rules 3 and 28), a long text under its label.
            gridSpan && !editable
              ? spanOfCell(cell, field) === 4
                ? 'basis-full flex-col'
                : 'items-baseline'
              : 'flex-col',
            gridSpan && editable && FIELD_SPAN[spanOfCell(cell, field)],
          )}
        >
          <dt className='shrink-0 text-[13px] leading-5 text-muted-foreground'>
            {heading}
          </dt>
          <dd className='min-w-0 text-sm leading-6 break-words'>
            {textOf(field, row.values)}
          </dd>
        </dl>
      );
    const id = `lines-${line.key}-${row.key}-${name}`;
    return (
      <div
        key={name}
        data-part={name}
        data-field={name}
        data-invalid={problemAt(index, name) ? 'true' : undefined}
        className={cn(
          'min-w-0',
          gridSpan && FIELD_SPAN[spanOfCell(cell, field)],
        )}
        onFocusCapture={() => setFocused(name)}
        onBlurCapture={() => setFocused(undefined)}
      >
        <FormField
          id={id}
          label={heading}
          required={requiredBy(name, row.values) && field.type !== 'boolean'}
          markOptional={false}
          hint={
            // The value an empty cell will take is said once, under the cell the cursor is in; an empty box says "Mặc định".
            !row.values[name] && focused === name
              ? inheritedText(name)
              : undefined
          }
        >
          {control(row, index, name, false, cell)}
        </FormField>
        {problemAt(index, name) ? (
          <FieldError id={`${id}-error`} className='mt-1'>
            {problemAt(index, name)}
          </FieldError>
        ) : null}
      </div>
    );
  };

  // ---------------------------------------------------------------------------------------------------- single line

  if (spec.single) {
    const row = rows[0] ?? { key: 'single-line', values: {} };
    const cells = spec.cells.filter(
      (cell) => !hints?.hidden?.includes(`${line.key}.${cell.fields[0]}`),
    );
    const title = t(line.title);
    // A heading that only repeats the one field's label is left out of an open section; a fold always has its title.
    const repeats =
      spec.cells.length === 1 &&
      fieldLabel(spec.cells[0].fields[0]).toLocaleLowerCase() ===
        title.toLocaleLowerCase();
    const note =
      editable && cells.some((cell) => inheritedText(cell.fields[0]))
        ? t('catalogForm.inheritedNote')
        : undefined;
    // Reading: how many cells took the default instead of a value of their own.
    const leftEmpty = editable
      ? 0
      : cells.filter((cell) => {
          const name = cellField(cell, row.values);
          return name && !row.values[name] && inheritedText(cell.fields[0]);
        }).length;
    const fieldsGrid = (
      <div className='flex min-w-0 flex-col gap-3'>
        {note ? (
          <p data-slot='lines-note' className='text-xs text-muted-foreground'>
            {note}
          </p>
        ) : null}
        <div
          data-slot='lines-single-fields'
          className={
            editable
              ? FIELD_GRID
              : 'flex flex-wrap items-baseline gap-x-6 gap-y-2'
          }
        >
          {/* eslint-disable-next-line react-hooks/refs -- false positive: `labelled`/`planOf` reach `rowsRef` only through the change handlers (setValue, pick), which run on events; nothing reads a ref while drawing */}
          {cells.map((cell) => labelled(row, 0, cell, false, true))}
        </div>
        {leftEmpty ? (
          <p
            data-slot='lines-note'
            className='text-[12.5px] text-muted-foreground'
          >
            {t('catalogForm.view.defaults', { count: leftEmpty })}
          </p>
        ) : null}
      </div>
    );
    if (spec.fold)
      return (
        <section
          ref={bindRoot}
          data-slot='lines-single'
          aria-label={title}
          className='@container/overlay @container/lines min-w-0'
        >
          {/* Always open (record-layout.md rule 24): a small title over the fields, no frame and no arrow. */}
          {editable ||
          cells.some((cell) => {
            const name = cellField(cell, row.values);
            return name && row.values[name];
          }) ? (
            <div className='flex min-w-0 flex-col gap-3'>
              <h3 className='text-xs font-semibold text-muted-foreground'>
                {title}
              </h3>
              {fieldsGrid}
            </div>
          ) : null}
        </section>
      );
    return (
      <section
        ref={bindRoot}
        data-slot='lines-single'
        aria-label={title}
        className='@container/overlay @container/lines flex min-w-0 flex-col gap-3'
      >
        {repeats ? null : (
          <h3 className='text-[13px] leading-5 font-semibold'>{title}</h3>
        )}
        {fieldsGrid}
      </section>
    );
  }

  // --------------------------------------------------------------------------------------------------------- the table

  const heading = (
    <h3 className='flex items-baseline gap-2 text-[13px] leading-5 font-semibold'>
      {t(line.title)}
      <span
        data-slot='lines-count'
        className='font-normal text-muted-foreground tabular-nums'
      >
        {filled}
      </span>
    </h3>
  );

  const addMenu = spec.addMany ? (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      onClick={() => setAdding(true)}
    >
      <ListPlus aria-hidden />
      {w('addMany')}
    </Button>
  ) : null;

  // A flexible column keeps at least the room its values need.
  const track = (cell: LineCell) =>
    dragWidths[cellKey(cell)] !== undefined ||
    arranged.widths[cellKey(cell)] !== undefined
      ? `${dragWidths[cellKey(cell)] ?? arranged.widths[cellKey(cell)]}px`
      : cell.need && cell.width === 'minmax(0,1fr)'
        ? `minmax(${cell.need}rem,1fr)`
        : cell.width;
  const gridColumns = (extra: string) =>
    `2.5rem ${tableCells.map(track).join(' ')} ${wide && spec.tail ? spec.tail.width : ''} ${extra}`;
  const actionsWidth = reading
    ? '2.75rem'
    : `${(spec.quickRemove ? 2.75 : 0) + (detailCells.length ? 2.75 : 0) + 2.75}rem`;
  // A column after the cells: the line's buttons while editing, the chevron of the reading table.
  const hasActions = editable || reading;

  const footer = spec.footer?.(rows, t);

  const compactLeft = spec.cells[0];
  const cellNamed = (name: string | undefined): LineCell | undefined =>
    name ? spec.cells.find((cell) => cell.fields.includes(name)) : undefined;
  const compactRight = cellNamed(spec.compactRight) ?? spec.cells[1];
  const compactUnder = cellNamed(spec.compactUnder);
  const headingOf = (cell: LineCell) =>
    cell.heading ? t(cell.heading, headingParams) : fieldLabel(cell.fields[0]);
  // ------------------------------------------------------------------ a line's details: sub-line, panel, sheet

  const hasProblemAt = (index: number): boolean =>
    Object.keys(problems).some((path) =>
      path.startsWith(`lines.${line.key}.${index}.`),
    );
  /** A saved card of a `collapse` table is read as words; all of its cells are typed in its panel. */
  const isFolded = (row: LineDraft, index: number): boolean =>
    editable &&
    Boolean(spec.collapse) &&
    !wide &&
    !compactList &&
    !row.key.startsWith('new-line-') &&
    !hasProblemAt(index);
  /**
   * The cells the line's panel holds: those that have no place on the line itself. A compact line has its name and its
   * second cell on the row; a folded card has only words, so every cell is typed in the panel.
   */
  const panelCells = (row: LineDraft, index: number): readonly LineCell[] => {
    const cells = compactList
      ? editable
        ? spec.cells.filter((cell) => cell !== compactRight)
        : spec.cells.filter(
            (cell, at) =>
              at > 0 && cell !== compactRight && cell !== compactUnder,
          )
      : isFolded(row, index)
        ? spec.cells
        : detailCells;
    return cells.filter((cell) => cellField(cell, row.values));
  };
  /** The line's details as the shared panel reads them: inputs where the table is edited, text where it is read. */
  const detailsOf = (row: LineDraft, index: number): DocDetail[] =>
    panelCells(row, index).flatMap((cell): DocDetail[] => {
      const name = cellField(cell, row.values);
      const field = name ? fields.get(name) : undefined;
      if (!name || !field) return [];
      const key = cell.fields.join();
      const label = cell.heading
        ? t(cell.heading, headingParams)
        : fieldLabel(name);
      if (editable) {
        const node = labelled(row, index, cell);
        return node ? [{ key, label, kind: 'edit', node }] : [];
      }
      return row.values[name]
        ? [{ key, label, kind: 'info', value: textOf(field, row.values) }]
        : [];
    });
  const planOf = (row: LineDraft, index: number) =>
    planDetails(detailsOf(row, index));
  /** The line's name: its first cell in words, else "Line 3". */
  const rowTitle = (row: LineDraft, index: number): string => {
    const cell = spec.cells[0];
    const name = cell ? cellField(cell, row.values) : undefined;
    const value = name ? (row.values[name] ?? '') : '';
    const field = name ? fields.get(name) : undefined;
    if (!value) return w('line', { line: index + 1 });
    if (field?.type === 'catalog' && field.catalog) {
      const known = labelOf(field.catalog, value);
      return known
        ? known.number
          ? `${known.number} ${known.name}`
          : known.name
        : value;
    }
    if (field?.type === 'choice') {
      const option = field.options?.find((item) => item.value === value);
      return option ? t(option.title) : value;
    }
    return value;
  };

  const compactRow = (row: LineDraft, index: number): ReactElement => {
    const leftName = compactLeft
      ? cellField(compactLeft, row.values)
      : undefined;
    const leftField = leftName ? fields.get(leftName) : undefined;
    const rightName = compactRight
      ? cellField(compactRight, row.values)
      : undefined;
    const known =
      leftField?.type === 'catalog' && leftField.catalog && leftName
        ? labelOf(leftField.catalog, row.values[leftName] ?? '')
        : undefined;
    const name = known
      ? known.number
        ? `${known.number} ${known.name}`
        : known.name
      : (leftName && row.values[leftName]) || '';
    const hasProblem = hasProblemAt(index);
    const hasPanel = panelCells(row, index).length > 0;
    const selected = panelKey === row.key;
    const underName = compactUnder
      ? cellField(compactUnder, row.values)
      : undefined;
    const under = underName ? (
      <span className='block text-12 text-muted-foreground'>
        {spec.custom?.[underName]?.text(
          row.values[underName] ?? '',
          row.values,
        )}
      </span>
    ) : null;
    const label =
      name ||
      (leftName && spec.emptyText?.[leftName]
        ? t(spec.emptyText[leftName])
        : t('catalogForm.lines.openLineOf', { line: index + 1 }));
    return (
      <li
        key={row.key}
        data-slot={rowSlot}
        data-line-key={row.key}
        data-compact
        aria-selected={hasPanel ? selected : undefined}
        className='min-w-0'
      >
        <div
          className={cn(
            'grid min-h-[52px] items-center gap-2 py-1',
            editable
              ? 'grid-cols-[minmax(0,1fr)_8rem_auto]'
              : 'grid-cols-[minmax(0,1fr)_8rem]',
            selected &&
              'rounded-md bg-accent outline-2 -outline-offset-2 outline-primary',
          )}
        >
          {hasPanel ? (
            <button
              type='button'
              data-part='details'
              aria-haspopup='dialog'
              aria-label={t('catalogForm.lines.openLineOf', {
                line: index + 1,
              })}
              onClick={(event) => openPanel(row.key, event.detail === 0)}
              className={cn(
                'min-h-11 min-w-0 cursor-pointer rounded-md px-1 py-1.5 text-left text-sm leading-5 break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                !name && 'text-muted-foreground',
                hasProblem && 'text-destructive',
              )}
            >
              {label}
              {under}
            </button>
          ) : (
            <span
              data-part='name'
              className={cn(
                'min-w-0 px-1 text-sm leading-5 break-words',
                !name && 'text-muted-foreground',
              )}
            >
              {label}
              {under}
            </span>
          )}
          <div data-part={rightName} className='min-w-0'>
            {compactRight ? cellBody(row, index, compactRight, true) : null}
          </div>
          {editable ? rowMenu(index) : null}
        </div>
      </li>
    );
  };

  const pager =
    pageSize && pageCount > 1 ? (
      <nav
        data-slot='lines-pager'
        aria-label={t('catalogForm.lines.pagerLabel')}
        className='flex flex-wrap items-center justify-between gap-2 text-sm'
      >
        <span className='text-muted-foreground tabular-nums'>
          {t('catalogForm.lines.pagerRange', {
            from: (here - 1) * pageSize + 1,
            to: Math.min(here * pageSize, visible.length),
            total: visible.length,
          })}
        </span>
        <span className='flex items-center gap-1'>
          <Button
            type='button'
            variant='outline'
            size='icon'
            aria-label={t('catalogForm.lines.pagerPrevious')}
            className='pointer-coarse:size-11'
            disabled={here <= 1}
            onClick={() => setPage(here - 1)}
          >
            <ChevronLeft />
          </Button>
          {pageSlots(here, pageCount, true, false).map((slot, at) =>
            typeof slot === 'number' ? (
              <Button
                key={slot}
                type='button'
                variant={slot === here ? 'secondary' : 'ghost'}
                size='icon'
                aria-label={t('catalogForm.lines.pagerPage', { page: slot })}
                aria-current={slot === here ? 'page' : undefined}
                className='pointer-coarse:size-11'
                onClick={() => setPage(slot)}
              >
                {slot}
              </Button>
            ) : (
              <span
                key={`${slot}-${at}`}
                aria-hidden
                className='px-1 text-muted-foreground'
              >
                …
              </span>
            ),
          )}
          <Button
            type='button'
            variant='outline'
            size='icon'
            aria-label={t('catalogForm.lines.pagerNext')}
            className='pointer-coarse:size-11'
            disabled={here >= pageCount}
            onClick={() => setPage(here + 1)}
          >
            <ChevronRight />
          </Button>
        </span>
      </nav>
    ) : null;

  const rowMenu = (index: number) => {
    const number = index + 1;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type='button'
              variant='ghost'
              size='icon'
              data-part='menu'
              className={wide ? 'size-8 pointer-coarse:size-11' : 'size-11'}
            />
          }
          aria-label={w('menu', { line: number })}
        >
          <EllipsisVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-52'>
          {spec.noAdd ? null : (
            <>
              <DropdownMenuItem
                className='pointer-coarse:min-h-11'
                onClick={() => addLine(index)}
              >
                <Plus aria-hidden />
                {w('insertAbove')}
              </DropdownMenuItem>
              <DropdownMenuItem
                className='pointer-coarse:min-h-11'
                onClick={() => duplicate(index)}
              >
                <Copy aria-hidden />
                {w('duplicateLineAction')}
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem
            className='pointer-coarse:min-h-11'
            disabled={index === 0}
            onClick={() => move(index, -1)}
          >
            <ChevronUp aria-hidden />
            {w('moveUp')}
          </DropdownMenuItem>
          <DropdownMenuItem
            className='pointer-coarse:min-h-11'
            disabled={index === rows.length - 1}
            onClick={() => move(index, 1)}
          >
            <ChevronDown aria-hidden />
            {w('moveDown')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant='destructive'
            className='pointer-coarse:min-h-11'
            onClick={() => remove(index)}
          >
            <Trash2 aria-hidden />
            {w('removeShort')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  // The table a record's view reads: the shared DataTable of the columns, and a click on a line for the rest of its cells.
  const readingTable = reading ? (
    <LinesReadingTable
      tableId={`${place.module}.${catalog}.view.${line.key}`}
      rowSlot={rowSlot}
      rows={visible.map(({ row, index }): ReadingRow => ({ line: row, index }))}
      // A long table is paged from 12 lines, as the editing one is (R4-4).
      {...(spec.compact ? { pageSize: READING_PAGE } : {})}
      cells={viewSpec.cells}
      headingOf={(cell) =>
        cell.heading
          ? t(cell.heading, headingParams)
          : fieldLabel(cell.fields[0])
      }
      isNumber={isNumberCell}
      render={(entry, cell) =>
        cell.read ||
        cellField(cell, entry.line.values) ||
        !spec.dashWhenHidden ? (
          <>
            <span
              data-part={cellField(cell, entry.line.values)}
              className='line-clamp-3 pointer-coarse:line-clamp-none min-w-0 break-words whitespace-normal'
            >
              {cellBody(entry.line, entry.index, cell, true)}
            </span>
            {/* One to three details to read stand under the name as small text; four or more open the panel. */}
            {cell === viewSpec.cells[0] ? (
              <DocSubline items={planOf(entry.line, entry.index).sub} />
            ) : null}
          </>
        ) : (
          <span data-slot='lines-dash' className='text-muted-foreground'>
            –
          </span>
        )
      }
      sortValue={(entry, cell) => sortValueOf(entry, cell)}
      total={
        viewSpec.totals
          ? {
              label: viewSpec.totalLabel ? t(viewSpec.totalLabel) : null,
              figures: Object.fromEntries(
                Object.entries(
                  viewSpec.totals(rows.filter((row) => !isBlankLine(row))),
                ).flatMap(([field, value]) => {
                  const cell = viewSpec.cells.find(
                    (item) => item.fields[0] === field,
                  );
                  return cell
                    ? [
                        [
                          readingColumnId(cell),
                          formatAmount(String(value), i18n.language),
                        ],
                      ]
                    : [];
                }),
              ),
            }
          : undefined
      }
      canOpen={(entry) => planOf(entry.line, entry.index).panel}
      selectedKey={panelKey}
      onOpen={(entry) => openPanel(entry.line.key, false)}
    />
  ) : null;

  const body = !rows.length ? (
    // A table with no line is one sentence and its buttons, never a block with a picture (components.md, "Khối trống nhỏ").
    <div
      data-slot='lines-empty'
      className='flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-dashed px-3 py-2'
    >
      <p className='min-w-0 text-sm text-muted-foreground'>{w('emptyTitle')}</p>
      {editable && !spec.noAdd ? (
        <div className='flex flex-wrap gap-2'>
          <Button
            type='button'
            variant='outline'
            data-part='add'
            className='pointer-coarse:min-h-11'
            onClick={() => addLine()}
          >
            <Plus aria-hidden />
            {w('add')}
          </Button>
          {addMenu}
        </div>
      ) : null}
    </div>
  ) : (
    <>
      {reading ? (
        readingTable
      ) : (
        <div
          className={cn('min-w-0', wide && 'overflow-hidden rounded-lg border')}
        >
          {wide ? (
            <div
              // An editing header holds the column-settings button and the edges that resize: it must stay in the tree.
              aria-hidden={editable ? undefined : true}
              data-column-grid={hasActions ? 'actions' : 'plain'}
              className='grid min-h-[30px] items-center gap-2 rounded-t-lg bg-muted py-1 pr-1 text-sm leading-4 text-muted-foreground'
              style={{
                gridTemplateColumns: gridColumns(
                  hasActions ? actionsWidth : '0px',
                ),
              }}
            >
              <span className='text-center'>#</span>
              {tableCells.map((cell) => (
                <span
                  key={cell.fields.join()}
                  data-line-col={cellKey(cell)}
                  // A heading stays on one line: the column's `need` includes it.
                  className={cn(
                    // A reading table's headings may take two lines; an editing table's never wrap.
                    reading
                      ? 'min-w-0 px-2 break-words'
                      : 'relative min-w-0 whitespace-nowrap',
                    !reading && hasActions && 'px-2.5',
                    isNumberCell(cell) && 'text-right',
                  )}
                >
                  {/* Its own box, so a one-line heading is one line tall while the cell stretches to the row (the grip's height). */}
                  <span className='block'>
                    {cell.heading
                      ? t(cell.heading, headingParams)
                      : fieldLabel(cell.fields[0])}
                  </span>
                  {editable ? (
                    <ColumnResizer
                      label={`${t('doc.lines.columns.resize')} ${cell.heading ? t(cell.heading, headingParams) : fieldLabel(cell.fields[0])}`}
                      measure={(node) => node.offsetWidth}
                      clamp={(px) =>
                        clampLineWidth(
                          lineColumns.find(
                            (item) => item.key === cellKey(cell),
                          ) ?? lineColumns[0],
                          px,
                        )
                      }
                      onLive={(px) =>
                        setDragWidths((held) => ({
                          ...held,
                          [cellKey(cell)]: px,
                        }))
                      }
                      onEnd={(px) => {
                        setDragWidths({});
                        if (px === undefined) return;
                        saveColumns(
                          lineSettingsOf(lineColumns, {
                            ...arranged.resolved,
                            widths: { ...arranged.widths, [cellKey(cell)]: px },
                          }),
                        );
                      }}
                    />
                  ) : null}
                </span>
              ))}
              {spec.tail ? (
                <span className='min-w-0 px-2.5 text-right whitespace-nowrap'>
                  {t(spec.tail.heading)}
                </span>
              ) : null}
              {/* The column settings stand at the head's right corner, as in a list (DataTable): same icon, size and style. */}
              <span className='flex items-center justify-center'>
                {editable ? (
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    data-line-columns
                    data-slot='doc-lines-settings'
                    aria-label={t('doc.lines.columns.open')}
                    title={t('doc.lines.columns.open')}
                    className='shrink-0 pointer-coarse:size-11'
                    onClick={() => {
                      const sizes: Record<string, number> = {};
                      for (const node of rootRef.current?.querySelectorAll<HTMLElement>(
                        '[data-line-col]',
                      ) ?? [])
                        if (node.dataset.lineCol)
                          sizes[node.dataset.lineCol] = node.offsetWidth;
                      setMeasured(sizes);
                      setColumnsOpen(true);
                    }}
                  >
                    <Settings2 aria-hidden />
                  </Button>
                ) : null}
              </span>
            </div>
          ) : null}
          {wide && editable ? (
            <ColumnSettingsDialog
              open={columnsOpen}
              onOpenChange={setColumnsOpen}
              resolved={{ ...arranged.resolved, widths: arranged.widths }}
              measured={measured}
              labelOf={(key) =>
                lineColumns.find((column) => column.key === key)?.header ?? key
              }
              canHide={(key) => {
                const column = lineColumns.find((item) => item.key === key);
                return column ? !isRequiredColumn(column) : true;
              }}
              onUpdate={(next) =>
                saveColumns(lineSettingsOf(lineColumns, next))
              }
              onReset={() => saveColumns(null)}
            />
          ) : null}
          {compactList ? (
            <div
              aria-hidden
              data-slot='lines-compact-head'
              className='grid min-h-8 grid-cols-[minmax(0,1fr)_8rem] items-center gap-2 border-b px-1 text-xs text-muted-foreground'
            >
              <span>{compactLeft ? headingOf(compactLeft) : ''}</span>
              <span className='text-right'>
                {compactRight ? headingOf(compactRight) : ''}
              </span>
            </div>
          ) : null}
          <ul
            className={cn(
              'flex min-w-0 flex-col',
              wide || compactList ? 'divide-y' : 'gap-3',
            )}
          >
            {/* eslint-disable-next-line react-hooks/refs -- false positive: `labelled`/`planOf` reach `rowsRef` only through the change handlers (setValue, pick), which run on events; nothing reads a ref while drawing */}
            {onPage.map(({ row, index }) => {
              const number = index + 1;
              const summary = spec.summary?.(row.values, t);
              const mainCells = spec.cells.some((cell) => cell.main)
                ? spec.cells.filter((cell) => cell.main)
                : listed.slice(0, 1);
              const numberText = (
                <span className='text-sm text-muted-foreground tabular-nums'>
                  {wide ? (
                    <>
                      <span className='sr-only'>
                        {w('line', { line: number })}
                      </span>
                      <span aria-hidden>{number}</span>
                    </>
                  ) : (
                    <span>{w('line', { line: number })}</span>
                  )}
                </span>
              );
              if (compactList) return compactRow(row, index);
              if (wide)
                return (
                  <li
                    key={row.key}
                    data-slot={rowSlot}
                    data-line-key={row.key}
                    aria-selected={
                      panelCells(row, index).length
                        ? panelKey === row.key
                        : undefined
                    }
                    className='min-w-0'
                  >
                    <div
                      data-column-grid={hasActions ? 'actions' : 'plain'}
                      className={cn(
                        'grid min-w-0 items-start gap-2 py-1 pr-1',
                        panelKey === row.key &&
                          'bg-accent outline-2 -outline-offset-2 outline-primary',
                      )}
                      style={{
                        gridTemplateColumns: gridColumns(
                          hasActions ? actionsWidth : '0px',
                        ),
                      }}
                    >
                      <div className='flex min-h-8 items-center justify-center pointer-coarse:min-h-11'>
                        {numberText}
                      </div>
                      {tableCells.map((cell) => {
                        const name = cellField(cell, row.values);
                        return (
                          <div
                            key={cell.fields.join()}
                            data-part={name}
                            className={cn(
                              'min-w-0',
                              !editable &&
                                (reading
                                  ? 'flex min-h-8 items-center px-2 text-sm'
                                  : 'flex min-h-8 items-center px-2.5 text-sm'),
                              reading && isNumberCell(cell) && 'justify-end',
                            )}
                          >
                            {name || !spec.dashWhenHidden ? (
                              cellBody(row, index, cell, true)
                            ) : (
                              <span
                                data-slot='lines-dash'
                                className='block px-2.5 text-muted-foreground'
                              >
                                –
                              </span>
                            )}
                          </div>
                        );
                      })}
                      {spec.tail ? (
                        <div className='flex min-h-8 items-center justify-end px-2.5 text-sm tabular-nums'>
                          {spec.tail.render(row)}
                        </div>
                      ) : null}
                      {editable ? (
                        <div className='flex items-center justify-end'>
                          {spec.quickRemove ? (
                            <Button
                              type='button'
                              variant='ghost'
                              size='icon'
                              data-part='menu'
                              className='pointer-coarse:size-11'
                              aria-label={w('remove', { line: number })}
                              title={w('remove', { line: number })}
                              onClick={() => remove(index)}
                            >
                              <XIcon />
                            </Button>
                          ) : null}
                          {panelCells(row, index).length ? (
                            <Button
                              type='button'
                              variant='ghost'
                              size='icon'
                              data-part='details'
                              aria-haspopup='dialog'
                              className='pointer-coarse:size-11'
                              aria-label={w('detailsOf', {
                                line: number,
                              })}
                              title={w('detailsOf', { line: number })}
                              onClick={(event) =>
                                openPanel(row.key, event.detail === 0)
                              }
                            >
                              <PanelRightOpen />
                            </Button>
                          ) : null}
                          {rowMenu(index)}
                        </div>
                      ) : (
                        <span />
                      )}
                    </div>
                  </li>
                );
              const folded = isFolded(row, index);
              const firstCell = spec.cells[0];
              const firstName = cellField(firstCell, row.values);
              // Only where the card's cells are words: a card being typed keeps the box that changes the name.
              const titled =
                spec.cardTitle === true &&
                (folded || !editable) &&
                Boolean(firstName && row.values[firstName]);
              const carded = (cells: readonly LineCell[]) =>
                titled ? cells.filter((cell) => cell !== firstCell) : cells;
              // Reading, the details are words under the card (one to three) or a panel (four or more); editing, a panel of inputs.
              const plan = editable ? undefined : planOf(row, index);
              const hasPanel = editable
                ? panelCells(row, index).length > 0
                : Boolean(plan?.panel);
              const selected = panelKey === row.key;
              // Cells marked `half` stand two to a row on a card; the others take the row.
              const halved = (folded ? mainCells : tableCells).some(
                (cell) => cell.half,
              );
              const onCard = (cell: LineCell, asText = false): ReactNode => {
                const node = labelled(row, index, cell, asText);
                return node && halved ? (
                  <div
                    key={cell.fields.join()}
                    className={cn('min-w-0', !cell.half && 'col-span-2')}
                  >
                    {node}
                  </div>
                ) : (
                  node
                );
              };
              const foldedNodes = folded
                ? carded(mainCells)
                    .map((cell) => onCard(cell, true))
                    .filter(Boolean)
                : [];
              return (
                <li
                  key={row.key}
                  data-slot={rowSlot}
                  data-line-key={row.key}
                  aria-selected={hasPanel ? selected : undefined}
                  // The whole card opens the line's panel (not a touch on an input, a button, a link or a label), as a document's
                  // card does; Tab reaches the card and Enter opens it. No button row of its own.
                  tabIndex={hasPanel ? 0 : undefined}
                  aria-haspopup={hasPanel ? 'dialog' : undefined}
                  onClick={
                    hasPanel
                      ? (event) => {
                          if (
                            (event.target as HTMLElement).closest(
                              'input,select,textarea,button,a,label,[role="combobox"],[role="option"],[role="switch"],[role="checkbox"],[data-slot="lines-noopen"]',
                            )
                          )
                            return;
                          openPanel(row.key, false);
                        }
                      : undefined
                  }
                  onKeyDown={
                    hasPanel
                      ? (event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key !== 'Enter' && event.key !== ' ')
                            return;
                          event.preventDefault();
                          openPanel(row.key, true);
                        }
                      : undefined
                  }
                  className={cn(
                    'flex min-w-0 flex-col gap-3 rounded-lg border p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    hasPanel && 'cursor-pointer',
                    selected && 'border-primary bg-accent',
                  )}
                >
                  {/* One first row: the number, the line's own words beside it, the small arrow and the menu. No empty row above. */}
                  <div className='flex min-w-0 items-start gap-2'>
                    {titled ? (
                      <p
                        data-slot='lines-card-title'
                        className='min-w-0 flex-1 pt-1 font-medium break-words'
                      >
                        <span className='sr-only'>
                          {w('line', { line: number })}{' '}
                        </span>
                        {rowTitle(row, index)}
                      </p>
                    ) : (
                      <span className='mt-1 shrink-0'>{numberText}</span>
                    )}
                    {summary ? (
                      <p
                        data-slot='lines-summary'
                        className='min-w-0 flex-1 pt-0.5 text-sm break-words text-muted-foreground'
                      >
                        {summary}
                      </p>
                    ) : titled ? null : (
                      <span className='flex-1' />
                    )}
                    {hasPanel ? (
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon'
                        data-part='details'
                        aria-haspopup='dialog'
                        aria-label={w('detailsOf', { line: number })}
                        className='size-8 shrink-0 pointer-coarse:size-11'
                        onClick={(event) =>
                          openPanel(row.key, event.detail === 0)
                        }
                      >
                        <ChevronRight aria-hidden />
                      </Button>
                    ) : null}
                    {editable ? rowMenu(index) : null}
                  </div>
                  {folded ? (
                    foldedNodes.length ? (
                      <div
                        data-slot='lines-folded'
                        className={cn(
                          'grid min-w-0 gap-x-4 gap-y-2 @[28rem]/lines:grid-cols-2',
                          halved && 'grid-cols-2',
                        )}
                      >
                        {foldedNodes}
                      </div>
                    ) : null
                  ) : (
                    <div
                      className={cn(
                        'grid min-w-0 gap-3',
                        halved && 'grid-cols-2',
                      )}
                    >
                      {carded(tableCells).map((cell) => onCard(cell))}
                    </div>
                  )}
                  {plan ? <DocSubline items={plan.sub} /> : null}
                </li>
              );
            })}
          </ul>
          {wide && editable && !spec.noAdd && spec.blankRow ? (
            <div
              data-slot='lines-blank-row'
              data-column-grid='actions'
              className='grid items-center gap-2 border-t py-1.5 pr-1'
              style={{ gridTemplateColumns: gridColumns(actionsWidth) }}
            >
              <span className='text-center text-sm text-muted-foreground'>
                {rows.length + 1}
              </span>
              <input
                readOnly
                aria-label={t(spec.blankRow)}
                placeholder={t(spec.blankRow)}
                className='h-8 min-w-0 rounded-lg border bg-background px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11'
                onFocus={() => addLine()}
              />
            </div>
          ) : null}
          {searching && !visible.length ? (
            <p className='px-3 py-4 text-center text-sm break-words text-muted-foreground'>
              {w('noMatch', { q: query.trim() })}
            </p>
          ) : null}
        </div>
      )}
      {reading && searching && !visible.length ? (
        <p className='px-3 py-4 text-center text-sm break-words text-muted-foreground'>
          {w('noMatch', { q: query.trim() })}
        </p>
      ) : null}
      {pager}
      {tableProblem ? (
        <FieldError id={`lines-${line.key}-error`}>{tableProblem}</FieldError>
      ) : null}
      {footer ? (
        <p
          data-slot='lines-footer'
          className={cn(
            'text-right text-sm tabular-nums',
            footer.invalid
              ? 'font-medium text-destructive'
              : 'text-muted-foreground',
          )}
        >
          {footer.text}
        </p>
      ) : null}
      {editable && !spec.noAdd ? (
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
          <Button
            type='button'
            variant='ghost'
            data-part='add'
            className={cn(
              'pointer-coarse:min-h-11',
              wide ? 'self-start' : 'self-stretch border-border',
            )}
            onClick={() => addLine()}
          >
            <Plus aria-hidden />
            {w('add')}
          </Button>
          {spec.addHint ? (
            <span className='min-w-0 text-13 text-muted-foreground'>
              {t(spec.addHint)}
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  );

  // The panel of the one selected line, drawn once. Moving to another line changes its data, not the table.
  const panelIndex = panelKey
    ? rows.findIndex((row) => row.key === panelKey)
    : -1;
  const panelRow = panelIndex >= 0 ? rows[panelIndex] : undefined;
  // eslint-disable-next-line react-hooks/refs -- false positive: `labelled`/`planOf` reach `rowsRef` only through the change handlers (setValue, pick), which run on events; nothing reads a ref while drawing
  const panelPlan = panelRow ? planOf(panelRow, panelIndex) : undefined;
  const stops = panelRow
    ? visible
        .filter(({ row, index }) => panelCells(row, index).length > 0)
        .map(({ index }) => index)
    : [];
  const stopAt = stops.indexOf(panelIndex);
  const moveTo = (step: -1 | 1) => {
    const target = stops[stopAt + step];
    const row = target === undefined ? undefined : rows[target];
    if (!row || target === undefined) return;
    if (pageSize)
      setPage(
        Math.floor(
          visible.findIndex((entry) => entry.index === target) / pageSize,
        ) + 1,
      );
    setPanelKey(row.key);
  };
  const panelError =
    panelRow && panelPlan
      ? panelCells(panelRow, panelIndex)
          .map((cell) => cellField(cell, panelRow.values))
          .map((name) => (name ? problemAt(panelIndex, name) : undefined))
          .find(Boolean)
      : undefined;
  const panelHost =
    panelRow && panelPlan?.panel ? (
      <DocDetailsHost
        plan={panelPlan}
        position={t('doc.details.position', {
          number: panelIndex + 1,
          total: rows.length,
        })}
        regionLabel={`${t('doc.details.region')} ${panelIndex + 1}`}
        title={rowTitle(panelRow, panelIndex)}
        hasPrev={stopAt > 0}
        hasNext={stopAt >= 0 && stopAt < stops.length - 1}
        onMove={moveTo}
        onClose={() => setPanelKey(undefined)}
        onDuplicate={
          editable && !spec.noAdd ? () => duplicate(panelIndex) : undefined
        }
        error={panelError}
        focusFirst={focusFirst}
        onFocused={() => setFocusFirst(false)}
        returnTo={() => {
          const back =
            element(panelRow.key, 'details') ??
            rootRef.current?.querySelector<HTMLElement>(
              `[data-line-key="${panelRow.key}"]`,
            );
          back?.focus();
        }}
      />
    ) : null;

  const section = (
    <section
      ref={bindRoot}
      data-slot='lines-editor'
      data-wide={wide || undefined}
      aria-label={t(line.title)}
      className={cn(
        '@container/lines flex min-w-0 flex-col gap-3',
        !spec.fold && 'border-t pt-5',
      )}
    >
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-2'>
        {spec.fold || hideHeading ? <span /> : heading}
        {rows.length ? (
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            {searchShown ? (
              <InputGroup className='w-60 pointer-coarse:h-11 max-sm:w-full'>
                <InputGroupAddon>
                  <Search aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  type='search'
                  aria-label={w('search')}
                  placeholder={w('search')}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter in the search box must not save the form around it.
                    if (event.key === 'Enter') event.stopPropagation();
                  }}
                />
              </InputGroup>
            ) : null}
            {editable ? addMenu : null}
          </div>
        ) : null}
      </div>
      {body}
      {panelHost}
      {tableProblem && !rows.length ? (
        <FieldError id={`lines-${line.key}-error`}>{tableProblem}</FieldError>
      ) : null}
      {adding && spec.addMany ? (
        // Keys typed in the dialog stay in it: the form around the table would take Enter as "save".
        <div
          className='contents'
          onKeyDown={(event) => event.stopPropagation()}
        >
          <spec.addMany.Dialog
            source={`documents/${catalog}/options/${line.key}.${spec.addMany.field}`}
            held={
              new Set(
                rows
                  .map((row) => row.values[spec.addMany!.field])
                  .filter((value): value is string => Boolean(value)),
              )
            }
            onClose={() => setAdding(false)}
            onAdd={addMany}
          />
        </div>
      ) : null}
    </section>
  );
  if (!spec.fold) return section;
  // Reading: a table with no line is not drawn (rule 18); a titled one is never folded.
  return editable || filled ? (
    <div className='flex min-w-0 flex-col gap-3'>
      <h3 className='text-xs font-semibold text-muted-foreground'>
        {t(line.title)}
      </h3>
      {section}
    </div>
  ) : null;
}

export const LINES_REM = REM;
