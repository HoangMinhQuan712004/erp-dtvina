import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';

import {
  CLOSING_ICON,
  CLOSING_KEY,
  CLOSING_PATH,
  CLOSING_ROUTE_NAME,
} from './config.js';

const title = 'accountingClosing.title';

/**
 * The period closing voucher under the accounting module: its list, the add form and the voucher's drawer as the list's
 * children. Like the journal, the page opens for whoever may view the document type; the server checks every request.
 */
export const CLOSING_ROUTE: AppClientRouteDefinition = {
  name: CLOSING_ROUTE_NAME,
  path: CLOSING_PATH.replace(/^\//u, ''),
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${CLOSING_KEY}` },
    action: 'view',
  },
  navigation: { title, icon: CLOSING_ICON },
  breadcrumb: { title },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({
      default: page.ClosingListPage,
    })),
  children: [
    {
      name: `${CLOSING_ROUTE_NAME}New`,
      path: 'new',
      presentation: { kind: 'drawer', title: 'accountingClosing.newTitle' },
      componentLoader: () =>
        import('./create.js').then((page) => ({
          default: page.ClosingCreatePage,
        })),
    },
    {
      name: `${CLOSING_ROUTE_NAME}Record`,
      path: ':id',
      presentation: { kind: 'drawer', title },
      componentLoader: () =>
        import('./record-drawer.js').then((page) => ({
          default: page.ClosingRecordPage,
        })),
    },
  ],
};
