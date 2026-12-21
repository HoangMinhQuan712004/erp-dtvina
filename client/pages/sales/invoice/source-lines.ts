import { useListData } from '#hooks/use-list-data';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';

/**
 * The delivery notes and the orders of a customer that still have something to bill, and the rows a new sales invoice takes from them
 * (docs/design/ban-hang-fields/dot-3-hoa-don.md 2): the answer of `GET /api/sales/invoiceSources`.
 */
export interface SourceLine {
  readonly id: string;
  readonly itemCode: string;
  readonly itemName?: string;
  readonly uom: string;
  readonly conversionFactor: number;
  /** What is left to bill. */
  readonly qty: number;
  readonly rate: number;
  readonly warehouse?: string | null;
  readonly itemTaxTemplate?: string | null;
  readonly orderId?: string | null;
  readonly orderLineId?: string | null;
}

export interface SourceDocument {
  readonly kind: 'deliveryNote' | 'salesOrder';
  readonly id: string;
  readonly customer?: string;
  readonly number: string;
  readonly date?: string | null;
  readonly currency?: string | null;
  readonly taxesAndCharges?: string | null;
  readonly lines: readonly SourceLine[];
}

export interface Sources {
  readonly notes: readonly SourceDocument[];
  readonly orders: readonly SourceDocument[];
}

export const textOf = (value: unknown): string =>
  typeof value === 'number' ? String(value) : ((value as string | null) ?? '');

/** The rows an invoice takes from the chosen notes and orders, each tied to the line it bills (the server finds the rest). */
export function linesFrom(picked: readonly SourceDocument[]): LineDraft[] {
  return picked.flatMap((document) =>
    document.lines.map((line): LineDraft => ({
      key: `src-${line.id}`,
      values: {
        itemCode: line.itemCode,
        itemName: line.itemName ?? '',
        uom: line.uom,
        conversionFactor: textOf(line.conversionFactor || 1),
        qty: textOf(line.qty),
        rate: textOf(line.rate),
        itemTaxTemplate: textOf(line.itemTaxTemplate),
        ...(document.kind === 'deliveryNote'
          ? {
              deliveryNote: document.id,
              dnDetail: line.id,
              salesOrder: textOf(line.orderId),
              soDetail: textOf(line.orderLineId),
            }
          : { salesOrder: document.id, soDetail: line.id }),
      },
    })),
  );
}

/**
 * The draft with the chosen sources taken in: their rows replace empty rows, and the goods are not taken out of the warehouse again when
 * a note delivered them.
 */
export function withSources(
  draft: CatalogDraft,
  customer: Readonly<Record<string, string>>,
  picked: readonly SourceDocument[],
): CatalogDraft {
  const added = linesFrom(picked);
  const held = (draft.lines.items ?? []).filter((row) => row.values.itemCode);
  const taken = new Set(held.map((row) => row.key));
  const first = picked[0];
  const delivered = picked.some((one) => one.kind === 'deliveryNote');
  return {
    ...draft,
    values: {
      ...draft.values,
      ...customer,
      ...(first?.currency ? { currency: first.currency } : {}),
      ...(delivered ? { updateStock: 'false', setWarehouse: '' } : {}),
    },
    lines: {
      ...draft.lines,
      items: [...held, ...added.filter((row) => !taken.has(row.key))],
    },
  };
}

/** What of a customer's notes and orders no invoice took. */
export function useCustomerSources(
  query: string,
  active = true,
): Sources | undefined {
  const read = useListData<{ data: Sources }>(`sales/invoiceSources?${query}`, {
    active: active && Boolean(query),
  });
  return query && active ? read.data?.data : undefined;
}
