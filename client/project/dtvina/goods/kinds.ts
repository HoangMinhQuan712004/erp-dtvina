import type { AppClientRouteIcon } from '@nocobase/app-client/plugins';
import { PackageCheck, PackageMinus } from 'lucide-react';

import {
  ISSUE_KEY,
  RECEIPT_KEY,
  SLIP_PATHS,
  type SlipType,
} from '../slip-paths.js';

/** Where the two goods slips differ on screen; the pages and the form are one (`form.tsx`, `create.tsx`, `record.tsx`, `list.tsx`). */
export interface SlipKind {
  readonly key: SlipType;
  readonly path: string;
  readonly icon: AppClientRouteIcon;
  /** `dtvGoods.<words>`. */
  readonly words: 'receipt' | 'issue';
  readonly order: 'purchaseOrder' | 'salesOrder';
  readonly orderPath: string;
  readonly orderId: 'purchaseOrderId' | 'salesOrderId';
  readonly orderLineId: 'purchaseOrderItemId' | 'salesOrderItemId';
  readonly party: 'supplierId' | 'customerId';
  readonly partyCatalog: 'supplier' | 'customer';
  /** Goods go out: the stock of the warehouse is said beside the quantity. */
  readonly out: boolean;
}

export const RECEIPT_KIND: SlipKind = {
  key: RECEIPT_KEY,
  path: SLIP_PATHS[RECEIPT_KEY],
  icon: PackageCheck,
  words: 'receipt',
  order: 'purchaseOrder',
  orderPath: '/purchasing/purchase-orders',
  orderId: 'purchaseOrderId',
  orderLineId: 'purchaseOrderItemId',
  party: 'supplierId',
  partyCatalog: 'supplier',
  out: false,
};

export const ISSUE_KIND: SlipKind = {
  key: ISSUE_KEY,
  path: SLIP_PATHS[ISSUE_KEY],
  icon: PackageMinus,
  words: 'issue',
  order: 'salesOrder',
  orderPath: '/sales/orders',
  orderId: 'salesOrderId',
  orderLineId: 'salesOrderItemId',
  party: 'customerId',
  partyCatalog: 'customer',
  out: true,
};
