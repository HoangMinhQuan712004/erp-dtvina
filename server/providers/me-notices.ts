import {
  notificationServiceToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { Application } from '@nocobase/app-server/application';
import { i18nToken } from '@nocobase/app-server/i18n';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import {
  createServiceToken,
  ServiceProvider,
  type ServiceToken,
} from '@nocobase/service-provider';

import { channelsOf } from '../approval/notify.js';
import { expiringKeyNotices } from '../me/key-expiry.js';
import { MeNotifier, meNoticeScenarios } from '../me/notices.js';
import { notificationSettingsToken } from '../notification-settings/service.js';

export const meNotifierToken: ServiceToken<MeNotifier> =
  createServiceToken<MeNotifier>('erp2/me/notifier');

/** How often the schedule looks for keys about to expire; the notice key makes a second look harmless. */
export const KEY_EXPIRY_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * The notices of the personal pages (`server/me/notices.ts`): the kinds of System settings › Thông báo, the notifier,
 * and the schedule of keys about to expire (one process runs each tick).
 */
export default class MeNoticesProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/me-notices';
  private readonly releases: (() => void)[] = [];
  private schedule?: ScheduleExecutor;

  private optional<T>(token: ServiceToken<T>): T | undefined {
    return this.app.container.has(token)
      ? this.app.container.resolve(token)
      : undefined;
  }

  override register(): void {
    const container = this.app.container;
    container.singleton(meNotifierToken, () => {
      const config = this.app.config;
      const { inbox, push } = channelsOf(
        config.get<NotificationConfigInput>('notification'),
      );
      const logger = this.optional(loggingToken)?.getLogger('me-notices');
      return new MeNotifier({
        notifications: () => this.optional(notificationServiceToken),
        i18n: () => this.optional(i18nToken),
        settings: () => this.optional(notificationSettingsToken),
        locale:
          config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
          'en-US',
        ...(inbox ? { inbox } : {}),
        ...(push ? { push } : {}),
        webPush: () => this.optional(webPushServiceToken),
        basePath:
          config.get<{ publicBasePath?: string }>('app')?.publicBasePath ?? '',
        ...(logger ? { logger } : {}),
      });
    });
  }

  override boot(): Promise<void> {
    const settings = this.optional(notificationSettingsToken);
    if (settings)
      for (const spec of meNoticeScenarios())
        this.releases.push(settings.register(spec));
    return Promise.resolve();
  }

  override async start(): Promise<void> {
    const executors = this.optional(jobExecutorServiceToken);
    if (!executors) return;
    const database = this.app.container.resolve(databaseManagerToken);
    const notifier = this.app.container.resolve(meNotifierToken);
    const schedule = executors.getScheduleExecutor('erp2.me-notices');
    await schedule.addJob({
      name: 'api-key-expiring',
      options: { every: KEY_EXPIRY_EVERY_MS },
      payload: {},
      execute: async () => {
        await notifier.deliver(await expiringKeyNotices(database));
      },
    });
    await schedule.setup();
    this.schedule = schedule;
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
    await this.schedule?.shutdown();
    this.schedule = undefined;
  }
}
