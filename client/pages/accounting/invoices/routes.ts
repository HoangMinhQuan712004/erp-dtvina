import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';

import { INVOICE_KINDS, type InvoiceKind } from './kind-defs.js';

/**
 * One invoice kind under its module (docs/design/accounting-ui.md 9): the list, the add form and the invoice's drawer as the
 * list's children. Like the journal and the catalogs, the page opens for whoever may view the document type; the server
 * checks every request on its own. The route names are `<routeName>`, `<routeName>New` and `<routeName>Record`.
 */
function invoiceRoute(
  kind: InvoiceKind,
  pages: {
    readonly list: () => Promise<{ default: () => React.ReactElement }>;
    readonly create: () => Promise<{ default: () => React.ReactElement }>;
    readonly record: () => Promise<{ default: () => React.ReactElement }>;
  },
): AppClientRouteDefinition {
  const title = `${kind.copy}.title`;
  return {
    name: kind.routeName,
    path: kind.path.replace(/^\//u, ''),
    auth: 'required',
    authz: {
      resource: { type: 'composite', id: `doc.${kind.type}` },
      action: 'view',
    },
    navigation: { title, icon: kind.icon },
    breadcrumb: { title },
    componentLoader: pages.list,
    children: [
      {
        name: `${kind.routeName}New`,
        path: 'new',
        presentation: {
          kind: 'drawer',
          title: `${kind.copy}.newTitle.regular`,
        },
        componentLoader: pages.create,
      },
      {
        name: `${kind.routeName}Record`,
        path: ':id',
        presentation: { kind: 'drawer', title },
        componentLoader: pages.record,
      },
    ],
  };
}

export const SALES_INVOICE_ROUTE = invoiceRoute(INVOICE_KINDS.sales, {
  list: () =>
    import('./list-page.js').then((page) => ({
      default: page.SalesInvoiceListPage,
    })),
  create: () =>
    import('./create.js').then((page) => ({
      default: page.SalesInvoiceCreatePage,
    })),
  record: () =>
    import('./record-drawer.js').then((page) => ({
      default: page.SalesInvoiceRecordPage,
    })),
});

export const PURCHASE_INVOICE_ROUTE = invoiceRoute(INVOICE_KINDS.purchase, {
  list: () =>
    import('./list-page.js').then((page) => ({
      default: page.PurchaseInvoiceListPage,
    })),
  create: () =>
    import('./create.js').then((page) => ({
      default: page.PurchaseInvoiceCreatePage,
    })),
  record: () =>
    import('./record-drawer.js').then((page) => ({
      default: page.PurchaseInvoiceRecordPage,
    })),
});
