import { permissionAdminServiceToken } from '../permissions/service.js';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import type { Application } from '@nocobase/app-server/application';
import type { AppIdentityConfig } from '@nocobase/app-server/config';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { featuresServiceToken } from '../features/service.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { approvalServiceToken } from '../approval/service.js';
import {
  WORK_PUSH_HOOK,
  WorkNotifier,
  workTemplateDefinitions,
} from '../assignment/notify.js';
import {
  AssignmentService,
  assignmentServiceToken,
} from '../assignment/service.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import {
  documentRegistryToken,
  type DocumentRegistry,
} from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentService,
} from '../documents/service.js';
import { documentsBelow, sourcesOfDocument } from '../assignment/steps.js';
import { organizationServiceToken } from '../organization/service.js';
import { processEngineToken } from '../process/engine.js';
import { workGateToken } from '../process/work.js';

const SWEEP_MS = 60_000;

/**
 * Invoices and work orders name their order or note by field, not by the chain: shown beside the chain's documents on
 * both sides, and never counted for Huỷ (`DocumentService.useRelated`).
 */
const NAMED_LINKS: readonly (readonly [source: string, target: string])[] = [
  ['salesOrder', 'salesInvoice'],
  ['deliveryNote', 'salesInvoice'],
  ['salesOrder', 'workOrder'],
  ['purchaseOrder', 'purchaseInvoice'],
  ['purchaseReceipt', 'purchaseInvoice'],
];

function relateNamed(
  documents: DocumentService,
  registry: DocumentRegistry,
): (() => void)[] {
  return NAMED_LINKS.flatMap(([source, target]) => [
    documents.useRelated(source, async (connection, id) => ({
      descendants: (
        await documentsBelow(connection, registry, source, [id], target)
      ).get(id),
    })),
    documents.useRelated(target, async (connection, id) => ({
      ancestors: (
        await sourcesOfDocument(connection, registry, target, id)
      ).filter((ref) => ref.type === source),
    })),
  ]);
}

/**
 * Work assignment, "Phân việc" (build-plan.md, phase 10; docs/design/assignment.md): the service behind the process's
 * `WorkGate`, its notices on the channels the approval notices use, their scenarios in the template directory, and
 * the sweep of deadlines and of people who left or were disabled, every minute.
 */
export default class AssignmentProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/assignment';
  private readonly releases: (() => void)[] = [];
  private schedule?: { shutdown(): Promise<void> };

  override register(): void {
    const container = this.app.container;
    const config = this.app.config;
    container.singleton(assignmentServiceToken, () => {
      const app = config.get<AppIdentityConfig>('app');
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('assignment')
        : undefined;
      const notifier = new WorkNotifier(
        container.resolve(approvalServiceToken).notifier,
        {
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
          basePath: app?.publicBasePath ?? '',
          ...(app?.publicOrigin ? { publicOrigin: app.publicOrigin } : {}),
          ...(logger
            ? {
                logger: {
                  warn: (bindings: object, message: string) =>
                    logger.warn(bindings, message),
                  info: (bindings: object, message: string) =>
                    logger.info(bindings, message),
                },
              }
            : {}),
        },
      );
      return new AssignmentService({
        closedTypes: async () =>
          (await container.resolve(featuresServiceToken).closed()).types,
        handTodosOff: async () =>
          (await container.resolve(featuresServiceToken).closed()).has(
            'fullEntry',
          ),
        measures: {
          stockOff: async (tx) =>
            (await container.resolve(featuresServiceToken).closed(tx)).has(
              'stock',
            ),
        },
        database: container.resolve(databaseManagerToken),
        registry: container.resolve(documentRegistryToken),
        organization: () => container.resolve(organizationServiceToken),
        roles: () => container.resolve(permissionAdminServiceToken),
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
        outbox: container.resolve(noticeOutboxToken),
      });
    });
    container.singleton(workGateToken, () =>
      container.resolve(assignmentServiceToken),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const service = container.resolve(assignmentServiceToken);
    if (container.has(documentServiceToken))
      this.releases.push(
        ...relateNamed(
          container.resolve(documentServiceToken),
          container.resolve(documentRegistryToken),
        ),
      );
    const notification =
      this.app.config.get<NotificationConfigInput>('notification');
    // The notice outbox's rows of work changes go back to the work notifier (perf-background.md, B1).
    this.releases.push(
      container
        .resolve(noticeOutboxToken)
        .register('assignment', (notices) =>
          service.notifier.deliver(
            notices as unknown as Parameters<
              typeof service.notifier.deliver
            >[0],
          ),
        ),
    );
    // A work notice is pushed only while the item still concerns its recipient.
    if (container.has(webPushServiceToken))
      this.releases.push(
        container
          .resolve(webPushServiceToken)
          .beforeSend(WORK_PUSH_HOOK, async (input) => {
            const context = input.message.beforeSend?.context as
              { itemId?: string } | undefined;
            if (!context?.itemId) return {};
            return (await service.stillOpenFor(
              context.itemId,
              input.device.userId,
            ))
              ? {}
              : false;
          }),
      );
    if (container.has(notificationTemplateRegistryToken)) {
      const registry = container.resolve(notificationTemplateRegistryToken);
      const names = container.resolve(approvalServiceToken).notifier.channels;
      const channels = (built: readonly ('inbox' | 'push' | 'email')[]) =>
        built
          .map((channel) => names[channel])
          .filter((name): name is string => !!name)
          .map((name) =>
            describeNotificationTemplateChannel(notification, name),
          );
      for (const definition of workTemplateDefinitions(
        service.notifier,
        channels,
      ))
        this.releases.push(registry.register(definition));
    }
    if (container.has(auditServiceToken))
      container.resolve(auditServiceToken).registerObjectType({
        type: 'work.step',
        subsystem: SETTINGS_SUBSYSTEM,
        module: 'process',
      });
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const service = container.resolve(assignmentServiceToken);
    const schedule = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.assignment');
    await schedule.addJob({
      name: 'assignment-sweep',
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
