import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { UsersRound } from 'lucide-react';

import { vouchers } from '../accounting/reports/routes.js';

/**
 * The customer ledger of Bán hàng, opened from the "Khách còn nợ" tab and the customer's page, under `sales.reports`
 * (the server checks the same item). They read `/api/sales/reports/…`, so they open with Kế toán off too; the voucher drawers
 * over the ledger are the ones Kế toán's reports open.
 */
const SALES_REPORTS_VIEW = {
  resource: { type: 'settings', id: 'sales.reports' },
  action: 'view',
} as const;

function report(
  name: string,
  path: string,
  title: string,
  icon: typeof UsersRound,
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

export const SALES_REPORT_ROUTES: readonly AppClientRouteDefinition[] = [
  SALES_PARTY_LEDGER_ROUTE,
];
