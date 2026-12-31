import { CalendarRange } from 'lucide-react';

import { crmPage, viewOf, type ClientPart } from '../crm/part.js';

/** Kế hoạch sản xuất, in the module Sản xuất: to see it is to see work orders. */
export const planPart: ClientPart = {
  routes: (parent) => [
    crmPage(parent, {
      name: 'dtvPlan',
      path: '/manufacturing/plan',
      title: 'dtvPlan.title',
      icon: CalendarRange,
      authz: viewOf('workOrder'),
      load: () => import('./page.js'),
    }),
  ],
  links: [],
};
