import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { ClipboardCheck, ArrowLeftRight } from 'lucide-react';

import { COUNT_KEY, ENTRY_KEY } from './voucher-config.js';

/**
 * Phiếu kho and Kiểm kê under the Kho module (docs/design/kho-ui.md, mục 1 và 2): the list, the add form and the record's drawer
 * as the list's children. Like every document type, the page opens for whoever may view the type; the server checks each request.
 * The Kho menu shows only these two documents until the overview, the ledger and the reports (K3) are built.
 */
function voucherRoute(options: {
  readonly name: string;
  readonly path: string;
  readonly key: string;
  readonly title: string;
  readonly newTitle: string;
  readonly icon: typeof ArrowLeftRight;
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

export const STOCK_ENTRY_ROUTE = voucherRoute({
  name: 'stockEntries',
  path: 'entries',
  key: ENTRY_KEY,
  title: 'stockScreens.entry.title',
  newTitle: 'stockScreens.entry.newTitle',
  icon: ArrowLeftRight,
  list: () =>
    import('./entry/list-page.js').then((page) => ({
      default: page.EntryListPage,
    })),
  create: () =>
    import('./entry/create.js').then((page) => ({
      default: page.EntryCreatePage,
    })),
  record: () =>
    import('./entry/record-drawer.js').then((page) => ({
      default: page.EntryRecordPage,
    })),
});

export const STOCK_COUNT_ROUTE = voucherRoute({
  name: 'stockCounts',
  path: 'counts',
  key: COUNT_KEY,
  title: 'stockScreens.count.title',
  newTitle: 'stockScreens.count.newTitle',
  icon: ClipboardCheck,
  list: () =>
    import('./count/list-page.js').then((page) => ({
      default: page.CountListPage,
    })),
  create: () =>
    import('./count/create.js').then((page) => ({
      default: page.CountCreatePage,
    })),
  record: () =>
    import('./count/record-drawer.js').then((page) => ({
      default: page.CountRecordPage,
    })),
});
