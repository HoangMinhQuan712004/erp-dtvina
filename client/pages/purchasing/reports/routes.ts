import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import {
  BookText,
  ChartColumn,
  ClipboardList,
  FileClock,
  LayoutList,
  Scale,
  ShoppingBasket,
  TrendingUp,
} from 'lucide-react';

/**
 * The reports of Mua hàng (MH4f): a home page that lists them with the question each answers, and the six reports of
 * `GET /api/purchasing/reports/:report`, all under one right (`purchasing.reports`, which the server checks again) and the journal
 * S03a3, which is a book of Kế toán and opens only with it. The two reports that already stood (Công nợ phải trả and the supplier
 * ledger) keep their own routes.
 */
const authz = (id: string) => ({
  resource: { type: 'settings' as const, id },
  action: 'view' as const,
});

function report(
  name: string,
  path: string,
  title: string,
  icon: typeof BookText,
  loader: NonNullable<AppClientRouteDefinition['componentLoader']>,
  id = 'purchasing.reports',
): AppClientRouteDefinition {
  return {
    name,
    path,
    auth: 'required',
    authz: authz(id),
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: loader,
  };
}

export const PURCHASE_REPORTS_HOME_ROUTE: AppClientRouteDefinition = report(
  'purchasingReports',
  'reports',
  'purchasingReports.home.title',
  LayoutList,
  () => import('./home-page.js'),
);

export const PURCHASE_OPEN_ORDERS_ROUTE = report(
  'purchasingReportOpenOrders',
  'reports/open-orders',
  'purchasingReports.openOrders.title',
  ShoppingBasket,
  () =>
    import('./list-page.js').then((page) => ({ default: page.OpenOrdersPage })),
);

export const PURCHASE_OPEN_REQUESTS_ROUTE = report(
  'purchasingReportOpenRequests',
  'reports/open-requests',
  'purchasingReports.openRequests.title',
  ClipboardList,
  () =>
    import('./list-page.js').then((page) => ({
      default: page.OpenRequestsPage,
    })),
);

export const PURCHASE_UNBILLED_ROUTE = report(
  'purchasingReportUnbilled',
  'reports/unbilled-receipts',
  'purchasingReports.unbilledReceipts.title',
  FileClock,
  () =>
    import('./list-page.js').then((page) => ({
      default: page.UnbilledReceiptsPage,
    })),
);

/** The history of prices; an item's purchases open in a drawer over it. */
export const PURCHASE_ITEM_HISTORY_ROUTE: AppClientRouteDefinition = {
  ...report(
    'purchasingReportItemHistory',
    'reports/item-history',
    'purchasingReports.itemHistory.title',
    TrendingUp,
    () => import('./history-page.js'),
  ),
  children: [
    {
      name: 'purchasingReportItemPurchases',
      path: ':item',
      presentation: {
        kind: 'drawer',
        title: 'purchasingReports.itemHistory.detail.title',
      },
      componentLoader: () =>
        import('./history-page.js').then((page) => ({
          default: page.ItemPurchasesDrawer,
        })),
    },
  ],
};

export const PURCHASE_ANALYSIS_ROUTE = report(
  'purchasingReportAnalysis',
  'reports/analysis',
  'purchasingReports.analysis.title',
  ChartColumn,
  () => import('./analysis-page.js'),
);

export const PURCHASE_COMPARISON_ROUTE = report(
  'purchasingReportComparison',
  'reports/quotation-comparison',
  'purchasingReports.quotationComparison.title',
  Scale,
  () =>
    import('./list-page.js').then((page) => ({
      default: page.QuotationComparisonPage,
    })),
);

/** S03a3-DN / S03a3-DNN: the book of Kế toán, so the right is the accounting reports'. */
export const PURCHASE_JOURNAL_ROUTE = report(
  'purchasingReportJournal',
  'reports/journal',
  'purchasingReports.journal.title',
  BookText,
  () => import('./journal-page.js'),
  'accounting.reports',
);

export const PURCHASE_REPORT_ROUTES: readonly AppClientRouteDefinition[] = [
  PURCHASE_REPORTS_HOME_ROUTE,
  PURCHASE_OPEN_ORDERS_ROUTE,
  PURCHASE_OPEN_REQUESTS_ROUTE,
  PURCHASE_UNBILLED_ROUTE,
  PURCHASE_ITEM_HISTORY_ROUTE,
  PURCHASE_ANALYSIS_ROUTE,
  PURCHASE_COMPARISON_ROUTE,
  PURCHASE_JOURNAL_ROUTE,
];
