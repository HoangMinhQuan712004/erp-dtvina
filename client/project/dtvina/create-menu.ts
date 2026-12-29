import {
  registerCreateMenuEntry,
  type CreateMenuEntry,
} from '#lib/create-menu';

import { ISSUE_KEY, SLIP_PATHS } from './slip-paths.js';

/**
 * The main button and "Tạo ▾" of a sales order (`client/pages/sales/selling/record-drawer.tsx`) name the order's next step by
 * the core's own keys, and ask for a right an administrator always holds. So under those keys the slip takes the place of the
 * delivery note, and nothing takes that of the invoice, which comes with the goods.
 */
const ENTRIES: readonly CreateMenuEntry[] = [
  {
    key: 'deliveryNote',
    from: 'salesOrder',
    creates: ISSUE_KEY,
    feature: 'dtvGoods',
    label: 'dtvGoods.issue.make',
    visible: (record) =>
      ['approved', 'active'].includes(String(record.status)) &&
      Number(record.progressDelivered ?? 0) < 100,
    to: (record) =>
      `${SLIP_PATHS[ISSUE_KEY]}/new?source=salesOrder:${encodeURIComponent(String(record.id))}`,
  },
  {
    key: 'salesInvoice',
    from: 'salesOrder',
    creates: 'salesInvoice',
    label: 'dtvGoods.issue.make',
    visible: () => false,
  },
];

export function registerSlipEntries(): void {
  for (const entry of ENTRIES) registerCreateMenuEntry(entry);
}
