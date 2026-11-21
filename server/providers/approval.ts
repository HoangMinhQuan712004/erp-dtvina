import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { Application } from '@nocobase/app-server/application';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import { i18nToken } from '@nocobase/app-server/i18n';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  ApprovalNotifier,
  channelsOf,
  PUSH_HOOK,
  templateDefinitions,
} from '../approval/notify.js';
import { ApprovalService, approvalServiceToken } from '../approval/service.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { organizationServiceToken } from '../organization/service.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import { approvalGateToken } from '../process/approval.js';
import { processEngineToken } from '../process/engine.js';

const SWEEP_MS = 60_000;

/**
 * The approval engine (build-plan.md, phase 9; docs/design/approval.md): the service behind the process's
 * `ApprovalGate`, its notices on the configured in-app, web push and email channels, their scenarios in the template
 * directory, and the sweep of reminders, deadlines, unsent notices and delegations starting, every minute.
 */
export default class ApprovalProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/approval';
  private readonly releases: (() => void)[] = [];
  private schedule?: { shutdown(): Promise<void> };

  override register(): void {
    const container = this.app.container;
    const config = this.app.config;
    container.singleton(approvalServiceToken, () => {
      const app = config.get<AppIdentityConfig>('app');
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('approval')
        : undefined;
      const notifier = new ApprovalNotifier({
        notifications: () =>
          container.has(notificationServiceToken)
            ? container.resolve(notificationServiceToken)
            : undefined,
        webPush: () =>
          container.has(webPushServiceToken)
            ? container.resolve(webPushServiceToken)
            : undefined,
        users: () =>
          container.has(userAdministrationServiceToken)
            ? container.resolve(userAdministrationServiceToken)
            : undefined,
        i18n: () =>
          container.has(i18nToken) ? container.resolve(i18nToken) : undefined,
        settings: () =>
          container.has(notificationSettingsToken)
            ? container.resolve(notificationSettingsToken)
            : undefined,
        channels: channelsOf(
          config.get<NotificationConfigInput>('notification'),
        ),
        basePath: app?.publicBasePath ?? '',
        ...(app?.publicOrigin ? { publicOrigin: app.publicOrigin } : {}),
        locale:
          config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
          'en-US',
        ...(logger
          ? {
              logger: {
                warn: (bindings: object, message: string) =>
                  logger.warn(bindings, message),
              },
            }
          : {}),
      });
      return new ApprovalService({
        database: container.resolve(databaseManagerToken),
        registry: container.resolve(documentRegistryToken),
        organization: () => container.resolve(organizationServiceToken),
        authz: () => container.resolve(authorizationToken),
        users: () =>
          container.has(userAdministrationServiceToken)
            ? container.resolve(userAdministrationServiceToken)
            : undefined,
        audit: () =>
          container.has(auditServiceToken)
            ? container.resolve(auditServiceToken)
            : undefined,
        engine: () => container.resolve(processEngineToken),
        notifier,
      });
    });
    container.singleton(approvalGateToken, () =>
      container.resolve(approvalServiceToken),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const service = container.resolve(approvalServiceToken);
    const notifier = service.notifier;
    const notification =
      this.app.config.get<NotificationConfigInput>('notification');
    // A task notice is pushed only while it is still the recipient's to decide; other notices always.
    if (container.has(webPushServiceToken))
      this.releases.push(
        container
          .resolve(webPushServiceToken)
          .beforeSend(PUSH_HOOK, async (input) => {
            const context = input.message.beforeSend?.context as
              { taskId?: string; userId?: string } | undefined;
            if (!context?.taskId) return {};
            return (await service.stillPending(
              context.taskId,
              input.device.userId,
            ))
              ? {}
              : false;
          }),
      );
    if (container.has(notificationTemplateRegistryToken)) {
      const registry = container.resolve(notificationTemplateRegistryToken);
      const names = notifier.channels;
      // Only the channels a kind is built for, so the directory no longer lists email for "được duyệt".
      const channels = (built: readonly ('inbox' | 'push' | 'email')[]) =>
        built
          .map((channel) => names[channel])
          .filter((name): name is string => !!name)
          .map((name) =>
            describeNotificationTemplateChannel(notification, name),
          );
      for (const definition of templateDefinitions(notifier, channels))
        this.releases.push(registry.register(definition));
    }
    // Only a derived boolean reaches the browser (notification-management.ts does the same for invitations).
    this.app.config.mergeDefaults({
      client: {
        notificationTemplates: { approvalConfigured: notifier.configured },
      },
    });
    if (container.has(auditServiceToken)) {
      const audit = container.resolve(auditServiceToken);
      for (const type of ['approval.flow', 'approval.delegation'])
        audit.registerObjectType({
          type,
          subsystem: SETTINGS_SUBSYSTEM,
          module: 'process',
        });
    }
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const service = container.resolve(approvalServiceToken);
    const schedule = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.approval');
    await schedule.addJob({
      name: 'approval-sweep',
      options: { every: SWEEP_MS },
      payload: {},
      execute: async () => {
        await service.sweep();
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
