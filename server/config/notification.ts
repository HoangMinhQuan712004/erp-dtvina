import { defineMailChannelsConfig } from '@nocobase/app-plugin-notification-providers/config';
import { type AppConfigFactory } from '@nocobase/app-server/config';
import type { NotificationConfig } from '@nocobase/app-plugin-notification/server';

/**
 * Application change: a Delivery the provider refuses for now (web push 429 or 5xx, a mail server's temporary error)
 * is tried again, at the provider's Retry-After when it sends one, otherwise 15 s later, three attempts in all. The
 * plugin's own default is a single attempt. See .agents/rules/notifications.md.
 */
const notification: AppConfigFactory<NotificationConfig> =
  defineMailChannelsConfig({
    defaults: { channels: {}, retry: { maxAttempts: 3, intervalMs: 15_000 } },
  });

export default notification;
