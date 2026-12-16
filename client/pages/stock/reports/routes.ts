import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { BookOpen, BookText, Boxes, Scale, Sigma } from 'lucide-react';

/**
 * The reports of the Kho module (K3; docs/design/kho-ui.md, mục 3 đến 5): Sổ kho, Tồn kho, the two books of the circulars and the
 * comparison with the ledger. All read through `/api/stock/reports/*`, which checks the settings item again; the books and Sổ kho share
 * `stock.ledger`, the comparison has `stock.comparison`.
 */
const authz = (id: string) => ({
  resource: { type: 'settings' as const, id },
  action: 'read' as const,
});

export const STOCK_LEDGER_ROUTE: AppClientRouteDefinition = {
  name: 'stockLedger',
  path: 'ledger',
  auth: 'required',
  authz: authz('stock.ledger'),
  navigation: { title: 'stockReports.ledger.title', icon: BookOpen },
  breadcrumb: { title: 'stockReports.ledger.title' },
  componentLoader: () => import('./ledger-page.js'),
};

export const STOCK_BALANCE_ROUTE: AppClientRouteDefinition = {
  name: 'stockBalance',
  path: 'balance',
  auth: 'required',
  authz: authz('stock.ledger'),
  navigation: { title: 'stockReports.balance.title', icon: Boxes },
  breadcrumb: { title: 'stockReports.balance.title' },
  componentLoader: () => import('./balance-page.js'),
};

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

export const STOCK_REPORT_ROUTES: readonly AppClientRouteDefinition[] = [
  STOCK_LEDGER_ROUTE,
  STOCK_BALANCE_ROUTE,
  STOCK_BOOK_ROUTE,
  STOCK_SUMMARY_ROUTE,
  STOCK_COMPARISON_ROUTE,
];
