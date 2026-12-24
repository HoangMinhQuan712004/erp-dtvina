import type { AppClientRouteIcon } from '@nocobase/app-client/plugins';

import type { ZoneKey } from './model.js';

/** A place of a module the person may open, as its menu names it. */
export interface Entry {
  readonly to: string;
  readonly title: string;
  readonly icon?: AppClientRouteIcon;
}

/** The pages each module is opened for most, in that order (parts of the address); the rest follow in menu order. */
const USUAL: Record<ZoneKey, readonly string[]> = {
  stock: [
    '/stock/balance',
    '/stock/ledger',
    '/stock/items',
    '/stock/warehouses',
    '/stock/batch-balance',
    '/stock/batch-expiry',
  ],
  sales: [
    '/sales/orders',
    '/sales/sales-invoices',
    '/sales/delivery-notes',
    '/sales/customers',
    '/sales/quotations',
    '/sales/receipts',
  ],
  purchasing: [
    '/purchasing/purchase-orders',
    '/purchasing/purchase-invoices',
    '/purchasing/purchase-receipts',
    '/purchasing/suppliers',
    '/purchasing/payments',
    '/purchasing/material-requests',
  ],
  manufacturing: [
    '/manufacturing/work-orders',
    '/manufacturing/job-cards',
    '/manufacturing/transfers',
    '/manufacturing/entries',
    '/manufacturing/boms',
    '/manufacturing/workstations',
  ],
  assets: ['/fixed-assets/assets', '/fixed-assets/asset-movements'],
};

/** A long book-style name (a ledger "by the circular") goes last. */
const bookish = (title: string): boolean =>
  title.length > 30 || /^(sổ|bảng tổng hợp)/iu.test(title);

/** At most `limit` places: the usual ones first, then the menu's order, the book-style names at the very end. */
export function pickEntries(
  zone: ZoneKey,
  entries: readonly Entry[],
  limit = 6,
): Entry[] {
  const rank = (entry: Entry): number => {
    const at = USUAL[zone].findIndex((part) => entry.to.includes(part));
    return at >= 0 ? at : bookish(entry.title) ? 200 : 100;
  };
  return entries
    .map((entry, order) => ({ entry, order, rank: rank(entry) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

