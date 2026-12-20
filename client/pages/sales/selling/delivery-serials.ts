import type { ScanFields, ScanMatch } from '#components/scan-input';
import type { applyScan } from '#components/scan-apply';

import type { LineDraft } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import type { DeliveryRowContext } from './use-delivery-context.js';

/** The serial numbers a line holds (one per line, or split by comma or semicolon, as the server reads them). */
export const serialsOf = (text: string | undefined): string[] =>
  (text ?? '')
    .split(/[\r\n,;]+/u)
    .map((part) => part.trim())
    .filter(Boolean);

/** How many serials the line needs: one per stock unit it takes out. */
export const serialsNeeded = (row: LineDraft): number =>
  Math.round(numberOf(row.values.qty) * (numberOf(row.values.conversionFactor) || 1));

/** The cells of a delivery line a scan reads (the lot and the warehouse stay as the person set them). */
export const DELIVERY_SCAN_FIELDS: ScanFields = {
  item: 'itemCode',
  qty: 'qty',
  uom: 'uom',
  stockUom: 'stockUom',
  conversionFactor: 'conversionFactor',
  warehouse: 'warehouse',
  batch: 'batchNo',
};

/** A line's serials with one more; what a scan or a typed serial does. Nothing changes when the serial is already there. */
export function withSerial(row: LineDraft, serial: string): LineDraft {
  const held = serialsOf(row.values.serialNo);
  if (held.some((one) => one.toLowerCase() === serial.toLowerCase())) return row;
  return { ...row, values: { ...row.values, serialNo: [...held, serial].join('\n') } };
}

/**
 * A scanned serial goes into the serials of the line of its item that still lacks some (or into the line the dialog is on); the
 * quantity stays what the order asked. Another kind of code is left to the default of the scan box.
 */
export function applySerialScan(
  rows: readonly LineDraft[],
  match: ScanMatch,
  onlyRow?: string,
): ReturnType<typeof applyScan> | undefined {
  if (match.kind !== 'serial' || !match.serialNo || !match.itemCode) return undefined;
  const wanted = match.itemCode;
  const at = rows.findIndex(
    (row) =>
      (onlyRow ? row.key === onlyRow : row.values.itemCode === wanted) &&
      row.values.itemCode === wanted &&
      (onlyRow || serialsOf(row.values.serialNo).length < serialsNeeded(row)),
  );
  if (at < 0) return undefined;
  const next = rows.map((row, index) => (index === at ? withSerial(row, match.serialNo ?? '') : row));
  return { rows: next, line: at + 1, qty: serialsOf(next[at].values.serialNo).length, added: false };
}

export interface MissingSerial {
  readonly key: string;
  readonly name: string;
  readonly need: number;
  readonly have: number;
}

/** The rows of kept-by-serial items whose serials are fewer than the quantity (mock phieu-giao-nhap, the amber strip). */
export function missingSerials(
  rows: readonly LineDraft[],
  context: ReadonlyMap<string, DeliveryRowContext>,
  nameOf: (row: LineDraft) => string,
): MissingSerial[] {
  return rows.flatMap((row) => {
    if (!context.get(row.key)?.hasSerialNo) return [];
    const need = serialsNeeded(row);
    const have = serialsOf(row.values.serialNo).length;
    return need > have ? [{ key: row.key, name: nameOf(row), need, have }] : [];
  });
}

export interface ShortRow {
  readonly key: string;
  readonly name: string;
  readonly unit: string;
  /** In the unit of the line. */
  readonly onHand: number;
  readonly qty: number;
  readonly short: number;
  readonly warehouse: string;
  readonly warehouseName: string;
  /** The other warehouse that holds most of the item, in the unit of the line. */
  readonly other?: { readonly id: string; readonly name: string; readonly qty: number };
}

