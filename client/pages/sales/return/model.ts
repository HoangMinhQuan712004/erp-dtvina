/** "Trả lại hàng bán": what `sales/returns/*` answers, and the draft the form types (server: routes/sales-returns.ts, sales/return-*.ts). */
import { markOf } from '#lib/content-mark';
import { today } from '../../accounting/invoices/draft.js';
import {
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';

export type ReturnType = 'deliveryNote' | 'salesInvoice';
export type ReturnKind = 'goods' | 'discount';

export const RETURNS_PATH = '/sales/returns';
export const DELIVERY_PATH = '/sales/delivery-notes';
export const INVOICE_PATH = '/sales/sales-invoices';

/** The page of a new return of one delivery note or invoice. */
export const newReturnPath = (type: ReturnType, id: string): string =>
  `${RETURNS_PATH}/new?returnType=${type}&returnOf=${encodeURIComponent(id)}`;

/** Where a return opens: its own document's drawer. */
export const recordPath = (type: ReturnType, id: string): string =>
  `${type === 'deliveryNote' ? DELIVERY_PATH : INVOICE_PATH}/${encodeURIComponent(id)}`;

/** The reasons offered; any other can be typed. */
export const REASONS = ['defective', 'wrongSpec', 'changedMind'] as const;

export const numberOf = (value: unknown): number => {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value.replaceAll(',', ''))
        : 0;
  return Number.isFinite(parsed) ? parsed : 0;
};

export interface SourceLine {
  readonly sourceLineId: string;
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly uom: string | null;
  readonly uomName: string | null;
  readonly warehouse: string | null;
  /** A note: what it delivered. An invoice: what it sold. */
  readonly delivered?: number;
  readonly sold?: number;
  /** An invoice row: the delivery note its goods left with. */
  readonly noteNumber?: string | null;
  readonly noteDate?: string | null;
  readonly returned: number;
  readonly remaining: number;
  readonly serials?: readonly string[];
  /** The batch the row left with, or the batches to pick from when it left with several. */
  readonly batchNo?: string;
  readonly expiryDate?: string;
  readonly lots?: readonly {
    readonly batchNo: string;
    readonly delivered: number;
    readonly returned: number;
    readonly expiryDate?: string;
  }[];
  /** Left out without the price fields. */
  readonly rate?: number;
  readonly netAmount?: number;
  /** An invoice row: the goods left with a delivery note. */
  readonly delivery?: boolean;
  /** Money still left to reduce on an invoice row: its net amount less the earlier returns and reductions. */
  readonly reducible?: number;
}

export interface SourceDocument {
  readonly id: string;
  readonly number: string;
}

export interface ReturnSource {
  readonly type: ReturnType;
  readonly id: string;
  readonly number: string | null;
  readonly customer: string;
  readonly customerName: string | null;
  readonly postingDate: string | null;
  readonly reason: string | null;
  readonly updateStock?: boolean;
  /** An invoice: whether the person may make the return note its confirmation brings. */
  readonly returnsGoods?: boolean;
  /** What the customer still owes on the invoice; absent without the price fields. */
  readonly outstanding?: number;
  /** The order and the delivery notes the sale came from, those the person may open. */
  readonly orders?: readonly SourceDocument[];
  readonly notes?: readonly SourceDocument[];
  /** The days the goods left. */
  readonly deliveredOn?: readonly string[];
  readonly lines: readonly SourceLine[];
  readonly canCreate: boolean;
}

export const soldOf = (line: SourceLine): number =>
  line.delivered ?? line.sold ?? 0;

/** The draft the form starts with: one row per source line, nothing to return yet (the quantity box defaults to 0). */
export function draftOfSource(source: ReturnSource): CatalogDraft {
  return {
    values: {
      // Held with the boxes: a refusal asks for every starred box that is empty, and "Trả từ" is filled.
      returnAgainst: source.id,
      postingDate: today(),
      returnKind: 'goods',
      returnReason: '',
      // Empty: each row goes back to the warehouse it left from.
      warehouse: '',
      // The invoice: the credit stays on the return, or it is taken off what the customer owes on the original.
      updateOutstandingForSelf:
        source.outstanding && source.outstanding > 0 ? '' : 'true',
      // An invoice that took the goods out takes them back unless unticked.
      updateStock: source.updateStock ? 'true' : '',
    },
    lines: {
      items: source.lines.map((line) => ({
        key: line.sourceLineId,
        values: {
          itemCode: line.itemCode,
          qty: '',
          amount: '',
          uom: line.uom ?? '',
          serialNo: '',
          batchNo: line.batchNo ?? '',
        },
      })),
    },
  };
}

/**
 * The draft of a saved return, from the record: the server keeps a note's quantities negative and an invoice's rows with the
 * quantity negative and the price positive; the form types both positive.
 */
export function draftOfRecord(
  source: ReturnSource,
  record: Readonly<Record<string, unknown>>,
): CatalogDraft {
  const stored = (
    (record.lines ?? {}) as { items?: readonly Record<string, unknown>[] }
  ).items;
  const base = draftOfSource(source);
  const note = source.type === 'deliveryNote';
  const discount = !note && record.returnKind === 'discount';
  const byRow = new Map(
    (stored ?? []).map((row) => [
      textOf(note ? row.dnDetail : row.salesInvoiceItem),
      row,
    ]),
  );
  const whole = (value: unknown): string => {
    const found = Math.abs(numberOf(value));
    return found ? String(found) : '';
  };
  return {
    mark: markOf(record),
    values: {
      ...base.values,
      postingDate: textOf(record.postingDate).slice(0, 10),
      returnKind: textOf(record.returnKind) || 'goods',
      returnReason: textOf(record.returnReason),
      // One warehouse for every row, or none: the rows go back where they left from.
      warehouse: sharedWarehouse(source, stored ?? []),
      updateOutstandingForSelf:
        record.updateOutstandingForSelf === true ? 'true' : '',
      updateStock: record.updateStock === true ? 'true' : '',
    },
    lines: {
      items: (base.lines.items ?? []).map((row) => {
        const held = byRow.get(row.key);
        if (!held) return row;
        return {
          ...row,
          values: {
            ...row.values,
            qty: discount ? '' : whole(held.qty),
            amount: discount ? whole(held.rate) : '',
            serialNo: textOf(held.serialNo),
            batchNo: textOf(held.batchNo) || row.values.batchNo || '',
          },
        };
      }),
    },
  };
}

/** The warehouse the returned rows go to when it is one and not where each row left from; else empty. */
function sharedWarehouse(
  source: ReturnSource,
  stored: readonly Readonly<Record<string, unknown>>[],
): string {
  const left = new Map(
    source.lines.map((line) => [line.sourceLineId, line.warehouse ?? '']),
  );
  const moved = stored.filter(
    (row) =>
      textOf(row.warehouse) !==
      (left.get(textOf(row.dnDetail ?? row.salesInvoiceItem)) ?? ''),
  );
  if (!moved.length) return '';
  const chosen = new Set(stored.map((row) => textOf(row.warehouse)));
  return chosen.size === 1 ? [...chosen][0] : '';
}

/** The rows of the draft something is returned on. */
export const typedRows = (draft: CatalogDraft): LineDraft[] =>
  (draft.lines.items ?? []).filter((row) =>
    draft.values.returnKind === 'discount'
      ? numberOf(row.values.amount) > 0
      : numberOf(row.values.qty) > 0,
  );

/**
 * The body of the POST of a return. A note takes positive quantities (the server stores them negative); an invoice row is the
 * return convention of ERPNext: the quantity negative, the price positive; a price reduction is one unit at the amount.
 */
export function returnBody(
  source: ReturnSource,
  draft: CatalogDraft,
): {
  values: Record<string, unknown>;
  lines: { items: { values: Record<string, unknown> }[]; taxes?: [] };
} {
  const { values } = draft;
  if (source.type === 'deliveryNote')
    return {
      values: {
        isReturn: true,
        returnAgainst: source.id,
        customer: source.customer,
        postingDate: values.postingDate,
        returnReason: values.returnReason,
      },
      lines: {
        items: typedRows(draft).map((row) => ({
          values: {
            dnDetail: row.key,
            qty: numberOf(row.values.qty),
            ...(row.values.serialNo ? { serialNo: row.values.serialNo } : {}),
            ...(values.warehouse ? { warehouse: values.warehouse } : {}),
            ...(row.values.batchNo ? { batchNo: row.values.batchNo } : {}),
          },
        })),
        taxes: [],
      },
    };
  const discount = values.returnKind === 'discount';
  return {
    values: {
      isReturn: true,
      returnAgainst: source.id,
      customer: source.customer,
      postingDate: values.postingDate,
      dueDate: values.postingDate,
      returnKind: values.returnKind,
      ...(discount ? {} : { returnReason: values.returnReason }),
      updateOutstandingForSelf: values.updateOutstandingForSelf === 'true',
      ...(values.updateStock === 'true' && !discount
        ? { updateStock: true }
        : {}),
    },
    lines: {
      items: typedRows(draft).map((row) => ({
        values: {
          itemCode: row.values.itemCode,
          salesInvoiceItem: row.key,
          qty: discount ? -1 : -numberOf(row.values.qty),
          rate: discount
            ? numberOf(row.values.amount)
            : source.lines.find((line) => line.sourceLineId === row.key)?.rate,
          ...(discount || !values.warehouse
            ? {}
            : { warehouse: values.warehouse }),
          ...(discount || !row.values.batchNo
            ? {}
            : { batchNo: row.values.batchNo }),
        },
      })),
    },
  };
}

/** A refusal names a row by its place among the rows sent; the screen shows every row of the source. */
export function onScreen(
  problems: Readonly<Record<string, string>>,
  draft: CatalogDraft,
): Record<string, string> {
  const rows = draft.lines.items ?? [];
  const sent = typedRows(draft);
  return Object.fromEntries(
    Object.entries(problems).map(([path, message]) => {
      const match = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
      const row = match ? sent[Number(match[1])] : undefined;
      return [
        row ? `lines.items.${rows.indexOf(row)}.${match![2]}` : path,
        message,
      ];
    }),
  );
}

export interface ReturnRow {
  readonly id: string;
  readonly type: ReturnType;
  readonly number: string | null;
  readonly status: string;
  readonly customerName: string | null;
  readonly date: string | null;
  readonly returnKind: ReturnKind;
  readonly returnReason: string | null;
  readonly source: string | null;
  /** Left out without the price fields. */
  readonly grandTotal?: number;
  readonly refundDue?: number;
}

export { textOf };
