import { lazy } from 'react';

import {
  registerCreateMenuEntry,
  type CreateMenuEntry,
} from '#lib/create-menu';

import { ISSUE_KEY, SLIP_PATHS } from './slip-paths.js';

/**
 * The main button and "Tạo ▾" of a sales order (`client/pages/sales/selling/record-drawer.tsx`) name the order's next step by
 * the core's own keys, and ask for a right an administrator always holds. So under those keys the slip takes the place of the
 * delivery note, and nothing takes that of the invoice, which comes with the goods. The request for materials keeps the core's key
 * and conditions with a box of ours, which says what it asks for and why (`order/materials-dialog.tsx`).
 */
const ENTRIES: readonly CreateMenuEntry[] = [
  {
    key: 'deliveryNote',
    from: 'salesOrder',
    creates: ISSUE_KEY,
    feature: 'dtvGoods',
    label: 'dtvOrder.ship',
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
  {
    key: 'rawMaterial',
    from: 'salesOrder',
    creates: 'materialRequest',
    feature: 'manufacturing',
    label: 'dtvOrder.menu.rawMaterial',
    visible: (record) =>
      ['approved', 'active'].includes(String(record.status)) &&
      record.skipDeliveryNote !== true,
    dialog: lazy(() => import('./order/materials-dialog.js')),
  },
];

export function registerSlipEntries(): void {
  for (const entry of ENTRIES) registerCreateMenuEntry(entry);
}
