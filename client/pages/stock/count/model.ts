import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';

export type CountState = 'uncounted' | 'match' | 'over' | 'short';

export const numberOf = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

export const round = (value: number, places = 2): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

/**
 * One line of a count as the screen works it out while a person types, the way the server does it at saving (`deriveCount`): an empty
 * count keeps the book figure ("Giữ số sổ"); a counted line is worth the counted quantity at the book rate (or the rate typed).
 * The book figure of a saved line is what the server read (`currentQty`); a line only fetched has `bookQty` and `bookRate`.
 */
export interface CountFigures {
  readonly state: CountState;
  readonly book: number;
  readonly rate: number;
  readonly counted: number | null;
  readonly diffQty: number;
  readonly diffValue: number;
}

export function figuresOf(row: LineDraft): CountFigures {
  const values = row.values;
  const book = numberOf(values.currentQty ?? values.bookQty);
  const bookRate = numberOf(values.currentValuationRate ?? values.bookRate);
  const typedRate = numberOf(values.valuationRate);
  const rate = typedRate > 0 ? typedRate : bookRate;
  const hasQty = (values.qty ?? '') !== '';
  const counted = hasQty ? numberOf(values.qty) : null;
  if (counted === null && typedRate <= 0)
    return { state: 'uncounted', book, rate: bookRate, counted: null, diffQty: 0, diffValue: 0 };
  const diffQty = round((counted ?? book) - book, 9);
  const diffValue = round((counted ?? book) * rate - book * bookRate, 2);
  const state: CountState =
    diffValue < 0 || (diffValue === 0 && diffQty < 0)
      ? 'short'
      : diffValue > 0 || diffQty > 0
        ? 'over'
        : 'match';
  return { state, book, rate, counted, diffQty, diffValue };
}

export interface CountTotals {
  readonly total: number;
  readonly counted: number;
  readonly uncounted: number;
  readonly match: number;
  readonly differing: number;
  readonly over: { readonly lines: number; readonly value: number };
  readonly short: { readonly lines: number; readonly value: number };
  readonly net: number;
}

export function totalsOf(rows: readonly LineDraft[]): CountTotals {
  let uncounted = 0;
  let match = 0;
  const over = { lines: 0, value: 0 };
  const short = { lines: 0, value: 0 };
  for (const row of rows) {
    if (!row.values.itemCode && !row.values.qty) continue;
    const figures = figuresOf(row);
    if (figures.state === 'uncounted') uncounted += 1;
    else if (figures.state === 'match') match += 1;
    else {
      const side = figures.state === 'over' ? over : short;
      side.lines += 1;
      side.value = round(side.value + Math.abs(figures.diffValue), 2);
    }
  }
  const total = rows.filter((row) => row.values.itemCode).length;
  return {
    total,
    counted: total - uncounted,
    uncounted,
    match,
    differing: over.lines + short.lines,
    over,
    short,
    net: round(over.value - short.value, 2),
  };
}

export type CountFilter = 'all' | 'uncounted' | 'differing' | 'match';

export function keeps(row: LineDraft, filter: CountFilter): boolean {
  if (filter === 'all') return true;
  const { state } = figuresOf(row);
  return filter === 'uncounted'
    ? state === 'uncounted'
    : filter === 'match'
      ? state === 'match'
      : state === 'over' || state === 'short';
}

/** What the server fills or replaces; not an edit of the person's. */
const DERIVED_HEAD = new Set(['differenceAmount', 'expenseAccount', 'postingTime']);
const DERIVED_LINE = new Set([
  'itemName',
  'stockUom',
  'itemGroup',
  'amount',
  'currentQty',
  'currentValuationRate',
  'currentAmount',
  'amountDifference',
  'bookQty',
  'bookRate',
]);

export function editedCells(base: CatalogDraft, draft: CatalogDraft): number {
  let count = 0;
  for (const name of new Set([...Object.keys(base.values), ...Object.keys(draft.values)]))
    if (!DERIVED_HEAD.has(name) && (base.values[name] ?? '') !== (draft.values[name] ?? ''))
      count += 1;
  const before = base.lines.items ?? [];
  const after = draft.lines.items ?? [];
  const kept = new Map(before.map((row) => [row.key, row] as const));
  const plain = (values: Readonly<Record<string, string>>): string =>
    JSON.stringify(
      Object.entries(values)
        .filter(([name, value]) => !DERIVED_LINE.has(name) && value !== '')
        .sort(([a], [b]) => a.localeCompare(b)),
    );
  for (const row of after) {
    const was = kept.get(row.key);
    if (!was || plain(was.values) !== plain(row.values)) count += 1;
  }
  return count + before.filter((row) => !after.some((item) => item.key === row.key)).length;
}

/** The rows a fetch brought (`POST /api/stock/reconciliations/fetch`). */
export interface FetchedRow {
  readonly itemCode: string;
  readonly itemName: string;
  readonly warehouse: string;
  readonly bookQty: number;
  readonly valuationRate: number;
  readonly stockUom: string | null;
  readonly batchNo?: string | null;
}

/**
 * The lines after "Lấy hàng từ kho": a pair already on the count keeps what was counted and takes the book figure anew; the others are added
 * after them in the order the server gave (docs/design/kho-ui.md, mục 2, bước 2).
 */
export function mergeFetched(
  rows: readonly LineDraft[],
  fetched: readonly FetchedRow[],
): { readonly rows: readonly LineDraft[]; readonly kept: number; readonly added: number } {
  const byPair = new Map<string, FetchedRow>(
    fetched.map((row): [string, FetchedRow] => [`${row.itemCode}\u0000${row.warehouse}\u0000${row.batchNo ?? ''}`, row]),
  );
  let kept = 0;
  const seen = new Set<string>();
  const merged = rows.map((row) => {
    const key = `${row.values.itemCode ?? ''}\u0000${row.values.warehouse ?? ''}\u0000${row.values.batchNo ?? ''}`;
    const found = byPair.get(key);
    if (!found) return row;
    seen.add(key);
    if ((row.values.qty ?? '') !== '') kept += 1;
    return {
      ...row,
      values: {
        ...row.values,
        bookQty: String(found.bookQty),
        bookRate: String(found.valuationRate),
      },
    };
  });
  const added = fetched.filter(
    (row) => !seen.has(`${row.itemCode}\u0000${row.warehouse}\u0000${row.batchNo ?? ''}`),
  );
  return {
    rows: [
      ...merged,
      ...added.map((row, index) => ({
        key: `fetched-${Date.now()}-${index}`,
        values: {
          itemCode: row.itemCode,
          itemName: row.itemName,
          warehouse: row.warehouse,
          ...(row.batchNo ? { batchNo: row.batchNo } : {}),
          stockUom: row.stockUom ?? '',
          bookQty: String(row.bookQty),
          bookRate: String(row.valuationRate),
        },
      })),
    ],
    kept,
    added: added.length,
  };
}

/**
 * "Dòng N không nhập tồn đầu kỳ được": the server refuses an opening line for an item and warehouse that already moved, and says which
 * (item, warehouse, day of the first movement) in the refusal's metadata. The sentence the line shows names all three.
 */
const str = (value: unknown): string => (typeof value === 'string' ? value : '');

export function openingUsedProblems(
  error: unknown,
  found: Readonly<Record<string, string>>,
  say: (values: { item: string; warehouse: string; since: string }) => string,
  day: (value: string) => string,
): Record<string, string> {
  const payload = (error as { payload?: { error?: { metadata?: Record<string, unknown> } }; reason?: string } | null) ?? {};
  const meta = payload.payload?.error?.metadata;
  if (payload.reason !== 'ACCOUNTING_STOCK_COUNT_OPENING_USED' || !meta) return { ...found };
  const sentence = say({
    item: str(meta.itemName) || str(meta.itemCode),
    warehouse: str(meta.warehouseName) || str(meta.warehouse),
    since: str(meta.since) ? day(str(meta.since)) : '',
  });
  return Object.fromEntries(Object.keys(found).map((path) => [path, sentence]));
}

/** A number as a sheet copies it: "1.234,5" (Vietnamese), "1,234.5" (English) or "450". Undefined when it is not one. */
export function sheetNumber(text: string): number | undefined {
  const raw = text.replace(/\s/gu, '');
  if (!/^-?[\d.,]+$/u.test(raw)) return undefined;
  const lastDot = raw.lastIndexOf('.');
  const lastComma = raw.lastIndexOf(',');
  let plain = raw;
  if (lastDot >= 0 && lastComma >= 0)
    plain =
      lastComma > lastDot
        ? raw.replace(/\./gu, '').replace(',', '.')
        : raw.replace(/,/gu, '');
  else if (lastComma >= 0)
    plain = /,\d{3}$/u.test(raw) && raw.split(',').length > 2 ? raw.replace(/,/gu, '') : raw.replace(',', '.');
  // A dot is the thousands mark in Vietnamese: more than one, or one followed by exactly three digits ("60.500").
  else if (lastDot >= 0 && (raw.split('.').length > 2 || /^-?\d{1,3}\.\d{3}$/u.test(raw))) plain = raw.replace(/\./gu, '');
  const value = Number(plain);
  return Number.isFinite(value) ? value : undefined;
}

export interface PastedRow {
  readonly item: string;
  readonly warehouse: string;
  readonly qty: number | undefined;
  readonly rate: number | undefined;
}

/**
 * Rows copied from a sheet: item, warehouse, quantity, rate, tab between cells and a line per row. With the warehouse already chosen in the
 * head the sheet may leave its column out (item, quantity, rate). One line with no tab is a plain paste, not a sheet: undefined.
 */
export function parsePasted(text: string, headWarehouse: string): readonly PastedRow[] | undefined {
  const lines = text.split(/\r?\n/u).filter((line) => line.trim());
  if (!lines.length || (lines.length === 1 && !lines[0].includes('\t'))) return undefined;
  return lines.map((line) => {
    const cells = line.split('\t').map((cell) => cell.trim());
    const withoutWarehouse = Boolean(headWarehouse) && sheetNumber(cells[1] ?? '') !== undefined;
    const [item = '', second = '', third = '', fourth = ''] = cells;
    return withoutWarehouse
      ? { item, warehouse: headWarehouse, qty: sheetNumber(second), rate: sheetNumber(third) }
      : { item, warehouse: second || headWarehouse, qty: sheetNumber(third), rate: sheetNumber(fourth) };
  });
}
