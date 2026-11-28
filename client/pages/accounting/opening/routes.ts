import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { FilePlus2 } from 'lucide-react';

const title = 'accountingOpening.title';

/**
 * "Công nợ đầu kỳ" under the accounting module (docs/design/accounting-ui.md 7.5, 9): the opening invoice tool, a page of its own
 * and no document. It needs the settings item `accounting.openingInvoices` (create) and nothing more; the server checks the same
 * item on every request. The invoices it has made open as drawers over the page (children `…SalesInvoice`, `…PurchaseInvoice`),
 * so the person comes back to the table, and what is still in it, when they close one.
 */
export const OPENING_ROUTE: AppClientRouteDefinition = {
  name: 'accountingOpeningInvoices',
  path: 'opening-invoices',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'accounting.openingInvoices' },
    action: 'create',
  },
  navigation: { title, icon: FilePlus2 },
  breadcrumb: { title },
  componentLoader: () =>
    import('./page.js').then((page) => ({ default: page.OpeningInvoicesPage })),
  children: [
    {
      name: 'accountingOpeningInvoicesSalesInvoice',
      path: 'sales-invoices/:id',
      presentation: { kind: 'drawer', title: 'accountingInvoice.sales.title' },
      componentLoader: () =>
        import('../invoices/record-drawer.js').then((page) => ({
          default: page.SalesInvoiceRecordPage,
        })),
    },
    {
      name: 'accountingOpeningInvoicesPurchaseInvoice',
      path: 'purchase-invoices/:id',
      presentation: {
        kind: 'drawer',
        title: 'accountingInvoice.purchase.title',
      },
      componentLoader: () =>
        import('../invoices/record-drawer.js').then((page) => ({
          default: page.PurchaseInvoiceRecordPage,
        })),
    },
  ],
};
