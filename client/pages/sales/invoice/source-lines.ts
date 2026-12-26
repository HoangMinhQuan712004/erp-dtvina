import { useListData } from '#hooks/use-list-data';

import {
  headDiscount,
  lineDiscount,
  type SourceHeadDiscount,
  type SourceLineDiscount,
} from '#lib/source-discount';
import type { HeadTax } from '#lib/source-tax';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';

/**
 * The delivery notes and the orders of a customer that still have something to bill, and the rows a new sales invoice takes from them
 * (docs/design/ban-hang-fields/dot-3-hoa-don.md 2): the answer of `GET /api/sales/invoiceSources`.
 */
export interface SourceLine extends SourceLineDiscount {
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
  readonly headTax?: HeadTax | null;
  readonly orderId?: string | null;
  readonly orderLineId?: string | null;
}

export interface SourceDocument extends SourceHeadDiscount {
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
  /** The order the address names is closed or on hold: only what it delivered is offered. */
  readonly stopped?: { readonly number: string; readonly status: string };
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
        ...lineDiscount(line),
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

const numberOf = (text: string | undefined): number => Number(text) || 0;

/**
 * The rows of an order less what rows of its delivery notes already bill (the order's line counts the goods a note
 * delivered as still to bill). Rows just added give way to the notes held or added; rows held give way to the notes added now.
 */
export function withoutDelivered(
  held: readonly LineDraft[],
  added: readonly LineDraft[],
): { readonly held: LineDraft[]; readonly added: LineDraft[] } {
  const covered = (rows: readonly LineDraft[]) => {
    const found = new Map<string, number>();
    for (const { values } of rows)
      if (values.dnDetail && values.soDetail)
        found.set(
          values.soDetail,
          (found.get(values.soDetail) ?? 0) +
            numberOf(values.qty) * (numberOf(values.conversionFactor) || 1),
        );
    return found;
  };
  const less = (
    rows: readonly LineDraft[],
    notes: Map<string, number>,
  ): LineDraft[] =>
    rows.flatMap((row) => {
      const { soDetail, dnDetail } = row.values;
      const goods = soDetail && !dnDetail ? notes.get(soDetail) : undefined;
      if (!goods) return [row];
      const factor = numberOf(row.values.conversionFactor) || 1;
      const qty = numberOf(row.values.qty);
      const used = Math.min(goods, qty * factor);
      notes.set(soDetail, goods - used);
      const left = Math.round((qty - used / factor) * 1e6) / 1e6;
      return left > 0
        ? [{ ...row, values: { ...row.values, qty: String(left) } }]
        : [];
    });
  const pool = covered([...held, ...added]);
  const fresh = less(added, pool);
  // The order rows held before give up only what the newly added notes bill.
  return { held: less(held, covered(added)), added: fresh };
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
  const before = (draft.lines.items ?? []).filter((row) => row.values.itemCode);
  const taken = new Set(before.map((row) => row.key));
  // A note's goods are goods of its order: what a note's row bills is not billed again by the order's own row.
  const { held, added } = withoutDelivered(
    before,
    linesFrom(picked).filter((row) => !taken.has(row.key)),
  );
  const first = picked[0];
  const delivered = picked.some((one) => one.kind === 'deliveryNote');
  return {
    ...draft,
    values: {
      ...draft.values,
      ...customer,
      ...headDiscount(draft.values, first),
      ...(first?.currency ? { currency: first.currency } : {}),
      ...(delivered ? { updateStock: 'false', setWarehouse: '' } : {}),
    },
    lines: {
      ...draft.lines,
      items: [...held, ...added],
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
