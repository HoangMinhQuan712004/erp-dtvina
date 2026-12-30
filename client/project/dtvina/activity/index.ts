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
      // The rights are those of the customer (`server/project/dtvina/activity/service.ts`).
      authz: viewOf('customer'),
      load: () => import('./page.js'),
    }),
  ],
  links: [],
};
