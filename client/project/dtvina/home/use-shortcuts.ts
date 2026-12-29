import {
  ClipboardList,
  PackageCheck,
  PackageMinus,
  ReceiptText,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';

import { resolveDocumentLinks } from '#lib/document-links';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { routeKey } from '../../../routing/route-navigation.js';
import { ISSUE_KEY, RECEIPT_KEY, SLIP_LINKS } from '../slip-paths.js';

interface Shortcut {
  /** `dtvHome.actions.<key>`. */
  readonly key: string;
  readonly path: string;
  readonly icon: LucideIcon;
}

/** The pages the shortcuts open, by route name. */
const PAGES = [
  { type: 'salesOrder', title: '', create: 'salesOrdersNew' },
  { type: 'purchaseOrder', title: '', create: 'purchaseOrdersNew' },
  ...SLIP_LINKS,
  { type: 'workOrder', title: '', list: 'manufacturingWorkOrders' },
];

/**
 * What is done most, in the order of the work: the papers the person may make, and the list of the work orders for who may read it.
 * A page the menu does not have is not here either.
 */
export function useShortcuts(): {
  readonly items: readonly Shortcut[];
  readonly pending: boolean;
} {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const sales = useDocumentCan('salesOrder', 'create');
  const buying = useDocumentCan('purchaseOrder', 'create');
  const receipt = useDocumentCan(RECEIPT_KEY, 'create');
  const issue = useDocumentCan(ISSUE_KEY, 'create');
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey, PAGES),
    [routes, denied],
  );
  const make = (type: string, { can }: { readonly can: boolean }) =>
    can ? links.creates.find((one) => one.type === type)?.path : undefined;
  const all = [
    {
      key: 'salesOrder',
      path: make('salesOrder', sales),
      icon: ReceiptText,
    },
    {
      key: 'purchaseOrder',
      path: make('purchaseOrder', buying),
      icon: ShoppingCart,
    },
    { key: 'receipt', path: make(RECEIPT_KEY, receipt), icon: PackageCheck },
    { key: 'issue', path: make(ISSUE_KEY, issue), icon: PackageMinus },
    {
      key: 'workOrders',
      path: links.listPath('workOrder'),
      icon: ClipboardList,
    },
  ];
  return {
    items: all.flatMap(({ path, ...one }) => (path ? [{ ...one, path }] : [])),
    pending: [sales, buying, receipt, issue].some((one) => one.isPending),
  };
}
