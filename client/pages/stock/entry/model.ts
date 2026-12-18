import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import type { EntryPurpose } from '../voucher-config.js';
import type { RowContext } from './use-entry-context.js';

/** A figure typed as the form holds it (a string); anything that is not a number is nothing. */
export const numberOf = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Sums rounded to six places, so 0.1 + 0.2 is 0.3 (the server compares the same way). */
export const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/** The value of an issue or transfer row at the cost the server estimated; a receipt row at the rate typed. */
/** The row's quantity in the stock unit of its item: what stock, lots and issue rates are counted in. */
export function stockQtyOf(row: LineDraft): number {
  const factor = numberOf(row.values.conversionFactor) || 1;
  return Math.round(numberOf(row.values.qty) * factor * 1e9) / 1e9;
}

export function rowAmount(
  row: LineDraft,
  purpose: EntryPurpose,
  context: RowContext | undefined,
): number {
  // Rates are per stock unit.
  const qty = stockQtyOf(row);
  if (purpose === 'materialReceipt')
    return round(qty * numberOf(row.values.basicRate));
  return round(
    qty * (context?.estimatedRate ?? numberOf(row.values.valuationRate)),
  );
}

/** What the lines of a draft are worth, and what a receipt's added costs come to. */
export function entryFigures(
  rows: readonly LineDraft[],
  costs: readonly LineDraft[],
  purpose: EntryPurpose,
  byRow: ReadonlyMap<string, RowContext>,
): {
  readonly lines: number;
  readonly costs: number;
  readonly total: number;
  readonly share: (row: LineDraft) => number;
} {
  const amounts = new Map(
    rows.map(
      (row) => [row.key, rowAmount(row, purpose, byRow.get(row.key))] as const,
    ),
  );
  const lines = round(
    [...amounts.values()].reduce((sum, value) => sum + value, 0),
  );
  const added =
    purpose === 'materialReceipt'
      ? round(costs.reduce((sum, row) => sum + numberOf(row.values.amount), 0))
      : 0;
  return {
    lines,
    costs: added,
    total: round(lines + added),
    // The added costs are shared by the value of each row (stock_entry.py `distribute_additional_costs`).
    share: (row) =>
      added && lines ? round((added * (amounts.get(row.key) ?? 0)) / lines) : 0,
  };
}

/** The line a quantity above the stock makes unfit to confirm: its index, for the "Mở dòng N" of the strip. */
export function shortRows(
  rows: readonly LineDraft[],
  purpose: EntryPurpose,
  byRow: ReadonlyMap<string, RowContext>,
): readonly {
  readonly index: number;
  readonly key: string;
  readonly onHand: number;
  readonly shortBy: number;
  readonly warehouse: string | null;
}[] {
  if (purpose === 'materialReceipt') return [];
  return rows.flatMap((row, index) => {
    const context = byRow.get(row.key);
    return context && context.shortBy > 0
      ? [
          {
            index,
            key: row.key,
            onHand: context.onHand,
            shortBy: context.shortBy,
            warehouse: context.warehouse,
          },
        ]
      : [];
  });
}

const DERIVED_HEAD = new Set([
  'purpose',
  'totalIncomingValue',
  'totalOutgoingValue',
  'valueDifference',
  'totalAdditionalCosts',
  'totalAmount',
  'perTransferred',
  'transitStatus',
  'addToTransit',
  'postingTime',
]);
const DERIVED_LINE = new Set([
  'itemName',
  'stockUom',
  'itemGroup',
  'transferQty',
  'basicAmount',
  'additionalCost',
  'amount',
  'valuationRate',
  'actualQty',
  'transferredQty',
  'conversionFactor',
]);

/** "Đã sửa N ô": the cells a person typed; what the server works out is not an edit. */
export function editedCells(base: CatalogDraft, draft: CatalogDraft): number {
  let count = 0;
  for (const name of new Set([
    ...Object.keys(base.values),
    ...Object.keys(draft.values),
  ]))
    if (
      !DERIVED_HEAD.has(name) &&
      (base.values[name] ?? '') !== (draft.values[name] ?? '')
    )
      count += 1;
  for (const line of ['items', 'additionalCosts']) {
    const before = base.lines[line] ?? [];
    const after = draft.lines[line] ?? [];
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
    count += before.filter(
      (row) => !after.some((item) => item.key === row.key),
    ).length;
  }
  return count;
}

/** Whole days from the posting date to today (a transfer still on the road). */
export function daysSince(date: unknown, now: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(
    typeof date === 'string' ? date : '',
  );
  if (!match) return 0;
  const then = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today - then) / 86_400_000));
}

/**
 * The head's source or target warehouse changed (ERPNext `set_warehouse`, `stock_entry.js`): the rows still holding the
 * head's old one move with it; a row whose warehouse was picked on its own, the transit warehouse included, keeps it.
 */
export function carryHeadWarehouse(
  draft: CatalogDraft,
  head: 'fromWarehouse' | 'toWarehouse',
  value: string,
): CatalogDraft {
  const own = head === 'fromWarehouse' ? 'sWarehouse' : 'tWarehouse';
  const old = draft.values[head] ?? '';
  return {
    ...draft,
    values: { ...draft.values, [head]: value },
    lines: {
      ...draft.lines,
      items: (draft.lines.items ?? []).map((row) =>
        old && row.values[own] === old
          ? { ...row, values: { ...row.values, [own]: value } }
          : row,
      ),
    },
  };
}
