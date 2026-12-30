import { Handshake } from 'lucide-react';

import { crmPage, viewOf, type ClientPart } from '../crm/part.js';

/** Hợp đồng: made from a quotation, printed in two languages, and the way to the order (stream B). */
export const contractPart: ClientPart = {
  routes: (parent) => [
    crmPage(parent, {
      name: 'dtvContracts',
      path: '/sales/contracts',
      title: 'dtvContract.title',
      icon: Handshake,
      authz: viewOf('dtvContract'),
      load: () => import('./page.js'),
      children: [
        {
          name: 'dtvContractsNew',
          path: '/sales/contracts/new',
          title: 'dtvContract.newTitle',
          load: () => import('./create.js'),
        },
        {
          name: 'dtvContractsRecord',
          path: '/sales/contracts/:id',
          title: 'dtvContract.title',
          load: () => import('./record.js'),
        },
      ],
    }),
  ],
  links: [
    {
      type: 'dtvContract',
      title: 'dtvContract.newTitle',
      list: 'dtvContracts',
      create: 'dtvContractsNew',
      record: 'dtvContractsRecord',
    },
  ],
};
