import { ChartColumn, ClipboardCheck, TriangleAlert } from 'lucide-react';

import { crmPage, viewOf, type ClientPart } from '../crm/part.js';

/** Kiểm soát chất lượng: the inspections of work orders and the defects they found, in the module Sản xuất. */
export const qualityPart: ClientPart = {
  routes: (parent) => [
    crmPage(parent, {
      name: 'dtvInspections',
      path: '/manufacturing/inspections',
      title: 'dtvInspection.title',
      icon: ClipboardCheck,
      authz: viewOf('dtvInspection'),
      load: () => import('./page.js'),
      children: [
        {
          name: 'dtvInspectionsNew',
          path: '/manufacturing/inspections/new',
          title: 'dtvInspection.newTitle',
          load: () => import('./create.js'),
        },
        {
          name: 'dtvInspectionsRecord',
          path: '/manufacturing/inspections/:id',
          title: 'dtvInspection.title',
          load: () => import('./record.js'),
        },
      ],
    }),
    crmPage(parent, {
      name: 'dtvDefects',
      path: '/manufacturing/defects',
      title: 'dtvInspection.defectList.title',
      icon: TriangleAlert,
      authz: viewOf('dtvInspection'),
      load: () => import('./defects.js'),
    }),
    crmPage(parent, {
      name: 'dtvDefectReport',
      path: '/manufacturing/defect-report',
      title: 'dtvInspection.report.title',
      icon: ChartColumn,
      authz: viewOf('dtvInspection'),
      load: () => import('./report.js'),
    }),
  ],
  links: [
    {
      type: 'dtvInspection',
      title: 'dtvInspection.newTitle',
      list: 'dtvInspections',
      create: 'dtvInspectionsNew',
      record: 'dtvInspectionsRecord',
    },
  ],
};

/** The pages with a row in the menu (`../menu.ts`). */
export const QUALITY_PAGES = [
  'dtvInspections',
  'dtvDefects',
  'dtvDefectReport',
] as const;
