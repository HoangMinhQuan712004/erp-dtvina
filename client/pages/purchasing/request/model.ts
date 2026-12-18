/**
 * Yêu cầu vật tư on the client. Every figure comes from `GET /api/purchasing/requests(/:id)` (server
 * `purchasing/request-view.ts`); this file only names them and maps a stored record to the list's chip.
 */
import type { CatalogDraft } from '../../catalogs/form-model.js';
import { numberOf } from '../model.js';

export const REQUEST_KEY = 'materialRequest';
export const REQUEST_PATH = '/purchasing/material-requests';

/** The states of a request with something still to do. */
export const RUNNING = ['approved', 'active'];

export type RequestPurpose = 'purchase' | 'transfer' | 'issue';
export const PURPOSES: readonly RequestPurpose[] = [
  'purchase',
  'transfer',
  'issue',
];

export type RequestStage =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'closed'
  | 'paused'
  | 'waiting'
  | 'partly'
  | 'awaiting'
  | 'done';

/** The same reading of a stored record as the server's `stageOf`, for a list row the documents API gives. */
export function stageOf(source: object): RequestStage {
  const record = source as {
    readonly status?: unknown;
    readonly progressOrdered?: unknown;
    readonly progressReceived?: unknown;
  };
  const status = typeof record.status === 'string' ? record.status : 'draft';
  if (
    status === 'draft' ||
    status === 'review' ||
    status === 'returned' ||
    status === 'cancelled' ||
    status === 'closed' ||
    status === 'paused'
  )
    return status;
  const ordered = numberOf(record.progressOrdered);
  if (ordered <= 0) return 'waiting';
  if (ordered < 100) return 'partly';
  return numberOf(record.progressReceived) < 100 ? 'awaiting' : 'done';
}

export interface Named {
  readonly id: string;
  readonly name: string;
}

export interface ViewLine {
  readonly id: string;
  readonly item: Named;
  readonly itemName: string | null;
  readonly description: string | null;
  readonly uom: Named | null;
  readonly stockUom: Named | null;
  readonly conversionFactor: number;
  readonly qty: number;
  readonly orderedQty: number;
  readonly receivedQty: number;
  readonly remainingQty: number;
  readonly draftQty: number;
  readonly onHandQty: number | null;
  readonly reorderLevel: number | null;
  readonly scheduleDate: string | null;
  readonly warehouse: Named | null;
  readonly fromWarehouse: Named | null;
  readonly supplier: Named | null;
  readonly documents: readonly {
    readonly type: string;
    readonly id: string;
    readonly number: string | null;
    readonly status: string;
    readonly qty: number;
  }[];
}

export interface RequestAction {
  readonly shown: boolean;
  readonly enabled: boolean;
  readonly reason: string | null;
  readonly count: number;
}

export interface RequestView {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly stage: RequestStage;
  readonly purpose: RequestPurpose;
  readonly scheduleDate: string | null;
  readonly setWarehouse: Named | null;
  readonly setFromWarehouse: Named | null;
  readonly remarks: string | null;
  readonly requester: Named | null;
  readonly auto: {
    readonly madeAt: string;
    readonly itemCount: number;
  } | null;
  readonly progressOrdered: number;
  readonly progressReceived: number;
  readonly orderedLines: { readonly done: number; readonly total: number };
  readonly anyReceived: boolean;
  /** A transfer sent by way of the in-transit warehouse, so arriving is a second step. */
  readonly viaTransit: boolean;
  readonly lines: readonly ViewLine[];
  readonly documents: readonly {
    readonly type: string;
    readonly id: string;
    readonly number: string | null;
    readonly status: string;
  }[];
  readonly actions: {
    readonly createOrders: RequestAction;
    readonly createRfq: RequestAction;
    readonly createEntry: RequestAction;
  };
}

export const requestViewPath = (id: string): string =>
  `purchasing/requests/${encodeURIComponent(id)}`;

/** What a change of the figures of a request comes from. */
export const REQUEST_SCOPES = [
  `documents/${REQUEST_KEY}`,
  'documents/purchaseOrder',
  'documents/purchaseReceipt',
  'documents/purchaseInvoice',
  'documents/stockEntry',
];

/** The requests the new order takes lines from, as the create request names them; a saved draft is linked on save. */
export function requestSources(
  draft: CatalogDraft,
): readonly { readonly type: string; readonly id: string }[] {
  const ids = new Set(
    (draft.lines.items ?? []).flatMap((row) =>
      row.values.materialRequest ? [row.values.materialRequest] : [],
    ),
  );
  return [...ids].map((id) => ({ type: REQUEST_KEY, id }));
}
