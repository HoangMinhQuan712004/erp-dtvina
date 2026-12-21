import { useListData } from '#hooks/use-list-data';

/** The shapes of `GET /api/stock/variants/:id/grid` and `.../report` (server/stock/variant-views.ts). */
export interface GridAttribute {
  readonly id: string;
  readonly name: string;
  readonly numeric: boolean;
  readonly fromRange: number | null;
  readonly toRange: number | null;
  readonly increment: number | null;
  readonly values: readonly { readonly value: string; readonly abbr: string }[];
}

export interface GridVariant {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly active: boolean;
  readonly attributes: Readonly<Record<string, string>>;
  readonly stockQty: number;
  readonly issuedQty: number;
  readonly coverDays: number | null;
}

export interface VariantGrid {
  readonly template: {
    readonly id: string;
    readonly code: string | null;
    readonly name: string;
    readonly stockUom: string | null;
    readonly stockUomName: string | null;
    readonly itemGroup: string | null;
    readonly itemGroupName: string | null;
  };
  readonly attributes: readonly GridAttribute[];
  readonly variants: readonly GridVariant[];
  readonly today: string;
}

export interface VariantReportRow {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly itemGroupName: string | null;
  readonly stockUomName: string | null;
  readonly parent: string | null;
  readonly attributes: Readonly<Record<string, string>>;
  readonly stockQty: number;
  readonly issuedQty: number;
  readonly coverDays: number | null;
  readonly avgRate: number | null;
}

export interface VariantReport {
  /** `false`: the caller lacks the item's group "Giá và chi phí"; `avgRate` is empty and the column is not drawn. */
  readonly priced?: boolean;
  readonly attributes: readonly {
    readonly id: string;
    readonly name: string;
  }[];
  readonly rows: readonly VariantReportRow[];
}

export const GRID_SCOPES = ['stock/variants', 'documents/item'] as const;

export function useVariantGrid(
  id: string,
  active: boolean,
): ReturnType<typeof useListData<{ data: VariantGrid | null }>> {
  return useListData<{ data: VariantGrid | null }>(
    `stock/variants/${encodeURIComponent(id)}/grid`,
    { active: active && id !== '', scopes: [...GRID_SCOPES] },
  );
}

/** The codes the next `count` variants would take from the numbering page: read only, the counter is not raised. */
export function useVariantCodes(
  id: string,
  count: number,
  active: boolean,
): ReturnType<typeof useListData<{ data: { codes: readonly string[] } }>> {
  return useListData<{ data: { codes: readonly string[] } }>(
    `stock/variants/${encodeURIComponent(id)}/codes?count=${Math.max(1, Math.min(count, 60))}`,
    { active: active && id !== '' && count > 0, keepPreviousData: true },
  );
}

export function useVariantReport(
  query: string,
): ReturnType<typeof useListData<{ data: VariantReport }>> {
  return useListData<{ data: VariantReport }>(
    `stock/variants/report${query ? `?${query}` : ''}`,
    { keepPreviousData: true, scopes: [...GRID_SCOPES] },
  );
}
