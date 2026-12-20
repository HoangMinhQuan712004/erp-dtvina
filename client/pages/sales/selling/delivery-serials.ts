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

/** A line's serials with one more; what a scan or a typed serial does. Nothing changes when the serial is already there. */
export function withSerial(row: LineDraft, serial: string): LineDraft {
  const held = serialsOf(row.values.serialNo);
  if (held.some((one) => one.toLowerCase() === serial.toLowerCase())) return row;
  return { ...row, values: { ...row.values, serialNo: [...held, serial].join('\n') } };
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

