import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import {
  Banknote,
  ClipboardList,
  HandCoins,
  PackageCheck,
  ShoppingBasket,
  Split,
  Undo2,
} from 'lucide-react';

import { ORDER_KEY, RECEIPT_KEY } from './config.js';
import { PAYMENT_ENTRY } from './pay/model.js';
import { REQUEST_KEY } from './request/model.js';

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

/** Yêu cầu vật tư: the first step of buying; closed with its switch (features/manifest.ts). */
export const MATERIAL_REQUEST_ROUTE = purchaseRoute({
  name: 'materialRequests',
  path: 'material-requests',
  key: REQUEST_KEY,
  title: 'purchasingScreens.request.title',
  newTitle: 'purchasingScreens.request.newTitle',
  icon: ClipboardList,
  list: () =>
    import('./request/list-page.js').then((page) => ({
      default: page.RequestListPage,
    })),
  create: () =>
    import('./request/create.js').then((page) => ({
      default: page.RequestCreatePage,
    })),
  record: () =>
    import('./request/record-drawer.js').then((page) => ({
      default: page.RequestRecordPage,
    })),
});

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

/** "Chi phí mua hàng": a cost of buying (freight, handling) shared into the goods already received; closed with its switch. */
export const PURCHASE_LANDED_ROUTE: AppClientRouteDefinition = purchaseRoute({
  name: 'purchasingLanded',
  path: 'landed-costs',
  key: 'landedCostVoucher',
  title: 'purchasingLanded.title',
  newTitle: 'purchasingLanded.newTitle',
  icon: Split,
  list: () =>
    import('./landed/list-page.js').then((page) => ({
      default: page.LandedListPage,
    })),
  create: () =>
    import('./landed/create.js').then((page) => ({
      default: page.LandedCreatePage,
    })),
  record: () =>
    import('./landed/record-drawer.js').then((page) => ({
      default: page.LandedRecordPage,
    })),
});

export const PURCHASE_PAYMENT_ROUTE = purchaseRoute({
  name: 'purchasingPayments',
  path: 'payments',
  key: PAYMENT_ENTRY,
  title: 'purchasingPay.title',
  newTitle: 'purchasingPay.newTitle',
  icon: Banknote,
  list: () =>
    import('./pay/list-page.js').then((page) => ({
      default: page.PaymentListPage,
    })),
  create: () => import('./pay/create.js'),
  record: () =>
    import('./pay/record-drawer.js').then((page) => ({
      default: page.PaymentRecordPage,
    })),
});

/**
 * "Trả lại hàng mua": the returns of receipts and of invoices in one list. A return is a receipt or an invoice, so the
 * record's address says which; closed with its switch (features/manifest.ts).
 */
export const PURCHASE_RETURN_ROUTE: AppClientRouteDefinition = {
  name: 'purchasingReturns',
  path: 'returns',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.purchaseReceipt' },
    action: 'view',
  },
  navigation: { title: 'purchasingReturns.title', icon: Undo2 },
  breadcrumb: { title: 'purchasingReturns.title' },
  componentLoader: () =>
    import('./return/list-page.js').then((page) => ({
      default: page.ReturnListPage,
    })),
  children: [
    {
      name: 'purchasingReturnsNew',
      path: 'new',
      presentation: { kind: 'drawer', title: 'purchasingReturns.newTitle' },
      componentLoader: () =>
        import('./return/create.js').then((page) => ({
          default: page.ReturnCreatePage,
        })),
    },
    {
      name: 'purchasingReturnsRecord',
      path: ':type/:id',
      presentation: { kind: 'drawer', title: 'purchasingReturns.title' },
      componentLoader: () =>
        import('./return/record-drawer.js').then((page) => ({
          default: page.ReturnRecordPage,
        })),
    },
  ],
};

export { PURCHASE_REQUEST_ROUTE } from '../accounting/payment-request/routes.js';

/** "Công nợ đầu kỳ" of the suppliers: the accounting tool's table, open with Kế toán off; a child page of the payables. */
const PURCHASE_OPENING_ROUTE: AppClientRouteDefinition = {
  name: 'purchasingOpeningDebts',
  path: 'opening-debts',
  presentation: { kind: 'child-page' },
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'purchasing.settings' },
    action: 'update',
  },
  breadcrumb: { title: 'purchasingPay.payables.openingDebts' },
  componentLoader: () => import('./opening-debts.js'),
  children: [
    {
      name: 'purchasingOpeningDebtsInvoice',
      path: 'purchase-invoices/:id',
      presentation: {
        kind: 'drawer',
        title: 'accountingInvoice.purchase.title',
      },
      componentLoader: () =>
        import('../accounting/invoices/record-drawer.js').then((page) => ({
          default: page.PurchaseInvoiceRecordPage,
        })),
    },
  ],
};

/** Công nợ phải trả, with the entry of the debts of before the system as its child. */
export const PURCHASE_PAYABLES_ROUTE: AppClientRouteDefinition = {
  name: 'purchasingPayables',
  path: 'payables',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'purchasing.reports' },
    action: 'view',
  },
  navigation: { title: 'purchasingPay.payables.title', icon: HandCoins },
  breadcrumb: { title: 'purchasingPay.payables.title' },
  componentLoader: () => import('./payables/page.js'),
  children: [PURCHASE_OPENING_ROUTE],
};
