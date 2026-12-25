import type { ReactElement } from 'react';

import { PartyLedgerPage } from '../accounting/reports/ledger-page.js';
import { SalesWords } from './sales-words.js';
import { ReportsBaseProvider } from '../accounting/reports/reports-base.js';

/**
 * The customer ledger of Bán hàng: Kế toán's screen read from `/api/sales/reports/…` (the same service, so the same numbers),
 * open with Kế toán off and without accounts, cost centres, dimensions or finance books. It needs `sales.reports`.
 */
export function SalesPartyLedgerPage(): ReactElement {
  return (
    <ReportsBaseProvider value='sales'>
      <SalesWords>
        <PartyLedgerPage />
      </SalesWords>
    </ReportsBaseProvider>
  );
}
