/** "Trả lại hàng mua": what `purchasing/returns/*` answers, and the draft the form types (server: return-views.ts). */
import { markOf } from '#lib/content-mark';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { today } from '../../accounting/invoices/draft.js';
import {
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { numberOf } from '../model.js';
import { useSettled } from '../shared-hooks.js';

export type ReturnType = 'purchaseReceipt' | 'purchaseInvoice';

export const RETURNS_PATH = '/purchasing/returns';
export const INVOICE_PATH = '/purchasing/purchase-invoices';

export const returnPath = (type: ReturnType, id: string): string =>
  `${RETURNS_PATH}/${type}/${encodeURIComponent(id)}`;

/** The page of a new return of one receipt or invoice. */
export const newReturnPath = (type: ReturnType, id: string): string =>
  `${RETURNS_PATH}/new?returnType=${type}&returnOf=${encodeURIComponent(id)}`;

/** A return of goods, as against a credit note of accounting: its lines name the lines they take back. */
export function isGoodsReturn(record: object): boolean {
  const held = record as {
    readonly isReturn?: unknown;
    readonly lines?: {
      readonly items?: readonly { readonly returnAgainstItem?: unknown }[];
    };
  };
  return (
    held.isReturn === true &&
    (held.lines?.items ?? []).some((line) => Boolean(line.returnAgainstItem))
  );
}

/** The reasons offered; any other can be typed. */
export const REASONS = ['lumped', 'size', 'impure', 'wrong'] as const;

export interface Named {
  readonly id: string;
  readonly number: string | null;
}

export interface SourceLine {
  readonly sourceLineId: string;
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly uom: string;
  readonly uomName: string | null;
  readonly warehouseName: string | null;
  /** The warehouse the goods are taken out of (the serials of a line are picked there). */
  readonly warehouse?: string | null;
  readonly batchNo?: string | null;
  readonly received: number;
  readonly returnable: number;
  readonly onHand: number | null;
  readonly orderShort: number | null;
  /** Arrived and not yet returned, whatever the stock holds. */
  readonly remaining?: number;
  /** A line of an invoice: the receipt the goods came in with. */
  readonly receiptId?: string | null;
  readonly receiptNumber?: string | null;
  readonly receiptDate?: string | null;
}

export interface ReturnSource {
  readonly submitLabel?: 'submit' | 'confirm';
  readonly type: ReturnType;
  readonly id: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly supplier: string;
  readonly supplierName: string | null;
  readonly orders: readonly Named[];
  readonly currency: string;
  readonly paid: boolean;
  readonly canReturn: boolean;
  readonly reason: string | null;
  readonly invoices: readonly Named[];
  readonly draftInvoices: readonly Named[];
  /** Null without the price fields. */
  readonly owed: number | null;
  readonly lines: readonly SourceLine[];
  readonly canCreate: boolean;
}

export interface ServerError {
  readonly reason: string;
  readonly field: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface Preview {
  readonly error: ServerError | null;
  readonly count: number;
  readonly lines: readonly {
    readonly sourceLineId: string;
    readonly rate?: number;
    readonly amount?: number;
    readonly orderShortBefore: number | null;
    readonly orderShortAfter: number | null;
  }[];
  readonly money?: {
    readonly owed: number;
    readonly goods: number;
    readonly tax: number;
    readonly taxLater: number;
    /** The tax a new supplier bill would take, also while the other way is chosen. */
    readonly taxIfLater: number;
    readonly takenOff: number;
    readonly left: number;
    readonly owedBack: number;
  };
}

export type ViewStatus =
  | 'draft'
  | 'review'
  | 'returned'
  | 'confirmed'
  | 'awaitingAdjustment'
  | 'cancelled';

/** A return still being written: a draft, or one an approver sent back. */
export const isEditable = (status: string): boolean =>
  status === 'draft' || status === 'returned';

/** The status a record says before the return's own view is read. */
export const statusOfRecord = (status: string): ViewStatus =>
  status === 'draft' ||
  status === 'review' ||
  status === 'returned' ||
  status === 'cancelled'
    ? status
    : 'confirmed';

export interface ReturnButton {
  readonly shown: boolean;
  readonly enabled?: boolean;
  readonly reason?: string | null;
  /** The documents a locked button's reason names. */
  readonly list?: string;
}

export interface ReturnView {
  readonly type: ReturnType;
  readonly id: string;
  readonly number: string | null;
  readonly status: ViewStatus;
  readonly source: Named & { readonly billNo: string | null };
  readonly supplier: string;
  readonly supplierName: string | null;
  readonly postingDate: string | null;
  readonly postingTime: string | null;
  readonly returnDocumentNo: string | null;
  readonly collectedBy: string | null;
  readonly adjustmentBy: string | null;
  readonly billNo: string | null;
  readonly billDate: string | null;
  readonly adjustmentReceivedDate: string | null;
  readonly currency: string;
  readonly orders: readonly Named[];
  readonly lines: readonly {
    readonly id: string;
    readonly itemCode: string;
    readonly itemName: string | null;
    readonly uomName: string | null;
    readonly warehouseName: string | null;
    readonly qty: number;
    readonly returnReason: string | null;
    readonly rate?: number;
    readonly amount?: number;
    readonly orderShort: number | null;
  }[];
  readonly money?: {
    readonly goods: number;
    readonly tax: number;
    readonly total: number;
    readonly takenOff: number;
    readonly owedBack: number;
    readonly sourceOwed: number;
    readonly taxLater: number;
  };
  readonly stock: readonly unknown[];
  readonly creditUsed: boolean;
  /** The documents the credit was netted on, and whether all of them are payments. */
  readonly creditUsedIn: string;
  readonly creditUsedByPayment: boolean;
  readonly closeOrders: readonly Named[];
  readonly buttons: {
    readonly submit: ReturnButton;
    readonly adjustment: ReturnButton;
    readonly cancel: ReturnButton;
    readonly refund: ReturnButton;
    readonly print: ReturnButton;
  };
}

/** The moment now as the time field holds it. */
export function clockNow(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** A head value of the draft and the source lines, one row each; `stored` fills what a saved draft holds. */
export function draftOfSource(
  source: ReturnSource,
  stored?: Readonly<Record<string, unknown>>,
): CatalogDraft {
  const held = (
    (stored?.lines ?? {}) as {
      items?: readonly Record<string, unknown>[];
    }
  ).items;
  const lineOf = (id: string) =>
    held?.find(
      (row) =>
        textOf(row.returnAgainstItem) === id ||
        textOf(row.purchaseInvoiceItem) === id,
    );
  const day = textOf(stored?.postingDate).slice(0, 10) || today();
  return {
    mark: markOf(stored),
    values: {
      // Held with the boxes: a refusal asks for every starred box that is empty, and "Trả từ" is filled.
      returnAgainst: source.id,
      postingDate: day,
      postingTime: textOf(stored?.postingTime).slice(0, 5) || clockNow(),
      setPostingTime: stored?.setPostingTime === true ? 'true' : '',
      returnDocumentNo: textOf(stored?.returnDocumentNo),
      collectedBy: textOf(stored?.collectedBy),
      adjustmentBy: textOf(stored?.adjustmentBy) || 'supplier',
      billNo: textOf(stored?.billNo),
      billDate: textOf(stored?.billDate).slice(0, 10),
    },
    lines: {
      items: source.lines.map((line) => {
        const row = lineOf(line.sourceLineId);
        const qty = row ? Math.abs(numberOf(row.qty)) : 0;
        return {
          key: line.sourceLineId,
          values: {
            itemCode: line.itemCode,
            qty: qty ? String(qty) : '',
            uom: textOf(row?.uom) || line.uom,
            returnReason: textOf(row?.returnReason),
            serialNo: textOf(row?.serialNo),
          },
        };
      }),
    },
  };
}

/** The rows of the draft something is returned on. */
export const typedRows = (draft: CatalogDraft): LineDraft[] =>
  (draft.lines.items ?? []).filter((row) => numberOf(row.values.qty) > 0);

/** The body of the POST and the PATCH of a return: the server copies price, tax and the rest from the source. */
export function returnBody(
  source: ReturnSource,
  draft: CatalogDraft,
  /** The project asks one date only (`fullEntry` off): the invoice's own date is the day of the return. */
  oneDate = false,
): {
  values: Record<string, unknown>;
  lines: { items: { values: Record<string, unknown> }[] };
} {
  const { values } = draft;
  const invoice = source.type === 'purchaseInvoice';
  const timed = values.setPostingTime === 'true' && values.postingTime;
  return {
    values: {
      isReturn: true,
      returnAgainst: source.id,
      postingDate: values.postingDate,
      setPostingTime: Boolean(timed),
      // The minute running now goes with its seconds, so the note stands after what that minute already holds.
      ...(timed
        ? {
            postingTime: `${values.postingTime}:${values.postingTime === clockNow() ? new Date().toTimeString().slice(6, 8) : '00'}`,
          }
        : {}),
      returnDocumentNo: values.returnDocumentNo || null,
      collectedBy: values.collectedBy || null,
      ...(invoice
        ? {
            supplier: source.supplier,
            adjustmentBy: values.adjustmentBy,
            billNo: values.billNo || null,
            ...(oneDate ? {} : { billDate: values.billDate || null }),
          }
        : {}),
    },
    lines: {
      items: typedRows(draft).map((row) => ({
        values: {
          itemCode: row.values.itemCode,
          [invoice ? 'purchaseInvoiceItem' : 'returnAgainstItem']: row.key,
          qty: numberOf(row.values.qty),
          uom: row.values.uom,
          returnReason: row.values.returnReason || null,
          // K57b: the serials that go back to the supplier (an item kept by serial).
          ...(row.values.serialNo ? { serialNo: row.values.serialNo } : {}),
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

/** `POST purchasing/returns/preview` once the typing settled: every figure of the draft comes from it. */
export function useReturnPreview(
  source: ReturnSource | undefined,
  draft: CatalogDraft | undefined,
): { readonly preview: Preview | undefined; readonly pending: boolean } {
  const api = useApiClient();
  const body = source && draft ? previewBody(source, draft) : '';
  const settled = useSettled(body, 250);
  const [read, setRead] = useState<{ body: string; data: Preview }>();
  useEffect(() => {
    if (!settled) return;
    let live = true;
    void api
      .request<{ data: Preview }>({
        path: 'purchasing/returns/preview',
        method: 'POST',
        json: JSON.parse(settled) as object,
      })
      .then(({ data }) => {
        if (live) setRead({ body: settled, data });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, settled]);
  return { preview: read?.data, pending: read?.body !== body };
}

function previewBody(source: ReturnSource, draft: CatalogDraft): string {
  return JSON.stringify({
    type: source.type,
    id: source.id,
    postingDate: draft.values.postingDate || undefined,
    ...(source.type === 'purchaseInvoice'
      ? {
          adjustmentBy: draft.values.adjustmentBy,
          billNo: draft.values.billNo || null,
        }
      : {}),
    lines: typedRows(draft).map((row) => ({
      sourceLineId: row.key,
      qty: numberOf(row.values.qty),
      uom: row.values.uom,
      ...(row.values.returnReason
        ? { returnReason: row.values.returnReason }
        : {}),
    })),
  });
}
