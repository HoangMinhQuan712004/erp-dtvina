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
      // Until the part has a type of its own to ask for.
      authz: viewOf('quotation'),
      load: () => import('./page.js'),
    }),
  ],
  links: [],
};
