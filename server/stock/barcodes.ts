import type { DatabaseConnection } from '@nocobase/db';

import {
  BARCODE_TYPE_LABELS,
  barcodeProblem,
  isBarcodeType,
  type BarcodeType,
} from '../catalogs/barcode-types.js';
import { stockError } from './errors.js';

/**
 * The barcodes of an item (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, part 1; ERPNext `Item Barcode`, item.py
 * `validate_barcode`): a code names one item and one unit of it, a code that names a type has the check digit that type needs, and the
 * unit is one the item is kept or conversed in. Hooks read through `tx` only (documents.md, "Rules the service keeps").
 */

/** One row of the item's barcode table as written. */
export interface BarcodeRow {
  readonly barcode?: unknown;
  readonly barcodeType?: unknown;
  readonly uom?: unknown;
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/**
 * Refuses a barcode table that ERPNext would refuse. `units` are the units the item may be written in (its stock unit and the rows of
 * its conversion table); a row naming another unit is refused. Errors point at `lines.barcodes.<row>.<field>`.
 */
export async function checkItemBarcodes(
  tx: DatabaseConnection,
  itemId: string | undefined,
  rows: readonly BarcodeRow[],
  units: ReadonlySet<string>,
): Promise<void> {
  const seen = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const code = text(row.barcode);
    if (!code) continue;
    const at = `lines.barcodes.${index}`;
    const type = text(row.barcodeType);
    if (type && isBarcodeType(type)) {
      const problem = barcodeProblem(type, code);
      if (problem?.kind === 'checkDigit')
        throw stockError(
          'ACCOUNTING_STOCK_BARCODE_CHECK',
          `Barcode ${code} is not a valid ${type}: the check digit should be ${problem.expected}.`,
          `${at}.barcode`,
          {
            barcode: code,
            expected: problem.expected,
            type: BARCODE_TYPE_LABELS[type as BarcodeType] ?? type,
          },
        );
      if (problem?.kind === 'shape')
        throw stockError(
          'ACCOUNTING_STOCK_BARCODE_SHAPE',
          `Barcode ${code} does not have the length or the characters a ${type} has.`,
          `${at}.barcode`,
          { barcode: code, type: BARCODE_TYPE_LABELS[type as BarcodeType] ?? type },
        );
    }
    if (seen.has(code))
      throw stockError(
        'ACCOUNTING_STOCK_BARCODE_DUPLICATE',
        `Barcode ${code} is entered twice for this item.`,
        `${at}.barcode`,
        { barcode: code },
      );
    seen.set(code, index);
    const unit = text(row.uom);
    if (unit && !units.has(unit))
      throw stockError(
        'ACCOUNTING_STOCK_BARCODE_UOM',
        'The unit of a barcode must be the stock unit of the item or a unit in its conversion table.',
        `${at}.uom`,
      );
  }
  if (!seen.size) return;
  const codes = [...seen.keys()];
  for (let from = 0; from < codes.length; from += 500) {
    const found = await tx.query
      .selectFrom('itemBarcodes')
      .select(['barcode', 'documentId'])
      .where('barcode', 'in', codes.slice(from, from + 500))
      .execute<{ barcode: string; documentId: string }>();
    for (const other of found) {
      if (other.documentId === itemId) continue;
      const item = await tx.query
        .selectFrom('items')
        .select(['name'])
        .where('id', '=', other.documentId)
        .executeTakeFirst<{ name: string }>();
      throw stockError(
        'ACCOUNTING_STOCK_BARCODE_TAKEN',
        `Barcode ${other.barcode} is already used by the item ${item?.name ?? other.documentId}.`,
        `lines.barcodes.${seen.get(other.barcode)}.barcode`,
        { barcode: other.barcode, item: item?.name ?? other.documentId },
      );
    }
  }
}

/** The units an item may be written in: its stock unit and the rows of its conversion table. */
export function unitsOf(
  stockUom: unknown,
  conversions: readonly Record<string, unknown>[],
): Set<string> {
  const units = new Set<string>();
  if (typeof stockUom === 'string' && stockUom) units.add(stockUom);
  for (const row of conversions)
    if (typeof row.uom === 'string' && row.uom) units.add(row.uom);
  return units;
}
