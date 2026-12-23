/**
 * The short sales invoice of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o/mau-hoa-don-ban): the
 * rules of what it shows. Pure, so a test can hold them; `invoice-short-sale.tsx` draws the form.
 */
import { amountOf } from '../../../accounting/invoices/calc.js';
import { applyScan } from '../../../../components/scan-apply.js';
import type { ScanFields, ScanMatch } from '../../../../components/scan-input.js';
import { isBlankLine, type LineDraft } from '../../../catalogs/form-model.js';

/** The short form is the plain invoice: a return and a price reduction keep the full one. */
export function usesShortSale(
  values: Readonly<Record<string, string | undefined>>,
): boolean {
  return (
    !values.returnAgainst &&
    values.isReturn !== 'true' &&
    values.isDebitNote !== 'true'
  );
}

export const orderIdsOf = (rows: readonly LineDraft[]): string[] => [
  ...new Set(rows.flatMap((row) => row.values.salesOrder || [])),
];
export const noteIdsOf = (rows: readonly LineDraft[]): string[] => [
  ...new Set(rows.flatMap((row) => row.values.deliveryNote || [])),
];
export const fromSource = (row: LineDraft): boolean =>
  Boolean(row.values.soDetail || row.values.dnDetail);

const stockQty = (row: LineDraft): number =>
  amountOf(row.values.qty) * (amountOf(row.values.conversionFactor) || 1);

export interface Held {
  /** What the warehouse holds, in the line's unit. */
  readonly onHand: number;
  /** What this line cannot take, after the lines above it of the same item and warehouse, in the line's unit. */
  readonly short: number;
}

const round = (value: number): number => Math.floor(value * 1e6 + 1e-4) / 1e6;

/** The stock of each line and how much of it is missing: lines of one item in one warehouse take from the same pile. */
export function stockOfLines(
  rows: readonly LineDraft[],
  common: string,
  context: ReadonlyMap<
    string,
    { readonly onHand: number; readonly warehouse?: string | null }
  >,
): ReadonlyMap<string, Held> {
  const taken = new Map<string, number>();
  const found = new Map<string, Held>();
  for (const row of rows) {
    const held = context.get(row.key);
    const warehouse = row.values.warehouse || common;
    if (!held || !warehouse || !row.values.itemCode) continue;
    const factor = amountOf(row.values.conversionFactor) || 1;
    const pile = `${row.values.itemCode}\u0001${warehouse}`;
    const before = taken.get(pile) ?? 0;
    const wanted = stockQty(row);
    taken.set(pile, before + wanted);
    const left = Math.max(0, held.onHand - before);
    const short = Math.max(0, wanted - left);
    found.set(row.key, {
      onHand: round(held.onHand / factor),
      short: short > 1e-9 ? round(short / factor) : 0,
    });
  }
  return found;
}

/**
 * What the invoice adds to the customer's debt as the server will count it when it is confirmed: the rows of no order and no
 * delivery note (those are already owed), and with the customer's "check at delivery and invoice" the rows of an order not
 * delivered too. The share of the total is by the rows' net amounts.
 */
export function addsToDebt(
  rows: readonly LineDraft[],
  total: number,
  bypass: boolean,
): { readonly applies: boolean; readonly adds: number } {
  const given = rows.filter((row) => !isBlankLine(row) && row.values.itemCode);
  const applies =
    bypass ||
    given.some((row) => !row.values.salesOrder && !row.values.deliveryNote);
  const net = (row: LineDraft): number =>
    amountOf(row.values.netAmount || row.values.amount);
  const all = given.reduce((sum, row) => sum + net(row), 0);
  const counted = given
    .filter(
      (row) =>
        !row.values.deliveryNote && (bypass || !row.values.salesOrder),
    )
    .reduce((sum, row) => sum + net(row), 0);
  return {
    applies,
    adds: all ? Math.round((total * counted) / all) : 0,
  };
}

/** A scan on an invoice made from orders and notes: the row that has the item, never more than the document still has. */
export function scanIntoSources(
  rows: readonly LineDraft[],
  match: ScanMatch,
  fields: ScanFields,
  /** What each source line still has to bill, in the row's unit, by the row's source line id. */
  remaining: ReadonlyMap<string, number>,
):
  | { readonly refused: 'notInSources' }
  | { readonly refused: 'full'; readonly line: number; readonly left: number }
  | ReturnType<typeof applyScan> {
  const uom = match.uom ?? match.stockUom ?? '';
  const mine = rows
    .map((row, at) => ({ row, at }))
    .filter(
      ({ row }) =>
        row.values.itemCode === match.itemCode &&
        (!uom || !row.values.uom || row.values.uom === uom) &&
        (!match.batchNo ||
          !row.values.batchNo ||
          row.values.batchNo === match.batchNo),
    );
  if (!mine.length) return { refused: 'notInSources' };
  const capOf = (row: LineDraft): number =>
    remaining.get(row.values.dnDetail || row.values.soDetail || '') ??
    Number.POSITIVE_INFINITY;
  const free = mine.find(({ row }) => amountOf(row.values.qty) + 1 <= capOf(row));
  if (!free) {
    const last = mine[mine.length - 1];
    return { refused: 'full', line: last.at + 1, left: capOf(last.row) };
  }
  const qty = amountOf(free.row.values.qty) + 1;
  return {
    rows: rows.map((row, at) =>
      at === free.at
        ? {
            ...row,
            values: {
              ...row.values,
              qty: String(qty),
              ...(fields.batch && match.batchNo
                ? { [fields.batch]: match.batchNo }
                : {}),
              ...(fields.barcode && match.barcode
                ? { [fields.barcode]: match.barcode }
                : {}),
            },
          }
        : row,
    ),
    line: free.at + 1,
    qty,
    added: false,
  };
}
