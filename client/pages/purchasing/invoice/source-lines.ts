import { useListData } from '#hooks/use-list-data';

import {
  headDiscount,
  lineDiscount,
  type SourceHeadDiscount,
  type SourceLineDiscount,
} from '#lib/source-discount';
import type { HeadTax } from '#lib/source-tax';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';

export interface SourceLine extends SourceLineDiscount {
  readonly id: string;
  readonly itemCode: string;
  readonly itemName?: string;
  readonly uom: string;
  readonly conversionFactor: number;
  readonly qty: number;
  readonly rate?: number;
  readonly orderId?: string | null;
  readonly orderLineId?: string | null;
  readonly itemTaxTemplate?: string | null;
  readonly headTax?: HeadTax | null;
}

export interface SourceDocument extends SourceHeadDiscount {
  readonly id: string;
  readonly number: string;
  readonly postingDate?: string;
  readonly transactionDate?: string;
  readonly currency: string;
  readonly taxesAndCharges?: string | null;
  readonly lines: readonly SourceLine[];
}

export interface Sources {
  readonly receipts: readonly SourceDocument[];
  readonly orders: readonly SourceDocument[];
}

export interface Picked {
  readonly kind: 'receipt' | 'order';
  readonly document: SourceDocument;
}

export const textOf = (value: unknown): string =>
  typeof value === 'number' ? String(value) : ((value as string | null) ?? '');

/** The rows an invoice takes from the chosen receipts and orders, each linked to the row it came from. */
export function linesFrom(picked: readonly Picked[]): LineDraft[] {
  return picked.flatMap(({ kind, document }) =>
    document.lines.map((line): LineDraft => ({
      key: `src-${line.id}`,
      values: {
        itemCode: line.itemCode,
        itemName: line.itemName ?? '',
        uom: line.uom,
        conversionFactor: textOf(line.conversionFactor || 1),
        qty: textOf(line.qty),
        rate: textOf(line.rate),
        ...lineDiscount(line),
        itemTaxTemplate: textOf(line.itemTaxTemplate),
        ...(kind === 'receipt'
          ? {
              purchaseReceipt: document.id,
              purchaseReceiptItem: line.id,
              purchaseOrder: textOf(line.orderId),
              purchaseOrderItem: textOf(line.orderLineId),
            }
          : { purchaseOrder: document.id, purchaseOrderItem: line.id }),
      },
    })),
  );
}

/**
 * The draft with the chosen sources taken in: their rows replace empty rows, goods do not enter stock a second time and
 * what was paid ahead comes off.
 */
export function withSources(
  draft: CatalogDraft,
  supplier: Readonly<Record<string, string>>,
  picked: readonly Picked[],
): CatalogDraft {
  const added = linesFrom(picked);
  const held = (draft.lines.items ?? []).filter((row) => row.values.itemCode);
  const taken = new Set(held.map((row) => row.key));
  const first = picked[0]?.document;
  return {
    ...draft,
    values: {
      ...draft.values,
      ...supplier,
      ...headDiscount(draft.values, first),
      ...(first?.currency ? { currency: first.currency } : {}),
      updateStock: 'false',
      setWarehouse: '',
      allocateAdvancesAutomatically: 'true',
      onlyIncludeAllocatedPayments: 'true',
    },
    lines: {
      ...draft.lines,
      items: [...held, ...added.filter((row) => !taken.has(row.key))],
    },
  };
}

/** What of a supplier's receipts and orders no invoice took. */
export function useSupplierSources(supplier: string): Sources | undefined {
  const read = useListData<{ data: Sources }>(
    `purchasing/invoices/sources?supplier=${encodeURIComponent(supplier)}`,
    { active: Boolean(supplier) },
  );
  return supplier ? read.data?.data : undefined;
}

/**
 * What a new purchase invoice is made from: `?receipt=<id>[,<id>]`, `?order=<id>`, or
 * `?source=purchaseReceipt:<id>` / `purchaseOrder:<id>`, which is what a work item and "Tạo ▾" write.
 */
export function addressSources(params: URLSearchParams): {
  readonly receipts: string[];
  readonly order: string;
} {
  const [type, from = ''] = (params.get('source') ?? '').split(':');
  const receipts =
    params.get('receipt') ?? (type === 'purchaseReceipt' ? from : '');
  return {
    receipts: receipts.split(',').filter(Boolean),
    order: params.get('order') ?? (type === 'purchaseOrder' ? from : ''),
  };
}
