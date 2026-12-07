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
  /** Saved filters of a list with `savedViews`: the person's own, at most 20, kept beside the column settings. */
  readonly views?: readonly {
    readonly id: string;
    readonly name: string;
    readonly query: string;
  }[];
}

/** The narrowest a column can be dragged or typed. */
export const MIN_COLUMN_WIDTH = 64;
export const MAX_COLUMN_WIDTH = 600;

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

/** The most a column's own text counts for when the room is shared: a 900px description does not take the whole table. */
export const MAX_SHARE_WIDTH = 420;

/**
 * Fits every measured column into `place` when they do not all fit as they are; returns only the columns it changed.
 * Each flexible column keeps its floor (`floors`, at least `MIN_FLEX_WIDTH`). The room above the floors is shared in
 * proportion to what each column's content asks above its floor (owner 2026-12-06, "chia bề rộng cột": a column of
 * long text gets more than a column of short text; before, every column was cut to one shared width, so a description
 * got 110px beside empty columns of 165px). A column never grows past its measured width. A table that cannot fit even
 * with every floor keeps the floors and scrolls sideways.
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
  const fixed = total - flexible.reduce((sum, id) => sum + measured[id], 0);
  const floorSum = flexible.reduce((sum, id) => sum + floorOf(id), 0);
  const above = Math.max(0, place - fixed - floorSum);
  // What each column asks above its floor, the text counted up to MAX_SHARE_WIDTH.
  const demand = (id: string) =>
    Math.max(0, Math.min(measured[id], MAX_SHARE_WIDTH) - floorOf(id));
  const asked = flexible.reduce((sum, id) => sum + demand(id), 0);
  const ratio = asked > 0 ? Math.min(1, above / asked) : 0;
  const fitted: Record<string, number> = {};
  for (const id of flexible) {
    const width = Math.floor(floorOf(id) + demand(id) * ratio);
    if (measured[id] > width) fitted[id] = Math.max(floorOf(id), width);
  }
  return fitted;
}

/** Columns that share spare width, and the most each may grow to. */
export interface GrowGroup {
  readonly ids: readonly string[];
  /** The widest a column of the group grows to, given the width it has. Never narrower than that width. */
  readonly cap: (id: string, width: number) => number;
}

/**
 * Shares `slack` px of spare room between columns, group by group (docs/design/table.md, "Bề rộng dư", owner 2026-11-28):
 * the first group grows until each column reaches its cap, evenly, then the next group gets what is left. Returns the
 * columns that grew with their new widths; room no group can take stays with the table's filler cell. A column never
 * shrinks, and a column with no width in `widths` is left alone.
 */
export function growColumns(
  widths: Readonly<Record<string, number>>,
  groups: readonly GrowGroup[],
  slack: number,
  overflow: readonly string[] = [],
): Record<string, number> {
  const grown: Record<string, number> = {};
  let room = Math.floor(slack);
  for (const group of groups) {
    const current = new Map<string, number>();
    for (const id of group.ids) {
      const width = grown[id] ?? widths[id];
      if (width !== undefined) current.set(id, width);
    }
    const caps = new Map(
      [...current].map(([id, width]) => [
        id,
        Math.max(width, group.cap(id, width)),
      ]),
    );
    for (;;) {
      const free = [...current].filter(
        ([id, width]) => width < (caps.get(id) ?? 0),
      );
      if (free.length === 0 || room < 1) break;
      const share = Math.max(1, Math.floor(room / free.length));
      for (const [id, width] of free) {
        const add = Math.min(share, (caps.get(id) ?? width) - width, room);
        if (add <= 0) continue;
        current.set(id, width + add);
        room -= add;
      }
    }
    for (const [id, width] of current)
      if (width !== widths[id]) grown[id] = width;
  }
  // Every column is at its cap and room is still left (a table of two or three columns on a wide screen): the `overflow`
  // columns take the rest past their caps, in proportion to their widths, so the filler cell keeps only the odd pixels
  // instead of a wide empty band (owner, 2026-11-28; table.md, "Bề rộng dư").
  const rest = overflow.filter((id) => (grown[id] ?? widths[id]) !== undefined);
  if (room >= 1 && rest.length > 0) {
    const base = rest.map((id) => grown[id] ?? widths[id]);
    const sum = base.reduce((total, width) => total + width, 0);
    if (sum > 0) {
      const budget = room;
      rest.forEach((id, index) => {
        const add = Math.floor((budget * base[index]) / sum);
        if (add > 0) grown[id] = base[index] + add;
      });
    }
  }
  return grown;
}

/** A row as the table keeps it: its id and the data object it stands for. */
export interface RowLike {
  readonly id: string;
  readonly original: unknown;
}

const shallowSame = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.is(left[key], right[key]))
  );
};

/**
 * Whether two row lists hold the same rows, in any order. Sorting a list reorders the rows it already drew: what each column
 * needs (its natural width, whether a cell is cut) depends on the set of rows, never on their order, so the measures of the last
 * pass stand and no row is laid out again for them (perf-client8: pressing a sort head on the ledger took 130-250 ms, most of
 * it two passes over every cell). A row is the same when its id is and its data object is the same, or holds the same values
 * (a host that builds its rows again on a sort); a list fetched again with other values, or with values that are objects of
 * their own, is measured again.
 */
export function sameRowSet(
  before: readonly RowLike[] | null | undefined,
  after: readonly RowLike[],
): boolean {
  if (!before || before.length !== after.length) return false;
  if (before === after) return true;
  const held = new Map<string, unknown>();
  for (const row of before) held.set(row.id, row.original);
  return after.every(
    (row) => held.has(row.id) && shallowSame(held.get(row.id), row.original),
  );
}
