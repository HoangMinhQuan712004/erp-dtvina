import { ChartNoAxesCombined } from 'lucide-react';

import { crmPage, type ClientPart } from '../crm/part.js';

/** Tổng quan kinh doanh: figures and charts of sales (stream B). */
export const overviewPart: ClientPart = {
  routes: (parent) => [
    crmPage(parent, {
      name: 'dtvOverview',
      path: '/sales/overview',
      title: 'dtvOverview.title',
      icon: ChartNoAxesCombined,
      authz: {
        resource: { type: 'settings', id: 'sales.reports' },
        action: 'view',
      },
      load: () => import('./page.js'),
    }),
  ],
  links: [],
};
