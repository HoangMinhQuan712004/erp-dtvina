import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { ChartColumn } from 'lucide-react';
import { createElement } from 'react';
import { Navigate } from 'react-router';

import { ALL_REPORTS_ROUTE, moduleByKey } from '#lib/module-map';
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
    componentLoader: async () => {
      const { SubsystemHomePage } = await import('./home.js');
      return { default: SubsystemHomePage };
    },
  },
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
