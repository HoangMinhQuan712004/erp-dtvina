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
      // Until the part has a type of its own to ask for.
      authz: viewOf('quotation'),
      load: () => import('./page.js'),
    }),
  ],
  links: [],
};
