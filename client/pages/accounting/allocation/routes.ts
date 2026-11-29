import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';

import {
  ALLOCATION_ICON,
  ALLOCATION_KEY,
  ALLOCATION_PATH,
  ALLOCATION_ROUTE_NAME,
} from './config.js';

const title = 'accounting.costCenterAllocation.title';

/**
 * The cost centre allocation: its list, the add form and the allocation's drawer as the list's children. Like the closing
 * voucher, the page opens for whoever may view the document type; the server checks every request.
 */
export const ALLOCATION_ROUTE: AppClientRouteDefinition = {
  name: ALLOCATION_ROUTE_NAME,
  path: ALLOCATION_PATH.replace(/^\//u, ''),
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${ALLOCATION_KEY}` },
    action: 'view',
  },
  navigation: { title, icon: ALLOCATION_ICON },
  breadcrumb: { title },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({
      default: page.AllocationListPage,
    })),
  children: [
    {
      name: `${ALLOCATION_ROUTE_NAME}New`,
      path: 'new',
      presentation: {
        kind: 'drawer',
        title: 'accounting.costCenterAllocation.screen.newTitle',
      },
      componentLoader: () =>
        import('./create.js').then((page) => ({
          default: page.AllocationCreatePage,
        })),
    },
    {
      name: `${ALLOCATION_ROUTE_NAME}Record`,
      path: ':id',
      presentation: { kind: 'drawer', title },
      componentLoader: () =>
        import('./record-drawer.js').then((page) => ({
          default: page.AllocationRecordPage,
        })),
    },
  ],
};
