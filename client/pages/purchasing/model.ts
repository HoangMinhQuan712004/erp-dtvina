import type { RecordPageBundle } from '#components/record-page/model';
import { ORDER_KEY } from './config.js';
import type { DocumentTypeDescription } from '#components/document-list';
import type { CatalogDraft, LineDraft } from '../catalogs/form-model.js';
import {
  changesOf,
  isBlankLine,
  linesOf,
  textOf,
} from '../catalogs/form-model.js';

/** A figure as the form holds it; anything that is not a number is nothing. */
export const numberOf = (value: unknown): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/** A share received or invoiced as a whole number; short of the whole it never reads as 100. */
export const shownPercent = (value: number): number =>
  value < 100 ? Math.min(99, Math.round(value)) : Math.round(value);

export const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/** A number as a form cell holds it: no exponent, no tail of zeros. */
export function plain(value: number): string {
  if (!Number.isFinite(value)) return '';
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(6).replace(/0+$/u, '').replace(/\.$/u, '');
}

export function newLineKey(count: number): string {
  return `new-line-${Date.now()}-${count}`;
}

/** How many cells a person changed: the head's values and each line's, a removed or added line counting once. */
export function editedCells(before: CatalogDraft, after: CatalogDraft): number {
  let count = 0;
  const names = new Set([
    ...Object.keys(before.values),
    ...Object.keys(after.values),
  ]);
  for (const name of names)
    if ((before.values[name] ?? '') !== (after.values[name] ?? '')) count += 1;
  const rows = (lines: readonly LineDraft[] | undefined): LineDraft[] =>
    (lines ?? []).filter((row) => !isBlankLine(row));
  const old = new Map(rows(before.lines.items).map((row) => [row.key, row]));
  for (const row of rows(after.lines.items)) {
    const was = old.get(row.key);
    if (!was) count += 1;
    else {
      old.delete(row.key);
      if (
        Object.keys({ ...was.values, ...row.values }).some(
          (name) => (was.values[name] ?? '') !== (row.values[name] ?? ''),
        )
      )
        count += 1;
    }
  }
  return count + old.size;
}

/** The status an order is shown with: the process status, or how far the goods have come once it is approved. */
export type OrderShown =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'paused'
  | 'closed'
  | 'completed'
  | 'waiting'
  | 'partial'
  | 'awaitingBill';

export function orderShown(source: object): OrderShown {
  const record = source as {
    readonly status?: unknown;
    readonly progressReceived?: unknown;
  };
  const status = textOf(record.status ?? 'draft');
  if (status !== 'approved' && status !== 'active') return status as OrderShown;
  const received = numberOf(record.progressReceived);
  if (received <= 0) return 'waiting';
  return received < 100 ? 'partial' : 'awaitingBill';
}

export type ReceiptShown =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'paused'
  | 'closed'
  | 'waitingBill'
  | 'billed';

export function receiptShown(source: object): ReceiptShown {
  const record = source as {
    readonly status?: unknown;
    readonly progressInvoiced?: unknown;
  };
  const status = textOf(record.status ?? 'draft');
  if (status === 'completed') return 'billed';
  if (status !== 'approved' && status !== 'active')
    return status as ReceiptShown;
  return numberOf(record.progressInvoiced) >= 100 ? 'billed' : 'waitingBill';
}

/** Days from `day` (yyyy-mm-dd) to `today`; positive when the day is past. */
export function daysPast(day: string, today: string): number {
  if (!day) return 0;
  return Math.round(
    (Date.parse(`${today}T00:00:00Z`) -
      Date.parse(`${day.slice(0, 10)}T00:00:00Z`)) /
      86_400_000,
  );
}

/** A last price per stock unit in the company's currency, told in the line's unit and currency. */
export function priceInLineUnit(
  baseRate: number | undefined,
  conversionFactor: number,
  conversionRate: number,
): number | undefined {
  if (baseRate === undefined || !(baseRate > 0)) return undefined;
  const price = (baseRate * (conversionFactor || 1)) / (conversionRate || 1);
  // Four decimals: a price in another currency is not read to six.
  return Math.round(price * 1e4) / 1e4;
}

/** What an order line still waits for, in its own unit; never below zero. */
export function remainingQty(qty: unknown, received: unknown): number {
  return Math.max(0, round(numberOf(qty) - numberOf(received)));
}

/** The documents around this one, the one before it first. Without Kế toán a payment has no page to open. */
export function relatedDocuments(bundle: RecordPageBundle) {
  return [...bundle.related.ancestors, ...bundle.related.descendants];
}

/** How many of them the person may open: what a "Chứng từ" tab counts, so hidden papers are not told. */
export function viewableCount(bundle: RecordPageBundle): number {
  return relatedDocuments(bundle).filter((item) => !item.forbidden).length;
}

/** The body of the POST of a receipt made from orders: every line names the order line it takes from. */
export function withSources(made: {
  readonly lines?: Record<
    string,
    readonly { readonly values: Record<string, unknown> }[]
  >;
}): Record<string, unknown> {
  const orders = new Set<string>();
  const items = (made.lines?.items ?? []).map((line) => {
    const id = textOf(line.values.purchaseOrder);
    const lineId = textOf(line.values.purchaseOrderItem);
    if (!id || !lineId) return line;
    orders.add(id);
    return { ...line, source: { type: ORDER_KEY, id, lineId } };
  });
  return {
    ...made,
    ...(orders.size
      ? { sources: [...orders].map((id) => ({ type: ORDER_KEY, id })) }
      : {}),
    lines: { ...made.lines, items },
  };
}

/** A line field an empty box takes from the head: `[line field, head field]`. */
export type InheritedFields = readonly (readonly [string, string])[];

/**
 * A stored draft as the short form holds it: the server writes the head's value on every line that left a box empty, so a line
 * that says what the head says is empty again, reads faded and follows the head when the head changes (chủ dự án 2026-12-22).
 */
export function inheritingDraft(
  draft: CatalogDraft,
  fields: InheritedFields,
): CatalogDraft {
  return {
    ...draft,
    lines: {
      ...draft.lines,
      items: (draft.lines.items ?? []).map((row) => ({
        ...row,
        values: {
          ...row.values,
          ...Object.fromEntries(
            fields
              .filter(
                ([line, head]) =>
                  row.values[line] && row.values[line] === draft.values[head],
              )
              .map(([line]) => [line, '']),
          ),
        },
      })),
    },
  };
}

/**
 * `changesOf` of such a draft: when the head's value changed, the lines go too, or the server would keep the old value it
 * wrote on the lines that follow the head.
 */
export function inheritingChanges(
  description: DocumentTypeDescription,
  base: CatalogDraft,
  draft: CatalogDraft,
  fields: InheritedFields,
): ReturnType<typeof changesOf> {
  const body = changesOf(description, base, draft);
  const moved = fields.some(([, head]) => body?.values && head in body.values);
  return moved
    ? { ...body, lines: { ...body?.lines, ...linesOf(description, draft) } }
    : body;
}
