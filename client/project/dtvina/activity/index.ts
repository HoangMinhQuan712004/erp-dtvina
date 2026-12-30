import { CalendarDays } from 'lucide-react';

import { crmPage, viewOf, type ClientPart } from '../crm/part.js';

/** Lịch làm việc: visits and calls with customers, what came of them and what is next (stream B). */
export const activityPart: ClientPart = {
  routes: (parent) => [
    crmPage(parent, {
      name: 'dtvActivities',
      path: '/sales/calendar',
      title: 'dtvActivity.title',
      icon: CalendarDays,
      // Until the part has a type of its own to ask for.
      authz: viewOf('customer'),
      load: () => import('./page.js'),
    }),
  ],
  links: [],
};
