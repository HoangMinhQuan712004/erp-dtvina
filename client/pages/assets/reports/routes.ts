import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { MapPin, Wrench } from 'lucide-react';

/**
 * The two equipment reports of Tài sản (docs/design/tai-san-khong-ke-toan.md, 5). They carry no amount, so they show with Kế toán
 * on or off, and need their own settings item `assets.reports` (view), not the accounting one.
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
      name: 'assetsReportByLocation',
      path: 'reports/assets-by-location',
      auth: 'required',
      authz: REPORTS_VIEW,
      navigation: { title: 'assetsOwn.reports.byLocation.title', icon: MapPin },
      breadcrumb: { title: 'assetsOwn.reports.byLocation.title' },
      componentLoader: () =>
        import('./by-location-page.js').then((page) => ({ default: page.AssetsByLocationPage })),
    },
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
