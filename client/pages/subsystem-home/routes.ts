import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { ChartColumn } from 'lucide-react';
import { createElement } from 'react';
import { Navigate } from 'react-router';

import { ALL_REPORTS_ROUTE, moduleByKey } from '#lib/module-map';

import { FIXED_ASSET_CHILDREN } from '../catalogs/routes.js';
import { withTone } from '#lib/module-tone';

/**
 * Application change (docs/design/quy-hoach-erp.md): the overview of Tài sản, "Tất cả báo cáo", and the addresses of
 * the homes the menu no longer has (Quỹ, Thuế, Ngân sách, Danh mục), kept so a saved link lands on Kế toán.
 */
const fixedAssets = moduleByKey('fixedAssets');
const accounting = moduleByKey('accounting');

const RETIRED: readonly (readonly [string, string])[] = [
  ['fundsHome', '/funds'],
  ['taxHome', '/tax'],
  ['budgetingHome', '/budgeting'],
  ['catalogsHome', '/catalogs'],
];

/** Pages of Tài sản that stood under `/accounting`: the old path and the new one (the part after the prefix). */
const MOVED_PAGES: readonly (readonly [string, string])[] = [
  'assets',
  'asset-movements',
  'asset-shifts',
  'asset-value-adjustments',
  'asset-capitalizations',
  'asset-repairs',
  'asset-categories',
  'locations',
  'asset-shift-factors',
  'maintenance-teams',
  'asset-maintenances',
  'maintenance-logs',
  'reports/asset-register',
  'reports/asset-depreciation-ledger',
  'reports/asset-balances',
].map((path) => [path, path] as const);

/** Both pages show only what the viewer's roles open. */
const subsystemHomeRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    name: fixedAssets.home,
    path: '/fixed-assets',
    auth: 'required',
    authz: 'skip',
    navigation: withTone({
      title: fixedAssets.title,
      icon: fixedAssets.icon,
      tone: fixedAssets.tone,
    }),
    breadcrumb: { title: fixedAssets.title },
    // The home at its own address, a child page below it (docs/design/tai-san-khong-ke-toan.md, 3.1).
    componentLoader: async () => {
      const { FixedAssetsPage } = await import('./fixed-assets-page.js');
      return { default: FixedAssetsPage };
    },
    children: FIXED_ASSET_CHILDREN,
  },
  // The old addresses of the pages that moved under `/fixed-assets`: a saved link or a notice still lands on its page.
  ...MOVED_PAGES.flatMap(([from]) =>
    ['', '/:id'].map((tail) => ({
      name: `moved${from.replace(/[^a-z]/giu, '')}${tail ? 'Record' : ''}`,
      path: `/accounting/${from}${tail}`,
      auth: 'required' as const,
      authz: 'skip' as const,
      componentLoader: async () => {
        const { MovedPage } = await import('./moved-page.js');
        return { default: MovedPage };
      },
    })),
  ),
  {
    name: ALL_REPORTS_ROUTE,
    path: '/reports',
    auth: 'required',
    authz: 'skip',
    navigation: withTone({
      title: 'moduleMap.entries.allReports',
      icon: ChartColumn,
      tone: accounting.tone,
    }),
    breadcrumb: { title: 'moduleMap.entries.allReports' },
    componentLoader: async () => {
      const { AllReportsPage } = await import('./all-reports.js');
      return { default: AllReportsPage };
    },
  },
  ...RETIRED.map(([name, path]) => ({
    name,
    path,
    auth: 'required' as const,
    authz: 'skip' as const,
    componentLoader: async () => ({
      default: function RetiredHome() {
        return createElement(Navigate, { to: '/accounting', replace: true });
      },
    }),
  })),
]);

export default subsystemHomeRoutes;
