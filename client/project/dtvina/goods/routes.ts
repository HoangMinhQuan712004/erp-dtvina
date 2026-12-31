import type {
  AppClientRegisteredRoute,
  AppClientRouteComponentLoader,
} from '@nocobase/app-client/plugins';

import { PackageSearch } from 'lucide-react';

import { ISSUE_KIND, RECEIPT_KIND, type SlipKind } from './kinds.js';

/** The names the menu calls the two lists by (`../menu.ts`). */
export const RECEIPTS_PAGE = 'dtvGoodsReceipts';
export const ISSUES_PAGE = 'dtvGoodsIssues';
/** What every warehouse holds now (`../stock/page.tsx`). */
export const STOCK_PAGE = 'dtvStock';

function pagesOf(
  kind: SlipKind,
  name: string,
  parent: AppClientRegisteredRoute,
  loaders: Readonly<
    Record<'list' | 'create' | 'record', AppClientRouteComponentLoader>
  >,
): AppClientRegisteredRoute {
  const title = `dtvGoods.${kind.key}.title`;
  const base = (page: string) => ({
    id: `${parent.id}.${page}`,
    name: page,
    packageName: parent.packageName,
    source: parent.source,
    auth: 'required' as const,
    authz: {
      resource: { type: 'composite', id: `doc.${kind.key}` },
      action: 'view',
    },
  });
  return {
    ...base(name),
    path: kind.path,
    navigation: { title, icon: kind.icon },
    breadcrumb: { title },
    componentLoader: loaders.list,
    children: [
      {
        ...base(`${name}New`),
        path: `${kind.path}/new`,
        presentation: {
          kind: 'drawer',
          title: `dtvGoods.${kind.words}.newTitle`,
        },
        componentLoader: loaders.create,
      },
      {
        ...base(`${name}Record`),
        path: `${kind.path}/:id`,
        presentation: { kind: 'drawer', title },
        componentLoader: loaders.record,
      },
    ],
  };
}

const list = () => import('./list.js');
const create = () => import('./create.js');
const record = () => import('./record.js');

/** Tồn kho, then the list, the create form and the record of each slip, inside the module `parent`. */
export const slipRoutes = (
  parent: AppClientRegisteredRoute,
): readonly AppClientRegisteredRoute[] => [
  {
    id: `${parent.id}.${STOCK_PAGE}`,
    name: STOCK_PAGE,
    packageName: parent.packageName,
    source: parent.source,
    auth: 'required',
    // The right to the core's stock reports: the same figures.
    authz: {
      resource: { type: 'settings', id: 'stock.ledger' },
      action: 'read',
    },
    path: '/stock/on-hand',
    navigation: { title: 'dtvStock.title', icon: PackageSearch },
    breadcrumb: { title: 'dtvStock.title' },
    componentLoader: () => import('../stock/page.js'),
  },
  pagesOf(RECEIPT_KIND, RECEIPTS_PAGE, parent, {
    list: () => list().then((page) => ({ default: page.ReceiptListPage })),
    create: () =>
      create().then((page) => ({ default: page.ReceiptCreatePage })),
    record: () =>
      record().then((page) => ({ default: page.ReceiptRecordPage })),
  }),
  pagesOf(ISSUE_KIND, ISSUES_PAGE, parent, {
    list: () => list().then((page) => ({ default: page.IssueListPage })),
    create: () => create().then((page) => ({ default: page.IssueCreatePage })),
    record: () => record().then((page) => ({ default: page.IssueRecordPage })),
  }),
];
