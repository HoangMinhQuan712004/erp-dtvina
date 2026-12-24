/**
 * "Bảng giá" of a project of short forms: what `GET /api/priceBoard` answers and what the person has typed over it.
 * A draft belongs to one box (item, unit, side) and holds the price the box showed when typing started, so the save
 * can tell the server what it replaces (`server/catalogs/price-board.ts`).
 */
export const SIDES = ['buying', 'selling'] as const;
export type Side = (typeof SIDES)[number];
export type SideLevel = 'hidden' | 'unset' | 'view' | 'edit';
export type Missing = 'all' | Side;
export type Levels = Readonly<Record<Side, SideLevel>>;

export interface MoreUnit {
  readonly uom: string;
  readonly name: string;
  readonly factor: number;
}

export interface BoardRow {
  readonly item: string;
  readonly code: string;
  readonly name: string;
  readonly imageFileId?: string | null;
  readonly groupName: string | null;
  readonly uom: string;
  readonly uomName: string;
  readonly stock: boolean;
  readonly factor: number | null;
  readonly canBuy: boolean;
  readonly canSell: boolean;
  readonly buying?: number | null;
  readonly selling?: number | null;
  readonly stockBuying?: number | null;
  readonly stockSelling?: number | null;
  readonly lastRate?: number | null;
  readonly moreUnits: readonly MoreUnit[];
}

export interface BoardPage {
  readonly sides: Levels;
  readonly lists: Readonly<Record<Side, string | null>>;
  readonly rows: readonly BoardRow[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export interface Draft {
  readonly item: string;
  readonly uom: string;
  readonly side: Side;
  readonly name: string;
  /** What the box holds: a number, nothing, or text that does not read as a number. */
  readonly value: number | string;
  readonly base: number | null;
}

export type Drafts = ReadonlyMap<string, Draft>;

export const rowKey = (row: Pick<BoardRow, 'item' | 'uom'>): string =>
  `${row.item}:${row.uom}`;

export const draftKey = (
  row: Pick<BoardRow, 'item' | 'uom'>,
  side: Side,
): string => `${row.item}:${row.uom}:${side}`;

/** The price a draft means; `undefined` while it does not read as one. */
export function priceOfDraft(
  value: number | string,
): number | null | undefined {
  if (value === '') return null;
  return typeof value === 'number' && value >= 0
    ? Math.round(value * 100) / 100
    : undefined;
}

export const isChanged = (draft: Draft): boolean =>
  priceOfDraft(draft.value) !== draft.base;

export const storedPrice = (row: BoardRow, side: Side): number | null =>
  row[side] ?? null;

export const mayPrice = (row: BoardRow, side: Side): boolean =>
  side === 'buying' ? row.canBuy : row.canSell;

/** What a unit without a price of its own costs: the stock unit's price (typed or stored) × the factor, as `priceOf`. */
export function derivedPrice(
  row: BoardRow,
  side: Side,
  stockDraft: Draft | undefined,
): number | null {
  if (row.stock || row.factor === null) return null;
  const typed = stockDraft ? priceOfDraft(stockDraft.value) : undefined;
  const stock =
    typed !== undefined
      ? typed
      : ((side === 'buying' ? row.stockBuying : row.stockSelling) ?? null);
  return stock === null ? null : Math.round(stock * row.factor * 100) / 100;
}

/** The rows of a page with the unit rows added by hand, each after the last row of its item. */
export function withAdded(
  rows: readonly BoardRow[],
  added: ReadonlyMap<string, BoardRow>,
): readonly BoardRow[] {
  if (!added.size) return rows;
  const present = new Set(rows.map(rowKey));
  const out: BoardRow[] = [];
  rows.forEach((row, index) => {
    out.push(row);
    if (rows[index + 1]?.item === row.item) return;
    for (const [key, extra] of added)
      if (extra.item === row.item && !present.has(key)) out.push(extra);
  });
  return out;
}

/** The row "Thêm giá theo ĐVT khác" adds: the item as it is, one more unit, no price yet. */
export function unitRow(row: BoardRow, unit: MoreUnit): BoardRow {
  return {
    ...row,
    uom: unit.uom,
    uomName: unit.name,
    stock: false,
    factor: unit.factor,
    buying: row.buying === undefined ? undefined : null,
    selling: row.selling === undefined ? undefined : null,
    lastRate:
      row.lastRate === undefined
        ? undefined
        : row.lastRate === null || !row.factor
          ? null
          : Math.round((row.lastRate / row.factor) * unit.factor * 100) / 100,
  };
}

/** The stock unit of a row's item, when its row is on this page. */
export function stockUomOf(rows: readonly BoardRow[], row: BoardRow): string {
  if (row.stock) return row.uom;
  return rows.find((one) => one.item === row.item && one.stock)?.uom ?? '';
}
