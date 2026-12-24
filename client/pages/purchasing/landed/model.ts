/** "Chi phí mua hàng": what `purchasing/landedCosts/*` answers, and the draft the form types (server: server/purchasing/landed*.ts). */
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

export const LANDED_KEY = 'landedCostVoucher';
export const LANDED_PATH = '/purchasing/landed-costs';
export const RECEIPT_PATH = '/purchasing/purchase-receipts';
export const INVOICE_PATH = '/purchasing/purchase-invoices';

export type ReceivingType = 'purchaseReceipt' | 'purchaseInvoice';
export type DistributeBy = 'amount' | 'qty' | 'manual';
export const DISTRIBUTES: readonly DistributeBy[] = ['amount', 'qty', 'manual'];
export const CHARGE_TYPES = [
  'transport',
  'handling',
  'customs',
  'other',
] as const;

/** The page of a new voucher made from one receipt or invoice. */
export const newLandedPath = (type: ReceivingType, id: string): string =>
  `${LANDED_PATH}/new?landedType=${type}&landedOf=${encodeURIComponent(id)}`;

export const sourcePath = (type: ReceivingType, id: string): string =>
  `${type === 'purchaseInvoice' ? INVOICE_PATH : RECEIPT_PATH}/${encodeURIComponent(id)}`;

export interface SourceChoice {
  readonly receiptType: ReceivingType;
  readonly receiptId: string;
  readonly number: string;
  readonly date: string;
  readonly supplierName: string;
  readonly isImport: boolean;
}

export interface InvoiceLineChoice {
  readonly invoiceItemId: string;
  readonly invoiceId: string;
  readonly number: string;
  readonly date: string;
  readonly supplier: string | null;
  readonly supplierName: string;
  readonly itemName: string;
  readonly cost: number;
  readonly available: number;
}

export interface PaySource {
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly short: string | null;
  readonly currency: string;
}

export interface Problem {
  readonly code: string;
  readonly message: string;
  readonly field?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface Reminder {
  readonly kind: 'dutyOnInvoice' | 'createImportInvoice' | 'makeBuyingList';
  readonly of: string;
  readonly invoices?: readonly string[];
  readonly amount?: number;
}

export interface PreviewItem {
  readonly receiptType: ReceivingType;
  readonly receiptId: string;
  readonly receiptNumber: string;
  readonly receiptItemId: string;
  readonly itemCode: string;
  readonly itemName: string;
  readonly warehouse: string | null;
  readonly uom: string | null;
  readonly lineQty: number;
  readonly receivedQty: number;
  readonly remainingQty: number | null;
  /** Left out without the price fields. */
  readonly amountBefore?: number;
  readonly total?: number;
  readonly toStock?: number | null;
  readonly toIssued?: number | null;
  readonly rateBefore?: number;
  readonly rateAfter?: number;
}

export interface JournalLine {
  readonly accountNumber: string;
  readonly accountName: string;
  readonly debit: number;
  readonly credit: number;
}

export interface Preview {
  readonly totalCharges: number;
  readonly totals: {
    readonly goodsBefore: number;
    readonly goodsAfter: number;
    readonly toStock: number | null;
    readonly toIssued: number | null;
  } | null;
  readonly items: readonly PreviewItem[];
  readonly journal: readonly JournalLine[] | null;
  readonly reminders: readonly Reminder[];
  readonly cashOver: number;
  readonly problems: readonly Problem[];
  /** The units that cannot be added: the split by quantity is not offered. */
  readonly qtyBlocked?: string | null;
  readonly canConfirm: boolean;
}

export interface Checks {
  readonly buttons: {
    readonly submit: {
      readonly shown: boolean;
      readonly enabled: boolean;
      readonly reason: string | null;
    };
    readonly cancel: {
      readonly shown: boolean;
      readonly enabled: boolean;
      readonly reason: string | null;
      readonly metadata: Readonly<Record<string, unknown>> | null;
    };
  };
  readonly reminders: readonly Reminder[];
  readonly slips: readonly {
    readonly chargeId: string;
    readonly number: string;
  }[];
}

export interface Entry {
  readonly shown: boolean;
  readonly enabled: boolean;
  readonly vouchers: readonly {
    readonly id: string;
    readonly number: string;
    readonly status: string;
  }[];
}

/** A charge as the form keeps it: values as text; `invoiceNumber`, `available`, `supplierName` only help the screen. */
export const blankCharge = (key: string): LineDraft => ({
  key,
  values: {
    chargeType: 'transport',
    sourceKind: 'manual',
    paymentSource: '',
    amount: '',
  },
});

const isBlankCharge = (row: LineDraft): boolean =>
  !numberOf(row.values.amount) &&
  !row.values.purchaseInvoiceItem &&
  !row.values.payeeName &&
  !row.values.supplier &&
  !row.values.description;

/** The charges something is shared from; a row without an amount is not sent. */
export const typedCharges = (draft: CatalogDraft): LineDraft[] =>
  (draft.lines.charges ?? []).filter((row) => !isBlankCharge(row));

/** The draft of a new voucher, or the one a saved record holds. */
export function draftOfLanded(
  record?: Readonly<Record<string, unknown>>,
  sources: readonly SourceChoice[] = [],
): CatalogDraft {
  const held = (record?.lines ?? {}) as Record<
    string,
    readonly Record<string, unknown>[] | undefined
  >;
  const receipts: LineDraft[] = record
    ? (held.receipts ?? []).map((row, index) => ({
        key: textOf(row.id) || `held-${index}`,
        values: {
          receiptType: textOf(row.receiptType),
          receiptId: textOf(row.receiptId),
          receiptNumber: textOf(row.receiptNumber),
          receiptDate: textOf(row.receiptDate).slice(0, 10),
          supplierName: textOf(row.supplierName),
        },
      }))
    : sources.map((one) => receiptRow(one));
  return {
    mark: markOf(record),
    values: {
      postingDate: textOf(record?.postingDate).slice(0, 10) || today(),
      distributeBy: textOf(record?.distributeBy) || 'amount',
      remarks: textOf(record?.remarks),
      cashConfirmed: record?.cashConfirmed === true ? 'true' : '',
    },
    lines: {
      receipts,
      charges: (held.charges ?? []).map((row, index) => ({
        key: textOf(row.id) || `held-${index}`,
        values: {
          chargeType: textOf(row.chargeType) || 'transport',
          description: textOf(row.description),
          sourceKind: textOf(row.sourceKind) || 'manual',
          purchaseInvoice: textOf(row.purchaseInvoice),
          purchaseInvoiceItem: textOf(row.purchaseInvoiceItem),
          invoiceNumber: textOf(row.invoiceNumber),
          supplier: textOf(row.supplier),
          payeeName: textOf(row.payeeName),
          paymentSource: textOf(row.paymentSource),
          paymentNumber: textOf(row.paymentNumber),
          amount: plain(row.amount),
        },
      })),
      items: (held.items ?? [])
        .filter((row) => numberOf(row.manualAmount))
        .map((row) => ({
          key: textOf(row.receiptItemId),
          values: {
            receiptItemId: textOf(row.receiptItemId),
            manualAmount: plain(row.manualAmount),
          },
        })),
    },
  };
}

function plain(value: unknown): string {
  const text = textOf(value);
  return /^-?\d+\.\d+$/u.test(text)
    ? text.replace(/0+$/u, '').replace(/\.$/u, '')
    : text;
}

export const receiptRow = (one: SourceChoice): LineDraft => ({
  key: `${one.receiptType}:${one.receiptId}`,
  values: {
    receiptType: one.receiptType,
    receiptId: one.receiptId,
    receiptNumber: one.number,
    receiptDate: one.date,
    supplierName: one.supplierName,
  },
});

/** The body of the POST and the PATCH of a voucher. */
export function landedBody(draft: CatalogDraft): {
  values: Record<string, unknown>;
  lines: Record<string, { values: Record<string, unknown> }[]>;
} {
  const { values } = draft;
  const manual = values.distributeBy === 'manual';
  return {
    values: {
      postingDate: values.postingDate,
      distributeBy: values.distributeBy || 'amount',
      remarks: values.remarks || null,
      cashConfirmed: values.cashConfirmed === 'true',
    },
    lines: {
      receipts: (draft.lines.receipts ?? []).map((row) => ({
        values: {
          receiptType: row.values.receiptType,
          receiptId: row.values.receiptId,
        },
      })),
      charges: typedCharges(draft).map((row) => chargeValues(row)),
      items: manual
        ? (draft.lines.items ?? [])
            .filter((row) => row.values.manualAmount !== '')
            .map((row) => ({
              values: {
                receiptItemId: row.values.receiptItemId,
                manualAmount: numberOf(row.values.manualAmount),
              },
            }))
        : [],
    },
  };
}

function chargeValues(row: LineDraft): { values: Record<string, unknown> } {
  const v = row.values;
  const invoice = v.sourceKind === 'invoice';
  return {
    values: {
      chargeType: v.chargeType || 'other',
      description: v.description || null,
      sourceKind: invoice ? 'invoice' : 'manual',
      ...(invoice ? { purchaseInvoiceItem: v.purchaseInvoiceItem } : {}),
      ...(!invoice
        ? {
            supplier: v.supplier || null,
            payeeName: v.payeeName || null,
            paymentSource: v.paymentSource || null,
          }
        : {}),
      amount: numberOf(v.amount),
    },
  };
}

/** The `POST purchasing/landedCosts/preview` body of a draft. */
export function previewBody(
  draft: CatalogDraft,
  id: string | undefined,
): string {
  const body = landedBody(draft);
  const manual = draft.values.distributeBy === 'manual';
  return JSON.stringify({
    ...(id ? { id } : {}),
    postingDate: draft.values.postingDate || undefined,
    distributeBy: draft.values.distributeBy || 'amount',
    receipts: (draft.lines.receipts ?? []).map((row) => ({
      receiptType: row.values.receiptType,
      receiptId: row.values.receiptId,
    })),
    charges: body.lines.charges.map((row) => ({
      ...row.values,
      description: undefined,
    })),
    ...(manual
      ? {
          items: (draft.lines.items ?? [])
            .filter((row) => row.values.manualAmount !== '')
            .map((row) => ({
              receiptItemId: row.values.receiptItemId,
              manualAmount: numberOf(row.values.manualAmount),
            })),
        }
      : {}),
  });
}

export interface PreviewState {
  readonly preview: Preview | undefined;
  readonly failed: boolean;
  readonly pending: boolean;
}

/** The figures of a draft come from the server: asked again once the typing settled. */
export function useLandedPreview(
  draft: CatalogDraft | undefined,
  id?: string,
  active = true,
): PreviewState {
  const api = useApiClient();
  const wanted =
    active &&
    draft !== undefined &&
    (draft.lines.receipts ?? []).length > 0 &&
    typedCharges(draft).some((row) => numberOf(row.values.amount) > 0);
  const body = wanted ? previewBody(draft, id) : '';
  const settled = useSettled(body, 250);
  const [read, setRead] = useState<{
    body: string;
    data?: Preview;
    failed: boolean;
  }>();
  useEffect(() => {
    if (!settled) return;
    let live = true;
    void api
      .request<{ data: Preview }>({
        path: 'purchasing/landedCosts/preview',
        method: 'POST',
        json: JSON.parse(settled) as object,
      })
      .then(({ data }) => {
        if (live) setRead({ body: settled, data, failed: false });
      })
      .catch(() => {
        if (live) setRead({ body: settled, failed: true });
      });
    return () => {
      live = false;
    };
  }, [api, settled]);
  const current = body && read?.body === body ? read : undefined;
  return {
    preview: body ? read?.data : undefined,
    failed: current?.failed ?? false,
    pending: Boolean(body) && read?.body !== body,
  };
}

/** A refusal of the server names a charge by its place among those sent; the screen shows every row. */
export function onScreen(
  problems: Readonly<Record<string, string>>,
  draft: CatalogDraft,
): Record<string, string> {
  const rows = draft.lines.charges ?? [];
  const sent = typedCharges(draft);
  return Object.fromEntries(
    Object.entries(problems).map(([path, message]) => {
      const match = /^lines\.charges\.(\d+)\.(.+)$/u.exec(path);
      const row = match ? sent[Number(match[1])] : undefined;
      return [
        row ? `lines.charges.${rows.indexOf(row)}.${match![2]}` : path,
        message,
      ];
    }),
  );
}

export type ViewStatus =
  'draft' | 'review' | 'returned' | 'confirmed' | 'cancelled';

export const statusOfRecord = (status: string): ViewStatus =>
  status === 'draft' ||
  status === 'review' ||
  status === 'returned' ||
  status === 'cancelled'
    ? status
    : 'confirmed';

/** A voucher still being written: a draft, or one an approver sent back. */
export const isEditable = (status: string): boolean =>
  status === 'draft' || status === 'returned';

export const sumCharges = (draft: CatalogDraft): number =>
  typedCharges(draft).reduce(
    (all, row) => all + numberOf(row.values.amount),
    0,
  );
