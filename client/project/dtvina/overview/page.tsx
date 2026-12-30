import { ChartNoAxesCombined } from 'lucide-react';
import type { ReactElement } from 'react';

import { EmptyPage } from '../crm/empty-page.js';

export default function OverviewPage(): ReactElement {
  return <EmptyPage title='dtvOverview.title' icon={ChartNoAxesCombined} />;
}
