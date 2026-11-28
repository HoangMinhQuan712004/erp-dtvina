import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  EllipsisVertical,
  ListPlus,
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

import type { CatalogOption } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { IconTile } from '#components/icon-tile';
import { FieldError, FormField } from '#components/overlay';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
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
  /** An amount whose column heading already says the currency ("Nợ (VND)"): no "VND" beside the box or the value. */
  readonly noSuffix?: boolean;
  /** A column of the reading table that is no field of the line but worked out from it (an item's tax rate). */
  readonly read?: (row: LineDraft, index: number) => string;
  /** A computed column is a number: right-aligned. */
  readonly number?: boolean;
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

export interface LinesSpec {
  readonly cells: readonly LineCell[];
  /** The table is drawn from this width of its own (px); narrower, each line is a card. */
  readonly tableFrom: number;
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
  readonly pickQuery?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The field Enter moves down, adding a line at the last. */
  readonly enterField?: string;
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
  /** What a line takes from the record it just chose (a term's days) once the record is read. */
  readonly fetchOnPick?: Readonly<
    Record<
      string,
      {
        readonly catalog: CatalogKey;
        readonly apply: (
          record: Record<string, unknown>,
          values: Values,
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

let made = 0;
/** A new line, named on screen only. */
function newLine(start: Values = {}): LineDraft {
  made += 1;
  return { key: `new-line-${made}`, values: { ...start } };
}

type Label = Omit<CatalogOption, 'id'>;

const REM = 16;

/** The width of the box in px, kept up to date; 0 before it is measured (a test without layout). */
function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    setWidth(node.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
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
}: LinesEditorProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const noun = useCatalogNoun();
  const links = useCatalogLinks(place.module);
  const pageSearch = usePageSearch();
  const rootRef = useRef<HTMLElement>(null);
  const width = useWidth(rootRef);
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
    if (!field || !value) return isNumberCell(cell) ? Number.NEGATIVE_INFINITY : '';
    if (field.type === 'decimal' || field.type === 'integer') {
      const number = Number(value);
      return Number.isFinite(number) ? number : 0;
    }
    if (field.type === 'catalog' && field.catalog) {
      const known = labelOf(field.catalog, value);
      return known ? `${known.number ?? known.code ?? ''} ${known.name}` : value;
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
  const wide = width === 0 || width >= (viewing ? viewSpec.from : spec.tableFrom);
  // The reading table: the view's columns, a chevron per row, a foot row (`LinesView`).
  const reading = viewing && wide;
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
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [opening, setOpening] = useState<string>();
  // The line whose cells the reading table's click opens, all of them, in a dialog.
  const [lineOpen, setLineOpen] = useState<string>();
  const [details, setDetails] = useState<ReadonlySet<string>>(() => new Set());
  // The cards of saved lines that were opened (`LinesSpec.collapse`).
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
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

  const isNumberCell = (cell: LineCell): boolean => {
    if (cell.number) return true;
    const field = fields.get(cell.fields[0] ?? '');
    return field?.type === 'decimal' || field?.type === 'integer';
  };
  // The columns the table has room for: a cell that does not fit moves to the line's details, the one with the highest `drop`
  // first, so no value is cut and no heading wraps.
  const sourceCells = reading ? viewSpec.cells : spec.cells;
  const listed = sourceCells.filter((cell) => cell.width);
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
  const viewFields = new Set(reading ? viewSpec.cells.flatMap((cell) => cell.fields) : []);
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
        ...spec.cells.filter((cell) => !cell.width),
      ];
  const cellField = (cell: LineCell, values: Values) =>
    cell.fields.find((name) => shown(name, values));
  const filled = rows.filter((row) => !isBlankLine(row)).length;

  // Each value of a field no two lines may share, and the first line that has it.
  const firstLine = new Map<string, number>();
  rows.forEach((row, index) => {
    for (const name of line.unique ?? []) {
      const value = row.values[name];
      if (value && !firstLine.has(`${name}:${value}`))
        firstLine.set(`${name}:${value}`, index);
    }
  });

  const searching =
    spec.search !== undefined &&
    rows.length >= spec.search.from &&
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

  const detailFields = detailCells.flatMap((cell) => cell.fields).join(',');
  // A problem in a cell that lives in the line's details opens them, so the cell and its words are on screen.
  useEffect(() => {
    const hidden = new Set(detailFields.split(','));
    const open = new Set<string>();
    for (const path of Object.keys(problems)) {
      const match = new RegExp(
        `^lines\\.${line.key}\\.(\\d+)\\.(.+)$`,
        'u',
      ).exec(path);
      const key = match ? rowsRef.current[Number(match[1])]?.key : undefined;
      if (key && match && hidden.has(match[2])) open.add(key);
    }
    // Opening the card follows a prop (the server's refusal): that is what this effect synchronises.
    /* eslint-disable react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect */
    if (open.size)
      setDetails((held) =>
        [...open].every((key) => held.has(key))
          ? held
          : new Set([...held, ...open]),
      );
    /* eslint-enable react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect */
  }, [problems, detailFields, line.key]);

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
        path: `documents/${fetcher.catalog}/records/${encodeURIComponent(id)}`,
      })
      .then((answer) => {
        // Only while the line still holds the record that was asked for.
        const current = rowsRef.current.find((row) => row.key === key);
        if (current?.values[field] === id)
          update(key, (values) => fetcher.apply(answer.data, values));
      })
      .catch(() => undefined);
  };

  const startOf = (current: readonly LineDraft[]): Values =>
    typeof spec.newLine === 'function'
      ? spec.newLine(current, parent)
      : (spec.newLine ?? {});
  const addLine = (at = rowsRef.current.length) => {
    const next = newLine(startOf(rowsRef.current));
    setQuery('');
    const first = spec.cells[0]?.fields[0];
    if (fields.get(first ?? '')?.type === 'catalog') setOpening(next.key);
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
  const toggleCard = (key: string) =>
    setOpened((open) => {
      const next = new Set(open);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const toggleDetails = (key: string) =>
    setDetails((open) => {
      const next = new Set(open);
      if (!next.delete(key)) next.add(key);
      return next;
    });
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
    if (next) element(next.row.key, spec.enterField)?.focus();
    else if (!event.shiftKey && !spec.noAdd) {
      addLine();
      focusRef.current = undefined;
    }
  };

  const showLine = (index: number) => {
    setQuery('');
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
    if (!value)
      return (
        <span className='text-muted-foreground'>
          {inheritedText(field.name) ?? '–'}
        </span>
      );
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
              className='min-w-0 break-words'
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
    // A day reads as the viewer's language writes it (the pickers do the same), never as the stored yyyy-mm-dd.
    if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}$/u.test(value))
      return (
        <span className='tabular-nums'>
          {new Intl.DateTimeFormat(i18n.language, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          }).format(
            new Date(
              Number(value.slice(0, 4)),
              Number(value.slice(5, 7)) - 1,
              Number(value.slice(8, 10)),
            ),
          )}
        </span>
      );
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
                : ` ${t('catalogs.common.currency')}`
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
        ? t(cell.heading)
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
      const first = firstLine.get(`${name}:${value}`);
      const again = first !== undefined && first < index;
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
          emptyText={inheritedText(name)}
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
    if (cell.read) return <span className='tabular-nums'>{cell.read(row, index)}</span>;
    const name = cellField(cell, row.values);
    if (!name) return null;
    const field = fields.get(name);
    if (!field) return null;
    if (!editable) return textOf(field, row.values);
    const problem = problemAt(index, name);
    const id = `lines-${line.key}-${row.key}-${name}`;
    const first = firstLine.get(`${name}:${row.values[name]}`);
    const again =
      field.type === 'catalog' &&
      first !== undefined &&
      first < index &&
      line.unique?.includes(name);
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
  ): ReactNode => {
    const name = cellField(cell, row.values);
    if (!name) return null;
    const field = fields.get(name);
    if (!field) return null;
    const heading = cell.heading ? t(cell.heading) : fieldLabel(name);
    if (!editable || asText)
      return (
        <dl key={name} data-field={name} className='flex min-w-0 flex-col'>
          <dt className='text-[13px] leading-5 text-muted-foreground'>
            {heading}
          </dt>
          <dd className='min-w-0 text-sm leading-6 break-words'>
            {textOf(field, row.values)}
          </dd>
        </dl>
      );
    const id = `lines-${line.key}-${row.key}-${name}`;
    return (
      <div key={name} data-part={name} data-field={name} className='min-w-0'>
        <FormField
          id={id}
          label={heading}
          optional={!requiredBy(name, row.values) && field.type !== 'boolean'}
          hint={
            // A number says its inherited value under the box; a record says it inside the empty box.
            !row.values[name] && field.type !== 'catalog'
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
    return (
      <section
        ref={rootRef}
        data-slot='lines-single'
        aria-label={t(line.title)}
        className='@container/lines flex min-w-0 flex-col gap-3 border-t pt-5'
      >
        {/* A heading that only repeats the one field's label is left out. */}
        {spec.cells.length === 1 &&
        fieldLabel(spec.cells[0].fields[0]).toLocaleLowerCase() ===
          t(line.title).toLocaleLowerCase() ? null : (
          <h3 className='text-[13px] leading-5 font-semibold'>
            {t(line.title)}
          </h3>
        )}
        {spec.cells
          .filter(
            (cell) => !hints?.hidden?.includes(`${line.key}.${cell.fields[0]}`),
          )
          .map((cell) => labelled(row, 0, cell))}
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
    cell.need && cell.width === 'minmax(0,1fr)'
      ? `minmax(${cell.need}rem,1fr)`
      : cell.width;
  const gridColumns = (extra: string) =>
    `2.5rem ${tableCells.map(track).join(' ')} ${extra}`;
  const actionsWidth = reading
    ? '2.75rem'
    : `${(spec.quickRemove ? 2.75 : 0) + (detailCells.length ? 2.75 : 0) + 2.75}rem`;
  // A column after the cells: the line's buttons while editing, the chevron of the reading table.
  const hasActions = editable || reading;

  const footer = spec.footer?.(rows, t);

  const rowMenu = (row: LineDraft, index: number) => {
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
          {detailCells.length ? (
            <DropdownMenuItem
              className='pointer-coarse:min-h-11'
              onClick={() => toggleDetails(row.key)}
            >
              {details.has(row.key) ? w('hideDetails') : w('showDetails')}
            </DropdownMenuItem>
          ) : null}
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

  const detailPanel = (row: LineDraft, index: number) =>
    detailCells.length && details.has(row.key) ? (
      <div
        data-slot='lines-details'
        className='grid min-w-0 gap-4 border-t bg-muted/30 p-3 @[28rem]/lines:grid-cols-2'
        style={wide ? { gridColumn: '1 / -1' } : undefined}
      >
        {detailCells.map((cell) => labelled(row, index, cell))}
      </div>
    ) : null;

  // The table a record's view reads: the shared DataTable of the columns, and a click on a line for the rest of its cells.
  const readingTable = reading ? (
    <LinesReadingTable
      tableId={`${place.module}.${catalog}.view.${line.key}`}
      rowSlot={rowSlot}
      rows={visible.map(({ row, index }): ReadingRow => ({ line: row, index }))}
      cells={viewSpec.cells}
      headingOf={(cell) =>
        cell.heading ? t(cell.heading) : fieldLabel(cell.fields[0])
      }
      isNumber={isNumberCell}
      render={(entry, cell) =>
        cell.read || cellField(cell, entry.line.values) || !spec.dashWhenHidden ? (
          <span
            data-part={cellField(cell, entry.line.values)}
            className='line-clamp-3 min-w-0 break-words whitespace-normal'
          >
            {cellBody(entry.line, entry.index, cell, true)}
          </span>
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
      onOpen={(entry) => setLineOpen(entry.line.key)}
    />
  ) : null;

  const body = !rows.length ? (
    <div
      data-slot='lines-empty'
      className='flex flex-col items-center gap-2 rounded-lg bg-muted/50 px-4 py-6 text-center'
    >
      {spec.emptyIcon ? (
        <IconTile
          icon={spec.emptyIcon}
          tone={catalogModule(place.module).tone}
          size={32}
        />
      ) : null}
      <p className='text-sm font-medium'>{w('emptyTitle')}</p>
      {editable ? (
        <>
          <p className='max-w-sm text-sm text-muted-foreground'>
            {w('emptyText')}
          </p>
          {spec.noAdd ? null : (
            <div className='mt-1 flex flex-wrap justify-center gap-2'>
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
          )}
        </>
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
            aria-hidden
            data-column-grid={hasActions ? 'actions' : 'plain'}
            className='grid min-h-[30px] items-center gap-2 rounded-t-lg bg-muted py-1 pr-1 text-sm leading-4 text-muted-foreground'
            style={{
              gridTemplateColumns: gridColumns(hasActions ? actionsWidth : '0px'),
            }}
          >
            <span className='text-center'>#</span>
            {tableCells.map((cell) => (
              <span
                key={cell.fields.join()}
                // A heading stays on one line: the column's `need` includes it.
                className={cn(
                  // A reading table's headings may take two lines; an editing table's never wrap.
                  reading ? 'min-w-0 px-2 break-words' : 'min-w-0 whitespace-nowrap',
                  !reading && hasActions && 'px-2.5',
                  isNumberCell(cell) && 'text-right',
                )}
              >
                {cell.heading ? t(cell.heading) : fieldLabel(cell.fields[0])}
              </span>
            ))}
            <span />
          </div>
        ) : null}
        <ul
          className={cn('flex min-w-0 flex-col', wide ? 'divide-y' : 'gap-3')}
        >
          {visible.map(({ row, index }) => {
            const number = index + 1;
            const summary = spec.summary?.(row.values, t);
            // A saved line without problems is a short card; one added now, or one that is wrong, is open.
            const foldable =
              Boolean(spec.collapse) &&
              !row.key.startsWith('new-line-') &&
              !Object.keys(problems).some((path) =>
                path.startsWith(`lines.${line.key}.${index}.`),
              );
            const folded = foldable && !opened.has(row.key);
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
            if (wide)
              return (
                <li
                  key={row.key}
                  data-slot={rowSlot}
                  data-line-key={row.key}
                  className='min-w-0'
                >
                  <div
                    data-column-grid={hasActions ? 'actions' : 'plain'}
                    className={cn(
                      'grid min-w-0 items-start gap-2 py-1 pr-1',
                      reading && 'cursor-pointer hover:bg-muted/40',
                    )}
                    style={{
                      gridTemplateColumns: gridColumns(
                        hasActions ? actionsWidth : '0px',
                      ),
                    }}
                    // A click anywhere on a reading row opens its details, but not one on a link or button inside it.
                    onClick={
                      reading && detailCells.length
                        ? (event) => {
                            if (
                              (event.target as HTMLElement).closest(
                                'a,button',
                              )
                            )
                              return;
                            toggleDetails(row.key);
                          }
                        : undefined
                    }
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
                          {name || !(spec.dashWhenHidden || reading) ? (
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
                        {detailCells.length ? (
                          <Button
                            type='button'
                            variant='ghost'
                            size='icon'
                            aria-expanded={details.has(row.key)}
                            className='pointer-coarse:size-11'
                            aria-label={w('detailsOf', {
                              line: number,
                            })}
                            title={w('detailsOf', { line: number })}
                            onClick={() => toggleDetails(row.key)}
                          >
                            {details.has(row.key) ? (
                              <ChevronUp />
                            ) : (
                              <ChevronDown />
                            )}
                          </Button>
                        ) : null}
                        {rowMenu(row, index)}
                      </div>
                    ) : reading ? (
                      <div className='flex items-center justify-end'>
                        {detailCells.length ? (
                          <Button
                            type='button'
                            variant='ghost'
                            size='icon'
                            aria-expanded={details.has(row.key)}
                            className='size-8 pointer-coarse:size-11'
                            aria-label={w('detailsOf', { line: number })}
                            title={w('detailsOf', { line: number })}
                            onClick={() => toggleDetails(row.key)}
                          >
                            {details.has(row.key) ? (
                              <ChevronUp />
                            ) : (
                              <ChevronDown />
                            )}
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <span />
                    )}
                    {detailPanel(row, index)}
                  </div>
                </li>
              );
            return (
              <li
                key={row.key}
                data-slot={rowSlot}
                data-line-key={row.key}
                className='flex min-w-0 flex-col gap-3 rounded-lg border p-3'
              >
                <div className='flex min-w-0 items-center justify-between gap-2'>
                  {numberText}
                  {editable ? rowMenu(row, index) : null}
                </div>
                {summary ? (
                  <p
                    data-slot='lines-summary'
                    className='text-sm break-words text-muted-foreground'
                  >
                    {summary}
                  </p>
                ) : null}
                {folded ? (
                  <div
                    data-slot='lines-folded'
                    className='grid min-w-0 gap-x-4 gap-y-2 @[28rem]/lines:grid-cols-2'
                  >
                    {mainCells.map((cell) => labelled(row, index, cell, true))}
                  </div>
                ) : (
                  <div className='grid min-w-0 gap-3'>
                    {tableCells.map((cell) => labelled(row, index, cell))}
                  </div>
                )}
                {folded ? (
                  <Button
                    type='button'
                    variant='ghost'
                    aria-expanded={false}
                    className='self-start pointer-coarse:min-h-11'
                    onClick={() => toggleCard(row.key)}
                  >
                    <ChevronDown />
                    {w('openLine')}
                  </Button>
                ) : null}
                {!folded && foldable ? (
                  <Button
                    type='button'
                    variant='ghost'
                    aria-expanded
                    className='self-start pointer-coarse:min-h-11'
                    onClick={() => toggleCard(row.key)}
                  >
                    <ChevronUp />
                    {w('closeLine')}
                  </Button>
                ) : null}
                {!folded && detailCells.length ? (
                  <>
                    <Button
                      type='button'
                      variant='ghost'
                      aria-expanded={details.has(row.key)}
                      className='self-start pointer-coarse:min-h-11'
                      onClick={() => toggleDetails(row.key)}
                    >
                      {details.has(row.key) ? <ChevronUp /> : <ChevronDown />}
                      {details.has(row.key)
                        ? w('hideDetails')
                        : w('showDetails')}
                    </Button>
                    {detailPanel(row, index)}
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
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
      ) : null}
    </>
  );

  return (
    <section
      ref={rootRef}
      data-slot='lines-editor'
      data-wide={wide || undefined}
      aria-label={t(line.title)}
      className='@container/lines flex min-w-0 flex-col gap-3 border-t pt-5'
    >
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-2'>
        {heading}
        {rows.length ? (
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            {spec.search && rows.length >= spec.search.from ? (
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
      {reading && lineOpen
        ? (() => {
            const index = rows.findIndex((row) => row.key === lineOpen);
            const row = rows[index];
            return row ? (
              <Dialog
                open
                onOpenChange={(next) => {
                  if (!next) setLineOpen(undefined);
                }}
              >
                <DialogContent
                  data-slot='lines-line-dialog'
                  className='max-h-[85dvh] overflow-y-auto sm:max-w-lg'
                >
                  <DialogHeader>
                    <DialogTitle>
                      {t(line.title)} {index + 1}
                    </DialogTitle>
                  </DialogHeader>
                  <div
                    data-slot='lines-details'
                    className='grid min-w-0 gap-4 @[28rem]/lines:grid-cols-2'
                  >
                    {spec.cells.map((cell) => labelled(row, index, cell))}
                  </div>
                </DialogContent>
              </Dialog>
            ) : null;
          })()
        : null}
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
}

export const LINES_REM = REM;
