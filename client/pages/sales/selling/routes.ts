import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { ClipboardList, FileText, Truck } from 'lucide-react';

import { registerCreateMenuEntry } from '#lib/create-menu';

import {
  DELIVERY_KEY,
  DELIVERY_PATH,
  FROM_ORDER_PARAM,
  ORDER_KEY,
  QUOTATION_KEY,
} from './config.js';

/**
 * Báo giá and Đơn bán hàng under the Bán hàng module: the list, the add drawer and the record's drawer as the list's children
 * (docs/design/mockups/ban-hang/bao-gia.html, don-ban.html). The page opens for whoever may view the type; the switches
 * `salesQuotes` and `salesOrdering` close them (features/manifest.ts).
 */
function sellingRoute(options: {
  readonly name: string;
  readonly path: string;
  readonly key: string;
  readonly title: string;
  readonly newTitle: string;
  readonly icon: typeof FileText;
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

export const SALES_QUOTATION_ROUTE = sellingRoute({
  name: 'salesQuotations',
  path: 'quotations',
  key: QUOTATION_KEY,
  title: 'sales.screens.quotation.title',
  newTitle: 'sales.screens.quotation.newTitle',
  icon: FileText,
  list: () =>
    import('./list-page.js').then((page) => ({
      default: page.QuotationListPage,
    })),
  create: () =>
    import('./create.js').then((page) => ({
      default: page.QuotationCreatePage,
    })),
  record: () =>
    import('./record-drawer.js').then((page) => ({
      default: page.QuotationRecordPage,
    })),
});

export const SALES_ORDER_ROUTE = sellingRoute({
  name: 'salesOrders',
  path: 'orders',
  key: ORDER_KEY,
  title: 'sales.screens.order.title',
  newTitle: 'sales.screens.order.newTitle',
  icon: ClipboardList,
  list: () =>
    import('./list-page.js').then((page) => ({ default: page.OrderListPage })),
  create: () =>
    import('./create.js').then((page) => ({ default: page.OrderCreatePage })),
  record: () =>
    import('./record-drawer.js').then((page) => ({
      default: page.OrderRecordPage,
    })),
});

export const SALES_DELIVERY_ROUTE = sellingRoute({
  name: 'salesDeliveryNotes',
  path: 'delivery-notes',
  key: DELIVERY_KEY,
  title: 'sales.screens.delivery.title',
  newTitle: 'sales.screens.delivery.newTitle',
  icon: Truck,
  list: () =>
    import('./list-page.js').then((page) => ({
      default: page.DeliveryListPage,
    })),
  create: () =>
    import('./create.js').then((page) => ({
      default: page.DeliveryCreatePage,
    })),
  record: () =>
    import('./record-drawer.js').then((page) => ({
      default: page.DeliveryRecordPage,
    })),
});

// "Tạo ▾ → Phiếu giao hàng" on a confirmed order that still has goods to deliver (the extension point is `#lib/create-menu`).
registerCreateMenuEntry({
  key: 'deliveryNote',
  from: ORDER_KEY,
  creates: DELIVERY_KEY,
  feature: 'stock',
  label: 'sales.screens.delivery.makeFromOrder',
  visible: (record) =>
    ['approved', 'active'].includes(String(record.status)) &&
    record.skipDeliveryNote !== true &&
    Number(record.progressDelivered ?? 0) < 100,
  to: (record) =>
    `${DELIVERY_PATH}/new?${FROM_ORDER_PARAM}=${ORDER_KEY}:${encodeURIComponent(String(record.id))}`,
});

// "Tạo ▾ → Hoá đơn bán hàng" on a confirmed order that still has goods to invoice, and on an approved delivery note not yet invoiced in
// full (docs/design/ban-hang-fields/dot-3-hoa-don.md 2; the new invoice reads `?source=<type>:<id>`, `pages/sales/invoice/sources.tsx`).
const SALES_INVOICE_PATH = '/sales/sales-invoices';
registerCreateMenuEntry({
  key: 'salesInvoice',
  from: ORDER_KEY,
  creates: 'salesInvoice',
  label: 'sales.screens.invoice.makeFromOrder',
  visible: (record) =>
    ['approved', 'active'].includes(String(record.status)) &&
    Number(record.progressInvoiced ?? 0) < 100,
  to: (record) =>
    `${SALES_INVOICE_PATH}/new?source=${ORDER_KEY}:${encodeURIComponent(String(record.id))}`,
});
registerCreateMenuEntry({
  key: 'salesInvoice',
  from: DELIVERY_KEY,
  creates: 'salesInvoice',
  label: 'sales.screens.invoice.makeFromNote',
  visible: (record) =>
    ['approved', 'active', 'completed'].includes(String(record.status)) &&
    record.isReturn !== true &&
    Number(record.progressInvoiced ?? 0) < 100,
  to: (record) =>
    `${SALES_INVOICE_PATH}/new?source=${DELIVERY_KEY}:${encodeURIComponent(String(record.id))}`,
});
