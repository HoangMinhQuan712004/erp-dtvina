import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import { inAppNotificationStoreToken } from '@nocobase/app-plugin-notification-in-app/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { Application } from '@nocobase/app-server/application';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import { i18nToken } from '@nocobase/app-server/i18n';
import { loggingToken } from '@nocobase/app-server/logging';
import { realtimeServiceToken } from '@nocobase/app-server/realtime';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider, type ServiceToken } from '@nocobase/service-provider';

import { featuresServiceToken } from '../features/service.js';
import { channelsOf } from '../approval/notify.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { approvalServiceToken } from '../approval/service.js';
import { assignmentServiceToken } from '../assignment/service.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { submissionQueueServiceToken } from '../documents/submission-queue.js';
import { documentServiceToken } from '../documents/service.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import { organizationServiceToken } from '../organization/service.js';
import {
  RecordCommentService,
  recordCommentServiceToken,
} from '../record-page/comments.js';
import { commentFileServiceToken } from '../record-page/comment-files.js';
import { commentTopics } from '../record-page/realtime.js';
import {
  mentionTemplateDefinition,
  MentionNotifier,
} from '../record-page/notify.js';
import {
  RecordPageService,
  recordPageServiceToken,
} from '../record-page/service.js';
import { todoTemplateDefinitions, TodoNotifier } from '../todo/notify.js';
import { TodoService, todoServiceToken } from '../todo/service.js';

/**
 * The record page (build-plan.md, phase 11; docs/design/record-page.md): its one-call bundle, its activity read from
 * the audit trail, its comments with their mention notices on the configured in-app and web push channels, and the
 * mention scenario in the template directory.
 */
export default class RecordPageProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/record-page';
  private readonly releases: (() => void)[] = [];
  private topics?: ReturnType<typeof commentTopics>;

  override register(): void {
    const container = this.app.container;
    const config = this.app.config;
    const optional = <T>(token: ServiceToken<T>): T | undefined =>
      container.has(token) ? container.resolve(token) : undefined;
    container.singleton(recordCommentServiceToken, () => {
      const app = config.get<AppIdentityConfig>('app');
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('record-comments')
        : undefined;
      const notifier = new MentionNotifier({
        notifications: () => optional(notificationServiceToken),
        webPush: () => optional(webPushServiceToken),
        i18n: () => optional(i18nToken),
        settings: () => optional(notificationSettingsToken),
        channels: channelsOf(
          config.get<NotificationConfigInput>('notification'),
        ),
        basePath: app?.publicBasePath ?? '',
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
      return new RecordCommentService({
        database: container.resolve(databaseManagerToken),
        documents: () => container.resolve(documentServiceToken),
        authz: () => container.resolve(authorizationToken),
        users: () => optional(userAdministrationServiceToken),
        audit: () => optional(auditServiceToken),
        notifier,
        appName: this.app.appName,
        outbox: () => optional(noticeOutboxToken),
        files: () => container.resolve(commentFileServiceToken),
        changed: (type, recordId) => this.topics?.changed(type, recordId),
      });
    });
    // Assign To (docs/design/assign-to.md): its notices ride the comment notifier's channels and translator.
    container.singleton(todoServiceToken, () => {
      const app = config.get<AppIdentityConfig>('app');
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('todos')
        : undefined;
      return new TodoService({
        closedTypes: async () =>
          (await container.resolve(featuresServiceToken).closed()).types,
        database: container.resolve(databaseManagerToken),
        documents: () => container.resolve(documentServiceToken),
        comments: () => container.resolve(recordCommentServiceToken),
        users: () => optional(userAdministrationServiceToken),
        audit: () => optional(auditServiceToken),
        appName: this.app.appName,
        outbox: () => optional(noticeOutboxToken),
        inbox: () => optional(inAppNotificationStoreToken),
        notifier: new TodoNotifier({
          notifications: () => optional(notificationServiceToken),
          webPush: () => optional(webPushServiceToken),
          base: container.resolve(recordCommentServiceToken).notifier,
          settings: () => optional(notificationSettingsToken),
          basePath: app?.publicBasePath ?? '',
          ...(logger
            ? {
                logger: {
                  warn: (bindings: object, message: string) =>
                    logger.warn(bindings, message),
                },
              }
            : {}),
        }),
      });
    });
    container.singleton(
      recordPageServiceToken,
      () =>
        new RecordPageService({
          connection: () =>
            container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          registry: () => container.resolve(documentRegistryToken),
          comments: () => container.resolve(recordCommentServiceToken),
          todos: () => container.resolve(todoServiceToken),
          audit: () => optional(auditServiceToken),
          approval: () => optional(approvalServiceToken),
          work: () => optional(assignmentServiceToken),
          organization: () => optional(organizationServiceToken),
          queuesInBackground: (typeKey) =>
            optional(submissionQueueServiceToken)?.queues(typeKey) ?? false,
          people: async (ids) => {
            const users = optional(userAdministrationServiceToken);
            const names = new Map<string, string>();
            if (!users || !ids.length) return names;
            const page = await users.list({
              userIds: [...ids],
              pageSize: ids.length,
              kind: 'all',
            });
            for (const user of page.items) names.set(user.id, user.name);
            return names;
          },
        }),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    if (container.has(realtimeServiceToken)) {
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('record-comments')
        : undefined;
      this.topics = commentTopics(
        container.resolve(realtimeServiceToken),
        (userId, type, id) =>
          container.resolve(recordCommentServiceToken).mayView(userId, type, id),
        (bindings, message) => logger?.warn(bindings, message),
      );
    }
    // The notice outbox's rows of comments go back to the mention notifier (perf-background.md, B1).
    if (container.has(noticeOutboxToken)) {
      const mentions = container.resolve(recordCommentServiceToken).notifier;
      this.releases.push(
        container
          .resolve(noticeOutboxToken)
          .register('comment', (notices) =>
            mentions.deliver(
              notices as unknown as Parameters<typeof mentions.deliver>[0],
            ),
          ),
      );
    }
    // A deleted record takes its ToDo with it (`delete_references("ToDo", …)`).
    this.releases.push(
      container
        .resolve(documentServiceToken)
        .onRemoved((tx, record) =>
          container
            .resolve(todoServiceToken)
            .removeAllOf(tx, record.type, record.id),
        ),
    );
    if (container.has(noticeOutboxToken)) {
      const todos = container.resolve(todoServiceToken).notifier;
      this.releases.push(
        container
          .resolve(noticeOutboxToken)
          .register('todo', (notices) =>
            todos.deliver(
              notices as unknown as Parameters<typeof todos.deliver>[0],
            ),
          ),
      );
    }
    if (!container.has(notificationTemplateRegistryToken)) return;
    const notifier = container.resolve(recordCommentServiceToken).notifier;
    const notification =
      this.app.config.get<NotificationConfigInput>('notification');
    const names = notifier.channels;
    const channels = () =>
      [names.inbox, names.push]
        .filter((name): name is string => !!name)
        .map((name) => describeNotificationTemplateChannel(notification, name));
    this.releases.push(
      container
        .resolve(notificationTemplateRegistryToken)
        .register(mentionTemplateDefinition(notifier, channels)),
    );
    const todoNotifier = container.resolve(todoServiceToken).notifier;
    for (const definition of todoTemplateDefinitions(todoNotifier, channels))
      this.releases.push(
        container.resolve(notificationTemplateRegistryToken).register(definition),
      );
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
    this.topics?.close();
    this.topics = undefined;
  }
}
