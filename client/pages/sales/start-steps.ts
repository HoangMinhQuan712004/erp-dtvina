import {
  useDocumentCan,
  useRouteCan,
} from '../../routing/document-view-access.js';
import { useFeatureOff } from '#lib/features';

import { OPENING_DEBTS_PATH } from './receipts/paths.js';

/** One step of "Bắt đầu": the page it opens must exist (a step whose page is switched off is not drawn). */
export interface SalesStartStep {
  readonly key: string;
  readonly to: string;
  /** The words of the step, when they are not the key's own. */
  readonly words?: string;
}

/** The first things a company sets up to sell, each only to who may take it. */
export function useSalesStartSteps(): readonly SalesStartStep[] {
  const mayAddCustomer = useDocumentCan('customer', 'create').can;
  const mayAddPrices = useDocumentCan('priceList', 'create').can;
  const maySettle = useRouteCan({
    resource: { type: 'settings', id: 'sales.settings' },
    action: 'update',
  }).can;
  const mayOpenBooks = useRouteCan({
    resource: { type: 'settings', id: 'accounting.openingInvoices' },
    action: 'create',
  }).can;
  const booksOff = useFeatureOff('accounting');
  const shortEntry = useFeatureOff('fullEntry');
  const allSteps: (SalesStartStep | false)[] = [
    mayAddCustomer && { key: 'customer', to: '/sales/customers/new' },
    // A project of short forms types prices in its one price table; there is no list to add.
    mayAddPrices &&
      (shortEntry
        ? { key: 'priceList', words: 'prices', to: '/sales/price-lists' }
        : { key: 'priceList', to: '/sales/price-lists/new' }),
    maySettle && { key: 'credit', to: '/settings/general/selling' },
    (booksOff ? maySettle : mayOpenBooks) && {
      key: 'opening',
      to: booksOff ? OPENING_DEBTS_PATH : '/accounting/opening-invoices',
    },
  ];
  return allSteps.filter((step): step is SalesStartStep => step !== false);
}
