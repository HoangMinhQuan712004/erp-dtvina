import { BookOpenText } from 'lucide-react';

import { crmPage, viewOf, type ClientPart } from '../crm/part.js';
import { BOOK_PATH, PAYMENT } from './paths.js';

/**
 * Thu chi. Phiếu thu and Phiếu chi are the core's own pages; what is ours is the way to them (`use-money-step.ts`, `forward.tsx`)
 * and Sổ quỹ.
 */
export const cashPart: ClientPart = {
  routes: (parent) => [
    crmPage(parent, {
      name: 'dtvCashBook',
      path: BOOK_PATH,
      title: 'dtvCash.title',
      icon: BookOpenText,
      // The server asks for more: every receipt, every payment, and prices.
      authz: viewOf(PAYMENT),
      load: () => import('./page.js'),
    }),
  ],
  links: [],
};
