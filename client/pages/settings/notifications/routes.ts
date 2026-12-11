import { Bell, History, ListChecks, RadioTower } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

const SETTINGS_READ = {
  resource: { type: 'settings', id: 'notification.settings' },
  action: 'read',
} as const;

/**
 * System settings → Thông báo (docs/design/notification-settings.md, .agents/rules/notification-templates.md): a
 * module of three tabs. "Loại thông báo" and "Kênh gửi" read the settings item `notification.settings`; "Lịch sử gửi"
 * keeps the plugin's log page grant `page:notification.logs`, so a viewer allowed only one sees only that tab. A kind
 * and a notification each open in a drawer with its own address, so Back closes it. The old template directory's
 * addresses forward to the matrix (`notificationLegacy`, no navigation).
 *
 * Application change: this replaces `includeNotificationTemplateRoutes` (the former
 * pages/settings/notification-routes.ts), which added only the plugin's read-only template page when a mailer was
 * configured; approval and assignment notices make notifications business everywhere, and the module now holds the
 * real switches, words, tests and log.
 */
const notificationRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.automation,
    kind: 'module',
    name: 'notificationManagement',
    // Module tone (docs/design/visual-language.md): green, the tone `SETTINGS_MODULE_TONES` gives Notifications.
    navigation: withTone({
      title: 'notificationSettings.title',
      description: 'notificationSettings.description',
      icon: Bell,
      tone: 'green',
    }),
    breadcrumb: { title: 'notificationSettings.title' },
    children: [
      {
        name: 'notificationTypes',
        path: '/notifications/types',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: {
          title: 'notificationSettings.types.tab',
          icon: ListChecks,
        },
        breadcrumb: { title: 'notificationSettings.types.tab' },
        componentLoader: () => import('./types.js'),
        children: [
          {
            name: 'notificationType',
            path: ':scenarioId',
            presentation: {
              kind: 'drawer',
              title: 'notificationSettings.drawer.title',
            },
            componentLoader: () => import('./type-drawer.js'),
          },
        ],
      },
      {
        name: 'notificationChannels',
        path: '/notifications/channels',
        auth: 'required',
        authz: SETTINGS_READ,
        navigation: {
          title: 'notificationSettings.channels.tab',
          icon: RadioTower,
        },
        breadcrumb: { title: 'notificationSettings.channels.tab' },
        componentLoader: () => import('./channels.js'),
      },
      {
        name: 'notificationHistory',
        path: '/notifications/history',
        auth: 'required',
        authz: {
          resource: { type: 'page', id: 'notification.logs' },
          action: 'access',
        },
        navigation: {
          title: 'notificationSettings.history.tab',
          icon: History,
        },
        breadcrumb: { title: 'notificationSettings.history.tab' },
        componentLoader: () => import('./history.js'),
        children: [
          {
            name: 'notificationLog',
            path: ':logId',
            presentation: {
              kind: 'drawer',
              title: 'notificationSettings.log.title',
            },
            componentLoader: () => import('./log-drawer.js'),
          },
        ],
      },
      {
        // The old template directory's addresses; no navigation, so it is not a tab.
        name: 'notificationLegacy',
        path: '/notifications/templates',
        auth: 'required',
        authz: SETTINGS_READ,
        componentLoader: () => import('./legacy.js'),
        children: [
          {
            name: 'notificationLegacyTemplate',
            path: ':templateId',
            componentLoader: () => import('./legacy.js'),
          },
        ],
      },
    ],
  },
]);

export default notificationRoutes;
