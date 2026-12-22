import concurrency from '@nocobase/app-plugin-concurrency/server';
import messageBroker from '@nocobase/app-plugin-message-broker/server';
import foundation from '@nocobase/app-plugin-foundation/server';
import restrictionRules from '@nocobase/app-plugin-authz-restriction-rules/server';
import apiKeys from '@nocobase/app-plugin-api-keys/server';
import authentication from '@nocobase/app-plugin-authentication/server';
import authorization from '@nocobase/app-plugin-authorization/server';
import databaseExplorer from '@nocobase/app-plugin-database-explorer/server';
import users from '@nocobase/app-plugin-users/server';
import i18n from '@nocobase/app-plugin-i18n/server';
import notification from '@nocobase/app-plugin-notification/server';
import notificationInApp from '@nocobase/app-plugin-notification-in-app/server';
import notificationProviders from '@nocobase/app-plugin-notification-providers/server';
import {
  defineServerPlugins,
  type AppServerPlugins,
} from '@nocobase/app-server/plugins';
import scheduler from '@nocobase/app-plugin-scheduler/server';
import file from '@nocobase/app-plugin-file/server';
import { defineWebPushPlugin } from '@nocobase/app-plugin-notification-web-push/server';
import agents from '@nocobase/app-plugin-agents/server';
import jobsRedis from '@erp2/app-plugin-jobs-redis/server';
import concurrencyRedis from '@erp2/app-plugin-concurrency-redis/server';
import queueRedis from '@erp2/app-plugin-queue-redis/server';
import realtimeRedis from '@erp2/app-plugin-realtime-redis/server';

/**
 * Web push names the app: the app icon, a status-bar badge for Android (scripts/make-app-icons.mjs) and Open/Later
 * actions. The worker is one static script per application, so its fallback title and action labels are in the
 * application's default language (vi-VN); titles and bodies of real notices stay per-recipient. The badge and the
 * actions need the patched plugin (patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch).
 */
const notificationWebPush = defineWebPushPlugin({
  title: 'Quốc Thắng ERP',
  icon: 'assets/icon-192.png',
  badge: 'assets/badge-96.png',
  openLabel: 'Mở',
  laterLabel: 'Để sau',
});

const serverPlugins: AppServerPlugins = defineServerPlugins([
  concurrency,
  messageBroker,
  authentication,
  authorization,
  restrictionRules,
  databaseExplorer,
  users,
  apiKeys,
  i18n,
  notification,
  notificationInApp,
  notificationProviders,
  file,
  scheduler,
  foundation,
  notificationWebPush,
  agents,
  jobsRedis,
  concurrencyRedis,
  queueRedis,
  realtimeRedis,
]);

export default serverPlugins;
