import type { ReactElement } from 'react';

import { OpeningInvoicesPage } from '../accounting/opening/page.js';

export default function SupplierOpeningDebtsPage(): ReactElement {
  return <OpeningInvoicesPage debts='purchase' />;
}
