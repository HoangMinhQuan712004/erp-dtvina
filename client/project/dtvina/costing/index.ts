import { Calculator } from 'lucide-react';

import { crmPage, viewOf, type ClientPart } from '../crm/part.js';

/** Tính giá thành: what one piece costs, in five groups of cost, and the quotation made from it (stream A). */
export const costingPart: ClientPart = {
  routes: (parent) => [
    crmPage(parent, {
      name: 'dtvCostings',
      path: '/sales/costings',
      title: 'dtvCosting.title',
      icon: Calculator,
      authz: viewOf('dtvCosting'),
      load: () => import('./page.js'),
      children: [
        {
          name: 'dtvCostingsNew',
          path: '/sales/costings/new',
          title: 'dtvCosting.create.title',
          load: () => import('./create.js'),
        },
        {
          name: 'dtvCostingsRecord',
          path: '/sales/costings/:id',
          title: 'dtvCosting.title',
          load: () => import('./record.js'),
        },
      ],
    }),
  ],
  links: [
    {
      type: 'dtvCosting',
      title: 'dtvCosting.title',
      list: 'dtvCostings',
      create: 'dtvCostingsNew',
      record: 'dtvCostingsRecord',
    },
  ],
};
