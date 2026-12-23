import { type useApiClient } from '@nocobase/app-client';

import { operationKey } from '#lib/server-clock';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { numberOf, round } from './model.js';

interface Suggestion {
  readonly itemCode: string;
  readonly picks: readonly { readonly batchNo: string; readonly qty: number }[];
}

/**
 * "Tự lấy lô hết hạn trước" of the short form: a line that names no lot of an item kept by lot takes the lots that expire
 * first as the voucher is saved, split in two where one lot is not enough. A line the lots cannot fill keeps the rest, and the
 * server says so. A read that fails leaves the lines as they are.
 */
export async function withAutoLots(
  api: ReturnType<typeof useApiClient>,
  draft: CatalogDraft,
  tracked: ReadonlySet<string>,
): Promise<CatalogDraft> {
  const rows = draft.lines.items ?? [];
  const warehouseOf = (row: LineDraft): string =>
    row.values.sWarehouse || draft.values.fromWarehouse || '';
  const open = rows.filter(
    (row) =>
      tracked.has(row.values.itemCode ?? '') &&
      !row.values.batchNo &&
      numberOf(row.values.qty) > 0 &&
      warehouseOf(row),
  );
  if (!open.length) return draft;
  const stockQty = (row: LineDraft): number =>
    numberOf(row.values.qty) * (numberOf(row.values.conversionFactor) || 1);
  const picks = new Map<string, { batchNo: string; qty: number }[]>();
  try {
    for (const warehouse of new Set(open.map(warehouseOf))) {
      const wanted = new Map<string, number>();
      for (const row of open)
        if (warehouseOf(row) === warehouse)
          wanted.set(
            row.values.itemCode ?? '',
            (wanted.get(row.values.itemCode ?? '') ?? 0) + stockQty(row),
          );
      const { data } = await api.request<{ data: Suggestion[] }>({
        path: 'stock/batch-expiry/suggest',
        method: 'POST',
        headers: { 'Idempotency-Key': operationKey() },
        json: {
          warehouse,
          lines: [...wanted].map(([itemCode, qty]) => ({ itemCode, qty })),
        },
      });
      for (const one of data)
        picks.set(
          `${warehouse}|${one.itemCode}`,
          one.picks.map((pick) => ({ ...pick })),
        );
    }
  } catch {
    return draft;
  }
  const next: LineDraft[] = [];
  for (const row of rows) {
    const lots = open.includes(row)
      ? picks.get(`${warehouseOf(row)}|${row.values.itemCode ?? ''}`)
      : undefined;
    if (!lots?.length) {
      next.push(row);
      continue;
    }
    const factor = numberOf(row.values.conversionFactor) || 1;
    let need = stockQty(row);
    let part = 0;
    const push = (qty: number, batchNo: string): void => {
      next.push({
        ...row,
        key: part ? `${row.key}-lot-${part}` : row.key,
        values: { ...row.values, batchNo, qty: String(round(qty / factor)) },
      });
      part += 1;
    };
    while (need > 1e-9 && lots.length) {
      const lot = lots[0];
      const take = Math.min(need, lot.qty);
      push(take, lot.batchNo);
      need -= take;
      lot.qty -= take;
      if (lot.qty <= 1e-9) lots.shift();
    }
    if (need > 1e-9) push(need, '');
  }
  return { ...draft, lines: { ...draft.lines, items: next } };
}
