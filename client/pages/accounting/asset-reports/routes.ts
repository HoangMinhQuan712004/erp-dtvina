import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { Boxes, ListOrdered, Scale } from 'lucide-react';

/**
 * The three asset reports (B20-R): the register of cards, the depreciation ledger and the depreciations and balances. They are a group
 * of the report menu, each needing the settings item `accounting.reports` (view). A card opens as a drawer over the report (child
 * route `assets/:id`), a depreciation entry as the journal drawer; both are named `<report>Asset` / `<report>JournalEntry` in
 * `client/pages/settings/page-permission-titles.ts`.
 */
const REPORTS_VIEW = {
  resource: { type: 'settings', id: 'accounting.reports' },
  action: 'view',
} as const;

export const ASSET_REPORT_ROUTE_NAMES = {
  register: 'accountingAssetRegister',
  ledger: 'accountingAssetDepreciationLedger',
  balances: 'accountingAssetBalances',
} as const;

type Loader = () => Promise<{ default: () => React.ReactElement }>;

function assetReport(
  name: string,
  path: string,
  key: string,
  icon: typeof Boxes,
  load: Loader,
  withJournal: boolean,
): AppClientRouteDefinition {
  const title = `assetReports.${key}.title`;
  return {
    name,
    path,
    auth: 'required',
    authz: REPORTS_VIEW,
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: load,
    children: [
      {
        name: `${name}Asset`,
        path: 'assets/:id',
        presentation: { kind: 'drawer' as const, title: 'accounting.asset.title' },
        componentLoader: () =>
          import('./record-drawer.js').then((page) => ({ default: page.AssetRecordPage })),
      },
      ...(withJournal
        ? [
            {
              name: `${name}JournalEntry`,
              path: 'journal-entries/:id',
              presentation: { kind: 'drawer' as const, title: 'accountingDocument.journal.title' },
              // Not `vouchers()` of the reports: that module imports this one (a cycle).
              componentLoader: () =>
                import('../journal/record-drawer.js').then((page) => ({ default: page.JournalRecordPage })),
            },
          ]
        : []),
    ],
  };
}

export const ASSET_REGISTER_ROUTE = assetReport(
  ASSET_REPORT_ROUTE_NAMES.register,
  'reports/asset-register',
  'register',
  Boxes,
  () => import('./register-page.js').then((page) => ({ default: page.AssetRegisterPage })),
  false,
);
export const ASSET_LEDGER_ROUTE = assetReport(
  ASSET_REPORT_ROUTE_NAMES.ledger,
  'reports/asset-depreciation-ledger',
  'ledger',
  ListOrdered,
  () => import('./ledger-page.js').then((page) => ({ default: page.AssetDepreciationLedgerPage })),
  true,
);
export const ASSET_BALANCES_ROUTE = assetReport(
  ASSET_REPORT_ROUTE_NAMES.balances,
  'reports/asset-balances',
  'balances',
  Scale,
  () => import('./balances-page.js').then((page) => ({ default: page.AssetBalancesPage })),
  false,
);

/** The report menu's group of the asset reports (ERPNext "Assets" report card: Fixed Asset Register, Asset Depreciation Ledger, Asset Depreciations and Balances). */
export const ASSET_REPORT_GROUP: AppClientRouteDefinition = {
  name: 'accountingAssetReports',
  navigation: { title: 'assetReports.group' },
  children: [ASSET_REGISTER_ROUTE, ASSET_LEDGER_ROUTE, ASSET_BALANCES_ROUTE],
};
