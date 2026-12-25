/**
 * The tabs of the five report pages: what reads each, and who may. A tab a person may not open is not listed and its
 * endpoint refuses; a tab that is money from end to end also needs the price right.
 */
import type { DocumentRegistry } from '../documents/registry.js';

import { assetsPlace } from './assets.js';
import { canDocument, canSetting, seesCost, seesPrice, type Payload, type ReportContext, type ReportQuery } from './common.js';
import { mfgMachine, mfgMaterial, mfgOpen, mfgOutput } from './manufacturing.js';
import { buyingIncoming, buyingMoney, buyingPrices, buyingRequests, buyingUnbilled } from './purchasing.js';
import { salesDebt, salesOrdersOpen, salesProfit } from './sales.js';
import { stockLedger, stockLots, stockLow, stockSummary } from './stock.js';

export interface TabDefinition {
  readonly allowed: (ctx: ReportContext) => Promise<boolean>;
  readonly read: (ctx: ReportContext, query: ReportQuery, registry: DocumentRegistry) => Promise<Payload>;
}

const all = async (...checks: Promise<boolean>[]) => (await Promise.all(checks)).every(Boolean);

const salesReports = (ctx: ReportContext) => canSetting(ctx, 'sales.reports', 'view');
const buyingReports = (ctx: ReportContext) => canSetting(ctx, 'purchasing.reports', 'view');
const stockReports = (ctx: ReportContext) => canSetting(ctx, 'stock.ledger', 'read');

export const REPORT_TABS = {
  'sales-profit': {
    allowed: (ctx) => all(salesReports(ctx), canDocument(ctx, 'salesInvoice'), seesPrice(ctx)),
    read: salesProfit,
  },
  'sales-orders': { allowed: (ctx) => canDocument(ctx, 'salesOrder'), read: salesOrdersOpen },
  'sales-debt': { allowed: (ctx) => all(salesReports(ctx), seesPrice(ctx)), read: salesDebt },
  'buying-money': { allowed: (ctx) => all(buyingReports(ctx), seesCost(ctx)), read: buyingMoney },
  'buying-incoming': { allowed: buyingReports, read: buyingIncoming },
  'buying-requests': { allowed: buyingReports, read: buyingRequests },
  'buying-unbilled': { allowed: buyingReports, read: (ctx, _query, registry) => buyingUnbilled(ctx, registry) },
  'buying-prices': { allowed: (ctx) => all(buyingReports(ctx), seesCost(ctx)), read: buyingPrices },
  'stock-summary': { allowed: stockReports, read: stockSummary },
  'stock-ledger': { allowed: stockReports, read: stockLedger },
  'stock-lots': { allowed: stockReports, read: stockLots },
  'stock-low': { allowed: stockReports, read: stockLow },
  'mfg-open': { allowed: (ctx) => canDocument(ctx, 'workOrder'), read: mfgOpen },
  'mfg-output': { allowed: (ctx) => canDocument(ctx, 'jobCard'), read: mfgOutput },
  'mfg-material': { allowed: (ctx) => canDocument(ctx, 'workOrder'), read: mfgMaterial },
  'mfg-machine': { allowed: (ctx) => canDocument(ctx, 'jobCard'), read: mfgMachine },
  'assets-place': { allowed: (ctx) => canSetting(ctx, 'assets.reports', 'view'), read: assetsPlace },
} as const satisfies Record<string, TabDefinition>;

export type TabKey = keyof typeof REPORT_TABS;
export const TAB_KEYS = Object.keys(REPORT_TABS) as [TabKey, ...TabKey[]];
