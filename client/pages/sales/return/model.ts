/** "Trả lại hàng bán": what `sales/returns/*` answers, and the draft the form types (server: routes/sales-returns.ts, sales/return-*.ts). */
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
  readonly returned: number;
  readonly remaining: number;
  readonly serials?: readonly string[];
  /** Left out without the price fields. */
  readonly rate?: number;
  readonly netAmount?: number;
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
  /** What the customer still owes on the invoice; absent without the price fields. */
  readonly outstanding?: number;
  readonly lines: readonly SourceLine[];
  readonly canCreate: boolean;
}

export const soldOf = (line: SourceLine): number =>
  line.delivered ?? line.sold ?? 0;

/** The draft the form starts with: one row per source line, nothing to return yet (the quantity box defaults to 0). */
export function draftOfSource(source: ReturnSource): CatalogDraft {
  return {
    values: {
      postingDate: today(),
      returnKind: 'goods',
      returnReason: '',
      // The invoice: the credit stays on the return, or it is taken off what the customer owes on the original.
      updateOutstandingForSelf: source.outstanding && source.outstanding > 0 ? '' : 'true',
      updateStock: '',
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
        },
      })),
    },
  };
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
      updateOutstandingForSelf: values.updateOutstandingForSelf === 'true',
      ...(values.updateStock === 'true' && !discount ? { updateStock: true } : {}),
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
