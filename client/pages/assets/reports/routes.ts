import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { Wrench } from 'lucide-react';

/**
 * The maintenance report of Tài sản (docs/design/tai-san-khong-ke-toan.md, 5). It carries no amount, so it shows with Kế toán
 * on or off, and needs its own settings item `assets.reports` (view), not the accounting one.
 */
const REPORTS_VIEW = {
  resource: { type: 'settings', id: 'assets.reports' },
  action: 'view',
} as const;

export const ASSETS_OWN_REPORT_GROUP: AppClientRouteDefinition = {
  name: 'assetsReports',
  navigation: { title: 'assetsOwn.reports.group' },
  children: [
    {
      name: 'assetsReportMaintenanceDue',
      path: 'reports/maintenance-due',
      auth: 'required',
      authz: REPORTS_VIEW,
      navigation: { title: 'assetsOwn.reports.maintenanceDue.title', icon: Wrench },
      breadcrumb: { title: 'assetsOwn.reports.maintenanceDue.title' },
      componentLoader: () =>
        import('./maintenance-due-page.js').then((page) => ({ default: page.MaintenanceDuePage })),
    },
  ],
};
