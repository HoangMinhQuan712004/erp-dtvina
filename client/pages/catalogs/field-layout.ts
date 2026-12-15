import type { DescribedField } from '#components/document-list';
import type { FieldSpan } from '#components/overlay';

import type { CatalogConfig } from './config.js';
import { yesNoOf } from './choice-rules.js';

/**
 * How wide a catalog field is, from what kind of field it is (docs/design/accounting-ui.md, "Bề rộng ô theo kiểu trường"). The
 * form is a four-part row, two parts under 36rem of its own width; a configuration lists the fields in reading order and never
 * pairs them by hand. A field may still say its own width in `CatalogConfig.span`.
 */

/** Fields whose value is a short code or number: a quarter of the row is enough. */
const SHORT = new Set(['taxId', 'phone', 'swiftNumber', 'branchCode']);
/** Fields that hold a paragraph. */
const LONG = new Set(['description', 'note', 'address', 'remarks']);
/** Catalog links to a short list (a unit, a territory) that read well in a quarter. */
const NARROW_LINKS = new Set(['uom', 'territory']);
/** The number that leads a record before its name (an account number). */
const LEADING_NUMBER = new Set(['accountNumber', 'costCenterNumber']);

/** A field that is one switch, however the type stores it. */
export function isSwitch(
  field: DescribedField,
  config: Pick<CatalogConfig, 'switches'>,
): boolean {
  if (field.type === 'boolean') return true;
  if (field.type !== 'choice') return false;
  return (
    Boolean(config.switches?.includes(field.name)) ||
    yesNoOf(
      (field.options ?? []).map((option) => ({
        value: option.value,
        label: option.title,
      })),
    ) !== undefined
  );
}

export function spanOf(
  field: DescribedField,
  config: CatalogConfig,
  /** Whether the code box is on the form: the name takes three parts beside it, four without it. */
  codeShown: boolean,
): FieldSpan {
  const own = config.span?.[field.name];
  if (own) return own;
  const name = field.name;
  if (name === 'name') return codeShown || hasLeadingNumber(config) ? 3 : 4;
  if (name === 'code' || LEADING_NUMBER.has(name)) return 1;
  if (isSwitch(field, config)) return 1;
  if (LONG.has(name) || field.type === 'text') return 4;
  if (field.type === 'catalog')
    return NARROW_LINKS.has(field.catalog ?? '') ? 1 : 2;
  if (field.type === 'choice') return 2;
  if (field.type === 'date') return 1;
  if (config.money?.includes(name)) return 2;
  if (
    config.percent?.includes(name) ||
    config.days?.includes(name) ||
    field.type === 'decimal' ||
    field.type === 'integer'
  )
    return 1;
  return SHORT.has(name) ? 1 : 2;
}

const hasLeadingNumber = (config: CatalogConfig): boolean =>
  config.form.some((group) =>
    group.rows.flat().some((name) => LEADING_NUMBER.has(name)),
  );

/**
 * The fields of a group in the order they are read: the name leads the code (the most needed box first; the code is "Tự sinh"
 * and rarely typed), and an account's number stays before its name. Nothing is added or dropped.
 */
export function readingOrder(names: readonly string[]): readonly string[] {
  const code = names.indexOf('code');
  const name = names.indexOf('name');
  if (code < 0 || name < 0 || name < code) return names;
  const next = [...names];
  next[code] = 'name';
  next[name] = 'code';
  return next;
}

/** One cell of a form grid as the placement reads it: its share of a four-part row and whether it is a bare switch. */
export interface GridCell {
  readonly name: string;
  readonly span: FieldSpan;
  /** A switch carries its words inside its box and has no label line above it. */
  readonly bare: boolean;
}

/** Where a cell goes beyond the grid's own flow (components.md, "Fields line up on the grid", owner 2026-12-15). */
export interface CellPlacement {
  /** Four parts: start on the third part, so a half-row field lines up under the half-row fields above it. */
  readonly startHalf: boolean;
  /** Four parts: a bare switch shares its row with labelled fields and drops by one label line to sit on their boxes. */
  readonly dropWide: boolean;
  /** Two parts (a narrow form): the same drop. */
  readonly dropNarrow: boolean;
}

/**
 * Packs the cells the way the grid flows them, at both widths. A two-part field never starts on the second or fourth part:
 * after a lone quarter cell it moves to the third part, leaving the second empty, so its box stands under the half-row boxes
 * above (the bank account form put "Loại tài khoản" across parts two and three). A bare switch in a row with labelled fields
 * drops by one label line, so its box lines up with their boxes rather than with their labels.
 */
export function placeCells(
  cells: readonly GridCell[],
): ReadonlyMap<string, CellPlacement> {
  const startHalf = new Set<string>();
  const pack = (
    columns: 2 | 4,
    widthOf: (cell: GridCell) => number,
  ): Set<string> => {
    const dropped = new Set<string>();
    let row: GridCell[] = [];
    let used = 0;
    const close = () => {
      if (row.some((cell) => !cell.bare))
        for (const cell of row) if (cell.bare) dropped.add(cell.name);
      row = [];
      used = 0;
    };
    for (const cell of cells) {
      const width = widthOf(cell);
      if (used + width > columns) close();
      if (columns === 4 && width === 2 && used === 1) {
        startHalf.add(cell.name);
        used = 2;
      }
      row.push(cell);
      used += width;
      if (used === columns) close();
    }
    close();
    return dropped;
  };
  const wide = pack(4, (cell) => cell.span);
  const narrow = pack(2, (cell) => (cell.span === 1 ? 1 : 2));
  return new Map(
    cells.map((cell) => [
      cell.name,
      {
        startHalf: startHalf.has(cell.name),
        dropWide: wide.has(cell.name),
        dropNarrow: narrow.has(cell.name),
      },
    ]),
  );
}
