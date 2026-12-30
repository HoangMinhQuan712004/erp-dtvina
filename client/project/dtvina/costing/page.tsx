import { Calculator } from 'lucide-react';
import type { ReactElement } from 'react';

import { EmptyPage } from '../crm/empty-page.js';

export default function CostingPage(): ReactElement {
  return <EmptyPage title='dtvCosting.title' icon={Calculator} />;
}
