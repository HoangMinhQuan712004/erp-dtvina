import { CalendarDays } from 'lucide-react';
import type { ReactElement } from 'react';

import { EmptyPage } from '../crm/empty-page.js';

export default function ActivityPage(): ReactElement {
  return <EmptyPage title='dtvActivity.title' icon={CalendarDays} />;
}
