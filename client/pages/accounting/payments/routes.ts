import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';

import {
  PAYMENT_ICON,
  PAYMENT_PATH,
  PAYMENT_ROUTE_NAME,
  PAYMENT_TYPE,
} from './kind-defs.js';

const title = 'accountingPayment.title';

/**
 * The payment entry under the accounting module (docs/design/accounting-ui.md 6, 9): its list, the add form and the entry's
 * drawer as the list's children. Like the journal and the invoices, the page opens for whoever may view the document type; the
 * server checks every request on its own.
 */
export const PAYMENT_ROUTE: AppClientRouteDefinition = {
  name: PAYMENT_ROUTE_NAME,
  path: PAYMENT_PATH.replace(/^\//u, ''),
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${PAYMENT_TYPE}` },
    action: 'view',
  },
  navigation: { title, icon: PAYMENT_ICON },
  breadcrumb: { title },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({
      default: page.PaymentListPage,
    })),
  children: [
    {
      name: `${PAYMENT_ROUTE_NAME}New`,
      path: 'new',
      presentation: { kind: 'drawer', title: 'accountingPayment.newTitle' },
      componentLoader: () =>
        import('./create.js').then((page) => ({
          default: page.PaymentCreatePage,
        })),
    },
    {
      name: `${PAYMENT_ROUTE_NAME}Record`,
      path: ':id',
      presentation: { kind: 'drawer', title },
      componentLoader: () =>
        import('./record-drawer.js').then((page) => ({
          default: page.PaymentRecordPage,
        })),
    },
  ],
};
