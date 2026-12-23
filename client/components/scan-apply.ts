import type { LineDraft } from '../pages/catalogs/form-model.js';
import type { ScanFields, ScanMatch } from './scan-input.js';

const number = (text: string | undefined): number => {
  const value = Number((text ?? '').replace(/,/gu, ''));
  return Number.isFinite(value) ? value : 0;
};

const plain = (value: number): string => String(Math.round(value * 1e6) / 1e6);

/** Adds a scan to the lines: the line it belongs to gets one more, or a new line is made. Pure, so a test can run it. */
export function applyScan(
  rows: readonly LineDraft[],
  match: ScanMatch,
  fields: ScanFields,
  options: {
    readonly warehouse?: string;
    readonly step?: number;
    /** The line counts only in the stock unit (a count): a case code adds the case's worth. */
    readonly inStockUnit?: boolean;
    readonly newLine?: (match: ScanMatch) => Readonly<Record<string, string>>;
    readonly now?: number;
    /**
     * Lines that take a scan whatever their warehouse, when no line of the scanned warehouse does (the lines an order
     * gave a receipt: one with its own warehouse is still the line those goods are for).
     */
    readonly anyWarehouse?: (row: LineDraft) => boolean;
  } = {},
): {
  readonly rows: readonly LineDraft[];
  readonly line: number;
  readonly qty: number;
  readonly added: boolean;
} {
  const step =
    (options.step ?? 1) *
    (options.inStockUnit ? match.conversionFactor || 1 : 1);
  const uom = options.inStockUnit
    ? (match.stockUom ?? '')
    : (match.uom ?? match.stockUom ?? '');
  const same = (row: LineDraft, anyWarehouse: boolean): boolean => {
    if ((row.values[fields.item] ?? '') !== (match.itemCode ?? '')) return false;
    const rowUom = row.values[fields.uom] || row.values[fields.stockUom ?? ''];
    if (uom && rowUom && rowUom !== uom) return false;
    if (
      !anyWarehouse &&
      fields.warehouse &&
      options.warehouse &&
      row.values[fields.warehouse] &&
      row.values[fields.warehouse] !== options.warehouse
    )
      return false;
    if (
      fields.batch &&
      match.batchNo &&
      (row.values[fields.batch] ?? '') !== match.batchNo
    )
      return false;
    return true;
  };
  let there = rows.findIndex((row) => same(row, false));
  if (there < 0 && options.anyWarehouse)
    there = rows.findIndex(
      (row) => options.anyWarehouse!(row) && same(row, true),
    );
  const marks: Record<string, string> = {
    ...(fields.barcode && match.barcode ? { [fields.barcode]: match.barcode } : {}),
    ...(fields.scanned ? { [fields.scanned]: 'true' } : {}),
  };
  if (there >= 0) {
    const row = rows[there];
    const qty = number(row.values[fields.qty]) + step;
    return {
      rows: rows.map((item, at) =>
        at === there
          ? {
              ...item,
              values: { ...item.values, ...marks, [fields.qty]: plain(qty) },
            }
          : item,
      ),
      line: there + 1,
      qty,
      added: false,
    };
  }
  const made: LineDraft = {
    key: `new-line-${options.now ?? Date.now()}-${rows.length}`,
    values: {
      [fields.item]: match.itemCode ?? '',
      [fields.qty]: plain(step),
      ...(uom ? { [fields.uom]: uom } : {}),
      ...(fields.stockUom && match.stockUom
        ? { [fields.stockUom]: match.stockUom }
        : {}),
      ...(fields.conversionFactor
        ? { [fields.conversionFactor]: plain(match.conversionFactor || 1) }
        : {}),
      ...(fields.warehouse && options.warehouse
        ? { [fields.warehouse]: options.warehouse }
        : {}),
      ...(fields.batch && match.batchNo ? { [fields.batch]: match.batchNo } : {}),
      ...marks,
      ...(options.newLine?.(match) ?? {}),
    },
  };
  // A blank line the form keeps ready at the end is filled instead of leaving it empty above the scanned one.
  const blank = rows.findIndex(
    (row) => !String(row.values[fields.item] ?? '').trim(),
  );
  if (blank >= 0)
    return {
      rows: rows.map((row, at) => (at === blank ? { ...made, key: row.key } : row)),
      line: blank + 1,
      qty: step,
      added: true,
    };
  return { rows: [...rows, made], line: rows.length + 1, qty: step, added: true };
}
