import { useMemo } from 'react';

import {
  DOCUMENT_TYPE_ROUTES,
  resolveDocumentLinks,
  type DocumentLinks,
} from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';

/** The shared catalogue has no entry for the payment entry; the home page opens its list and records, so it names them. */
const ROUTES = [
  ...DOCUMENT_TYPE_ROUTES,
  {
    type: 'paymentEntry',
    title: 'accountingPayment.title',
    // With Kế toán off the payments are Mua hàng's own pages.
    list: ['accountingPaymentEntries', 'purchasingPayments'],
    create: ['accountingPaymentEntriesNew', 'purchasingPaymentsNew'],
    record: ['accountingPaymentEntriesRecord', 'purchasingPaymentsRecord'],
  },
  // "Báo cáo" of the money block opens the trial balance.
  { type: 'reports', title: '', list: 'accountingTrialBalance' },
];

export function useHomeLinks(): DocumentLinks {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  return useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey, ROUTES),
    [routes, denied],
  );
}
