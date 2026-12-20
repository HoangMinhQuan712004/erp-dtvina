import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';

import { PAYMENT_ROUTE } from '../accounting/payments/routes.js';

/**
 * The money from customers under Bán hàng ("Thu tiền"): the very pages of Kế toán's payment entries (list, add form, the entry's
 * drawer) at `/sales/receipts`, because the route under the Kế toán module closes with it. The pages read their own list path from
 * the address they were opened at (`client/pages/accounting/payments/base.ts`). They open for whoever may view the payment
 * entry, as the original does, and the server checks every request.
 */
const NAME = 'salesReceipts';

export const SALES_RECEIPTS_ROUTE: AppClientRouteDefinition = {
  ...PAYMENT_ROUTE,
  name: NAME,
  path: 'receipts',
  // Said in the seller's words (one name, "Thu tiền", for the menu, the breadcrumb and the list).
  navigation: {
    ...PAYMENT_ROUTE.navigation!,
    title: 'sales.payment.listTitle',
  },
  breadcrumb: { title: 'sales.payment.listTitle' },
  children: (PAYMENT_ROUTE.children ?? []).map((child) => ({
    ...child,
    ...(child.presentation
      ? {
          presentation: {
            ...child.presentation,
            title: String(child.name).endsWith('New')
              ? 'sales.payment.newTitle'
              : 'sales.payment.listTitle',
          },
        }
      : {}),
    name: `${NAME}${String(child.name).replace(String(PAYMENT_ROUTE.name), '')}`,
  })) as readonly AppClientRouteDefinition[],
};
