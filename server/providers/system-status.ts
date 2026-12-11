import { jobsRedisInspectorToken } from '@erp2/app-plugin-jobs-redis/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { i18nToken } from '@nocobase/app-server/i18n';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider, type ServiceToken } from '@nocobase/service-provider';

import { channelsOf } from '../approval/notify.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { ATTACHMENT_DISK } from '../documents/attachments.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import {
  SystemNotifier,
  systemTemplateDefinitions,
  type SystemNotice,
} from '../system-status/notify.js';
import {
  CHECK_EVERY_MS,
  SystemStatusService,
  systemStatusServiceToken,
  type Alert,
} from '../system-status/service.js';
import { createChecks } from '../system-status/sources.js';
import { userAdminServiceToken } from '../users/admin.js';

/**
 * System settings › Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5; `.agents/rules/system-status.md`): the six
 * checks, the ten minute job and its notices to the system administrators. Reading the page takes the permission of the
 * background jobs page (`settings:jobs.backend` read), so no role needs a new grant.
 */
export default class SystemStatusProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/system-status';
  private readonly releases: (() => void)[] = [];
  private schedule?: ScheduleExecutor;
  private notifier?: SystemNotifier;

  private optional<T>(token: ServiceToken<T>): T | undefined {
    const container = this.app.container;
    return container.has(token) ? container.resolve(token) : undefined;
  }

  private logger() {
    const logger = this.optional(loggingToken)?.getLogger('system-status');
    return logger
      ? {
          warn: (bindings: object, message: string) =>
            logger.warn(bindings, message),
        }
      : undefined;
  }

  private systemNotifier(): SystemNotifier {
    const config = this.app.config;
    const logger = this.logger();
    const inbox = channelsOf(
      config.get<NotificationConfigInput>('notification'),
    ).inbox;
    this.notifier ??= new SystemNotifier({
      notifications: () => this.optional(notificationServiceToken),
      i18n: () => this.optional(i18nToken),
      settings: () => this.optional(notificationSettingsToken),
      locale:
        config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
        'en-US',
      ...(inbox ? { inbox } : {}),
      ...(logger ? { logger } : {}),
    });
    return this.notifier;
  }

  /** One notice per system administrator, written with the change that raised it (the notice outbox). */
  private async announce(tx: DatabaseConnection, alert: Alert): Promise<void> {
    const people =
      (await this.optional(userAdminServiceToken)?.administratorRecipients(
        tx,
      )) ?? [];
    const notices: SystemNotice[] = people.map((person) => ({
      key: `system-status:${alert.check.key}:${alert.event}:${alert.version}:${person.id}`,
      userId: person.id,
      event: alert.event,
      check: alert.check.key,
    }));
    if (!notices.length) return;
    const outbox = this.optional(noticeOutboxToken);
    if (outbox)
      await outbox.write(
        tx,
        'systemStatus',
        `systemStatus:${alert.check.key}`,
        notices,
      );
    else
      tx.afterCommit(async () => {
        await this.systemNotifier().deliver(notices);
      });
  }

  override register(): void {
    const container = this.app.container;
    const config = this.app.config;
    container.singleton(systemStatusServiceToken, () => {
      const database = container.resolve(databaseManagerToken);
      const logger = this.logger();
      const drive = () =>
        config.get<{
          default?: string;
          disks?: { local?: { location?: string } };
        }>('drive');
      return new SystemStatusService({
        database,
        checks: createChecks({
          connection: () => database.connection(),
          notification: () => config.get('notification'),
          mailers: () => config.get('mailers'),
          jobs: () => config.get('jobs'),
          inspector: () => this.optional(jobsRedisInspectorToken),
          disk: () =>
            container
              .resolve(driveManagerToken)
              .use(drive()?.default || ATTACHMENT_DISK),
          // The file system disk's directory is the application's storage directory.
          storagePath: () => drive()?.disks?.local?.location ?? process.cwd(),
        }),
        announce: (tx, alert) => this.announce(tx, alert),
        ...(logger ? { logger } : {}),
      });
    });
  }

  override boot(): Promise<void> {
    const outbox = this.optional(noticeOutboxToken);
    if (outbox)
      this.releases.push(
        outbox.register('systemStatus', (notices) =>
          this.systemNotifier().deliver(
            notices as unknown as readonly SystemNotice[],
          ),
        ),
      );
    const registry = this.optional(notificationTemplateRegistryToken);
    if (registry) {
      const notification =
        this.app.config.get<NotificationConfigInput>('notification');
      const inbox = channelsOf(notification).inbox;
      const channels = () =>
        inbox
          ? [describeNotificationTemplateChannel(notification, inbox)]
          : [];
      for (const definition of systemTemplateDefinitions(
        this.systemNotifier(),
        channels,
      ))
        this.releases.push(registry.register(definition));
    }
    return Promise.resolve();
  }

  override async start(): Promise<void> {
    const executors = this.optional(jobExecutorServiceToken);
    if (!executors) return;
    const service = this.app.container.resolve(systemStatusServiceToken);
    const schedule = executors.getScheduleExecutor('erp2.system-status');
    await schedule.addJob({
      name: 'system-status-check',
      options: { every: CHECK_EVERY_MS },
      payload: {},
      execute: async () => {
        await service.tick();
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
