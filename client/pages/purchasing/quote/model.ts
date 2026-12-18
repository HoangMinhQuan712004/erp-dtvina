/**
 * Yêu cầu báo giá, Báo giá nhà cung cấp and So sánh on the client. Every figure comes from `/api/purchasing/rfqs` and
 * `/api/purchasing/quotations` (server `purchasing/quote-view.ts`, `comparison.ts`); this file only names them.
 */
import { numberOf } from '../model.js';

export const RFQ_KEY = 'requestForQuotation';
export const QUOTATION_KEY = 'supplierQuotation';
export const RFQ_PATH = '/purchasing/rfqs';
export const QUOTATION_PATH = '/purchasing/quotations';

/** What a change of which re-reads the views. */
export const QUOTE_SCOPES = [
  `documents/${RFQ_KEY}`,
  `documents/${QUOTATION_KEY}`,
  'documents/purchaseOrder',
];

export const rfqViewPath = (id: string): string =>
  `purchasing/rfqs/${encodeURIComponent(id)}`;
export const quotationViewPath = (id: string): string =>
  `purchasing/quotations/${encodeURIComponent(id)}`;
export const comparisonPath = (id: string): string =>
  `purchasing/rfqs/${encodeURIComponent(id)}/comparison`;

export interface Named {
  readonly id: string;
  readonly name: string;
}

export interface ActionState {
  readonly shown: boolean;
  readonly enabled: boolean;
  readonly reason: string | null;
  readonly count?: number;
  readonly needsWarehouse?: boolean;
}

export type RfqStage =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'closed'
  | 'paused'
  | 'waiting'
  | 'received';

export type QuotationStage =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'closed'
  | 'paused'
  | 'valid'
  | 'partly'
  | 'ordered'
  | 'expired';

const EARLY = new Set([
  'draft',
  'review',
  'returned',
  'cancelled',
  'closed',
  'paused',
]);

const statusOf = (value: unknown): string =>
  typeof value === 'string' ? value : 'draft';

/** The same reading of a stored record as the server's `rfqStage`, for a list row the documents API gives. */
export function rfqStageOf(source: object): RfqStage {
  const record = source as { status?: unknown; progressQuoted?: unknown };
  const status = statusOf(record.status);
  if (EARLY.has(status)) return status as RfqStage;
  return numberOf(record.progressQuoted) >= 100 ? 'received' : 'waiting';
}

/** The same reading as the server's `quotationStage`; `day` is today. */
export function quotationStageOf(source: object, day: string): QuotationStage {
  const record = source as {
    status?: unknown;
    progressOrdered?: unknown;
    validThrough?: unknown;
  };
  const status = statusOf(record.status);
  if (EARLY.has(status)) return status as QuotationStage;
  const ordered = numberOf(record.progressOrdered);
  if (ordered >= 100) return 'ordered';
  const until =
    typeof record.validThrough === 'string'
      ? record.validThrough.slice(0, 10)
      : '9999-12-31';
  if (until < day) return 'expired';
  return ordered > 0 ? 'partly' : 'valid';
}

export interface RfqSupplierRow {
  readonly rowId: string;
  readonly supplier: Named | null;
  readonly email: string | null;
  readonly sendEmail: boolean;
  readonly emailSentAt: string | null;
  readonly quoteStatus: string;
  readonly held: boolean;
  readonly quotation: {
    readonly id: string;
    readonly number: string | null;
    readonly stage: QuotationStage;
  } | null;
}

export interface RfqView {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly stage: RfqStage;
  readonly subject: string;
  readonly received: { readonly done: number; readonly total: number };
  readonly lines: readonly {
    readonly id: string;
    readonly materialRequest: { id: string; number: string | null } | null;
  }[];
  readonly suppliers: readonly RfqSupplierRow[];
  readonly actions: Record<
    'send' | 'pdf' | 'addQuotation' | 'compare',
    ActionState
  >;
}

export interface QuotationViewData {
  readonly id: string;
  readonly stage: QuotationStage;
  readonly expired: boolean;
  readonly validTill: string | null;
  readonly orderedPercent: number;
  readonly requestForQuotation: { id: string; number: string | null } | null;
  readonly lines: readonly {
    readonly id: string;
    readonly qty: number;
    readonly orderedQty: number;
    readonly remainingQty: number;
  }[];
  readonly orders: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly status: string;
  }[];
  readonly actions: { readonly createOrders: ActionState };
}

export interface Pick {
  readonly requestItemId: string;
  readonly quotationItemId: string;
}

export interface ComparisonCell {
  readonly quotationId: string;
  readonly quotationItemId: string | null;
  readonly quoted: boolean;
  readonly price?: number | null;
  readonly amount?: number | null;
  readonly lowest: boolean;
  readonly selectable: boolean;
  readonly picked: boolean;
}

export interface ComparisonRow {
  readonly requestItemId: string;
  readonly item: Named | null;
  readonly stockUom: Named | null;
  readonly neededQty: number;
  readonly orderedQty: number;
  readonly remainingQty: number;
  readonly cells: readonly ComparisonCell[];
}

export interface ComparisonData {
  readonly id: string;
  readonly number: string | null;
  readonly currency: string;
  readonly priced: boolean;
  readonly rows: readonly ComparisonRow[];
  readonly quotations: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly supplier: Named | null;
    readonly validTill: string | null;
    readonly expired: boolean;
    readonly deliveryDays: number | null;
    readonly paymentTerms: Named | null;
    readonly currency: string;
  }[];
  readonly waiting: readonly (Named | null)[];
  readonly singles: readonly {
    readonly quotationId: string;
    readonly supplier: Named | null;
    readonly total: number | null;
    readonly missing: readonly string[];
    readonly complete: boolean;
    readonly expired: boolean;
    readonly difference: number | null;
    readonly ordersSaved: number | null;
    readonly picks: readonly Pick[];
  }[];
  readonly chosen: {
    readonly picks: readonly Pick[];
    readonly bySupplier: readonly {
      readonly supplier: Named | null;
      readonly total: number | null;
    }[];
    readonly total: number | null;
    readonly orderCount: number;
  };
  readonly footnotes: readonly {
    readonly currency: string;
    readonly conversionRate: number;
    readonly date: string | null;
    readonly quotationNumber: string | null;
  }[];
  readonly actions: { readonly createOrders: ActionState };
}
