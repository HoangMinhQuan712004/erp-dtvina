import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { HandCoins } from 'lucide-react';

import { PAYMENT_ROUTE } from '../accounting/payments/routes.js';

/**
 * The money from customers under Bán hàng ("Thu tiền", docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md): the list, the
 * add drawer and the receipt's drawer of `client/pages/sales/receipts/`, in the seller's words. They read `/api/sales/receipts`
 * and `/api/sales/collect/…` and write Kế toán's payment entry, so they open with Kế toán off too. The route names and the page
 * grants are those of the page this one replaces (`salesReceipts`, `salesReceiptsNew`, `salesReceiptsRecord`). They open for
 * whoever may view the payment entry, and the server checks every request.
 */
const NAME = 'salesReceipts';

export const SALES_RECEIPTS_ROUTE: AppClientRouteDefinition = {
  ...PAYMENT_ROUTE,
  name: NAME,
  path: 'receipts',
  navigation: {
    ...PAYMENT_ROUTE.navigation!,
    title: 'sales.payment.listTitle',
  },
  breadcrumb: { title: 'sales.payment.listTitle' },
  componentLoader: () =>
    import('./receipts/list-page.js').then((page) => ({
      default: page.PaymentListPage,
    })),
  children: [
    {
      name: `${NAME}New`,
      path: 'new',
      presentation: { kind: 'drawer', title: 'sales.payment.newTitle' },
      componentLoader: () => import('./receipts/create.js'),
    },
    {
      name: `${NAME}Record`,
      path: ':id',
      presentation: { kind: 'drawer', title: 'sales.payment.listTitle' },
      componentLoader: () =>
        import('./receipts/record-drawer.js').then((page) => ({
          default: page.PaymentRecordPage,
        })),
    },
  ],
};

/** "Công nợ đầu kỳ" of the customers: the accounting tool's table, open with Kế toán off; a child page of the receivables. */
const SALES_OPENING_ROUTE: AppClientRouteDefinition = {
  name: 'salesOpeningDebts',
  path: 'opening-debts',
  presentation: { kind: 'child-page' },
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'sales.settings' },
    action: 'update',
  },
  breadcrumb: { title: 'purchasingPay.payables.openingDebts' },
  componentLoader: () => import('./opening-debts.js'),
  children: [
    {
      name: 'salesOpeningDebtsInvoice',
      path: 'sales-invoices/:id',
      presentation: { kind: 'drawer', title: 'accountingInvoice.sales.title' },
      componentLoader: () =>
        import('../accounting/invoices/record-drawer.js').then((page) => ({
          default: page.SalesInvoiceRecordPage,
        })),
    },
  ],
};

/**
 * "Công nợ phải thu": what customers owe, by week and by how late (mock cong-no). Under `sales.reports`, the item the server
 * checks, and open with Kế toán off.
 */
export const SALES_RECEIVABLES_ROUTE: AppClientRouteDefinition = {
  name: 'salesReceivables',
  path: 'receivables',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'sales.reports' },
    action: 'view',
  },
  navigation: { title: 'salesCollect.payables.title', icon: HandCoins },
  breadcrumb: { title: 'salesCollect.payables.title' },
  componentLoader: () => import('./receivables/page.js'),
  children: [SALES_OPENING_ROUTE],
};
