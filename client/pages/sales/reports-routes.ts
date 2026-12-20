import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { Hourglass, UsersRound } from 'lucide-react';

import { vouchers } from '../accounting/reports/routes.js';

/**
 * The receivable reports in the Bán hàng menu: aging, the customer ledger and the customer summary, under `sales.reports`
 * (the server checks the same item). They read `/api/sales/reports/…`, so they open with Kế toán off too; the voucher drawers
 * over the ledger and the aging are the ones Kế toán's reports open.
 */
const SALES_REPORTS_VIEW = {
  resource: { type: 'settings', id: 'sales.reports' },
  action: 'view',
} as const;

function report(
  name: string,
  path: string,
  title: string,
  icon: typeof Hourglass,
  loader: NonNullable<AppClientRouteDefinition['componentLoader']>,
  withVouchers: boolean,
): AppClientRouteDefinition {
  return {
    name,
    path,
    auth: 'required',
    authz: SALES_REPORTS_VIEW,
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: loader,
    ...(withVouchers
      ? {
          children: vouchers(name).map((voucher) => ({
            name: voucher.name,
            path: voucher.path,
            presentation: { kind: 'drawer' as const, title: voucher.titleKey },
            componentLoader: voucher.load,
          })),
        }
      : {}),
  };
}

export const SALES_AGING_ROUTE = report(
  'salesAgingReceivable',
  'reports/aging-receivable',
  'accountingReports.agingReceivable.title',
  Hourglass,
  () =>
    import('./reports-pages.js').then((m) => ({ default: m.SalesAgingPage })),
  true,
);

export const SALES_PARTY_LEDGER_ROUTE = report(
  'salesPartyLedger',
  'reports/customer-ledger',
  'accountingReports.partyLedger.title',
  UsersRound,
  () =>
    import('./reports-pages.js').then((m) => ({
      default: m.SalesPartyLedgerPage,
    })),
  true,
);

export const SALES_PARTY_SUMMARY_ROUTE = report(
  'salesPartySummary',
  'reports/customer-summary',
  'analysis.partySummary.titleSales',
  UsersRound,
  () =>
    import('./reports-pages.js').then((m) => ({
      default: m.SalesPartySummaryPage,
    })),
  true,
);

export const SALES_REPORT_ROUTES: readonly AppClientRouteDefinition[] = [
  SALES_AGING_ROUTE,
  SALES_PARTY_LEDGER_ROUTE,
  SALES_PARTY_SUMMARY_ROUTE,
];
