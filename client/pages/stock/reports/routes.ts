import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { BookText, Layers, Scale, Sigma } from 'lucide-react';

/**
 * The reports of the Kho module (K3; docs/design/kho-ui.md, mục 3 đến 5): Sổ kho, Tồn kho, the two books of the circulars and the
 * comparison with the ledger. All read through `/api/stock/reports/*`, which checks the settings item again; the books and Sổ kho share
 * `stock.ledger`, the comparison has `stock.comparison`.
 */
const authz = (id: string) => ({
  resource: { type: 'settings' as const, id },
  action: 'read' as const,
});

export const STOCK_BOOK_ROUTE: AppClientRouteDefinition = {
  name: 'stockBook',
  path: 'book',
  auth: 'required',
  authz: authz('stock.ledger'),
  navigation: { title: 'stockReports.book.title', icon: BookText },
  breadcrumb: { title: 'stockReports.book.title' },
  componentLoader: () => import('./book-page.js'),
};

export const STOCK_SUMMARY_ROUTE: AppClientRouteDefinition = {
  name: 'stockSummary',
  path: 'summary',
  auth: 'required',
  authz: authz('stock.ledger'),
  navigation: { title: 'stockReports.summary.title', icon: Sigma },
  breadcrumb: { title: 'stockReports.summary.title' },
  componentLoader: () => import('./summary-page.js'),
};

export const STOCK_COMPARISON_ROUTE: AppClientRouteDefinition = {
  name: 'stockComparison',
  path: 'comparison',
  auth: 'required',
  authz: authz('stock.comparison'),
  navigation: { title: 'stockReports.comparison.title', icon: Scale },
  breadcrumb: { title: 'stockReports.comparison.title' },
  componentLoader: () => import('./comparison-page.js'),
};

/** K57a: the variants of the item templates as a tree (docs/design/kho-ui-k57.md, mục 6; mock bien-the.html `?s=bao-cao`). Read through `/api/stock/variants/report`, checked as the view of the item. */
export const STOCK_ITEM_VARIANT_ROUTE: AppClientRouteDefinition = {
  name: 'stockItemVariantReport',
  path: 'item-variants',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.item' },
    action: 'view',
  },
  navigation: { title: 'k57.variants.report.title', icon: Layers },
  breadcrumb: { title: 'k57.variants.report.title' },
  componentLoader: () => import('../variants/report-page.js'),
};

/** K57b: the lot and serial reports (docs/design/kho-ui-k57.md, mục 3 đến 5). Each is read through `/api/stock/trace/*`, checked as the stock ledger. */
const TRACE_PAGE = (
  name: string,
  path: string,
  title: string,
  icon: typeof Layers,
  loader: NonNullable<AppClientRouteDefinition['componentLoader']>,
): AppClientRouteDefinition => ({
  name,
  path,
  auth: 'required',
  authz: authz('stock.ledger'),
  navigation: { title, icon },
  breadcrumb: { title },
  componentLoader: loader,
});
export const STOCK_TRACE_ROUTES: readonly AppClientRouteDefinition[] = [
  TRACE_PAGE('stockTraceReport', 'trace', 'k57b.trace.title', Layers, () => import('../trace/trace-page.js')),
  TRACE_PAGE('stockSerialLedgerReport', 'serial-ledger', 'k57b.serialLedger.title', Layers, () => import('../trace/serial-ledger-page.js')),
];

export const STOCK_REPORT_ROUTES: readonly AppClientRouteDefinition[] = [
  STOCK_BOOK_ROUTE,
  STOCK_SUMMARY_ROUTE,
  STOCK_COMPARISON_ROUTE,
  STOCK_ITEM_VARIANT_ROUTE,
  ...STOCK_TRACE_ROUTES,
];
