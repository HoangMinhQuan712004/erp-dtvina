/** The tabs of the five "Báo cáo" pages, each its own address and right, and the old report addresses that lead to them. */
import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { ChartColumn } from 'lucide-react';

interface Authz {
  readonly resource: { readonly type: 'settings' | 'composite'; readonly id: string };
  readonly action: 'view' | 'read';
}

const setting = (id: string, action: 'view' | 'read' = 'view'): Authz => ({ resource: { type: 'settings', id }, action });
const documentView = (type: string): Authz => ({ resource: { type: 'composite', id: `doc.${type}` }, action: 'view' });

const tab = (name: string, slug: string, key: string, authz: Authz): AppClientRouteDefinition => ({
  name,
  path: `reports/${slug}`,
  auth: 'required',
  authz,
  navigation: { title: `reportsUi.tab.${key}`, icon: ChartColumn },
  breadcrumb: { title: 'reportsUi.nav' },
  componentLoader: () => import('./page.js'),
});

/** An address a bookmark or a link may still hold: on to the tab that took its place. */
const moved = (name: string, path: string, to: string): AppClientRouteDefinition => ({
  name,
  path,
  auth: 'required',
  authz: 'skip',
  componentLoader: () => import('./moved.js').then((page) => ({ default: page.movedTo(to) })),
});

/** The module's "reports" address: the page sends on to the first tab the person may see (`page.tsx`). */
const home = (name: string): AppClientRouteDefinition => ({
  name,
  path: 'reports',
  auth: 'required',
  authz: 'skip',
  componentLoader: () => import('./page.js'),
});

const sales = setting('sales.reports');
const buying = setting('purchasing.reports');
const stock = setting('stock.ledger', 'read');

export const SALES_TABS: readonly AppClientRouteDefinition[] = [
  home('reportSalesHome'),
  tab('reportSalesProfit', 'profit', 'sales-profit', sales),
  tab('reportSalesOrders', 'orders', 'sales-orders', documentView('salesOrder')),
  tab('reportSalesDebt', 'debt', 'sales-debt', sales),
  moved('movedSalesAging', 'reports/aging-receivable', '/sales/reports/debt'),
  moved('movedSalesSummary', 'reports/customer-summary', '/sales/reports/debt'),
];

export const PURCHASING_TABS: readonly AppClientRouteDefinition[] = [
  tab('reportBuyingMoney', 'money', 'buying-money', buying),
  tab('reportBuyingIncoming', 'incoming', 'buying-incoming', buying),
  tab('reportBuyingRequests', 'requests', 'buying-requests', buying),
  tab('reportBuyingUnbilled', 'unbilled', 'buying-unbilled', buying),
  tab('reportBuyingPrices', 'prices', 'buying-prices', buying),
  moved('movedBuyingHome', 'reports', '/purchasing/reports/money'),
  moved('movedBuyingOrders', 'reports/open-orders', '/purchasing/reports/incoming'),
  moved('movedBuyingRequests', 'reports/open-requests', '/purchasing/reports/requests'),
  moved('movedBuyingUnbilled', 'reports/unbilled-receipts', '/purchasing/reports/unbilled'),
  moved('movedBuyingHistory', 'reports/item-history', '/purchasing/reports/prices'),
  moved('movedBuyingPurchases', 'reports/item-history/:item', '/purchasing/reports/prices'),
];

export const STOCK_TABS: readonly AppClientRouteDefinition[] = [
  home('reportStockHome'),
  tab('reportStockSummary', 'summary', 'stock-summary', stock),
  tab('reportStockLedger', 'ledger', 'stock-ledger', stock),
  tab('reportStockLots', 'lots', 'stock-lots', stock),
  tab('reportStockLow', 'low', 'stock-low', stock),
  moved('movedStockLedger', 'ledger', '/stock/reports/ledger'),
  moved('movedStockBalance', 'balance', '/stock/reports/summary'),
  moved('movedStockBatches', 'batch-balance', '/stock/reports/lots'),
  moved('movedStockExpiry', 'batch-expiry', '/stock/reports/lots'),
];

export const MANUFACTURING_TABS: readonly AppClientRouteDefinition[] = [
  home('reportMfgHome'),
  tab('reportMfgOpen', 'open', 'mfg-open', documentView('workOrder')),
  tab('reportMfgOutput', 'output', 'mfg-output', documentView('jobCard')),
  tab('reportMfgMaterial', 'material', 'mfg-material', documentView('workOrder')),
  tab('reportMfgMachine', 'machine', 'mfg-machine', documentView('jobCard')),
];

export const ASSET_TABS: readonly AppClientRouteDefinition[] = [
  home('reportAssetsHome'),
  tab('reportAssetsPlace', 'equipment', 'assets-place', setting('assets.reports')),
  moved('movedAssetsByLocation', 'reports/assets-by-location', '/fixed-assets/reports/equipment'),
];
