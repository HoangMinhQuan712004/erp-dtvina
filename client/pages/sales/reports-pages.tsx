import type { ReactElement } from 'react';

import { PartySummaryPage } from '../accounting/analysis/party-summary-page.js';
import { AgingReceivablePage } from '../accounting/reports/aging-page.js';
import { PartyLedgerPage } from '../accounting/reports/ledger-page.js';
import { SalesWords } from './sales-words.js';
import { ReportsBaseProvider } from '../accounting/reports/reports-base.js';

/**
 * The receivable reports of Bán hàng. They are the screens of Kế toán's reports read from `/api/sales/reports/…` (the same
 * service, so the same numbers), which stay open with Kế toán off and answer without accounts, cost centres, dimensions or
 * finance books. Each needs `sales.reports`, not `accounting.reports`.
 */
export function SalesAgingPage(): ReactElement {
  return (
    <ReportsBaseProvider value='sales'>
      <SalesWords>
        <AgingReceivablePage />
      </SalesWords>
    </ReportsBaseProvider>
  );
}

export function SalesPartyLedgerPage(): ReactElement {
  return (
    <ReportsBaseProvider value='sales'>
      <SalesWords>
        <PartyLedgerPage />
      </SalesWords>
    </ReportsBaseProvider>
  );
}

export function SalesPartySummaryPage(): ReactElement {
  return (
    <ReportsBaseProvider value='sales'>
      <SalesWords>
        <PartySummaryPage />
      </SalesWords>
    </ReportsBaseProvider>
  );
}
