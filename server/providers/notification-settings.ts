import { APP_NAMESPACE } from './audit.js';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import {
  describeInvitationEmailChannel,
  type UsersConfig,
} from '@nocobase/app-plugin-users/server/config';
import type { Application } from '@nocobase/app-server/application';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import { i18nToken } from '@nocobase/app-server/i18n';
import { loggingToken } from '@nocobase/app-server/logging';
import type { MailersConfig } from '@nocobase/app-server/mailers/config';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider, type ServiceToken } from '@nocobase/service-provider';

import { accountingScenarios } from '../accounting/accounting-mail.js';
import { approvalScenarios, channelsOf } from '../approval/notify.js';
import { workScenarios } from '../assignment/notify.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { submissionScenarios } from '../documents/submission-queue.js';
import { excelScenarios } from '../excel/notify.js';
import {
  NOTIFICATION_SETTINGS,
  NotificationSettingsService,
  notificationSettingsToken,
  type ScenarioSpec,
} from '../notification-settings/service.js';
import { reorderScenarios } from '../purchasing/reorder-notify.js';
import { rfqScenarios } from '../purchasing/rfq-mail.js';
import { quotationScenarios } from '../sales/quotation-mail.js';
import { mentionScenario } from '../record-page/notify.js';
import { customerReplyScenario } from '../sales/reply-notify.js';
import { systemStatusScenarios } from '../system-status/notify.js';
import { todoScenarios } from '../todo/notify.js';
import { appText } from './audit.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import {
  PushReminderService,
  pushReminderKind,
  pushReminderScenario,
  pushReminderToken,
  type PushReminderNotice,
} from '../notification-settings/push-reminder.js';
import { userDirectoryToken } from '../users/directory.js';

const INVITATION = 'users.invitation';

import { userAdminServiceToken } from '../users/admin.js';

/**
 * System settings › Thông báo (docs/design/notification-settings.md): the service behind the switches, the words and
 * the test sends, its settings item `notification.settings` (read, update, test), and every kind of notification the
 * application sends. The kinds of approvals, work, comments and Excel are the application's own; the invitation is the
 * Users plugin's, listed from its template once every provider has booted.
 */
export default class NotificationSettingsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/notification-settings';
  private readonly releases: (() => void)[] = [];

  override register(): void {
    this.registerPushReminder();
    const container = this.app.container;
    const config = this.app.config;
    const optional = <T>(token: ServiceToken<T>): T | undefined =>
      container.has(token) ? container.resolve(token) : undefined;
    container.singleton(notificationSettingsToken, () => {
      const app = config.get<AppIdentityConfig>('app');
      const notification = config.get<NotificationConfigInput>('notification');
      const logger = optional(loggingToken)?.getLogger('notification-settings');
      const configured = notification as
        | {
            channels?: Readonly<
              Record<string, { type?: string; provider?: string }>
            >;
          }
        | undefined;
      return new NotificationSettingsService({
        database: container.resolve(databaseManagerToken),
        appName: this.app.appName,
        locale:
          config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
          'en-US',
        channels: channelsOf(notification),
        // The channel's type only (`smtp`, `web-push`…), never its host, key or sender.
        providerOf: (name) => {
          const channel = configured?.channels?.[name];
          return channel?.type ?? channel?.provider ?? null;
        },
        basePath: app?.publicBasePath ?? '',
        ...(app?.publicOrigin ? { publicOrigin: app.publicOrigin } : {}),
        i18n: () => optional(i18nToken),
        notifications: () => optional(notificationServiceToken),
        webPush: () => optional(webPushServiceToken),
        users: () => optional(userAdministrationServiceToken),
        administrator: async (userId) =>
          (
            (await optional(
              userAdminServiceToken,
            )?.administratorRecipients()) ?? []
          ).some((person) => person.id === userId),
        directory: async () =>
          (await optional(userDirectoryToken)?.people())?.map((person) => ({
            id: person.id,
            email: person.email,
            disabled: person.disabled,
          })) ?? [],
        audit: () => optional(auditServiceToken),
        templates: () => optional(notificationTemplateRegistryToken),
        ...(logger
          ? {
              logger: {
                warn: (bindings: object, message: string) =>
                  logger.warn(bindings, message),
              },
            }
          : {}),
      });
    });
  }

  /** The reminder to turn on push (`notification-settings/push-reminder.ts`): sent with `notify()` by the outbox. */
  private registerPushReminder(): void {
    const container = this.app.container;
    const optional = <T>(token: ServiceToken<T>): T | undefined =>
      container.has(token) ? container.resolve(token) : undefined;
    container.singleton(pushReminderToken, () => {
      const logger = optional(loggingToken)?.getLogger('notification-settings');
      return new PushReminderService({
        database: container.resolve(databaseManagerToken),
        people: async () =>
          (await optional(userDirectoryToken)?.people())?.map((person) => ({
            id: person.id,
            disabled: person.disabled,
          })) ?? [],
        webPush: () => optional(webPushServiceToken),
        notifications: () => optional(notificationServiceToken),
        outbox: () => optional(noticeOutboxToken),
        audit: () => optional(auditServiceToken),
        i18n: () => optional(i18nToken),
        locale:
          this.app.config.get<{ defaultLocale?: string }>('i18n')
            ?.defaultLocale ?? 'en-US',
        appName: this.app.appName,
        ...(logger
          ? {
              logger: {
                warn: (bindings: object, message: string) =>
                  logger.warn(bindings, message),
              },
            }
          : {}),
      });
    });
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const settings = container.resolve(notificationSettingsToken);
    const optional = <T>(token: ServiceToken<T>): T | undefined =>
      container.has(token) ? container.resolve(token) : undefined;
    const reminder = container.resolve(pushReminderToken);
    this.releases.push(settings.register(pushReminderScenario()));
    const outbox = optional(noticeOutboxToken);
    if (outbox)
      this.releases.push(
        outbox.register('pushReminder', (notices) =>
          reminder.deliver(notices as unknown as readonly PushReminderNotice[]),
        ),
      );
    const registry = optional(notificationTemplateRegistryToken);
    if (registry)
      this.releases.push(registry.register(pushReminderKind(reminder)));
    for (const spec of [
      ...approvalScenarios(),
      ...workScenarios(),
      ...reorderScenarios(),
      ...rfqScenarios(),
      ...quotationScenarios(),
      customerReplyScenario(),
      mentionScenario(),
      ...todoScenarios(),
      ...excelScenarios(),
      ...submissionScenarios(),
      ...accountingScenarios(),
      ...systemStatusScenarios(),
    ])
      this.releases.push(settings.register(spec));
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.notifications',
        title: appText('notificationSettings.permissions.section'),
        parent: 'administration',
      });
      authz.settings.add({
        id: NOTIFICATION_SETTINGS.id,
        title: appText('notificationSettings.permissions.settings'),
        actions: NOTIFICATION_SETTINGS.actions.map((name) => ({
          name,
          title: appText(`notificationSettings.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: NOTIFICATION_SETTINGS.id },
        { section: 'erp2.notifications' },
      );
    }
    if (container.has(auditServiceToken))
      container.resolve(auditServiceToken).registerObjectType({
        type: 'notification.settings',
        subsystem: SETTINGS_SUBSYSTEM,
        module: 'notifications',
      });
  }

  override async start(): Promise<void> {
    // The invitation's template is registered by the Users plugin; read it once every provider has booted.
    const container = this.app.container;
    const view = container.has(notificationTemplateRegistryToken)
      ? container.resolve(notificationTemplateRegistryToken).get(INVITATION)
      : undefined;
    if (!view) return;
    const invitation = describeInvitationEmailChannel({
      invitations: this.app.config.get<UsersConfig>('users')?.invitations,
      mailers: this.app.config.get<MailersConfig>('mailers'),
      channels: this.app.config.get<{
        channels?: Readonly<Record<string, { enabled?: boolean }>>;
      }>('notification')?.channels,
    });
    const spec: ScenarioSpec = {
      id: INVITATION,
      group: 'account',
      // The plugin's own category is the bare English word "Account".
      category: {
        ns: APP_NAMESPACE,
        key: 'notificationSettings.invitationCategory',
        defaultValue: 'Account',
      },
      name: view.name,
      trigger: view.trigger,
      recipients: view.recipients,
      // An email the Users plugin sends through its own mailer: it cannot be turned off, or nobody could be invited.
      channels: ['email'],
      required: ['email'],
      configured: (channel) => channel === 'email' && invitation.configured,
    };
    this.releases.push(
      container.resolve(notificationSettingsToken).register(spec),
    );
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
  }
}
