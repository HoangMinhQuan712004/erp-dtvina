import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { PackageCheck, ShoppingBasket } from 'lucide-react';

import { ORDER_KEY, RECEIPT_KEY } from './config.js';

/**
 * Đơn mua hàng và Phiếu nhận hàng under the Mua hàng module: the list, the add drawer and the record's drawer as the
 * list's children (docs/design/mua-hang-ui.md). The page opens for whoever may view the type.
 */
function purchaseRoute(options: {
  readonly name: string;
  readonly path: string;
  readonly key: string;
  readonly title: string;
  readonly newTitle: string;
  readonly icon: typeof PackageCheck;
  readonly list: NonNullable<AppClientRouteDefinition['componentLoader']>;
  readonly create: NonNullable<AppClientRouteDefinition['componentLoader']>;
  readonly record: NonNullable<AppClientRouteDefinition['componentLoader']>;
}): AppClientRouteDefinition {
  return {
    name: options.name,
    path: options.path,
    auth: 'required',
    authz: {
      resource: { type: 'composite', id: `doc.${options.key}` },
      action: 'view',
    },
    navigation: { title: options.title, icon: options.icon },
    breadcrumb: { title: options.title },
    componentLoader: options.list,
    children: [
      {
        name: `${options.name}New`,
        path: 'new',
        presentation: { kind: 'drawer', title: options.newTitle },
        componentLoader: options.create,
      },
      {
        name: `${options.name}Record`,
        path: ':id',
        presentation: { kind: 'drawer', title: options.title },
        componentLoader: options.record,
      },
    ],
  };
}

export const PURCHASE_ORDER_ROUTE = purchaseRoute({
  name: 'purchaseOrders',
  path: 'purchase-orders',
  key: ORDER_KEY,
  title: 'purchasingScreens.order.title',
  newTitle: 'purchasingScreens.order.newTitle',
  icon: ShoppingBasket,
  list: () =>
    import('./order/list-page.js').then((page) => ({
      default: page.OrderListPage,
    })),
  create: () =>
    import('./order/create.js').then((page) => ({
      default: page.OrderCreatePage,
    })),
  record: () =>
    import('./order/record-drawer.js').then((page) => ({
      default: page.OrderRecordPage,
    })),
});

export const PURCHASE_RECEIPT_ROUTE = purchaseRoute({
  name: 'purchaseReceipts',
  path: 'purchase-receipts',
  key: RECEIPT_KEY,
  title: 'purchasingScreens.receipt.title',
  newTitle: 'purchasingScreens.receipt.newTitle',
  icon: PackageCheck,
  list: () =>
    import('./receipt/list-page.js').then((page) => ({
      default: page.ReceiptListPage,
    })),
  create: () =>
    import('./receipt/create.js').then((page) => ({
      default: page.ReceiptCreatePage,
    })),
  record: () =>
    import('./receipt/record-drawer.js').then((page) => ({
      default: page.ReceiptRecordPage,
    })),
});
