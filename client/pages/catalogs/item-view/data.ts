import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageBundle } from '#components/record-page/model';

import type {
  OverviewMovement,
  OverviewWarehouse,
} from '../../../../server/stock/item-overview.js';
import type { ItemPrice } from '../../../../server/stock/item-prices.js';
import type { ItemPanel } from '../../stock/data.js';

export type { OverviewMovement, OverviewWarehouse };

export interface Overview {
  readonly panel: ItemPanel;
  readonly warehouses: readonly OverviewWarehouse[];
  readonly recent: readonly OverviewMovement[];
  /** `null` without the item's "price" group. */
  readonly prices: {
    readonly buying: ItemPrice;
    readonly selling: ItemPrice;
  } | null;
}

/**
 * What the one read of the screen answers (`GET stock/items/:id/page`): the record page's bundle and everything the
 * opening screen would otherwise ask for.
 */
export interface ItemPageBundle extends RecordPageBundle {
  readonly description: DocumentTypeDescription;
  readonly overview: Overview;
  readonly priceLists: {
    readonly total: number;
    readonly capped: boolean;
  } | null;
}

export const itemPagePath = (id: string): string =>
  `stock/items/${encodeURIComponent(id)}/page`;

export type PriceEdits = Partial<Record<'buying' | 'selling', string>>;

/** The prices typed that differ from the stored ones, as the request writes them. */
export function priceChanges(
  prices: Overview['prices'] | undefined,
  edits: PriceEdits,
): Partial<Record<'buying' | 'selling', number | null>> {
  const out: Partial<Record<'buying' | 'selling', number | null>> = {};
  for (const side of ['buying', 'selling'] as const) {
    const typed = edits[side];
    if (typed === undefined || !prices) continue;
    const next = typed.trim() === '' ? null : Number(typed);
    if (next !== null && !Number.isFinite(next)) continue;
    if (next !== prices[side].price) out[side] = next;
  }
  return out;
}
