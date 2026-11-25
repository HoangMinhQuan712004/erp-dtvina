/**
 * A person's column settings of one table (docs/design/table.md, "Lưu theo người dùng"), as
 * `/api/me/tableSettings/:tableId` stores them. Every part is optional: a column the settings do not mention keeps what
 * the code declares. Sorting is not here; it stays in the URL.
 */
export interface TableSettings {
  readonly order?: readonly string[];
  readonly widths?: Readonly<Record<string, number>>;
  readonly hidden?: readonly string[];
  readonly pinned?: readonly string[];
}

/** The narrowest a column can be dragged or typed. */
export const MIN_COLUMN_WIDTH = 64;
export const MAX_COLUMN_WIDTH = 2000;

export interface ResolvedColumns {
  /** Every configurable column, in display order. */
  readonly order: readonly string[];
  readonly widths: Readonly<Record<string, number>>;
  readonly hidden: ReadonlySet<string>;
  readonly pinned: ReadonlySet<string>;
}

/**
 * Applies saved settings to the columns the code declares now. A saved column the code no longer has is ignored; a
 * column the code added since is appended at the end, as the code declares it. `defaultHidden` are the columns the
 * code hides until a person shows them (`meta.defaultHidden`); saved `hidden`, even empty, replaces them.
 */
export function resolveColumns(
  declared: readonly string[],
  saved: TableSettings | null | undefined,
  defaultHidden: readonly string[] = [],
): ResolvedColumns {
  const known = new Set(declared);
  const savedOrder = (saved?.order ?? []).filter(
    (id, index, all) => known.has(id) && all.indexOf(id) === index,
  );
  const order = [
    ...savedOrder,
    ...declared.filter((id) => !savedOrder.includes(id)),
  ];
  const widths: Record<string, number> = {};
  for (const [id, width] of Object.entries(saved?.widths ?? {}))
    if (known.has(id) && Number.isFinite(width)) widths[id] = clampWidth(width);
  return {
    order,
    widths,
    hidden: new Set(
      (saved?.hidden ?? defaultHidden).filter((id) => known.has(id)),
    ),
    pinned: new Set((saved?.pinned ?? []).filter((id) => known.has(id))),
  };
}

export function clampWidth(width: number): number {
  return Math.round(
    Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, width)),
  );
}

/** The settings to store for a resolved state: only what differs from the code's own declaration. */
export function toSettings(
  declared: readonly string[],
  resolved: ResolvedColumns,
  defaultHidden: readonly string[] = [],
): TableSettings | null {
  const sameOrder =
    resolved.order.length === declared.length &&
    resolved.order.every((id, index) => declared[index] === id);
  const settings: {
    order?: string[];
    widths?: Record<string, number>;
    hidden?: string[];
    pinned?: string[];
  } = {};
  if (!sameOrder) settings.order = [...resolved.order];
  if (Object.keys(resolved.widths).length)
    settings.widths = { ...resolved.widths };
  const hiddenAsDeclared =
    resolved.hidden.size === defaultHidden.length &&
    defaultHidden.every((id) => resolved.hidden.has(id));
  // Written even when empty if it departs from the declaration, so a shown default-hidden column stays shown.
  if (!hiddenAsDeclared) settings.hidden = [...resolved.hidden];
  if (resolved.pinned.size) settings.pinned = [...resolved.pinned];
  return Object.keys(settings).length ? settings : null;
}

/**
 * The rows of a Shift-click: from the last clicked row to this one, in display order. Only rows of the current page
 * take part, so a range never reaches into rows the person cannot see.
 */
export function selectionRange(
  pageRowIds: readonly string[],
  anchor: string | undefined,
  target: string,
): readonly string[] {
  const end = pageRowIds.indexOf(target);
  const start = anchor === undefined ? -1 : pageRowIds.indexOf(anchor);
  if (end < 0) return [];
  if (start < 0) return [target];
  return pageRowIds.slice(Math.min(start, end), Math.max(start, end) + 1);
}

/** What a column without its own declaration is taken to need when deciding which columns fit. */
export const DEFAULT_FIT_WIDTH = 140;

export interface FitColumn {
  readonly id: string;
  /** Lower stays longer; a column without a number is never dropped by width. */
  readonly autoHide?: number;
  /** The room the column needs, in px. */
  readonly width: number;
}

/**
 * The columns to leave out so the rest fit `place` (docs/design/table.md, "Cột ưu tiên"). Columns without `autoHide`
 * always stay; the others come back in order of their number (ties by position) while the room lasts, and one that
 * does not fit is left out together with every later one, so the shown columns are always the most important ones.
 * `reserved` is room kept for the selection, actions and gear cells.
 */
export function columnsLeftOut(
  columns: readonly FitColumn[],
  place: number,
  reserved = 0,
): ReadonlySet<string> {
  if (place <= 0) return new Set();
  let room =
    place -
    reserved -
    columns
      .filter((column) => column.autoHide === undefined)
      .reduce((sum, column) => sum + column.width, 0);
  const optional = columns
    .map((column, index) => ({ column, index }))
    .filter(({ column }) => column.autoHide !== undefined)
    .sort(
      (a, b) =>
        (a.column.autoHide ?? 0) - (b.column.autoHide ?? 0) ||
        a.index - b.index,
    );
  const out = new Set<string>();
  let full = false;
  for (const { column } of optional) {
    if (!full && column.width <= room) room -= column.width;
    else {
      full = true;
      out.add(column.id);
    }
  }
  return out;
}

/**
 * A place narrower than this is "compact": a column that declares `meta.compact` draws its short form (the owner as
 * an avatar alone, with a short heading). Measured, not guessed: at 768px a catalog table's place is 647px.
 */
export const COMPACT_PLACE = 720;

export function isCompactPlace(place: number): boolean {
  return place > 0 && place < COMPACT_PLACE;
}

/** The narrowest a column without a saved width is capped to when the table must fit its place. */
export const MIN_FLEX_WIDTH = 96;
/** Room kept, when deciding which columns fit, for the checkbox, actions and gear cells. */
export const RESERVED_CELLS_WIDTH = 80;

/**
 * Caps the widest `flexible` columns at one shared width so that every measured column fits `place`, never below
 * `MIN_FLEX_WIDTH`; returns only the columns it changed. A table that cannot fit even then keeps the floor and
 * scrolls sideways.
 */
export function fitColumns(
  measured: Readonly<Record<string, number>>,
  flexible: readonly string[],
  place: number,
  floors: Readonly<Record<string, number>> = {},
): Record<string, number> {
  const total = Object.values(measured).reduce((sum, width) => sum + width, 0);
  if (place <= 0 || total <= place || flexible.length === 0) return {};
  const floorOf = (id: string) => Math.max(MIN_FLEX_WIDTH, floors[id] ?? 0);
  let room =
    place - (total - flexible.reduce((sum, id) => sum + measured[id], 0));
  // Water-filling: a column whose floor is above the shared cap keeps its floor, the cap is worked out again for the
  // rest, so a column with a higher floor (the name) is squeezed last.
  let free = [...flexible];
  let cap = 0;
  for (;;) {
    cap = Math.floor(room / free.length);
    const pinned = free.filter((id) => floorOf(id) > cap);
    if (pinned.length === 0) break;
    for (const id of pinned) room -= floorOf(id);
    free = free.filter((id) => !pinned.includes(id));
    if (free.length === 0) {
      cap = 0;
      break;
    }
  }
  const fitted: Record<string, number> = {};
  for (const id of flexible) {
    const width = free.includes(id) ? Math.max(floorOf(id), cap) : floorOf(id);
    if (measured[id] > width) fitted[id] = width;
  }
  return fitted;
}
