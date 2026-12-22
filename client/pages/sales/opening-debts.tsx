import type { ReactElement } from 'react';

import { OpeningInvoicesPage } from '../accounting/opening/page.js';

export default function CustomerOpeningDebtsPage(): ReactElement {
  return <OpeningInvoicesPage debts='sales' />;
}
