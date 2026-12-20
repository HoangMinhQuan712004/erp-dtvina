import { numberOf } from '../../purchasing/model.js';

/** One line of a delivery note as the van's screen reads it (mock phieu-giao-giao-mo). */
export interface LoadLine {
  readonly id: string;
  readonly itemCode: string;
  readonly name: string;
  /** The quantity as written, with no unit. */
  readonly qty: string;
  readonly uomId: string;
  readonly loaded: boolean;
  readonly batch: string;
  /** The lot's expiry day (yyyy-mm-dd), when the lot has one. */
  readonly expiry: string;
  /** The line keeps serial numbers (its item asks for them). */
  readonly keepsSerials: boolean;
  readonly serials: readonly string[];
  /** Serial numbers the line takes out: quantity times the conversion factor. */
  readonly needed: number;
  /** Serial numbers still to scan; 0 for a line that keeps none. */
  readonly missing: number;
}

export interface LoadNote {
  readonly record: Readonly<Record<string, unknown>>;
  readonly lines: readonly LoadLine[];
}

interface ContextRow {
  readonly hasSerialNo?: boolean;
  readonly batchExpiry?: string | null;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export const serialsOfLine = (value: unknown): string[] =>
  text(value)
    .split(/[\r\n,;]+/u)
    .map((part) => part.trim())
    .filter(Boolean);

/** The lines of a delivery note record (`lines.items`), with what the server said about each (`sales/deliveryContext`, row by row). */
export function loadLines(
  record: Readonly<Record<string, unknown>>,
  context: readonly ContextRow[] = [],
): LoadLine[] {
  const rows = ((record.lines as { items?: readonly Record<string, unknown>[] } | undefined)?.items ?? []).slice();
  return rows.map((row, index) => {
    const serials = serialsOfLine(row.serialNo);
    const keeps = context[index]?.hasSerialNo === true || serials.length > 0;
    const needed = Math.round(numberOf(row.qty) * (numberOf(row.conversionFactor) || 1));
    return {
      id: text(row.id),
      itemCode: text(row.itemCode),
      name: text(row.itemName),
      qty: text(row.qty),
      uomId: text(row.uom) || text(row.stockUom),
      loaded: row.loaded === true,
      batch: text(row.batchNo),
      expiry: text(context[index]?.batchExpiry ?? ''),
      keepsSerials: keeps,
      serials,
      needed,
      missing: keeps ? Math.max(needed - serials.length, 0) : 0,
    };
  });
}

/** The first phone number written in a contact ("Anh Lành, 0908 214 336"), digits only; empty when there is none. */
export function phoneOf(contact: string): string {
  const match = /(\+?\d[\d .-]{7,}\d)/u.exec(contact);
  return match ? match[1].replace(/[^\d+]/gu, '') : '';
}
