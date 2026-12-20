import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { FlaskConical, ShieldCheck } from 'lucide-react';

import { QUALITY_KEY } from './config.js';

/**
 * Phiếu kiểm chất lượng under the Kho module (docs/design/kho-ui-k57.md, mục 7): the list, the add form and the record's drawer as the
 * list's children, like Kiểm kê. The whole branch is closed with the `qualityInspection` switch (server/features/manifest.ts).
 */
export const STOCK_QUALITY_ROUTE: AppClientRouteDefinition = {
  name: 'stockQualityInspections',
  path: 'quality-inspections',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${QUALITY_KEY}` },
    action: 'view',
  },
  navigation: { title: 'stockQuality.screens.title', icon: ShieldCheck },
  breadcrumb: { title: 'stockQuality.screens.title' },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({ default: page.QualityListPage })),
  children: [
    {
      name: 'stockQualityInspectionsNew',
      path: 'new',
      presentation: { kind: 'drawer', title: 'stockQuality.screens.newTitle' },
      componentLoader: () =>
        import('./create.js').then((page) => ({ default: page.QualityCreatePage })),
    },
    {
      name: 'stockQualityInspectionsRecord',
      path: ':id',
      presentation: { kind: 'drawer', title: 'stockQuality.screens.title' },
      componentLoader: () =>
        import('./record-drawer.js').then((page) => ({
          default: page.QualityRecordPage,
        })),
    },
  ],
};

/** Tóm tắt kiểm tra chất lượng (ERPNext `Quality Inspection Summary`): read through `/api/stock/quality/summary`, checked as the view of the type. */
export const STOCK_QUALITY_REPORT_ROUTE: AppClientRouteDefinition = {
  name: 'stockQualityReport',
  path: 'quality-report',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${QUALITY_KEY}` },
    action: 'view',
  },
  navigation: { title: 'stockQuality.report.title', icon: FlaskConical },
  breadcrumb: { title: 'stockQuality.report.title' },
  componentLoader: () => import('./report-page.js'),
};
