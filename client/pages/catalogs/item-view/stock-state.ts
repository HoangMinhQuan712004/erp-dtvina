import type { OverviewWarehouse } from './data.js';

/** What the store itself says (#312): nothing on the way or asked for makes it better. */
export function stockState(
  row: Pick<OverviewWarehouse, 'qty' | 'level'>,
): 'out' | 'low' | 'enough' {
  if (!(row.qty > 0)) return 'out';
  return row.qty < (row.level ?? 0) ? 'low' : 'enough';
}

export const STOCK_STATE_TONE = {
  out: 'text-destructive',
  low: 'text-(--status-warning)',
  enough: 'text-tone-green-foreground',
} as const;
