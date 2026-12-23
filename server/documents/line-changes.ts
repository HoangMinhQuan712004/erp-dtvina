import { diffFields, type AuditChanges } from '../audit/service.js';
import type { DocumentLineDefinition } from './registry.js';

/**
 * What the Nhật ký says about a saved change (de-bai-binh-luan-nhat-ky.md, owner 2026-12-22): which lines were added,
 * removed or changed, and only the values people enter. Values the server works out from them are stored as before and
 * never shown.
 */

/** Worked out by the server from what was entered. */
export const COMPUTED_FIELDS: ReadonlySet<string> = new Set(
  [
    'total',
    'baseTotal',
    'netTotal',
    'baseNetTotal',
    'totalTaxesAndCharges',
    'baseTotalTaxesAndCharges',
    'grandTotal',
    'baseGrandTotal',
    'roundingAdjustment',
    'baseRoundingAdjustment',
    'roundedTotal',
    'baseRoundedTotal',
    'inWords',
    'baseInWords',
    'baseDiscountAmount',
    'totalQty',
    'totalNetWeight',
    'outstandingAmount',
    'partyAccountCurrency',
    'stockQty',
    'stockUom',
    'transferQty',
    'amount',
    'netRate',
    'netAmount',
    'baseRate',
    'baseAmount',
    'baseNetRate',
    'baseNetAmount',
    'basePriceListRate',
    'basicAmount',
    'itemName',
    'itemGroup',
    'projectedQty',
    'actualQty',
    'valuationRate',
    'totalIncomingValue',
    'totalOutgoingValue',
    'valueDifference',
    'totalAmount',
  ],
);

/** The one figure of a change that stays, under the name "Tổng cộng". */
export const TOTAL_FIELDS = ['grandTotal', 'roundedTotal', 'total', 'totalAmount'];

/** At most this many lines of one table are kept in a row of the trail; the rest are counted. */
export const MAX_LINE_CHANGES = 30;

type Row = Readonly<Record<string, unknown>>;

const idOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** The field that says which line this is: its first catalog field (the item), else its first field. */
export function lineKeyField(line: DocumentLineDefinition): string {
  const names = Object.keys(line.fields);
  return (
    names.find((name) => line.fields[name]?.type === 'catalog') ?? names[0] ?? ''
  );
}

/**
 * The line tables that were written, compared with what was stored. A save writes new rows with new ids, so a row is
 * matched to the old one naming the same thing (same item), in order. `sent` holds, by table, the field names the
 * request carried: only those are compared. Undefined when nothing a person entered differs.
 */
export function lineChanges(
  lines: readonly DocumentLineDefinition[],
  before: Readonly<Record<string, readonly Row[]>>,
  after: Readonly<Record<string, readonly Row[]>>,
  sent: Readonly<Record<string, ReadonlySet<string>>>,
): AuditChanges['rows'] | undefined {
  const result: Record<string, NonNullable<AuditChanges['rows']>[string]> = {};
  for (const line of lines) {
    const next = after[line.key];
    if (!next) continue;
    const old = before[line.key] ?? [];
    const key = lineKeyField(line);
    const compared = Object.keys(line.fields).filter(
      (name) =>
        // Without a price beside it, a line's amount is what the person entered.
        (!COMPUTED_FIELDS.has(name) ||
          (name === 'amount' && !('rate' in line.fields))) &&
        (!sent[line.key]?.size || sent[line.key].has(name)),
    );
    const waiting = new Map<string, Row[]>();
    for (const row of old) {
      const value = idOf(row[key]);
      waiting.set(value, [...(waiting.get(value) ?? []), row]);
    }
    const label = (row: Row) => row.itemName || row[key] || null;
    const brief = (row: Row) =>
      Object.fromEntries(
        [key, 'itemName', 'qty', 'uom']
          .filter((name) => name in line.fields && row[name] !== undefined)
          .map((name) => [name, row[name]]),
      );
    const added: Row[] = [];
    const changed: {
      id: string;
      label: unknown;
      fields: Record<string, { from: unknown; to: unknown }>;
    }[] = [];
    for (const row of next) {
      const previous = waiting.get(idOf(row[key]))?.shift();
      if (!previous) {
        added.push(brief(row));
        continue;
      }
      const fields = diffFields(previous, row, compared);
      if (Object.keys(fields).length)
        changed.push({ id: String(row.id), label: label(row), fields });
    }
    const removed = [...waiting.values()].flat().map(brief);
    const total = added.length + removed.length + changed.length;
    if (!total) continue;
    const kept = {
      added: added.slice(0, MAX_LINE_CHANGES),
      removed: removed.slice(0, MAX_LINE_CHANGES),
      changed: changed.slice(0, MAX_LINE_CHANGES),
    };
    const more =
      total - kept.added.length - kept.removed.length - kept.changed.length;
    result[line.key] = { ...kept, ...(more ? { more } : {}) };
  }
  return Object.keys(result).length ? result : undefined;
}
