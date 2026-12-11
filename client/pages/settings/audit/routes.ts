import { History, ScrollText, Timer } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

/**
 * System settings → Audit (docs/design/audit.md, "Giao diện"): a module of two tabs, the trail and its retention. Each
 * tab is authorized by its own settings item, so a viewer allowed one sees only that tab.
 */
const auditRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.automation,
    kind: 'module',
    name: 'auditManagement',
    // Module tone (docs/design/visual-language.md): amber, "tracking and keeping a trail".
    navigation: withTone({
      title: 'audit.title',
      description: 'audit.description',
      icon: History,
      tone: 'amber',
    }),
    breadcrumb: { title: 'audit.title' },
    children: [
      {
        name: 'auditEvents',
        path: '/audit/events',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'audit.events' },
          action: 'read',
        },
        navigation: { title: 'audit.eventsTab', icon: ScrollText },
        breadcrumb: { title: 'audit.eventsTab' },
        componentLoader: () => import('./events.js'),
        children: [
          {
            name: 'auditEvent',
            path: ':eventId',
            presentation: { kind: 'drawer', title: 'audit.detail.title' },
            componentLoader: () => import('./event-detail.js'),
          },
        ],
      },
      {
        name: 'auditRetention',
        path: '/audit/retention',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'audit.retention' },
          action: 'read',
        },
        navigation: { title: 'audit.retentionTab', icon: Timer },
        breadcrumb: { title: 'audit.retentionTab' },
        componentLoader: () => import('./retention.js'),
      },
    ],
  },
]);

export default auditRoutes;
